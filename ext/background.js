// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Spotread service worker (ESM, bundled by scripts/build.mjs).
//
// Entry points: toolbar action, the "read" command (Alt+Shift+R), the context
// menu on a selection, and {cmd:'read-text'} messages from the selection bubble.
// Each one injects inject.js into the tab's top frame and sends it
// {cmd:'open', mode, selectionText?, text?}. When the page can't be scripted
// (chrome://, Web Store, PDF viewer, file:// without access) the text or PDF URL
// is handed to the full-tab fallback reader (reader.html) instead.
//
// No network calls, no analytics.

import { storage } from '../src/platform/storage-chrome.js';
import { syncBubbleRegistration, ALL_URLS } from './shared.js';

const MENU_ID = 'spotread-selection';
const MENU_BUBBLE_ID = 'spotread-bubble-settings';
const SESSION_PREFIX = 'pending:';
const SESSION_KEEP = 5;

// ---------- install / startup ----------

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: chrome.i18n.getMessage('menuReadSelection') || 'Read selection with Spotread',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: MENU_BUBBLE_ID,
      title: chrome.i18n.getMessage('menuBubbleSettings') || 'Spotread bubble on selections…',
      contexts: ['action'],
    });
  });
  if (reason === 'install') {
    await chrome.storage.local.set({ onboarding: true });
    await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#welcome') });
  }
  await reconcileBubble();
});

chrome.runtime.onStartup.addListener(() => { reconcileBubble(); });

// No uninstall URL: the extension makes no remote requests of any kind.

// If the user revokes the host permission (e.g. in chrome://extensions), turn
// the bubble off so the settings UI tells the truth.
chrome.permissions.onRemoved.addListener(async () => {
  if (!(await chrome.permissions.contains(ALL_URLS))) {
    const s = await storage.load();
    if (s.bubble !== 'never') await storage.save({ bubble: 'never' });
    await syncBubbleRegistration('never');
  }
});

async function reconcileBubble() {
  try {
    const s = await storage.load();
    await syncBubbleRegistration(s.bubble);
  } catch (e) {
    console.warn('Spotread: could not sync bubble registration', e);
  }
}

// ---------- entry points ----------

chrome.action.onClicked.addListener(tab => readInTab(tab, { mode: 'auto' }));

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'read') return;
  tab ??= (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  if (tab) readInTab(tab, { mode: 'auto' });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_BUBBLE_ID) {
    chrome.tabs.create({ url: chrome.runtime.getURL('options.html#bubble') });
    return;
  }
  if (info.menuItemId !== MENU_ID) return;
  const selectionText = info.selectionText || '';
  if (!tab || tab.id === chrome.tabs.TAB_ID_NONE) {
    // e.g. selection inside an extension page or a PDF viewer without a tab.
    openFallback({ text: selectionText }, tab);
    return;
  }
  if (isCrossOriginFrame({ frameId: info.frameId, url: info.frameUrl, tab })) {
    openFallback({ text: selectionText, url: info.frameUrl }, tab);
    return;
  }
  readInTab(tab, { mode: 'selection', selectionText });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.cmd === 'read-text' && sender.tab && typeof msg.text === 'string') {
    // Text selected in a cross-origin frame must not be handed to the top-level
    // page (the in-page reader lives in the top frame's DOM); use the reader tab.
    const open = isCrossOriginFrame(sender)
      ? openFallback({ text: msg.text, url: sender.url }, sender.tab)
      : readInTab(sender.tab, { mode: 'text', text: msg.text });
    open.then(
      () => sendResponse({ ok: true }),
      e => sendResponse({ ok: false, error: String(e) }),
    );
    return true; // async response
  }
  return false;
});

// Exposed for tests and for debugging from the service-worker console.
globalThis.spotread = { readInTab, openFallback, isInjectable, looksLikePdf };

// ---------- core flow ----------

/**
 * @param {chrome.tabs.Tab} tab
 * @param {{mode: 'auto'|'selection'|'page'|'text', selectionText?: string, text?: string}} opts
 */
async function readInTab(tab, opts) {
  const url = tab.url || tab.pendingUrl || '';
  const known = opts.text || opts.selectionText || '';

  // A PDF URL: go straight to the fallback reader, which can parse the PDF.
  // (A context-menu selection inside the PDF viewer is used as-is.)
  if (looksLikePdf(url) && !known) return openFallback({ pdfUrl: url }, tab);

  // Always try the page itself first; only skip pages Chrome never lets
  // extensions script. Anything else falls back only if injection fails.
  if (isRestricted(url)) return openFallback(fallbackPayload(opts, url), tab);

  let res;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      files: ['inject.js'],
    });
    res = await chrome.tabs.sendMessage(tab.id, {
      cmd: 'open',
      mode: opts.mode,
      selectionText: opts.selectionText,
      text: opts.text,
    }, { frameId: 0 });
  } catch (e) {
    console.info('Spotread: injection failed, using the reader tab.', url, e?.message || e);
    if (url.startsWith('file:') && !(await isInjectable(url))) {
      return openFallback(opts.text || opts.selectionText
        ? fallbackPayload(opts, url) : { reason: 'file-access', url }, tab);
    }
    return openFallback(fallbackPayload(opts, url), tab);
  }

  if (res?.ok) return;
  if (res?.reason === 'pdf') {
    // Chrome's PDF viewer (also for URLs without a .pdf extension).
    return openFallback(known ? { text: known, url } : { pdfUrl: url }, tab);
  }
  // reason 'empty': inject.js already showed a short notice in the page.
}

function fallbackPayload(opts, url) {
  const known = opts.text || opts.selectionText || '';
  if (known) return { text: known, url };
  if (looksLikePdf(url)) return { pdfUrl: url };
  if (url.startsWith('file:')) return { reason: 'file-access', url };
  return { reason: 'restricted', url };
}

/**
 * Open reader.html in a new tab next to `tab`.
 * Text goes through chrome.storage.session (never sync, never the URL);
 * a PDF URL goes in the query string so a reload works.
 */
async function openFallback(payload, tab) {
  const params = new URLSearchParams();
  if (payload.text) {
    const id = `${SESSION_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    await chrome.storage.session.set({
      [id]: { text: payload.text, title: tab?.title || '', url: payload.url || '', at: Date.now() },
    });
    pruneSession(id);
    params.set('id', id);
  } else if (payload.pdfUrl) {
    params.set('pdf', payload.pdfUrl);
  } else if (payload.reason) {
    params.set('reason', payload.reason);
    if (payload.url) params.set('from', payload.url);
  }
  const create = { url: chrome.runtime.getURL(`reader.html?${params}`) };
  if (tab && tab.id !== chrome.tabs.TAB_ID_NONE && tab.index != null) {
    create.index = tab.index + 1;
    create.openerTabId = tab.id;
    if (tab.windowId != null) create.windowId = tab.windowId;
  }
  try {
    return await chrome.tabs.create(create);
  } catch {
    return chrome.tabs.create({ url: create.url });
  }
}

// Keep only the newest few pending texts in session storage.
async function pruneSession(keepId) {
  try {
    const all = await chrome.storage.session.get(null);
    const old = Object.entries(all)
      .filter(([k]) => k.startsWith(SESSION_PREFIX) && k !== keepId)
      .sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0))
      .slice(SESSION_KEEP - 1)
      .map(([k]) => k);
    if (old.length) await chrome.storage.session.remove(old);
  } catch { /* ignore */ }
}

// ---------- URL classification ----------

const STORE_HOSTS = ['chromewebstore.google.com'];

async function isInjectable(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol === 'http:' || u.protocol === 'https:') {
    if (STORE_HOSTS.includes(u.hostname)) return false;
    if (u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore')) return false;
    return true;
  }
  if (u.protocol === 'file:') {
    try { return await chrome.extension.isAllowedFileSchemeAccess(); } catch { return false; }
  }
  return false; // chrome://, chrome-extension://, edge://, about:, data:, view-source: ...
}

function isCrossOriginFrame(sender) {
  if (!sender.frameId) return false;          // top frame (or unknown)
  try {
    return new URL(sender.url).origin !== new URL(sender.tab.url).origin;
  } catch {
    return true;                               // can't tell: keep the text out of the page
  }
}

// Pages no extension can script. An unknown or empty URL is not restricted:
// injection is attempted and its failure decides.
function isRestricted(url) {
  if (!url) return false;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (/^(chrome|chrome-extension|chrome-untrusted|edge|devtools|view-source):$/.test(u.protocol)) return true;
  if (u.protocol === 'about:' && u.pathname !== 'blank') return true;
  if (STORE_HOSTS.includes(u.hostname)) return true;
  return u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore');
}

function looksLikePdf(url) {
  try {
    const u = new URL(url);
    if (!/^(https?|file):$/.test(u.protocol)) return false;
    return /\.pdf$/i.test(decodeURIComponent(u.pathname));
  } catch {
    return false;
  }
}

// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Helpers shared by background.js and options.js (bundled into each).

export const BUBBLE_SCRIPT_ID = 'spotread-bubble';
export const ALL_URLS = { origins: ['<all_urls>'] };

/** Register / unregister the selection-bubble content script to match `mode`.
 *  Must only be called after the <all_urls> permission is granted (for 'always'/'alt'). */
export async function syncBubbleRegistration(mode) {
  const want = mode === 'always' || mode === 'alt';
  const has = want && (await chrome.permissions.contains(ALL_URLS));
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [BUBBLE_SCRIPT_ID] });
  if (has && !existing.length) {
    await chrome.scripting.registerContentScripts([{
      id: BUBBLE_SCRIPT_ID,
      js: ['bubble-cs.js'],
      matches: ['<all_urls>'],
      allFrames: true,
      runAt: 'document_idle',
      persistAcrossSessions: true,
    }]);
    await injectIntoOpenTabs();
  } else if (!has && existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [BUBBLE_SCRIPT_ID] });
  }
  return has;
}

/** Registered scripts only run on future page loads; start the bubble in tabs that
 *  are already open so it works right away. bubble-cs.js guards against running twice. */
async function injectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*', 'file:///*'] });
  await Promise.allSettled(tabs.map(t => chrome.scripting.executeScript({
    target: { tabId: t.id, allFrames: true },
    files: ['bubble-cs.js'],
  })));
}

/** Normalise a user-typed denylist entry to a bare hostname ("*.example.com" ok). */
export function normalizeHost(entry) {
  let s = String(entry || '').trim().toLowerCase();
  if (!s) return '';
  const wildcard = s.startsWith('*.');
  if (wildcard) s = s.slice(2);
  try {
    s = new URL(s.includes('://') ? s : `https://${s}`).hostname;
  } catch {
    return '';
  }
  return s ? (wildcard ? `*.${s}` : s) : '';
}

/** True if `host` is covered by the denylist. An entry "example.com" also covers
 *  subdomains (news.example.com). */
export function hostDenied(host, denylist) {
  host = String(host || '').toLowerCase();
  if (!host) return false;
  return (denylist || []).some(entry => {
    const e = entry.startsWith('*.') ? entry.slice(2) : entry;
    return host === e || host.endsWith(`.${e}`);
  });
}

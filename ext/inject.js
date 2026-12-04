// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Injected on demand into a tab's top frame (chrome.scripting.executeScript,
// bundled as an IIFE). Runs in the extension's isolated world, so the window
// flag below survives repeat injections into the same document but is
// invisible to the page.
//
// Message: {cmd:'open', mode:'auto'|'selection'|'page'|'text', selectionText?, text?}
// Reply:   {ok:true} | {ok:false, reason:'pdf'|'empty'}

import { openReader } from '../src/reader/Reader.js';
import { extractArticle } from '../src/extract/article.js';
import { storage } from '../src/platform/storage-chrome.js';

const FLAG = '__spotreadInjected';

if (!window[FLAG]) {
  window[FLAG] = true;
  let current = null; // { close() } while the reader is open

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.cmd !== 'open') return false;
    handleOpen(msg).then(sendResponse, err => {
      console.error('Spotread:', err);
      sendResponse({ ok: false, reason: 'error', error: String(err?.message || err) });
    });
    return true; // async response
  });

  async function handleOpen(msg) {
    // Same shortcut again while open: close (toggle).
    if (current) {
      current.close();
      current = null;
      return { ok: true };
    }

    const isPdf = document.contentType === 'application/pdf';
    let text = '';
    let title = document.title || '';

    if (msg.mode === 'text') {
      text = msg.text || '';
    } else if (msg.mode === 'selection') {
      text = isPdf ? '' : selectedText();
      text ||= msg.selectionText || '';
    } else {
      // 'auto' (toolbar / shortcut) and 'page': selection first, else the article.
      if (!isPdf) {
        text = msg.mode === 'auto' ? selectedText() : '';
        if (!text) {
          const art = extractArticle(document);
          text = art?.text || '';
          title = art?.title || title;
        }
      }
    }

    text = text.trim();
    if (!text) {
      if (isPdf) return { ok: false, reason: 'pdf' };
      toast('Spotread: nothing to read here. Select some text first.');
      return { ok: false, reason: 'empty' };
    }

    const settings = await storage.load();
    current = openReader({
      text,
      title,
      settings,
      onSettingsChange: partial => { storage.save(partial); },
      onClose: () => { current = null; },
    });
    return { ok: true };
  }

  // The current selection with paragraph breaks kept: tokenize() splits
  // paragraphs on blank lines, and Chrome's Selection.toString() separates
  // block elements with one or two newlines, so every line break becomes a
  // paragraph break.
  function selectedText() {
    let raw = '';
    const el = deepActiveElement();
    if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|url|email)?$/i.test(el.type)))) {
      try {
        if (el.selectionEnd > el.selectionStart) raw = el.value.slice(el.selectionStart, el.selectionEnd);
      } catch { /* inputs without selection API */ }
    }
    if (!raw) raw = String(window.getSelection() || '');
    return toParagraphs(raw);
  }

  function toParagraphs(raw) {
    return raw
      .replace(/\r\n?/g, '\n')
      .replace(/ /g, ' ')
      .split(/\n+/)
      .map(s => s.replace(/[ \t\f\v]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n\n');
  }

  function deepActiveElement() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  // A small self-contained notice (own shadow root, removed after 3 s).
  function toast(message) {
    const host = document.createElement('spotread-toast');
    const root = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');
    box.textContent = message;
    box.setAttribute('role', 'status');
    box.style.cssText = [
      'position:fixed', 'z-index:2147483647', 'left:50%', 'bottom:32px', 'transform:translateX(-50%)',
      'max-width:min(90vw,480px)', 'padding:10px 16px', 'border-radius:10px',
      'background:#16161c', 'color:#f2f2f2', 'font:14px/1.4 system-ui,sans-serif',
      'box-shadow:0 6px 24px rgba(0,0,0,.35)', 'pointer-events:none',
    ].join(';');
    root.append(box);
    document.documentElement.append(host);
    setTimeout(() => host.remove(), 3000);
  }
}

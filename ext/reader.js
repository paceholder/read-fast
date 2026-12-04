// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Full-tab fallback reader (reader.html). Used when the reader can't be
// injected into the page (PDF viewer, chrome://, Web Store, file:// without
// access) and as a place to read PDFs, text files and pasted text.
//
// URL parameters (set by background.js):
//   ?id=pending:xyz   text stored in chrome.storage.session
//   ?pdf=<url>        a PDF to fetch and extract
//   ?reason=restricted|file-access&from=<url>   explain why the page could not be read

import { openReader } from '../src/reader/Reader.js';
import { extractPdf } from '../src/extract/pdf.js';
import { storage } from '../src/platform/storage-chrome.js';

const WORKER_SRC = chrome.runtime.getURL('pdf.worker.min.mjs');

const $ = id => document.getElementById(id);
const noticeEl = $('notice'), statusEl = $('status'), progressEl = $('progress');
const lastEl = $('last'), lastTitleEl = $('lastTitle');

let reader = null;
let last = null; // { text, title }

// ---------- reading ----------

async function read(text, title = '') {
  text = String(text || '').trim();
  if (!text) { setStatus('There is no text to read.'); return; }
  last = { text, title };
  lastTitleEl.textContent = title ? `“${title}”` : '';
  lastEl.hidden = false;
  if (title) document.title = `${title} – Spotread`;
  reader?.close();
  const settings = await storage.load();
  reader = openReader({
    text,
    title,
    settings,
    onSettingsChange: partial => { storage.save(partial); },
    onClose: () => { reader = null; $('again').focus(); },
  });
}

$('again').addEventListener('click', () => last && read(last.text, last.title));

// ---------- status / notices ----------

function setStatus(msg) { statusEl.textContent = msg || ''; }

function setProgress(done, total) {
  if (done == null) { progressEl.hidden = true; return; }
  progressEl.hidden = false;
  if (total) { progressEl.max = total; progressEl.value = done; } else progressEl.removeAttribute('value');
}

/** Show a notice. `parts` are strings (paragraphs) or nodes. */
function notice(...parts) {
  noticeEl.replaceChildren(...parts.map(p => {
    if (typeof p !== 'string') return p;
    const el = document.createElement('p');
    el.textContent = p;
    return el;
  }));
  noticeEl.hidden = parts.length === 0;
}

function button(label, onClick, cls = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  const p = document.createElement('p');
  p.append(b);
  return p;
}

function openExtensionsPage() {
  // chrome:// URLs can't be links on extension pages, but tabs.create works.
  chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
}

function fileAccessNotice() {
  notice(
    'Chrome does not let extensions read local files (file://) by default.',
    'To allow it: open the extension’s details page and turn on “Allow access to file URLs”. Then reload this tab.',
    button('Open extension details', openExtensionsPage),
    'Or drop the file onto this page instead — that always works.',
  );
}

// ---------- PDF ----------

async function readPdf(source, fallbackTitle) {
  setStatus('Reading PDF…');
  setProgress(0, 0);
  try {
    const res = await extractPdf(source, {
      workerSrc: WORKER_SRC,
      onProgress(a, b) {
        // Accept either onProgress({page, pages}) or onProgress(done, total).
        const done = typeof a === 'object' && a ? (a.page ?? a.done ?? a.loaded) : a;
        const total = typeof a === 'object' && a ? (a.pages ?? a.total) : b;
        if (done != null) {
          setProgress(done, total);
          setStatus(total ? `Reading PDF… page ${done} of ${total}` : 'Reading PDF…');
        }
      },
    });
    setProgress(null);
    const text = res?.text?.trim();
    if (!text) {
      setStatus('');
      notice('This PDF has no selectable text (it may be a scanned image). Spotread cannot read it yet.');
      return;
    }
    setStatus('');
    await read(text, res.title || fallbackTitle || '');
  } catch (e) {
    setProgress(null);
    setStatus('');
    console.error('Spotread: PDF failed', e);
    // extractPdf throws PdfExtractError subclasses with a stable `code`.
    const code = e?.code || (/password/i.test(`${e?.name} ${e?.message}`) ? 'password' : '');
    const msg = {
      'no-text': 'This PDF has no selectable text (it may be a scanned image). Spotread cannot read it yet.',
      password: 'This PDF is password-protected. Open it, save an unprotected copy, and drop that here.',
      invalid: 'This file is not a valid PDF (it may be damaged or incomplete).',
    }[code] || `Could not read this PDF (${e?.message || e}).`;
    notice(msg);
  }
}

function fileNameOf(url) {
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch { return ''; }
}

async function fetchBytes(url) {
  if (url.startsWith('file:')) {
    // fetch() doesn't support file:, XHR does (with "Allow access to file URLs").
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.responseType = 'arraybuffer';
      xhr.onload = () => (xhr.response && xhr.response.byteLength ? resolve(xhr.response) : reject(new Error('empty file')));
      xhr.onerror = () => reject(new Error('file read failed'));
      xhr.send();
    });
  }
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.arrayBuffer();
}

async function loadPdfUrl(url) {
  const title = fileNameOf(url);
  let bytes;
  try {
    bytes = await fetchBytes(url);
  } catch (e) {
    setProgress(null);
    if (url.startsWith('file:')) {
      const allowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
      if (!allowed) return fileAccessNotice();
      return notice(`Could not open ${title || 'this file'} (${e.message}). Try dropping it onto this page.`);
    }
    if (e.status) {
      return notice(`The server answered ${e.status} for ${title || url}. If the PDF needs a login, download it and drop it here.`);
    }
    // Most likely blocked by CORS because we have no permission for this site.
    let origin;
    try { origin = `${new URL(url).origin}/*`; } catch { return notice('That is not a valid address.'); }
    const granted = await chrome.permissions.contains({ origins: [origin] }).catch(() => false);
    if (granted) {
      return notice(`Could not download the PDF (${e.message}). Download it and drop it here instead.`);
    }
    const host = new URL(url).host;
    return notice(
      `To read PDFs from ${host}, Spotread needs permission to download files from that site. It is used only to fetch the PDF you open.`,
      button(`Allow access to ${host}`, async () => {
        // Must be called directly from the click handler (user gesture).
        const ok = await chrome.permissions.request({ origins: [origin] }).catch(() => false);
        if (ok) { notice(); loadPdfUrl(url); }
      }, 'primary'),
      'Or download the PDF and drop it onto this page.',
    );
  }
  await readPdf(bytes, title);
}

// ---------- files, drag & drop, paste ----------

async function readFile(file) {
  if (!file) return;
  notice();
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const isPdf = String.fromCharCode(...head) === '%PDF-' || /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  const title = file.name.replace(/\.(pdf|txt|md)$/i, '');
  if (isPdf) return readPdf(await file.arrayBuffer(), title);
  if (file.size > 20 * 1024 * 1024) return notice('That file is too large for a text file.');
  return read(await file.text(), title);
}

const drop = $('drop'), fileInput = $('file');
fileInput.addEventListener('change', () => { readFile(fileInput.files[0]); fileInput.value = ''; });
drop.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
// Accept drops anywhere on the page.
document.addEventListener('dragover', e => {
  if (reader) return;
  e.preventDefault();
  drop.classList.add('over');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
document.addEventListener('drop', e => {
  if (reader) return;
  e.preventDefault();
  drop.classList.remove('over');
  const file = e.dataTransfer?.files?.[0];
  if (file) return readFile(file);
  const text = e.dataTransfer?.getData('text/plain');
  if (text) read(text);
});

const paste = $('paste');
$('readPaste').addEventListener('click', () => read(paste.value));
paste.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); read(paste.value); }
});

// ---------- start ----------

async function start() {
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const pdf = params.get('pdf');
  const reason = params.get('reason');
  const from = params.get('from') || '';

  if (id) {
    const item = (await chrome.storage.session.get(id))[id];
    if (item?.text) return read(item.text, item.title || '');
    notice('The text for this tab is no longer available (it is kept only until the browser closes). Paste it below or drop a file.');
    return;
  }
  if (pdf) return loadPdfUrl(pdf);
  if (reason === 'file-access') return fileAccessNotice();
  if (reason === 'restricted') {
    let where = 'this page';
    try { where = new URL(from).protocol === 'chrome:' ? 'Chrome’s own pages' : new URL(from).host || where; } catch { /* keep default */ }
    notice(
      `Chrome does not allow extensions to read ${where}.`,
      'Select the text, copy it, and paste it below — or drop a file.',
    );
  }
  paste.focus();
}

start().catch(e => {
  console.error('Spotread:', e);
  notice(`Something went wrong: ${e?.message || e}`);
});

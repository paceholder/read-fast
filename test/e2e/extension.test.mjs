// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// End-to-end test of the Chrome extension (dist/ext) with playwright-core.
//
//   npm run build && npm run test:e2e
//
// Browser: $CHROME_PATH, else /Applications/Google Chrome.app. Branded Chrome
// (137+) ignores --load-extension, so the test falls back to the CDP command
// Extensions.loadUnpacked (needs --enable-unsafe-extension-debugging and the
// --remote-debugging-pipe that Playwright already uses). If neither works,
// point CHROME_PATH at Chrome for Testing / Chromium, e.g.
//   npx @puppeteer/browsers install chrome@stable   (then CHROME_PATH=<path>)
// and the test is skipped (not failed) when no usable browser is found.
//
// Test-only change: the copy of dist/ext that is loaded gets
// host_permissions ["<all_urls>"], because the shipped extension relies on
// activeTab, which is only granted by a real user gesture (toolbar click,
// shortcut, context menu) that automation can't produce.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const distExt = join(root, 'dist', 'ext');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let server, baseUrl, tmp, context, sw, skipReason = '';

let pdfBytes = null; // generated in before() with Chrome's page.pdf()

async function startServer() {
  const html = await readFile(join(here, 'fixtures', 'article.html'));
  server = createServer((req, res) => {
    if (req.url.startsWith('/doc.pdf') && pdfBytes) {
      res.writeHead(200, { 'content-type': 'application/pdf' });
      return res.end(pdfBytes);
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

async function prepareExtension() {
  tmp = await mkdtemp(join(tmpdir(), 'spotread-e2e-'));
  const extDir = join(tmp, 'ext');
  await cp(distExt, extDir, { recursive: true });
  const manifestPath = join(extDir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = ['<all_urls>'];
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  return extDir;
}

async function waitForWorker(ctx, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const w = ctx.serviceWorkers().find(w => w.url().startsWith('chrome-extension://'));
    if (w) return w;
    await new Promise(r => setTimeout(r, 100));
  }
  return null;
}

before(async () => {
  if (!existsSync(join(distExt, 'manifest.json'))) { skipReason = 'dist/ext missing: run `npm run build` first'; return; }
  if (!existsSync(join(distExt, 'background.js'))) { skipReason = 'dist/ext/background.js missing (build failed?)'; return; }
  if (!existsSync(CHROME)) { skipReason = `no Chrome at ${CHROME}; set CHROME_PATH`; return; }

  await startServer();
  const extDir = await prepareExtension();
  context = await chromium.launchPersistentContext(join(tmp, 'profile'), {
    executablePath: CHROME,
    headless: !process.env.HEADED,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [
      // (--disable-extensions-except would also block the CDP fallback in branded Chrome.)
      `--load-extension=${extDir}`,
      '--enable-unsafe-extension-debugging',
      '--no-first-run',
    ],
  });

  sw = await waitForWorker(context, 3000);
  if (!sw) {
    // Branded Chrome: --load-extension is ignored. Try CDP.
    try {
      const browser = context.browser();
      const cdp = browser ? await browser.newBrowserCDPSession() : await context.newCDPSession(context.pages()[0] || await context.newPage());
      await cdp.send('Extensions.loadUnpacked', { path: extDir });
      sw = await waitForWorker(context, 5000);
    } catch (e) {
      skipReason = `could not load the extension (${e.message.split('\n')[0]}); use Chrome for Testing via CHROME_PATH`;
    }
  }
  if (!sw && !skipReason) skipReason = 'extension service worker did not start';

  if (sw) {
    try {
      const p = await context.newPage();
      await p.setContent('<h1>Harbor Notes</h1><p>Quartz pelican marmalade drifts across the quiet harbor at dawn, and the fishermen count their nets twice before leaving.</p>');
      pdfBytes = await p.pdf({ format: 'A5' });
      await p.close();
    } catch { /* page.pdf needs headless; the PDF test then skips */ }
  }
});

after(async () => {
  await context?.close().catch(() => {});
  server?.close();
  if (tmp) await rm(tmp, { recursive: true, force: true }).catch(() => {});
});

// Wait until the in-page reader dialog is open, return its visible text.
async function readerState(page) {
  await page.waitForFunction(() => {
    const host = document.querySelector('spotread-reader');
    return host?.shadowRoot?.querySelector('dialog')?.open === true;
  }, null, { timeout: 5000 });
  return page.evaluate(() => {
    const d = document.querySelector('spotread-reader').shadowRoot.querySelector('dialog');
    return { open: d.open, text: d.textContent };
  });
}

// Skip a test whose bundle the build didn't produce (other modules not ready).
function missing(...files) {
  const gone = files.filter(f => !existsSync(join(distExt, f)));
  return gone.length ? `dist/ext/${gone.join(', ')} not built` : '';
}

async function closeExtraPages(keep) {
  for (const p of context.pages()) if (p !== keep) await p.close().catch(() => {});
}

test('selection on a page opens the in-page reader', async t => {
  if (skipReason || missing('inject.js')) return t.skip(skipReason || missing('inject.js'));
  const page = await context.newPage();
  await page.goto(`${baseUrl}/article.html`);
  await page.bringToFront();
  await page.evaluate(() => {
    const r = document.createRange();
    r.setStartBefore(document.getElementById('p1'));
    r.setEndAfter(document.getElementById('p2'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const res = await sw.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    await globalThis.spotread.readInTab(tab, { mode: 'auto' });
    return { id: tab.id };
  }, `${baseUrl}/article.html`);
  assert.ok(res.id);
  const state = await readerState(page);
  assert.equal(state.open, true);
  // Words from the selection, and not from outside it.
  assert.match(state.text, /Alpha|bravo/);
  assert.doesNotMatch(state.text, /notebook/);

  // Injecting again must not stack listeners: a second trigger toggles it closed.
  await sw.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    await globalThis.spotread.readInTab(tab, { mode: 'auto' });
  }, `${baseUrl}/article.html`);
  await page.waitForFunction(() => !document.querySelector('spotread-reader')?.shadowRoot?.querySelector('dialog')?.open);
  await page.close();
});

test('no selection reads the article (Readability)', async t => {
  if (skipReason || missing('inject.js')) return t.skip(skipReason || missing('inject.js'));
  const page = await context.newPage();
  await page.goto(`${baseUrl}/article.html`);
  await sw.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    await globalThis.spotread.readInTab(tab, { mode: 'auto' });
  }, `${baseUrl}/article.html`);
  const state = await readerState(page);
  assert.match(state.text, /notebook|keeper/);
  await page.close();
});

test('reader.html shows session-stored text', async t => {
  if (skipReason || missing('reader.js')) return t.skip(skipReason || missing('reader.js'));
  const pageP = context.waitForEvent('page', { predicate: p => p.url().includes('/reader.html') });
  await sw.evaluate(() => globalThis.spotread.openFallback({ text: 'Session text zebra yankee xray for the fallback reader tab.' }, null));
  const page = await pageP;
  await page.waitForLoadState('domcontentloaded');
  assert.match(page.url(), /reader\.html\?id=pending%3A|reader\.html\?id=pending:/);
  const state = await readerState(page);
  assert.match(state.text, /zebra|yankee|Session/);
  await closeExtraPages(null);
});

test('a non-injectable page falls back to reader.html', async t => {
  if (skipReason || missing('reader.js')) return t.skip(skipReason || missing('reader.js'));
  await context.newPage(); // make sure a window exists
  const pageP = context.waitForEvent('page', { predicate: p => p.url().includes('/reader.html') });
  await sw.evaluate(async () => {
    // Without the "tabs" permission tab.url of chrome:// pages is hidden, so
    // pass it explicitly (as activeTab would reveal it on a real click).
    const tab = await chrome.tabs.create({ url: 'chrome://version/' });
    await globalThis.spotread.readInTab({ ...tab, url: 'chrome://version/' },
      { mode: 'selection', selectionText: 'Restricted page selection lorem ipsum dolor sit amet.' });
  });
  const reader = await pageP;
  const state = await readerState(reader);
  assert.match(state.text, /Restricted|lorem|ipsum/);
  await closeExtraPages(null);
});

test('reader.html extracts a PDF by URL (pdf.js worker in the extension)', async t => {
  if (skipReason || missing('reader.js', 'pdf.worker.min.mjs')) return t.skip(skipReason || missing('reader.js', 'pdf.worker.min.mjs'));
  if (!pdfBytes) return t.skip('could not generate a PDF fixture (run headless)');
  const pageP = context.waitForEvent('page', { predicate: p => p.url().includes('/reader.html') });
  await context.newPage();
  await sw.evaluate(url => globalThis.spotread.openFallback({ pdfUrl: url }, null), `${baseUrl}/doc.pdf`);
  const page = await pageP;
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const state = await readerState(page).catch(async e => {
    throw new Error(`${e.message}; page says: ${await page.locator('#notice').textContent().catch(() => '')}`);
  });
  assert.match(state.text, /pelican|marmalade/);
  assert.deepEqual(errors, []);
  await closeExtraPages(null);
});

test('options page loads with defaults', async t => {
  if (skipReason || missing('options.js')) return t.skip(skipReason || missing('options.js'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const id = new URL(sw.url()).host;
  await page.goto(`chrome-extension://${id}/options.html#welcome`);
  await page.waitForFunction(() => document.getElementById('wpm').value !== '');
  assert.equal(await page.inputValue('#wpm'), '300');
  assert.equal(await page.isChecked('input[name="bubble"][value="never"]'), true);
  assert.equal(await page.isVisible('#welcome'), true);
  // "Try it" opens the reader with the sample text.
  await page.click('#tryIt');
  const state = await readerState(page);
  assert.match(state.text, /Welcome|Fast|Read/);
  // Changing a setting persists to chrome.storage.sync.
  await page.keyboard.press('Escape');
  await page.fill('#wpm', '425');
  await page.dispatchEvent('#wpm', 'change');
  const saved = await sw.evaluate(async () => (await chrome.storage.sync.get('settings')).settings);
  assert.equal(saved.wpm, 425);
  assert.equal('text' in saved, false);
  assert.deepEqual(errors, []);
  await page.close();
});

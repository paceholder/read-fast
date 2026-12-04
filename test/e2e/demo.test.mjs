// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Smoke test for dist/demo in real Chrome (playwright-core, no bundled browser).
// Run `npm run build` first. Chrome path: $CHROME_PATH, else the macOS default.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'demo');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

let server, browser, base;

before(async () => {
  assert.ok(existsSync(join(root, 'index.html')), 'dist/demo missing — run `npm run build` first');
  server = createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(root, p.endsWith('/') ? p + 'index.html' : p);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
});

after(async () => {
  await browser?.close();
  server?.close();
});

// Distance between the current word's red letter center and the stage center.
const OFFSET = () => {
  const sr = document.querySelector('spotread-reader')?.shadowRoot;
  const p = sr?.querySelector('.w.cur .p'), stage = sr?.querySelector('.stage');
  if (!p || !stage) return null;
  const a = p.getBoundingClientRect(), b = stage.getBoundingClientRect();
  return { dx: (a.left + a.width / 2) - (b.left + b.width / 2), word: p.parentElement.textContent };
};

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);   // re-measure rAF + slide transitions
}

test('reader opens and the red letter sits at the stage center', async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  await page.goto(base);
  await page.click('#readBtn');
  await page.waitForFunction(() => !!document.querySelector('spotread-reader')?.shadowRoot?.querySelector('dialog[open] .w.cur'));
  await settle(page);

  let o = await page.evaluate(OFFSET);
  assert.ok(o && Math.abs(o.dx) <= 1, `first word offset ${o?.dx}`);

  // Step through words with the keyboard (captured on window), long words included.
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await settle(page);
  o = await page.evaluate(OFFSET);
  assert.ok(Math.abs(o.dx) <= 1, `after stepping: offset ${o.dx} at "${o.word}"`);

  // Speed via ↑ updates the info line.
  await page.keyboard.press('ArrowUp');
  const info = await page.evaluate(() => document.querySelector('spotread-reader').shadowRoot.querySelector('.info').textContent);
  assert.match(info, /325 wpm/);

  // Esc closes and removes the host.
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => !!document.querySelector('spotread-reader')), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test('long text opens fast and stays centered after seeking far (virtualized)', async () => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.goto(base);
  const ms = await page.evaluate(() => {
    const text = Array.from({ length: 100000 }, (_, i) => (i % 17 === 16 ? 'end.' : i % 50 === 49 ? 'para\n\n' : 'word' + (i % 7))).join(' ');
    const t = performance.now();
    window.spotread.read(text);
    return performance.now() - t;
  });
  assert.ok(ms < 1000, `open took ${ms} ms`);
  const count = await page.evaluate(() => document.querySelector('spotread-reader').shadowRoot.querySelectorAll('.w').length);
  assert.ok(count <= 600, `rendered ${count} word elements`);
  await settle(page);
  await page.evaluate(() => {
    const pos = document.querySelector('spotread-reader').shadowRoot.querySelector('.pos');
    pos.value = 73210; pos.dispatchEvent(new Event('input'));
  });
  await settle(page);
  const o = await page.evaluate(OFFSET);
  assert.ok(Math.abs(o.dx) <= 1, `after seek: offset ${o.dx}`);
  await page.close();
});

test('selection on the page shows the Spotread bubble, which opens the reader', async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(base);
  const p = page.locator('#page p').nth(1);
  await p.scrollIntoViewIfNeeded();
  await p.click({ clickCount: 3 });   // triple-click selects the paragraph (fires mouseup)
  await page.waitForFunction(() => {
    const pop = document.querySelector('spotread-bubble')?.shadowRoot?.querySelector('.pop');
    return pop && getComputedStyle(pop).display !== 'none';
  }, null, { timeout: 2000 });
  const pop = await page.evaluate(() => {
    const r = document.querySelector('spotread-bubble').shadowRoot.querySelector('.pop').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(pop.x, pop.y);
  await page.waitForFunction(() => !!document.querySelector('spotread-reader')?.shadowRoot?.querySelector('dialog[open]'));
  const first = await page.evaluate(() => document.querySelector('spotread-reader').shadowRoot.querySelector('.w.cur').textContent);
  assert.equal(first, 'Rapid');
  await page.close();
});

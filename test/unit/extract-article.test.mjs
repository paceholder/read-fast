// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// extractArticle runs in real Chrome (via playwright-core) because it needs a DOM.
// The module is bundled in memory with esbuild and injected into each fixture page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { chromePath } from '../fixtures/helpers.mjs';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const exe = chromePath();
const skip = exe ? false : 'Chrome not found (set CHROME_PATH)';

let browser;
let bundle;

before(async () => {
  if (skip) return;
  const out = await build({
    entryPoints: [root('src/extract/article.js')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'SpotreadExtract',
    platform: 'browser',
    logLevel: 'silent',
  });
  bundle = out.outputFiles[0].text;
  browser = await chromium.launch({ executablePath: exe });
});

after(async () => { await browser?.close(); });

async function extract(fixture) {
  const page = await browser.newPage();
  try {
    await page.setContent(await readFile(root(`test/fixtures/${fixture}`), 'utf8'));
    const before = await page.evaluate(() => document.body.innerHTML);
    await page.addScriptTag({ content: bundle });
    const res = await page.evaluate(() => SpotreadExtract.extractArticle(document));
    const afterHtml = await page.evaluate(() => document.body.innerHTML);
    res.untouched = afterHtml === before; // script tag goes into <head>
    res.paras = res.text.split('\n\n');
    return res;
  } finally {
    await page.close();
  }
}

const BOILER = ['NAVLINK', 'ADTEXT', 'COMMENTTEXT', 'FOOTERTEXT', 'RELATEDLINK', 'SIDEBARTEXT', 'CAPTIONTEXT', 'CODEBLOCK', 'CONSENTTEXT'];
const assertNoBoiler = (text) => {
  for (const b of BOILER) assert.ok(!text.includes(b), `text should not contain ${b}`);
};

test('news page: nav, ads, share bars, related links and comments excluded', { skip }, async () => {
  const r = await extract('article-news.html');
  assert.equal(r.method, 'readability');
  assert.match(r.title, /City Council Approves New Riverside Park/);
  assertNoBoiler(r.text);
  for (const junk of ['Share', 'Tweet', 'Subscribe', 'Share this article']) {
    assert.ok(!r.paras.includes(junk), `boilerplate paragraph "${junk}" dropped`);
  }
  assert.ok(r.paras.some((p) => p.startsWith('The city council voted eight to one')));
  assert.ok(r.paras.some((p) => p.startsWith('Residents will be invited')));
  assert.ok(r.paras.includes('Costs and funding'), 'subheading kept as its own paragraph');
  assert.ok(r.paras.includes('This is the most important public space decision the city has made in fifty years, and we intend to get the details right.'));
  // Each source paragraph is its own paragraph, in order.
  const i1 = r.paras.findIndex((p) => p.startsWith('The plan calls for walking paths'));
  const i2 = r.paras.findIndex((p) => p.startsWith('Supporters packed the council chamber'));
  assert.ok(i1 >= 0 && i2 === i1 + 1, 'paragraphs preserved and ordered');
  assert.ok(!/\s{2,}/.test(r.text.replace(/\n\n/g, '')), 'whitespace collapsed');
  assert.ok(r.untouched, 'live document not modified');
});

test('blog: sidebar, code block and comments excluded; list items are paragraphs', { skip }, async () => {
  const r = await extract('article-blog.html');
  assert.equal(r.method, 'readability');
  assert.match(r.title, /Why I Switched to Plain Text Notes/);
  assertNoBoiler(r.text);
  assert.ok(r.paras.includes('Inline images, which live in a separate folder next to the notes.'));
  assert.ok(r.paras.includes('What I gained'));
  assert.ok(r.paras.some((p) => p.endsWith('the only remaining task is to write things down.')), 'inline code kept');
  assert.ok(!r.paras.includes('Share on Twitter') && !r.paras.includes('Subscribe to our newsletter'));
  assert.ok(r.paras[r.paras.length - 1].startsWith('If you are tempted'));
});

test('fallback when Readability finds no article', { skip }, async () => {
  const r = await extract('article-fallback.html');
  assert.equal(r.method, 'fallback');
  assert.equal(r.title, 'Trail Conditions', 'fallback title from <h1>');
  assertNoBoiler(r.text);
  assert.ok(!r.paras.includes('Share'));
  assert.ok(r.paras.includes('Summit Ridge'), 'card headings are paragraphs');
  assert.ok(r.paras.some((p) => p.includes('The north loop is open')));
  assert.ok(r.paras.some((p) => p.includes('use the overflow lot by the ranger station.')));
  assert.ok(r.paras.length >= 4, 'list items stay separate paragraphs');
});

test('works on a DOMParser document (no layout, no innerText)', { skip }, async () => {
  const page = await browser.newPage();
  try {
    await page.addScriptTag({ content: bundle });
    const html = await readFile(root('test/fixtures/article-blog.html'), 'utf8');
    const r = await page.evaluate((h) => {
      const doc = new DOMParser().parseFromString(h, 'text/html');
      return SpotreadExtract.extractArticle(doc);
    }, html);
    assert.match(r.text, /For years I kept my notes/);
    assert.ok(!r.text.includes('SIDEBARTEXT') && !r.text.includes('COMMENTTEXT'));
  } finally {
    await page.close();
  }
});

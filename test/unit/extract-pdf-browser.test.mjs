// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// extractPdf in real Chrome with a real pdf.js worker (workerSrc option), under an
// extension-like CSP (no eval). Files are served from memory via page.route().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { chromePath } from '../fixtures/helpers.mjs';
import { COLUMNS_TITLE, COLUMNS_PARAS } from '../fixtures/texts.mjs';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const exe = chromePath();

test('extractPdf in Chrome with workerSrc (URL and ArrayBuffer sources)', { skip: exe ? false : 'Chrome not found' }, async () => {
  const out = await build({
    entryPoints: [root('src/extract/pdf.js')],
    bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'silent',
  });
  const files = {
    '/': ['<!doctype html><title>t</title>', 'text/html'],
    '/pdf.js': [out.outputFiles[0].text, 'text/javascript'],
    '/pdf.worker.min.mjs': [await readFile(root('node_modules/pdfjs-dist/build/pdf.worker.min.mjs')), 'text/javascript'],
    '/doc.pdf': [await readFile(root('test/fixtures/two-column.pdf')), 'application/pdf'],
  };
  const browser = await chromium.launch({ executablePath: exe });
  try {
    const page = await browser.newPage();
    await page.route('http://fixture.test/**', (route) => {
      const [body, contentType] = files[new URL(route.request().url()).pathname] || ['', 'text/plain'];
      route.fulfill({ body, contentType, headers: { 'Content-Security-Policy': "script-src 'self'; object-src 'self'" } });
    });
    await page.goto('http://fixture.test/');
    const r = await page.evaluate(async () => {
      const { extractPdf } = await import('/pdf.js');
      const pages = [];
      const a = await extractPdf('/doc.pdf', { workerSrc: '/pdf.worker.min.mjs', onProgress: (p) => pages.push(p.page) });
      const buf = await (await fetch('/doc.pdf')).arrayBuffer();
      const b = await extractPdf(buf, { workerSrc: '/pdf.worker.min.mjs' });
      return { a, same: a.text === b.text, pages };
    });
    assert.equal(r.a.title, COLUMNS_TITLE);
    assert.deepEqual(r.a.text.split('\n\n'), COLUMNS_PARAS);
    assert.ok(r.same);
    assert.deepEqual(r.pages, [1, 2]);
  } finally {
    await browser.close();
  }
});

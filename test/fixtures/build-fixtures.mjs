// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Regenerates the PDF fixtures with real Chrome (playwright-core page.pdf()).
// Usage: node test/fixtures/build-fixtures.mjs
// The generated PDFs are committed; tests do not need Chrome for the PDF suite.
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  SINGLE_TITLE, SINGLE_PARAS, HYPHEN_PARA, COLUMNS_TITLE, COLUMNS_PARAS,
} from './texts.mjs';
import { chromePath } from './helpers.mjs';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Insert soft hyphens into long words so Chrome breaks some of them at line ends.
const shy = (s) => esc(s).replace(/[A-Za-z]{9,}/g, (w) => {
  let out = '';
  for (let i = 0; i < w.length; i++) {
    out += w[i];
    if (i >= 3 && i < w.length - 4 && i % 4 === 3) out += '&shy;';
  }
  return out;
});

function singleHtml() {
  const paras = SINGLE_PARAS.map((p, i) =>
    `<p>${shy(p)}</p>` + (i === 5 ? `<p>${HYPHEN_PARA.html}</p>` : '')).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${SINGLE_TITLE}</title>
<style>
  body { font: 13pt/1.45 Georgia, serif; margin: 0; }
  h1 { font-size: 22pt; margin: 0 0 14pt; }
  .col { width: 9.5cm; }
  p { margin: 0 0 10pt; text-align: justify; hyphens: manual; }
</style></head><body>
<h1>${SINGLE_TITLE}</h1>
<div class="col">
${paras}
</div></body></html>`;
}

function columnsHtml() {
  const paras = COLUMNS_PARAS.map((p) => `<p>${shy(p)}</p>`).join('\n');
  // No <title>: the title must come from the first large-font line.
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  body { font: 14pt/1.4 Helvetica, Arial, sans-serif; margin: 0; }
  h1 { font-size: 24pt; margin: 0 0 16pt; }
  .cols { columns: 2; column-gap: 1.2cm; }
  p { margin: 0; text-indent: 1.6em; text-align: justify; hyphens: manual; }
</style></head><body>
<h1>${COLUMNS_TITLE}</h1>
<div class="cols">
${paras}
</div></body></html>`;
}

const noTextHtml = `<!doctype html><html><body>
<svg width="400" height="300"><rect x="20" y="20" width="300" height="200" fill="#c33"/>
<circle cx="200" cy="150" r="60" fill="#36c"/></svg></body></html>`;

const browser = await chromium.launch({ executablePath: chromePath() });
try {
  const page = await browser.newPage();

  await page.setContent(singleHtml());
  await writeFile(here('./single-column.pdf'), await page.pdf({
    format: 'A5',
    margin: { top: '2cm', bottom: '2cm', left: '1.5cm', right: '1.5cm' },
    displayHeaderFooter: true,
    headerTemplate: `<div style="font-size:8pt;width:100%;margin:0 1.5cm;display:flex;justify-content:space-between;font-family:Georgia">
      <span>Harbor History Quarterly</span><span>Vol. 12, Issue 3</span></div>`,
    footerTemplate: `<div style="font-size:8pt;width:100%;text-align:center;font-family:Georgia">
      Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
  }));

  await page.setContent(columnsHtml());
  await writeFile(here('./two-column.pdf'), await page.pdf({
    format: 'A4',
    margin: { top: '2cm', bottom: '2cm', left: '2cm', right: '2cm' },
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    // Bare page number only: exercises the standalone page-number rule.
    footerTemplate: `<div style="font-size:9pt;width:100%;text-align:center"><span class="pageNumber"></span></div>`,
  }));

  await page.setContent(noTextHtml);
  await writeFile(here('./no-text.pdf'), await page.pdf({ format: 'A6' }));
} finally {
  await browser.close();
}
console.log('fixtures written');

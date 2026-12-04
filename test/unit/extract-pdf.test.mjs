// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// extractPdf on Chrome-generated fixtures (Node, pdf.js legacy build, no worker),
// plus synthetic layout cases for the pure heuristics in pdf-layout.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  extractPdf, layoutPages, NoTextError, InvalidPdfError, PdfExtractError,
} from '../../src/extract/pdf.js';
import {
  SINGLE_TITLE, SINGLE_PARAS, HYPHEN_PARA, COLUMNS_TITLE, COLUMNS_PARAS,
} from '../fixtures/texts.mjs';

const fixture = (name) => readFile(new URL(`../fixtures/${name}`, import.meta.url));
const paras = (text) => text.split('\n\n');

test('single column: title, paragraphs, hyphenation, running header/footer removed', async () => {
  const progress = [];
  const r = await extractPdf(await fixture('single-column.pdf'), {
    pdfjs, onProgress: (p) => progress.push(p),
  });
  assert.equal(r.title, SINGLE_TITLE);
  assert.equal(r.pages, 4);
  assert.deepEqual(progress.map((p) => `${p.page}/${p.total}`), ['1/4', '2/4', '3/4', '4/4']);

  const expected = [...SINGLE_PARAS];
  expected.splice(6, 0, HYPHEN_PARA.expected);
  assert.deepEqual(paras(r.text), expected);

  assert.ok(!r.text.includes('Harbor History Quarterly'));
  assert.ok(!r.text.includes('Vol. 12'));
  assert.ok(!/Page \d+ of \d+/.test(r.text));
  assert.ok(!/\p{L}[-­]\s/u.test(r.text), 'no hyphen + space artifacts');
  assert.ok(!r.text.includes('­'), 'no soft hyphens left');
});

test('two columns: column-by-column order, indented paragraphs, page numbers dropped, title from font size', async () => {
  const r = await extractPdf(new Uint8Array(await fixture('two-column.pdf')), { pdfjs });
  assert.equal(r.title, COLUMNS_TITLE, 'metadata title is "about:blank", so it comes from the 24pt line');
  assert.equal(r.pages, 2);
  assert.deepEqual(paras(r.text), COLUMNS_PARAS);
  assert.ok(!/(^|\n)\d+(\n|$)/.test(r.text), 'no standalone page numbers');
});

test('ArrayBuffer input is not detached', async () => {
  const buf = await fixture('two-column.pdf');
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  await extractPdf(ab, { pdfjs });
  assert.equal(ab.byteLength, buf.byteLength);
});

test('PDF without text throws NoTextError', async () => {
  await assert.rejects(extractPdf(await fixture('no-text.pdf'), { pdfjs }), (err) => {
    assert.ok(err instanceof NoTextError);
    assert.ok(err instanceof PdfExtractError);
    assert.equal(err.code, 'no-text');
    return true;
  });
});

test('garbage bytes throw InvalidPdfError', async () => {
  const junk = new TextEncoder().encode('this is not a pdf at all '.repeat(20));
  await assert.rejects(extractPdf(junk, { pdfjs }), (err) => err instanceof InvalidPdfError && err.code === 'invalid');
});

// ---------------------------------------------------------------- synthetic layouts

/** lines: [text, x, y, size?]; widths approximated at 0.5em per character. */
const page = (lines, width = 600, height = 800) => ({
  width,
  height,
  items: lines.map(([str, x, y, size = 10]) => ({ str, x, y, w: str.length * size * 0.5, size })),
});

test('dehyphenation rules', () => {
  const { paragraphs } = layoutPages([page([
    ['The infor-', 50, 700],
    ['mation was well-', 50, 688],
    ['known to the Anglo-', 50, 676],
    ['Saxon chroniclers and to the co-', 50, 664],
    ['operative state-of-the-', 50, 652],
    ['art builders, unlike the co-operative bakers.', 50, 640],
  ])]);
  assert.deepEqual(paragraphs, [
    'The information was well-known to the Anglo-Saxon chroniclers and to the co-operative state-of-the-art builders, unlike the co-operative bakers.',
  ]);
});

test('header/footer repeated on >= 40% of pages are dropped, unique edge lines kept', () => {
  const body = (n) => [
    [`Journal of Examples ${2020 + n}`, 50, 780, 8],
    [`Body text of page ${n} goes here and continues`, 50, 700],
    ['for a while without ending', 50, 688],
    [n === 1 ? 'A unique closing remark.' : `${n}`, 290, 20, 8],
  ];
  const r = layoutPages([1, 2, 3].map((n) => page(body(n))));
  assert.ok(!r.text.includes('Journal of Examples'));
  assert.ok(r.text.includes('A unique closing remark.'));
  assert.ok(!/\n\n\d\n\n|\n\n\d$/.test(r.text));
});

test('two columns with unaligned baselines and a spanning heading', () => {
  const left = Array.from({ length: 8 }, (_, i) => [`left column line ${i + 1} text`, 50, 700 - i * 12]);
  const right = Array.from({ length: 8 }, (_, i) => [`right column line ${i + 1} text`, 320, 695 - i * 12]);
  const r = layoutPages([page([
    ['A Heading That Spans Both Columns Of The Page', 50, 740, 16],
    ...right, ...left,
  ])]);
  assert.equal(r.title, 'A Heading That Spans Both Columns Of The Page');
  const order = r.text.match(/(left|right) column line \d/g);
  assert.deepEqual(order, [
    ...left.map((_, i) => `left column line ${i + 1}`),
    ...right.map((_, i) => `right column line ${i + 1}`),
  ]);
});

test('single column with a wide word gap is not split into columns', () => {
  const lines = Array.from({ length: 10 }, (_, i) => [`word ${i} and some more words to fill the line`, 50, 700 - i * 12]);
  lines.push(['Total', 50, 570], ['42', 400, 570]);
  const r = layoutPages([page(lines)]);
  assert.match(r.text, /^word 0 .* word 1 /);
  assert.match(r.text, /Total 42$/);
});

test('justified block paragraphs split on short last line', () => {
  const full = 'x'.repeat(80);
  const r = layoutPages([page([
    [`${full} a`, 50, 700], [`${full} b`, 50, 688], ['end of one.', 50, 676],
    [`Next ${full.slice(3)}`, 50, 664], [`${full} c`, 50, 652], ['done.', 50, 640],
  ])]);
  assert.equal(paras(r.text).length, 2);
});

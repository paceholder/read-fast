// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// PDF → plain text for the RSVP reader, using pdfjs-dist.
//
// pdf.js is ~1 MB (plus a ~1 MB worker): import this module ONLY from extension
// pages (reader.html), never from content scripts or the injected reader bundle.
// The layout heuristics live in ./pdf-layout.js (pure, unit-testable).

import { layoutPages, cleanMetaTitle } from './pdf-layout.js';

export { layoutPages };

/** Base class for extraction failures; `code` is stable for UI messages. */
export class PdfExtractError extends Error {
  constructor(message, code, options) {
    super(message, options);
    this.name = 'PdfExtractError';
    this.code = code;
  }
}
/** The PDF has no extractable text (scanned images, vector-outlined text, empty). */
export class NoTextError extends PdfExtractError {
  constructor(message = 'This PDF has no selectable text (it may be a scanned image).', options) {
    super(message, 'no-text', options);
    this.name = 'NoTextError';
  }
}
/** The PDF is encrypted with a user password (or the given password is wrong). */
export class PasswordError extends PdfExtractError {
  constructor(message = 'This PDF is password-protected.', options) {
    super(message, 'password', options);
    this.name = 'PasswordError';
  }
}
/** The data is not a readable PDF (corrupt, truncated, or not a PDF at all). */
export class InvalidPdfError extends PdfExtractError {
  constructor(message = 'This file is not a valid PDF.', options) {
    super(message, 'invalid', options);
    this.name = 'InvalidPdfError';
  }
}

/**
 * Extract readable text from a PDF.
 *
 * @param {ArrayBuffer|Uint8Array|string|URL} source  bytes, or a URL pdf.js can fetch
 * @param {object} [opts]
 * @param {(p:{page:number,total:number}) => void} [opts.onProgress] called after each page
 * @param {string} [opts.workerSrc] worker module URL, e.g.
 *        chrome.runtime.getURL('pdf.worker.min.mjs'); sets GlobalWorkerOptions.workerSrc
 * @param {object} [opts.pdfjs] a pdf.js module to use instead of `import('pdfjs-dist')`
 *        (Node tests pass 'pdfjs-dist/legacy/build/pdf.mjs')
 * @param {string} [opts.password]
 * @param {AbortSignal} [opts.signal] aborts between pages
 * @returns {Promise<{ title: string, text: string, pages: number }>}
 * @throws {NoTextError|PasswordError|InvalidPdfError}
 */
export async function extractPdf(source, opts = {}) {
  const { onProgress, workerSrc, password, signal } = opts;
  const pdfjs = opts.pdfjs || (await import('pdfjs-dist'));
  if (workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

  const params = {
    isEvalSupported: false, // MV3 CSP forbids eval / new Function
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
    password,
  };
  if (typeof source === 'string' || source instanceof URL) params.url = String(source);
  // pdf.js transfers (detaches) the buffer it is given: pass a copy.
  else if (source instanceof ArrayBuffer) params.data = new Uint8Array(source.slice(0));
  else if (ArrayBuffer.isView(source)) params.data = new Uint8Array(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength));
  else throw new TypeError('extractPdf: source must be an ArrayBuffer, Uint8Array or URL');

  const task = pdfjs.getDocument(params);
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    await task.destroy().catch(() => {});
    if (err?.name === 'PasswordException') throw new PasswordError(undefined, { cause: err });
    if (err?.name === 'InvalidPDFException') throw new InvalidPdfError(undefined, { cause: err });
    throw err;
  }

  try {
    let metaTitle = '';
    try {
      const meta = await doc.getMetadata();
      metaTitle = cleanMetaTitle(meta?.metadata?.get?.('dc:title')) || meta?.info?.Title || '';
    } catch { /* metadata is optional */ }

    const total = doc.numPages;
    const pages = [];
    for (let n = 1; n <= total; n++) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items = [];
      for (const it of content.items) {
        if (typeof it.str !== 'string' || !it.str) continue; // marked-content entries
        const [a, b, c, d, e, f] = it.transform;
        if (Math.abs(b) > Math.abs(a) || Math.abs(c) > Math.abs(d)) continue; // rotated/vertical text
        items.push({ str: it.str, x: e, y: f, w: it.width, size: Math.hypot(c, d) || it.height });
      }
      pages.push({ width: vp.width, height: vp.height, items });
      page.cleanup();
      onProgress?.({ page: n, total });
    }

    const { title, text } = layoutPages(pages, { metaTitle });
    if (text.replace(/\s/g, '').length < 20) throw new NoTextError();
    return { title, text, pages: total };
  } finally {
    await task.destroy();
  }
}

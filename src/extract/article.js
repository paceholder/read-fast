// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Web page → plain text for the RSVP reader, using Mozilla Readability.
// Runs in a content script: browser DOM only, no Node APIs, no side effects.
//
// Output text: one paragraph per block element, paragraphs separated by a blank
// line. Decisions:
//  - headings, paragraphs, list items, blockquotes, table rows → own paragraphs
//  - skipped: <pre> code blocks, <figure>/<figcaption>, images, <svg>/<math>,
//    forms/buttons, <nav>/<aside> — none of these read well one word at a time;
//    inline <code> inside a sentence is kept
//  - short boilerplate lines ("Share", "Subscribe", "Advertisement", …) dropped
//  - fallback when Readability fails or finds almost nothing: the same walker
//    over main / article / [role=main] / body, minus nav/header/footer/aside.

import { Readability, isProbablyReaderable } from '@mozilla/readability';

const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'BLOCKQUOTE', 'BODY', 'CAPTION', 'CENTER', 'DD', 'DETAILS',
  'DIALOG', 'DIV', 'DL', 'DT', 'FIELDSET', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'HEADER', 'HGROUP', 'HR', 'LI', 'MAIN', 'OL', 'P', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY',
  'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
]);
const SKIP = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'PRE', 'FIGURE', 'FIGCAPTION', 'IMG', 'PICTURE',
  'VIDEO', 'AUDIO', 'CANVAS', 'SVG', 'MATH', 'IFRAME', 'OBJECT', 'EMBED', 'BUTTON', 'INPUT',
  'SELECT', 'TEXTAREA', 'FORM', 'NAV', 'ASIDE', 'HEAD', 'TITLE', 'META', 'LINK',
]);
const CELL = new Set(['TD', 'TH']);
// Whole-paragraph boilerplate that survives Readability on many sites
// (a paragraph made only of these phrases, e.g. "Share Tweet Email", is dropped).
const BOILER_PHRASE = '(?:share(?: this(?: article| story| post| page)?)?(?: on (?:facebook|twitter|x|linkedin|reddit|whatsapp))?|tweet|e-?mail|print|copy link|subscribe(?: now| to (?:our|the) newsletter)?|sign up(?: for (?:our|the) newsletter)?|follow us(?: on \\w+)?|advertisement|ad|sponsored(?: content)?|related(?: articles| stories| posts)?|read more|continue reading|comments?|show comments|\\d+ comments?|skip to (?:main )?content|back to top|listen to this article|facebook|twitter|linkedin|reddit|whatsapp)';
const BOILERPLATE = new RegExp(`^(?:${BOILER_PHRASE}[\\s.:!?›»→|·•,/()-]*)+$`, 'i');

// Ad containers Readability tends to keep (matched per class/id token).
const AD_TOKEN = /^(?:ads?|adv|advert|advertisement|adsbygoogle|ad[-_].+|.+[-_]ads?|sponsor(?:ed)?(?:[-_].+)?|dfp[-_].+|gpt[-_]ad.*|taboola.*|outbrain.*|promo(?:[-_].+)?)$/i;
const isAd = (el) => {
  const tokens = `${el.getAttribute('class') || ''} ${el.id || ''}`.split(/\s+/);
  return tokens.some((t) => t && AD_TOKEN.test(t))
    || /^(?:advertisement|sponsored)$/i.test(el.getAttribute('aria-label') || '');
};
// Only small leaf-ish containers: a wrapper with class "has-ads" or "page-ads"
// around the whole article must survive.
const NEVER_AD = new Set(['HTML', 'BODY', 'MAIN', 'ARTICLE']);
function removeAds(root) {
  for (const el of [...root.querySelectorAll('[class], [id], [aria-label]')]) {
    if (NEVER_AD.has(el.tagName.toUpperCase()) || !isAd(el)) continue;
    if ((el.textContent || '').length < 600) el.remove();
  }
}

const FALLBACK_STRIP = 'nav, header, footer, aside, form, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="dialog"], [hidden]';

/**
 * Convert a DOM subtree to paragraphs of plain text.
 * @param {Node} root
 * @returns {string[]}
 */
export function nodeToParagraphs(root) {
  const paras = [];
  let buf = '';
  const flush = () => {
    const t = buf.replace(/\s+/g, ' ').trim();
    if (t) paras.push(t);
    buf = '';
  };
  const walk = (node) => {
    if (node.nodeType === 3) { buf += node.nodeValue; return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    if (tag === 'BR') { buf += ' '; return; } // soft line break inside a paragraph
    const block = BLOCK.has(tag);
    if (block && !CELL.has(tag)) flush();
    for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
    if (CELL.has(tag)) buf += ' · ';
    else if (block) flush();
  };
  walk(root);
  flush();
  return paras
    .map((p) => p.replace(/(?:\s*·\s*)+$/, '').replace(/^(?:\s*·\s*)+/, '').trim())
    .filter((p) => p && !BOILERPLATE.test(p) && /[\p{L}\p{N}]/u.test(p));
}

const words = (paras) => paras.reduce((n, p) => n + p.split(/\s+/).length, 0);

function fallbackRoot(doc) {
  return doc.querySelector('main, article, [role="main"]') || doc.body || doc.documentElement;
}

/** Fallback: walk main/article/body with obvious chrome removed. */
function fallbackParagraphs(doc) {
  const root = fallbackRoot(doc);
  if (!root) return [];
  const clone = root.cloneNode(true);
  clone.querySelectorAll(FALLBACK_STRIP).forEach((el) => el.remove());
  removeAds(clone);
  return nodeToParagraphs(clone);
}

function docTitle(doc, preferH1) {
  const h1 = (fallbackRoot(doc)?.querySelector('h1') || doc.querySelector('h1'))?.textContent;
  const t = preferH1 ? h1 || doc.title : doc.title || h1;
  return (t || '').replace(/\s+/g, ' ').trim();
}

/**
 * Extract the main readable text of a document.
 * The live document is never modified (Readability runs on a clone).
 * @param {Document} doc
 * @param {{ minWords?: number }} [opts] fall back when Readability yields fewer words
 * @returns {{ title: string, text: string, method: 'readability' | 'fallback' }}
 */
export function extractArticle(doc, { minWords = 40 } = {}) {
  let paras = [];
  let title = '';
  let method = 'readability';
  // isProbablyReaderable is only a hint: Readability often still succeeds on
  // pages it rejects, so we try anyway and judge by the result.
  let readerable = true;
  try { readerable = isProbablyReaderable(doc); } catch { /* ignore */ }
  try {
    const clone = doc.cloneNode(true);
    removeAds(clone);
    const article = new Readability(clone, {
      serializer: (el) => el, // keep the DOM node; we convert it ourselves
      charThreshold: readerable ? 500 : 200,
    }).parse();
    if (article?.content) {
      paras = nodeToParagraphs(article.content);
      title = (article.title || '').trim();
    }
  } catch { /* fall through to fallback */ }

  const fb = words(paras) < minWords ? fallbackParagraphs(doc) : null;
  if (fb && words(fb) > words(paras)) {
    paras = fb;
    method = 'fallback';
    title = docTitle(doc, true);
  }
  title = title || docTitle(doc, false);
  // Readability usually strips the headline; if the body still starts with it, drop it.
  if (paras.length > 1 && title && paras[0].toLowerCase() === title.toLowerCase()) paras.shift();
  return { title, text: paras.join('\n\n'), method };
}

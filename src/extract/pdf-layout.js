// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Pure text-layout reconstruction for PDF text items (no pdf.js, no DOM).
//
// Input: pages = [{ width, height, items: [{ str, x, y, w, size }] }]
//   x, y = baseline origin in PDF user space (y grows upward), w = advance width,
//   size = font size in user-space units.
// Output: { title, text } where paragraphs are separated by a blank line.
//
// Pipeline: items → rows (same baseline) → fragments (rows split at wide gaps)
//   → drop running headers/footers and page numbers → per-page column detection
//   → blocks (column segments in reading order) → lines → paragraphs
//   → dehyphenation and cross-page/column paragraph continuation.

const WS = /^\s*$/;
const TERMINAL = /[.!?:;…"'”’)\]»]$/;
const BULLET = /^(?:[•◦▪▫●○‣∙·■□*–—-]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s/;
const HYPHEN_END = /[-‐­]$/;
// Prefixes that usually form real compounds ("well-known", "self-aware").
const KEEP_PREFIX = new Set(['self', 'well', 'ill', 'half', 'ex', 'all', 'cross', 'quasi', 'pseudo', 'non']);

const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Concatenate x-sorted items of one baseline, inserting spaces from geometry. */
function joinItems(items) {
  let text = '';
  let prev = null;
  let pendingSpace = false;
  for (const it of items) {
    if (WS.test(it.str)) { pendingSpace = true; continue; }
    if (prev) {
      const gap = it.x - (prev.x + prev.w);
      const needSpace = pendingSpace || gap > 0.15 * Math.min(prev.size, it.size);
      if (needSpace && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
    }
    text += it.str;
    prev = it;
    pendingSpace = false;
  }
  return text.replace(/\s+/g, ' ').trim();
}

function makeFragment(items, rowId) {
  const solid = items.filter((it) => !WS.test(it.str));
  const sizes = solid.map((it) => it.size);
  return {
    rowId,
    x0: Math.min(...solid.map((it) => it.x)),
    x1: Math.max(...solid.map((it) => it.x + it.w)),
    y: median(solid.map((it) => it.y)),
    size: Math.max(...sizes),
    items,
    text: joinItems(items),
  };
}

/** Group a page's items into rows by baseline, then split rows at wide gaps. */
function pageFragments(page) {
  const items = page.items
    .filter((it) => it.str && it.size > 0 && Number.isFinite(it.x) && Number.isFinite(it.y))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.y - it.y) <= 0.4 * Math.min(row.size, it.size)) {
      row.items.push(it);
      if (!WS.test(it.str)) row.size = Math.max(row.size, it.size);
    } else {
      rows.push({ y: it.y, size: it.size, items: [it] });
    }
  }
  const frags = [];
  rows.forEach((row, rowId) => {
    const sorted = row.items.sort((a, b) => a.x - b.x);
    let cur = [];
    let lastSolid = null;
    for (const it of sorted) {
      if (!WS.test(it.str)) {
        if (lastSolid && it.x - (lastSolid.x + lastSolid.w) > 1.5 * Math.max(lastSolid.size, it.size)) {
          if (cur.some((c) => !WS.test(c.str))) frags.push(makeFragment(cur, rowId));
          cur = [];
        }
        lastSolid = it;
      }
      cur.push(it);
    }
    if (cur.some((c) => !WS.test(c.str))) frags.push(makeFragment(cur, rowId));
  });
  return frags.filter((f) => f.text);
}

// ---------------------------------------------------------------- headers/footers

const normRunning = (s) => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
const PAGE_NUM = /^(?:(?:page|p\.|seite|página|страница)\s*)?(?:\d{1,4}|[ivxlcdm]{1,7})(?:\s*(?:of|\/|из|von|de)\s*\d{1,4})?$/i;
const DASHED_NUM = /^[-–—]\s*\d{1,4}\s*[-–—]$/;

/** Fragments on the outermost two rows at the top and bottom of a page. */
function edgeFragments(frags) {
  const rowIds = [...new Set(frags.map((f) => f.rowId))].sort((a, b) => a - b);
  const edge = new Set([...rowIds.slice(0, 2), ...rowIds.slice(-2)]);
  return frags.filter((f) => edge.has(f.rowId));
}

function removeRunning(pagesFrags) {
  const n = pagesFrags.length;
  const minRepeat = Math.max(2, Math.ceil(0.4 * n));
  const counts = new Map();
  const edges = pagesFrags.map(edgeFragments);
  for (const edge of edges) {
    for (const key of new Set(edge.map((f) => normRunning(f.text)))) {
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return pagesFrags.map((frags, i) => {
    const drop = new Set(edges[i].filter((f) => n > 1 && counts.get(normRunning(f.text)) >= minRepeat));
    // A page number must stand alone on its row (ignoring dropped running text),
    // so "Total 42" on the last line survives.
    for (const f of edges[i]) {
      const t = f.text.trim();
      if (!PAGE_NUM.test(t) && !DASHED_NUM.test(t)) continue;
      if (frags.every((o) => o === f || o.rowId !== f.rowId || drop.has(o))) drop.add(f);
    }
    return frags.filter((f) => !drop.has(f));
  });
}

// ---------------------------------------------------------------- columns

/** Find vertical gutters (x ranges no line crosses) shared by both sides' text. */
function findGutters(frags) {
  if (frags.length < 6) return [];
  const minX = Math.min(...frags.map((f) => f.x0));
  const maxX = Math.max(...frags.map((f) => f.x1));
  const width = maxX - minX;
  if (width <= 0) return [];
  const BIN = 2;
  const nb = Math.ceil(width / BIN);
  const cover = new Array(nb).fill(0);
  for (const f of frags) {
    const a = Math.max(0, Math.floor((f.x0 - minX) / BIN));
    const b = Math.min(nb - 1, Math.ceil((f.x1 - minX) / BIN) - 1);
    for (let i = a; i <= b; i++) cover[i]++;
  }
  const size = median(frags.map((f) => f.size));
  const maxCross = Math.floor(0.35 * frags.length);
  const lo = Math.floor(nb * 0.15);
  const hi = Math.ceil(nb * 0.85);
  const runs = [];
  for (let i = lo; i < hi; i++) {
    if (cover[i] > maxCross) continue;
    let j = i;
    while (j + 1 < hi && cover[j + 1] <= maxCross) j++;
    // Narrow the run to its least-covered stretch.
    let min = Infinity;
    for (let k = i; k <= j; k++) min = Math.min(min, cover[k]);
    let best = null;
    for (let k = i; k <= j; k++) {
      if (cover[k] !== min) continue;
      let m = k;
      while (m + 1 <= j && cover[m + 1] === min) m++;
      if (!best || m - k > best[1] - best[0]) best = [k, m];
      k = m;
    }
    runs.push({ g0: minX + best[0] * BIN, g1: minX + (best[1] + 1) * BIN, cross: min });
    i = j;
  }
  const gutters = [];
  for (const r of runs) {
    if (r.g1 - r.g0 < Math.max(4, 0.5 * size)) continue;
    const mid = (r.g0 + r.g1) / 2;
    const spans = (f) => f.x0 < r.g0 && f.x1 > r.g1;
    const left = frags.filter((f) => !spans(f) && (f.x0 + f.x1) / 2 < mid);
    const right = frags.filter((f) => !spans(f) && (f.x0 + f.x1) / 2 >= mid);
    const need = Math.max(3, 0.15 * frags.length);
    if (left.length < need || right.length < need) continue;
    const span = (fs) => [Math.min(...fs.map((f) => f.y)), Math.max(...fs.map((f) => f.y))];
    const [la, lb] = span(left);
    const [ra, rb] = span(right);
    const overlap = Math.min(lb, rb) - Math.max(la, ra);
    if (overlap < 0.4 * Math.min(lb - la, rb - ra)) continue;
    gutters.push({ g0: r.g0, g1: r.g1, mid });
  }
  return gutters.sort((a, b) => a.mid - b.mid);
}

/**
 * Order a page's fragments into blocks: full-width ("spanning") rows split the page
 * into bands, and each band is read column by column.
 */
function pageBlocks(frags) {
  const gutters = findGutters(frags);
  const colOf = (f) => {
    if (gutters.some((g) => f.x0 < g.g0 && f.x1 > g.g1)) return -1;
    const c = (f.x0 + f.x1) / 2;
    return gutters.filter((g) => c >= g.mid).length;
  };
  const byRow = new Map();
  for (const f of frags) {
    if (!byRow.has(f.rowId)) byRow.set(f.rowId, []);
    byRow.get(f.rowId).push(f);
  }
  const blocks = [];
  let band = [];
  let spanning = [];
  const flushBand = () => {
    for (const col of band) if (col && col.length) blocks.push(col);
    band = [];
  };
  const flushSpanning = () => {
    if (spanning.length) blocks.push(spanning);
    spanning = [];
  };
  for (const rowId of [...byRow.keys()].sort((a, b) => a - b)) {
    const row = byRow.get(rowId);
    const cols = row.map(colOf);
    if (gutters.length && cols.includes(-1)) {
      flushBand();
      spanning.push(...row);
    } else {
      flushSpanning();
      row.forEach((f, i) => { (band[cols[i]] ||= []).push(f); });
    }
  }
  flushSpanning();
  flushBand();
  // Each block → lines (fragments of one row merged left to right).
  return blocks.map((fs) => {
    const rows = new Map();
    for (const f of fs) {
      if (!rows.has(f.rowId)) rows.set(f.rowId, []);
      rows.get(f.rowId).push(f);
    }
    return [...rows.keys()].sort((a, b) => a - b).map((id) => {
      const parts = rows.get(id).sort((a, b) => a.x0 - b.x0);
      const items = parts.flatMap((p) => p.items).sort((a, b) => a.x - b.x);
      return {
        text: joinItems(items),
        x0: Math.min(...parts.map((p) => p.x0)),
        x1: Math.max(...parts.map((p) => p.x1)),
        y: median(parts.map((p) => p.y)),
        size: Math.max(...parts.map((p) => p.size)),
      };
    });
  });
}

// ---------------------------------------------------------------- paragraphs

const mode = (nums, step) => {
  const counts = new Map();
  let best = nums[0];
  let bestN = 0;
  for (const v of nums) {
    const k = Math.round(v / step);
    const c = (counts.get(k) || 0) + 1;
    counts.set(k, c);
    if (c > bestN || (c === bestN && v < best)) { bestN = c; best = k * step; }
  }
  return best;
};

function blockGeometry(lines) {
  const size = median(lines.map((l) => l.size)) || 10;
  const left = mode(lines.map((l) => l.x0), Math.max(1, size * 0.25));
  const right = Math.max(...lines.map((l) => l.x1));
  const full = lines.filter((l) => right - l.x1 < 0.6 * l.size).length;
  return { left, right, justified: lines.length >= 3 && full / lines.length >= 0.55 };
}

/** Vocabulary of words seen mid-line (for dehyphenation decisions). */
function vocabulary(blocks) {
  const vocab = new Set();
  const WORD = /[\p{L}\p{M}][\p{L}\p{M}'’-]*[\p{L}\p{M}]/gu;
  for (const lines of blocks) {
    for (const l of lines) {
      const words = l.text.match(WORD) || [];
      if (HYPHEN_END.test(l.text)) words.pop();
      for (const w of words) vocab.add(w.toLowerCase());
    }
  }
  return vocab;
}

/** Join `a` (ending a line) and `b` (starting the next), handling hyphenation. */
function joinLines(a, b, vocab) {
  if (!a) return b;
  if (a.endsWith('­')) return a.slice(0, -1) + b;
  if (!HYPHEN_END.test(a) || !/[\p{L}\p{M}]$/u.test(a.slice(0, -1))) {
    return /[—–]$/.test(a) && /[\p{L}]$/u.test(a.slice(0, -1)) ? a + b : `${a} ${b}`;
  }
  const head = a.slice(0, -1);
  const token = (head.match(/[\p{L}\p{M}'’-]+$/u) || [''])[0];
  const w1 = (token.match(/[\p{L}\p{M}'’]+$/u) || [''])[0];
  const w2 = (b.match(/^[\p{L}\p{M}'’]+/u) || [''])[0];
  const keep = () => `${head}-${b}`;
  const join = () => head + b;
  if (!w1 || !w2) return keep();
  if (/^\p{Lu}/u.test(w2)) return keep();               // Anglo-Saxon, non-European
  const joined = (w1 + w2).toLowerCase();
  const hyph = `${w1}-${w2}`.toLowerCase();
  if (vocab.has(joined)) return join();
  if (vocab.has(hyph)) return keep();
  if (token.includes('-')) return keep();                 // state-of-the-art
  if (KEEP_PREFIX.has(w1.toLowerCase())) return keep();   // well-known
  return join();                                          // infor-mation
}

function buildParagraphs(blocks) {
  const vocab = vocabulary(blocks);
  const ratios = [];
  for (const lines of blocks) {
    for (let i = 1; i < lines.length; i++) {
      const p = lines[i - 1];
      const c = lines[i];
      if (Math.abs(p.size - c.size) <= 0.1 * c.size && p.y > c.y) ratios.push((p.y - c.y) / c.size);
    }
  }
  const lineRatio = median(ratios) || 1.2;
  const anyIndent = blocks.some((lines) => {
    const g = blockGeometry(lines);
    return lines.some((l) => l.x0 - g.left > 0.6 * l.size && l.x0 - g.left < 6 * l.size);
  });

  const paras = [];
  let cur = null; // { text, last: line, geo }
  const push = () => { if (cur && cur.text.trim()) paras.push(cur.text); cur = null; };
  const isIndented = (l, g) => l.x0 - g.left > 0.6 * l.size && l.x0 - g.left < 6 * l.size;

  for (const lines of blocks) {
    const g = blockGeometry(lines);
    lines.forEach((line, i) => {
      let breakHere;
      if (!cur) {
        breakHere = true;
      } else if (i === 0) {
        // Continuation across a column/page boundary.
        const prev = cur.last;
        const prevFull = cur.geo.right - prev.x1 < 1.5 * prev.size;
        const sameSize = Math.abs(prev.size - line.size) <= 0.15 * line.size;
        const startsLower = /^[\p{Ll}]/u.test(line.text);
        breakHere = !sameSize || BULLET.test(line.text) || (anyIndent
          // Indented paragraphs: only an indented first line starts a new one.
          ? isIndented(line, g)
          // Block paragraphs: a finished sentence on a short last line ends one.
          : TERMINAL.test(prev.text) && !startsLower && !prevFull);
        if (HYPHEN_END.test(prev.text) && sameSize && !isIndented(line, g)) breakHere = false;
      } else {
        const prev = lines[i - 1];
        const gap = (prev.y - line.y) / line.size;
        breakHere = Math.abs(prev.size - line.size) > 0.15 * line.size
          || gap > lineRatio * 1.3
          || gap < -0.5
          || BULLET.test(line.text)
          || (isIndented(line, g) && !isIndented(prev, g))
          || (g.justified && g.right - prev.x1 > 2 * prev.size && TERMINAL.test(prev.text));
      }
      if (breakHere) {
        push();
        cur = { text: line.text, last: line, geo: g };
      } else {
        cur.text = joinLines(cur.text, line.text, vocab);
        cur.last = line;
        cur.geo = g;
      }
    });
  }
  push();
  return paras.map((p) => p.replace(/­/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// ---------------------------------------------------------------- title

const JUNK_TITLE = /^(?:untitled|about:blank|document\d*|slide \d+|microsoft (?:word|powerpoint|excel)\b.*)$|^(?:https?|file|blob|data):|\.(?:pdf|docx?|pptx?|rtf|odt|indd|tex|dvi|ps|qxd)$/i;

export function cleanMetaTitle(t) {
  const s = (t || '').replace(/\s+/g, ' ').trim();
  if (s.length < 3 || JUNK_TITLE.test(s)) return '';
  return s;
}

/** Largest-font line(s) near the top of the first page with text. */
function titleFromLayout(pagesFrags) {
  const all = pagesFrags.flat();
  if (!all.length) return '';
  const weights = [];
  for (const f of all) for (let k = 0; k < Math.min(f.text.length, 200); k++) weights.push(f.size);
  const body = median(weights);
  const first = pagesFrags.find((fs) => fs.length);
  const max = Math.max(...first.map((f) => f.size));
  if (max < 1.2 * body) return '';
  const rows = [...new Set(first.map((f) => f.rowId))].sort((a, b) => a - b);
  const parts = [];
  let started = false;
  for (const id of rows) {
    const big = first.filter((f) => f.rowId === id && f.size >= 0.9 * max);
    if (big.length) { started = true; parts.push(big.map((f) => f.text).join(' ')); } else if (started) break;
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- entry

/**
 * @param {{width:number,height:number,items:{str:string,x:number,y:number,w:number,size:number}[]}[]} pages
 * @param {{ metaTitle?: string }} [opts]
 * @returns {{ title: string, text: string, paragraphs: string[] }}
 */
export function layoutPages(pages, { metaTitle = '' } = {}) {
  const raw = pages.map(pageFragments);
  const kept = removeRunning(raw);
  const blocks = kept.flatMap(pageBlocks).filter((b) => b.length);
  const paragraphs = buildParagraphs(blocks);
  const title = cleanMetaTitle(metaTitle) || titleFromLayout(kept);
  // Like extractArticle, the title is returned separately, not repeated in the text.
  if (paragraphs.length > 1 && paragraphs[0].toLowerCase() === title.toLowerCase()) paragraphs.shift();
  return { title, text: paragraphs.join('\n\n'), paragraphs };
}

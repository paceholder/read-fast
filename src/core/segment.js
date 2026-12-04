// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Grapheme-cluster splitting, so emoji (incl. ZWJ sequences / flags) and
// combining marks stay in one piece when we pick and color the red letter.
let seg = null;
try {
  seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
} catch { /* very old engines: fall back to code points */ }

export function graphemes(str) {
  if (!seg) return Array.from(str);
  const out = [];
  for (const s of seg.segment(str)) out.push(s.segment);
  return out;
}

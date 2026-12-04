// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Optimal recognition point (Spritz table): slightly left of the word's center,
// counted on letters/digits only, ignoring leading and trailing punctuation.
//   letters: 1 → 1st, 2–5 → 2nd, 6–9 → 3rd, 10–13 → 4th, 14+ → 5th
const ALNUM = /[\p{L}\p{N}]/u;

export function orpIndex(graphemes) {
  const g = graphemes;
  if (!g.length) return 0;
  let lead = 0;
  while (lead < g.length - 1 && !ALNUM.test(g[lead])) lead++;
  let end = g.length;
  while (end > lead + 1 && !ALNUM.test(g[end - 1])) end--;
  const L = end - lead;
  const off = L <= 1 ? 0 : L <= 5 ? 1 : L <= 9 ? 2 : L <= 13 ? 3 : 4;
  return Math.min(lead + off, g.length - 1);
}

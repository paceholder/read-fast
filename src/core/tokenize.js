// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Split text into words. Paragraphs are separated by blank lines; the last
// word of each paragraph gets para: true (longer pause, wider gap on screen).
// `lang` is reserved for future word segmentation of languages without spaces.
export function tokenize(text, lang) { // eslint-disable-line no-unused-vars
  const out = [];
  for (const par of String(text ?? '').split(/\n\s*\n/)) {
    const ws = par.trim().split(/\s+/).filter(Boolean);
    ws.forEach((t, i) => out.push({ t, para: i === ws.length - 1 }));
  }
  return out;
}

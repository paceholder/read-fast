// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Settings adapter for plain web pages (the demo): localStorage key 'spotread'.
// Unknown keys (e.g. the demo's `text`) are preserved on save.

export const KEY = 'spotread';

export const DEFAULTS = Object.freeze({
  wpm: 300, rewind: true, blur: 1.2, rhythm: 0.4,
  font: 'atkinson', theme: 'dark', bubble: 'always', denylist: [],
});

const FONTS = ['atkinson', 'georgia', 'system'];
const THEMES = ['dark', 'light'];
const BUBBLE = ['always', 'alt', 'never'];

function readRaw() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

// Fill in defaults and drop invalid values.
export function normalize(raw = {}) {
  const s = { ...DEFAULTS, denylist: [...DEFAULTS.denylist] };
  const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined);
  s.wpm = num(raw.wpm, 100, 1200) ?? s.wpm;
  if (typeof raw.rewind === 'boolean') s.rewind = raw.rewind;
  s.blur = num(raw.blur, 0, 3) ?? s.blur;
  s.rhythm = num(raw.rhythm, 0, 1) ?? s.rhythm;
  if (FONTS.includes(raw.font)) s.font = raw.font;
  if (THEMES.includes(raw.theme)) s.theme = raw.theme;
  if (BUBBLE.includes(raw.bubble)) s.bubble = raw.bubble;
  if (Array.isArray(raw.denylist)) s.denylist = raw.denylist.filter(x => typeof x === 'string');
  return s;
}

export const storage = {
  async load() {
    return normalize(readRaw());
  },
  async save(partial) {
    const next = { ...readRaw(), ...partial };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* quota / disabled */ }
    return normalize(next);
  },
};

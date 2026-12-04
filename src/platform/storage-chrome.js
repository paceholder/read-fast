// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Settings adapter for the Chrome extension: chrome.storage.sync.
// Same interface as storage-web.js. Only small settings live here; page text
// never goes into sync storage (quota is ~100 KB and it is synced to Google).

export const KEY = 'settings';

export const DEFAULTS = Object.freeze({
  wpm: 300, rewind: true, blur: 1.2, rhythm: 0.4,
  font: 'atkinson', theme: 'dark',
  // The selection bubble needs the optional <all_urls> host permission, so the
  // extension starts with it off; the user opts in from the options page.
  bubble: 'never',
  denylist: [],
});

const FONTS = ['atkinson', 'georgia', 'system'];
const THEMES = ['dark', 'light'];
const BUBBLE = ['always', 'alt', 'never'];

// Fill in defaults and drop invalid / unknown values (so page text can never
// end up in sync storage through a careless save()).
export function normalize(raw = {}) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const s = { ...DEFAULTS, denylist: [] };
  const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined);
  s.wpm = num(raw.wpm, 100, 1200) ?? s.wpm;
  if (typeof raw.rewind === 'boolean') s.rewind = raw.rewind;
  s.blur = num(raw.blur, 0, 3) ?? s.blur;
  s.rhythm = num(raw.rhythm, 0, 1) ?? s.rhythm;
  if (FONTS.includes(raw.font)) s.font = raw.font;
  if (THEMES.includes(raw.theme)) s.theme = raw.theme;
  if (BUBBLE.includes(raw.bubble)) s.bubble = raw.bubble;
  if (Array.isArray(raw.denylist)) {
    s.denylist = raw.denylist.filter(x => typeof x === 'string' && x.length <= 253).slice(0, 500);
  }
  return s;
}

function area() {
  // Fall back to local if sync is unavailable (e.g. disabled by policy).
  return chrome.storage.sync || chrome.storage.local;
}

async function readRaw() {
  try { return (await area().get(KEY))[KEY] || {}; } catch { return {}; }
}

export const storage = {
  async load() {
    return normalize(await readRaw());
  },

  async save(partial) {
    const next = normalize({ ...(await readRaw()), ...(partial || {}) });
    try { await area().set({ [KEY]: next }); } catch { /* quota / offline: keep going */ }
    return next;
  },

  /** Extension-only extra: subscribe to changes from any context. Returns unsubscribe. */
  onChange(cb) {
    const listener = (changes, areaName) => {
      if (!changes[KEY] || (areaName !== 'sync' && areaName !== 'local')) return;
      cb(normalize(changes[KEY].newValue));
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  },
};

export default storage;

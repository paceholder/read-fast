// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// RSVP reader overlay. API: see docs/architecture.md.
//
// Rendering model: words of a ~CHUNK-word window around the focus are laid out in
// one horizontal strip. measure() records each red letter's x-center relative to
// the strip with getBoundingClientRect (offsetLeft is wrong under CSS filters);
// place() translates the strip so the current red letter sits at the stage center.
// When the focus nears the window edge the window is rebuilt around it, so very
// long texts open instantly.

import css from './reader.css';
import atkinsonRegular from './fonts/AtkinsonHyperlegible-Regular.woff2';
import atkinsonBold from './fonts/AtkinsonHyperlegible-Bold.woff2';
import { tokenize } from '../core/tokenize.js';
import { graphemes } from '../core/segment.js';
import { orpIndex } from '../core/orp.js';
import { prepareTiming, baseDelay, rewindTarget } from '../core/timing.js';

const HOLD_MS = 250;   // press longer than this = hold mode
const SHARP = 3;       // words on each side that stay sharp when paused
const WIN = 24;        // words on each side that get individual blur styling
const CHUNK = 500;     // words rendered at once
const EDGE = 100;      // re-center the chunk when the focus is this close to its edge
const RAMP = 4;        // words played slower after each resume
const FONT_FAMILY = 'Spotread Atkinson';

const DEFAULTS = { wpm: 300, rewind: true, blur: 1.2, rhythm: 0.4, font: 'atkinson', theme: 'dark' };

// ---------- fonts ----------
// @font-face inside a shadow root is ignored, so the font is registered on the
// document with the FontFace API. Binary sources are used (not url()) so strict
// font-src CSPs on host pages do not block it.
let fontPromise = null;
function dataUrlBytes(url) {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
function ensureFonts() {
  if (fontPromise) return fontPromise;
  fontPromise = (async () => {
    try {
      const have = [...document.fonts].some(f => f.family.replace(/"/g, '') === FONT_FAMILY);
      if (have) return;
      const faces = [
        new FontFace(FONT_FAMILY, dataUrlBytes(atkinsonRegular), { weight: '400', style: 'normal' }),
        new FontFace(FONT_FAMILY, dataUrlBytes(atkinsonBold), { weight: '700', style: 'normal' }),
      ];
      for (const f of faces) document.fonts.add(f);
      await Promise.all(faces.map(f => f.load()));
    } catch { /* fall back to the next family in the stack */ }
  })();
  return fontPromise;
}

// ---------- helpers ----------
let sheet = null;
function styleSheet() {
  if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(css); }
  return sheet;
}

function deepActiveElement() {
  let a = document.activeElement;
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  return a;
}

const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clampWpm = v => Math.max(100, Math.min(1200, Math.round(v / 25) * 25 || 300));

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids);
  return el;
}

const TEMPLATE_HINT = () => {
  const k = t => h('kbd', { text: t });
  return h('div', { class: 'hint' }, 'Hold ', k('Space'), ' / mouse to read · tap to toggle · wheel or ',
    k('←'), k('→'), ' to scroll · ', k('↑'), k('↓'), ' speed · ', k('Esc'), ' close');
};

let current = null;

export function openReader({ text, settings = {}, onSettingsChange, onClose, title } = {}) {
  current?.close();

  const s = { ...DEFAULTS, ...settings };
  s.wpm = clampWpm(s.wpm);
  const words = tokenize(text);
  const n = words.length;
  prepareTiming(words, { rhythm: s.rhythm });

  // ---------- DOM ----------
  const host = h('spotread-reader');
  host.style.cssText = 'all: initial !important; display: contents !important;';
  const root = host.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styleSheet()];

  const uid = Math.random().toString(36).slice(2, 8);
  const label = title ? `Spotread: ${title}` : 'Spotread';
  const dialog = h('dialog', { class: 'rf', role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
  const gear = h('button', { class: 'icon gear', type: 'button', title: 'Settings', 'aria-label': 'Settings',
    'aria-expanded': 'false', 'aria-controls': `rf-panel-${uid}`, text: '⚙' });
  const closeBtn = h('button', { class: 'icon close', type: 'button', title: 'Close (Esc)',
    'aria-label': 'Close reader', text: '×' });
  const top = h('div', { class: 'top' }, h('span', { class: 'title', text: title || '' }), TEMPLATE_HINT(),
    h('span', { class: 'spacer' }), gear, closeBtn);

  // Settings popover
  const wpmIn = h('input', { type: 'number', min: 100, max: 1200, step: 25, id: `rf-wpm-${uid}` });
  const rhythmIn = h('input', { type: 'range', min: 0, max: 1, step: 0.05, id: `rf-rhythm-${uid}`,
    title: 'How much word duration varies with length, rarity and punctuation' });
  const blurIn = h('input', { type: 'range', min: 0, max: 3, step: 0.1, id: `rf-blur-${uid}` });
  const rewindIn = h('input', { type: 'checkbox', id: `rf-rewind-${uid}` });
  const fontIn = h('select', { id: `rf-font-${uid}` },
    h('option', { value: 'atkinson', text: 'Atkinson Hyperlegible' }),
    h('option', { value: 'georgia', text: 'Georgia (serif)' }),
    h('option', { value: 'system', text: 'System sans' }));
  const themeBtns = ['dark', 'light'].map(t => h('button', { type: 'button', 'data-theme': t,
    text: t[0].toUpperCase() + t.slice(1) }));
  const lbl = (id, t) => h('label', { for: id, text: t });
  const panel = h('div', { class: 'panel', id: `rf-panel-${uid}`, role: 'group', 'aria-label': 'Reader settings', hidden: true },
    lbl(wpmIn.id, 'Speed'), h('span', { class: 'speed' }, wpmIn, 'wpm'),
    lbl(rhythmIn.id, 'Rhythm'), rhythmIn,
    lbl(blurIn.id, 'Blur'), blurIn,
    lbl(rewindIn.id, 'Rewind on pause'), rewindIn,
    lbl(fontIn.id, 'Font'), fontIn,
    h('span', { class: 'lbl', text: 'Theme' }), h('div', { class: 'seg', role: 'group', 'aria-label': 'Theme' }, ...themeBtns));

  const reticle = h('div', { class: 'reticle' });
  const strip = h('div', { class: 'strip', 'aria-hidden': 'true' });
  const stage = h('div', { class: 'stage', tabindex: '-1', role: 'application',
    'aria-label': 'Reading area. Hold Space to read.' }, reticle, strip);
  const stateEl = h('span', { class: 'state', text: 'paused' });
  const pos = h('input', { class: 'pos', type: 'range', min: 0, max: Math.max(0, n - 1), value: 0,
    'aria-label': 'Position in text' });
  const info = h('span', { class: 'info', 'aria-hidden': 'true' });
  const live = h('div', { class: 'sr', 'aria-live': 'polite', role: 'status' });
  dialog.append(top, panel, stage, h('div', { class: 'bar' }, stateEl, pos, info), live);
  root.append(dialog);

  // ---------- state ----------
  let idx = 0, playing = false, timer = null, rewindTimer = null, rampLeft = 0;
  let lo = 0, hi = 0;              // rendered chunk [lo, hi)
  let styled = new Set();
  let suffix = null;               // suffix[i] = ms from word i to the end at current wpm
  let closed = false;
  const prevFocus = deepActiveElement();

  function applyAppearance() {
    dialog.dataset.font = s.font;
    dialog.classList.toggle('light', s.theme === 'light');
    for (const b of themeBtns) b.setAttribute('aria-pressed', String(b.dataset.theme === s.theme));
  }
  function syncControls() {
    wpmIn.value = s.wpm; rhythmIn.value = s.rhythm; blurIn.value = s.blur;
    rewindIn.checked = !!s.rewind; fontIn.value = s.font;
    applyAppearance();
  }
  function change(partial) {
    Object.assign(s, partial);
    try { onSettingsChange?.(partial); } catch (e) { console.error(e); }
  }

  // ---------- timing ----------
  function computeSuffix() {
    suffix = new Float64Array(n + 1);
    for (let i = n - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + baseDelay(words[i], s.wpm);
  }
  function delayFor(w) {
    let d = baseDelay(w, s.wpm);
    if (rampLeft > 0) { d *= 1 + rampLeft * 0.15; rampLeft--; }  // ease in after each resume
    return d;
  }
  function updateInfo() {
    if (!n) return;
    const mins = suffix[idx] / 60000;
    const left = mins < 1 ? `${Math.round(mins * 60)} s` : `${mins.toFixed(1)} min`;
    info.textContent = `${idx + 1} / ${n} · ${s.wpm} wpm · ${left} left`;
  }
  function setWpm(v) {
    const w = clampWpm(v);
    wpmIn.value = w;
    if (w === s.wpm) return;
    change({ wpm: w });
    computeSuffix();
    updateInfo();
  }

  // ---------- rendering ----------
  function renderChunk(center) {
    for (let i = lo; i < hi; i++) { const w = words[i]; w.el = w.pv = undefined; }
    lo = Math.max(0, Math.min(center - (CHUNK >> 1), n - CHUNK));
    hi = Math.min(n, lo + CHUNK);
    const frag = document.createDocumentFragment();
    for (let i = lo; i < hi; i++) {
      const w = words[i];
      const g = graphemes(w.t), p = orpIndex(g);
      const el = document.createElement('span');
      el.className = w.para ? 'w pe' : 'w';
      el.dataset.i = i;
      const a = document.createElement('span'), b = document.createElement('span'), c = document.createElement('span');
      a.textContent = g.slice(0, p).join('');
      b.className = 'p'; b.textContent = g[p] ?? '';
      c.textContent = g.slice(p + 1).join('');
      el.append(a, b, c);
      frag.append(el);
      w.el = el; w.pv = b;
    }
    strip.replaceChildren(frag);
    styled = new Set();
    measure();
  }

  // Cache each red letter's center relative to the strip.
  function measure() {
    const base = strip.getBoundingClientRect().left;
    for (let i = lo; i < hi; i++) {
      const r = words[i].pv.getBoundingClientRect();
      words[i].x = r.left - base + r.width / 2;
    }
  }

  function place(animMs = 0) {
    const w = words[idx];
    if (!w || w.x == null) return;
    if (reducedMotion()) animMs = 0;
    const x = stage.clientWidth / 2 - w.x;
    strip.style.transition = animMs ? `transform ${animMs}ms cubic-bezier(.25,.8,.3,1)` : 'none';
    strip.style.transform = `translate(${x}px, -50%)`;
  }

  function styleWindow() {
    const step = +s.blur || 0, next = new Set();
    const a = Math.max(lo, idx - WIN), b = Math.min(hi - 1, idx + WIN);
    for (let i = a; i <= b; i++) {
      const k = Math.max(0, Math.abs(i - idx) - SHARP), st = words[i].el.style;
      st.opacity = Math.max(0.1, 1 - k * 0.13);
      st.filter = k && step ? `blur(${Math.min(k * step * 0.6, step * 3)}px)` : 'none';
      next.add(i);
    }
    for (const i of styled) {
      if (!next.has(i) && words[i].el) { words[i].el.style.opacity = ''; words[i].el.style.filter = ''; }
    }
    styled = next;
  }

  function setIndex(i, animMs = 0) {
    if (!n) return;
    i = Math.max(0, Math.min(n - 1, i));
    words[idx]?.el?.classList.remove('cur');
    idx = i;
    const nearEdge = (idx - lo < EDGE && lo > 0) || (hi - idx <= EDGE && hi < n) || idx < lo || idx >= hi;
    if (nearEdge || hi === 0) { renderChunk(idx); animMs = 0; }
    words[idx].el.classList.add('cur');
    place(animMs);
    if (!playing) styleWindow();
    pos.value = idx;
    updateInfo();
  }

  function announce(msg) { live.textContent = msg; }

  // ---------- playback ----------
  function tick() {
    timer = setTimeout(() => {
      if (!playing) return;
      if (idx >= n - 1) { pause(false); announce('End of text'); return; }
      setIndex(idx + 1);
      tick();
    }, delayFor(words[idx]));
  }

  function play() {
    if (playing || !n) return;
    clearTimeout(rewindTimer);
    if (idx >= n - 1) setIndex(0);
    playing = true;
    rampLeft = RAMP;
    strip.classList.add('playing');
    stateEl.textContent = 'reading';
    announce('Reading');
    place(0);
    tick();
  }

  function pause(rewind = true) {
    clearTimeout(timer);
    clearTimeout(rewindTimer);
    if (!playing) return;
    playing = false;
    stateEl.textContent = 'paused';
    styleWindow();
    strip.classList.remove('playing');
    let at = idx;
    if (rewind && s.rewind) {
      const target = rewindTarget(words, idx);
      if (target < idx) {
        at = target;
        if (reducedMotion()) setIndex(target);
        // Let the line fade in first, then slide back visibly.
        else rewindTimer = setTimeout(() => setIndex(target, 200 + (idx - target) * 45), 220);
      }
    }
    announce(`Paused at word ${at + 1} of ${n}`);
  }

  // ---------- hold / tap input ----------
  let pressActive = false, pressT = 0;
  function pressDown() {
    if (pressActive) return;
    if (playing) { pause(true); return; }          // tap/press while reading = pause immediately
    pressActive = true;
    pressT = performance.now();
    play();
  }
  function pressUp() {
    if (!pressActive) return;
    pressActive = false;
    if (performance.now() - pressT >= HOLD_MS) pause(true);  // hold released; a short tap keeps playing
  }

  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    stage.focus({ preventScroll: true });
    togglePanel(false);
    const wEl = e.target.closest?.('.w');
    if (!playing && wEl && +wEl.dataset.i !== idx) { setIndex(+wEl.dataset.i, 300); return; }
    stage.setPointerCapture(e.pointerId);
    pressDown();
  });
  stage.addEventListener('pointerup', pressUp);
  stage.addEventListener('pointercancel', pressUp);
  stage.addEventListener('contextmenu', e => e.preventDefault());

  let wheelAcc = 0;
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    if (playing) pause(false);
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    wheelAcc += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * scale;
    const k = Math.trunc(wheelAcc / 40);
    if (k) { wheelAcc -= k * 40; setIndex(idx + k, 160); }
  }, { passive: false });

  pos.addEventListener('input', () => { pause(false); setIndex(+pos.value, 80); });

  // ---------- settings controls ----------
  function togglePanel(show = panel.hidden) {
    panel.hidden = !show;
    gear.setAttribute('aria-expanded', String(show));
    if (show) { pause(false); wpmIn.focus(); }
  }
  gear.addEventListener('click', () => togglePanel());
  closeBtn.addEventListener('click', () => close());
  wpmIn.addEventListener('change', () => setWpm(+wpmIn.value));
  let rhythmRaf = 0;
  rhythmIn.addEventListener('input', () => {
    cancelAnimationFrame(rhythmRaf);
    rhythmRaf = requestAnimationFrame(() => {
      change({ rhythm: +rhythmIn.value });
      prepareTiming(words, { rhythm: s.rhythm });
      computeSuffix(); updateInfo();
    });
  });
  blurIn.addEventListener('input', () => { change({ blur: +blurIn.value }); if (!playing) styleWindow(); });
  rewindIn.addEventListener('change', () => change({ rewind: rewindIn.checked }));
  fontIn.addEventListener('change', () => {
    change({ font: fontIn.value });
    applyAppearance();
    remeasure();
  });
  for (const b of themeBtns) b.addEventListener('click', () => { change({ theme: b.dataset.theme }); applyAppearance(); });

  // ---------- keys (window, capture phase, only while open) ----------
  const inPanel = e => e.composedPath().includes(panel);
  function onKeyDown(e) {
    if (e.isComposing) return;
    const handled = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Escape') {
      handled();
      if (!panel.hidden) { togglePanel(false); gear.focus(); } else close();
      return;
    }
    if (!panel.hidden && inPanel(e)) return;   // let the settings controls have their keys
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case ' ': handled(); if (!e.repeat) pressDown(); break;
      case 'ArrowLeft': handled(); pause(false); setIndex(idx - (e.shiftKey ? 10 : 1), 150); break;
      case 'ArrowRight': handled(); pause(false); setIndex(idx + (e.shiftKey ? 10 : 1), 150); break;
      case 'ArrowUp': handled(); setWpm(s.wpm + 25); break;
      case 'ArrowDown': handled(); setWpm(s.wpm - 25); break;
    }
  }
  function onKeyUp(e) {
    if (e.key === ' ' && !(!panel.hidden && inPanel(e))) {
      e.preventDefault(); e.stopImmediatePropagation(); pressUp();
    }
  }
  // Keep other keys typed inside the reader from bubbling to page shortcuts.
  const stopBubble = e => e.stopPropagation();
  dialog.addEventListener('keydown', stopBubble);
  dialog.addEventListener('keyup', stopBubble);
  dialog.addEventListener('keypress', stopBubble);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });

  let resizeRaf = 0;
  function remeasure() {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { if (!closed && hi) { measure(); place(0); } });
  }
  const onResize = () => remeasure();

  // Pages (modal libraries) may set aria-hidden / inert on siblings of their own dialogs.
  const attrGuard = new MutationObserver(() => {
    if (host.hasAttribute('aria-hidden')) host.removeAttribute('aria-hidden');
    if (host.hasAttribute('inert')) host.removeAttribute('inert');
  });

  // ---------- open / close ----------
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer); clearTimeout(rewindTimer);
    cancelAnimationFrame(resizeRaf); cancelAnimationFrame(rhythmRaf);
    playing = false; pressActive = false;
    removeEventListener('keydown', onKeyDown, true);
    removeEventListener('keyup', onKeyUp, true);
    removeEventListener('resize', onResize);
    attrGuard.disconnect();
    try { dialog.close(); } catch { /* already closed */ }
    host.remove();
    for (let i = lo; i < hi; i++) { const w = words[i]; w.el = w.pv = undefined; }
    if (current?.close === close) current = null;
    try { if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
    try { onClose?.(); } catch (e) { console.error(e); }
  }

  syncControls();
  computeSuffix();
  document.documentElement.append(host);
  host.removeAttribute('aria-hidden');
  attrGuard.observe(host, { attributes: true, attributeFilter: ['aria-hidden', 'inert'] });
  dialog.showModal();
  stage.focus({ preventScroll: true });
  addEventListener('keydown', onKeyDown, true);
  addEventListener('keyup', onKeyUp, true);
  addEventListener('resize', onResize);

  if (!n) {
    info.textContent = 'No text to read';
  } else {
    // First layout with whatever font is ready now, then re-measure once fonts load.
    setIndex(0);
    const fontsReady = Promise.all([ensureFonts(), document.fonts?.ready]);
    Promise.race([fontsReady, new Promise(r => setTimeout(r, 1500))]).then(() => remeasure());
    fontsReady.then(() => remeasure());
  }
  announce(`Paused at word 1 of ${n}. Hold Space to read.`);

  const api = { close };
  current = api;
  return api;
}

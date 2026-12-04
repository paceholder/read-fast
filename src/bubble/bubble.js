// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// "Spotread" selection bubble: a comic-style speech bubble centered above the
// selection, tail pointing down at it (flips below when there is no room).
// API: see docs/architecture.md.

const CSS = `
:host { all: initial; }
.pop { --ink: #1a1a1f; --fill: #fff; --red: #d42a20;
  position: fixed; z-index: 2147483647; display: none; left: 0; top: 0;
  transform: translate(-50%, calc(-100% - 14px)); padding: 8px 13px; border: 2px solid var(--ink);
  border-radius: 10px; background: var(--fill); color: var(--ink); margin: 0;
  font: 650 15px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "Helvetica Neue", sans-serif;
  letter-spacing: -.01em; white-space: nowrap; cursor: pointer; box-shadow: 0 3px 10px rgba(0,0,0,.15);
  user-select: none; -webkit-user-select: none; text-transform: none; text-decoration: none; }
.pop.show { display: block; animation: rf-in .12s ease-out; }
.pop.below { transform: translate(-50%, 14px); }
.pop:hover { --fill: #f3f3f1; }
.pop:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
.pop .p { color: var(--red); }
.pop::before, .pop::after { content: ""; position: absolute; left: 50%; transform: translateX(-50%);
  border: solid transparent; }
.pop::before { top: 100%; border-width: 11px 9px 0; border-top-color: var(--ink); }
.pop::after  { top: calc(100% - 1px); border-width: 8px 7px 0; border-top-color: var(--fill); }
.pop.below::before { top: auto; bottom: 100%; border-width: 0 9px 11px; border-color: transparent transparent var(--ink); }
.pop.below::after  { top: auto; bottom: calc(100% - 1px); border-width: 0 7px 8px; border-color: transparent transparent var(--fill); }
@keyframes rf-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .pop.show { animation: none; } }
`;

const DEBOUNCE_MS = 50;
const wordCount = t => (t.match(/\S+/g) || []).length;

function isEditable(node) {
  const el = node?.nodeType === 1 ? node : node?.parentElement;
  if (!el) return false;
  if (el.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) return true;
  return !!el.isContentEditable;
}

export function installBubble({ onRead, minWords = 5, mode = 'always', isDenied = () => false } = {}) {
  if (mode === 'never') return () => {};

  const host = document.createElement('spotread-bubble');
  host.style.cssText = 'all: initial !important; display: contents !important;';
  const root = host.attachShadow({ mode: 'open' });
  if ('adoptedStyleSheets' in root) {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet];
  } else {
    const st = document.createElement('style'); st.textContent = CSS; root.append(st);
  }
  const pop = document.createElement('button');
  pop.type = 'button';
  pop.className = 'pop';
  pop.title = 'Read the selection';
  pop.setAttribute('aria-label', 'Read the selection with Spotread');
  const red = document.createElement('span'); red.className = 'p'; red.textContent = 'o';
  pop.append('Sp', red, 'tread');
  root.append(pop);
  document.documentElement.append(host);

  let text = '', range = null, timer = 0, altHeld = false, raf = 0;

  function currentSelection() {
    const sel = getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    if (isEditable(r.commonAncestorContainer) || isEditable(document.activeElement === document.body ? null : document.activeElement)) return null;
    if (host.contains(r.commonAncestorContainer)) return null;
    const t = sel.toString().trim();
    if (!t || wordCount(t) < minWords) return null;
    return { r, t };
  }

  function position() {
    if (!range) return hide();
    const rects = range.getClientRects();
    const r = range.getBoundingClientRect();
    if (!rects.length && !r.width && !r.height) return hide();
    // Hide while the selection is scrolled out of view.
    if (r.bottom < 0 || r.top > innerHeight) { pop.classList.remove('show'); return; }
    const below = r.top < 60;
    const x = Math.max(70, Math.min(innerWidth - 70, r.left + r.width / 2));
    const y = below ? r.bottom : r.top;
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    pop.classList.toggle('below', below);
    pop.classList.add('show');
  }

  function show() {
    if (mode === 'alt' && !altHeld) return hide();
    let denied = false;
    try { denied = isDenied(); } catch { /* treat as allowed */ }
    if (denied || document.querySelector('spotread-reader')) return hide();
    const s = currentSelection();
    if (!s) return hide();
    text = s.t; range = s.r;
    position();
  }
  function hide() { pop.classList.remove('show'); range = null; }
  function schedule() { clearTimeout(timer); timer = setTimeout(show, DEBOUNCE_MS); }

  const onMouseUp = e => {
    if (e.composedPath().includes(host)) return;
    altHeld = e.altKey;
    schedule();
  };
  const onKeyUp = e => {
    if (e.key === 'Escape') return hide();
    if (e.shiftKey || e.key === 'Shift' || e.key.startsWith('Arrow') || ((e.ctrlKey || e.metaKey) && e.key === 'a')) {
      altHeld = e.altKey;
      schedule();
    }
  };
  const onKeyDown = e => { if (e.key === 'Escape' && pop.classList.contains('show')) hide(); };
  const onSelChange = () => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) hide();
  };
  const onScroll = () => {
    if (!range) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(position);
  };

  pop.addEventListener('mousedown', e => e.preventDefault());   // keep the selection alive
  pop.addEventListener('click', e => {
    e.stopPropagation();
    const t = text;
    hide();
    if (t) onRead?.(t);
  });

  document.addEventListener('mouseup', onMouseUp, true);
  document.addEventListener('keyup', onKeyUp, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('selectionchange', onSelChange);
  addEventListener('scroll', onScroll, { capture: true, passive: true });
  addEventListener('resize', onScroll, { passive: true });

  return function uninstall() {
    clearTimeout(timer); cancelAnimationFrame(raf);
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('keyup', onKeyUp, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('selectionchange', onSelChange);
    removeEventListener('scroll', onScroll, { capture: true });
    removeEventListener('resize', onScroll);
    host.remove();
  };
}

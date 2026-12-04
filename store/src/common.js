// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Builds the RSVP strip used in the store images, with the same red-letter rule and
// context-line blur as the product. Markup: <div class="strip" data-text="..." data-cur="12"
// data-mode="play|pause" data-blur="1.2" data-focus="0.5"></div> inside a positioned .stage.
function orpIndex(chars) {
  let lead = 0;
  while (lead < chars.length - 1 && !/[\p{L}\p{N}]/u.test(chars[lead])) lead++;
  let end = chars.length;
  while (end > lead + 1 && !/[\p{L}\p{N}]/u.test(chars[end - 1])) end--;
  const L = end - lead;
  const off = L <= 1 ? 0 : L <= 5 ? 1 : L <= 9 ? 2 : L <= 13 ? 3 : 4;
  return Math.min(lead + off, chars.length - 1);
}

function redWord(t) {
  const ch = [...t], i = orpIndex(ch);
  return `${ch.slice(0, i).join('')}<span class="p">${ch[i]}</span>${ch.slice(i + 1).join('')}`;
}

function buildStrip(strip) {
  const words = strip.dataset.text.trim().split(/\s+/);
  const cur = +strip.dataset.cur || 0, mode = strip.dataset.mode || 'play';
  const step = +(strip.dataset.blur ?? 1.2), SHARP = 3;
  strip.classList.toggle('paused', mode === 'pause');
  strip.innerHTML = words.map((t, i) => {
    const pe = t.endsWith('¶');
    t = t.replace('¶', '');
    return `<span class="w${i === cur ? ' cur' : ''}${pe ? ' pe' : ''}">${redWord(t)}</span>`;
  }).join('');
  [...strip.children].forEach((el, i) => {
    if (mode === 'play') { el.style.opacity = i === cur ? 1 : 0; return; }
    const k = Math.max(0, Math.abs(i - cur) - SHARP);
    el.style.opacity = Math.max(0.1, 1 - k * 0.13);
    el.style.filter = k && step ? `blur(${Math.min(k * step * 0.6, step * 3)}px)` : 'none';
  });
  const stage = strip.parentElement, focus = +(strip.dataset.focus ?? 0.5);
  const p = strip.children[cur].querySelector('.p').getBoundingClientRect();
  const s = strip.getBoundingClientRect(), st = stage.getBoundingClientRect();
  const x = st.width * focus - (p.left + p.width / 2 - s.left);
  strip.style.transform = `translate(${x}px, -50%)`;
}

function redAll() {
  for (const el of document.querySelectorAll('[data-red]')) el.innerHTML = redWord(el.textContent);
}

document.fonts.ready.then(() => {
  redAll();
  document.querySelectorAll('.strip[data-text]').forEach(buildStrip);
  document.documentElement.dataset.ready = '1';
});

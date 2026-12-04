// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Word timing. Heuristics from eye-tracking research (Rayner 1998; Just & Carpenter
// 1980; Öquist & Goldstein 2003): time grows ~linearly with length, faster past
// ~8 letters (refixations), frequent words are cheaper, numbers are expensive, and
// clause/sentence ends need wrap-up time. See README "Word timing".

export const MIN_MS = 100;

export const COMMON = new Set(`a an the and or but nor so yet if of to in on at by for from with as is are was were be been
being am do does did has have had it its this that these those there here he she they we you i me him her them us my
your his our their not no yes all any some can could will would shall should may might must than then too very just
also only up out over into about after before when where what which who whom how why while one two more most such
own same each both few other off down again once like now well get got go said say`.split(/\s+/));

export function isSentenceEnd(w) {
  return !!w.para || /[.!?…]["'”’)\]]*$/.test(w.t);
}

export function weight(w) {
  const core = w.t.replace(/[^\p{L}\p{N}]/gu, '');
  const len = core.length;
  let k = 0.7 + 0.05 * Math.min(len, 8) + 0.09 * Math.max(0, len - 8);
  k = Math.min(k, 2);
  if (COMMON.has(core.toLowerCase())) k *= 0.8;
  if (/\d/.test(core)) k *= 1.4;
  if (w.para) k *= 2.8;
  else if (isSentenceEnd(w)) k *= 2.0;
  else if (/[,;:—–]["'”’)\]]*$/.test(w.t)) k *= 1.5;
  return k;
}

// Normalize weights to mean 1 so the chosen wpm is the real average speed, pauses
// included. Rhythm then pulls every weight toward 1: 0 = metronome, 1 = full
// research-based contrast (~3.5x swing between words, which reads as jerky).
export function prepareTiming(words, { rhythm = 0.4 } = {}) {
  if (!words.length) return words;
  let sum = 0;
  for (const w of words) sum += (w.k = weight(w));
  const mean = sum / words.length || 1;
  const r = Math.max(0, Math.min(1, +rhythm || 0));
  for (const w of words) w.k = 1 + r * (w.k / mean - 1);
  return words;
}

export function baseDelay(w, wpm) {
  return Math.max(MIN_MS, w.k * 60000 / wpm);
}

// Where to land after a pause: start of the current sentence if it began within
// the last ~14 words (skipping the 3 just shown), else 5 words back.
export function rewindTarget(words, i) {
  for (let j = i - 3; j >= Math.max(0, i - 14); j--) if (isSentenceEnd(words[j])) return j + 1;
  return Math.max(0, i - 5);
}

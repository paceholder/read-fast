// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../../src/core/tokenize.js';
import { graphemes } from '../../src/core/segment.js';
import { orpIndex } from '../../src/core/orp.js';
import {
  prepareTiming, baseDelay, isSentenceEnd, rewindTarget, weight, MIN_MS, COMMON,
} from '../../src/core/timing.js';

const SAMPLE = `Most of us read the way we were taught as children: the eyes jump along a line of text,
stop for a moment, jump again. Numbers like 1,250,000 cost more; "antidisestablishmentarianism" too!

Second paragraph — short. And a third sentence?`;

const mean = ws => ws.reduce((a, w) => a + w.k, 0) / ws.length;

test('ORP table (README spec): letters 1→1st, 2–5→2nd, 6–9→3rd, 10–13→4th, 14+→5th', () => {
  const cases = [[1, 0], [2, 1], [5, 1], [6, 2], [9, 2], [10, 3], [13, 3], [14, 4], [30, 4]];
  for (const [len, want] of cases) assert.equal(orpIndex(graphemes('x'.repeat(len))), want, `len ${len}`);
});

test('ORP ignores leading and trailing punctuation', () => {
  assert.equal(orpIndex(graphemes('"hello,"')), 2);      // h e l l o → 2nd letter = index 1 + 1 lead
  assert.equal(orpIndex(graphemes('(a)')), 1);
  assert.equal(orpIndex(graphemes('—')), 0);
  assert.equal(orpIndex(graphemes('...')), 2);   // all punctuation: last char
  assert.equal(orpIndex([]), 0);
});

test('graphemes keeps emoji, ZWJ sequences, flags and combining marks whole', () => {
  assert.deepEqual(graphemes('👍🏽ok'), ['👍🏽', 'o', 'k']);
  assert.deepEqual(graphemes('👨‍👩‍👧'), ['👨‍👩‍👧']);
  assert.deepEqual(graphemes('🇩🇪'), ['🇩🇪']);
  const decomposed = 'café';                       // e + combining acute
  assert.deepEqual(graphemes(decomposed), ['c', 'a', 'f', 'é']);
  assert.equal(orpIndex(graphemes('ре́ка')), 1);      // 4 letters → 2nd, accent stays with it
  assert.equal(graphemes('ре́ка')[1], 'е́');
});

test('tokenize splits words and marks paragraph ends', () => {
  const ws = tokenize('one two\nthree\n\n  four  five \n \n six');
  assert.deepEqual(ws.map(w => w.t), ['one', 'two', 'three', 'four', 'five', 'six']);
  assert.deepEqual(ws.map(w => w.para), [false, false, true, false, true, true]);
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize('   \n\n  '), []);
});

test('isSentenceEnd: terminal punctuation (incl. closing quotes/brackets) or paragraph end', () => {
  for (const t of ['end.', 'what?', 'wow!', 'so…', 'said."', 'it.)', 'end.”']) assert.ok(isSentenceEnd({ t }), t);
  for (const t of ['word', 'comma,', 'e.g', 'semi;']) assert.ok(!isSentenceEnd({ t }), t);
  assert.ok(isSentenceEnd({ t: 'word', para: true }));
});

test('weight follows the README timing formula', () => {
  assert.equal(COMMON.has('the'), true);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  close(weight({ t: 'cat' }), 0.7 + 0.05 * 3);
  close(weight({ t: 'the' }), (0.7 + 0.05 * 3) * 0.8);
  close(weight({ t: 'elephants' }), 0.7 + 0.4 + 0.09);
  close(weight({ t: 'x'.repeat(40) }), 2);                         // capped
  close(weight({ t: '2024' }), (0.7 + 0.2) * 1.4);
  close(weight({ t: 'cat,' }), 0.85 * 1.5);
  close(weight({ t: 'cat.' }), 0.85 * 2);
  close(weight({ t: 'cat', para: true }), 0.85 * 2.8);
});

test('prepareTiming: mean weight is 1 for any rhythm', () => {
  for (const rhythm of [0, 0.25, 0.4, 0.7, 1]) {
    const ws = prepareTiming(tokenize(SAMPLE), { rhythm });
    assert.ok(Math.abs(mean(ws) - 1) < 1e-9, `rhythm ${rhythm}: mean ${mean(ws)}`);
  }
});

test('prepareTiming: rhythm 0 makes every word equal; higher rhythm spreads more', () => {
  const flat = prepareTiming(tokenize(SAMPLE), { rhythm: 0 });
  assert.ok(flat.every(w => w.k === 1));
  const spread = r => { const ws = prepareTiming(tokenize(SAMPLE), { rhythm: r }); const ks = ws.map(w => w.k); return Math.max(...ks) - Math.min(...ks); };
  assert.ok(spread(0.4) > 0 && spread(1) > spread(0.4));
  assert.deepEqual(prepareTiming([], { rhythm: 1 }), []);
});

test('baseDelay: k * 60000 / wpm, never below MIN_MS', () => {
  assert.equal(MIN_MS, 100);
  assert.equal(baseDelay({ k: 1 }, 300), 200);
  assert.equal(baseDelay({ k: 2 }, 300), 400);
  assert.equal(baseDelay({ k: 0.3 }, 1200), MIN_MS);
  // With rhythm 0 the chosen wpm is exact.
  const ws = prepareTiming(tokenize(SAMPLE), { rhythm: 0 });
  const total = ws.reduce((a, w) => a + baseDelay(w, 300), 0);
  assert.equal(total, ws.length * 200);
});

test('rewindTarget: sentence start within 3..14 words back, else 5 back', () => {
  const ws = tokenize('One two three. Four five six seven eight nine ten');
  // idx of "eight" = 7; "three." at 2 → start 3
  assert.equal(rewindTarget(ws, 7), 3);
  // sentence end too close (within 3 words): "three." at 2 when i=4 → j from 1 → none → max(0, -1)
  assert.equal(rewindTarget(ws, 4), 0);
  const long = tokenize(Array.from({ length: 40 }, (_, i) => `w${i}`).join(' '));
  assert.equal(rewindTarget(long, 30), 25);
  assert.equal(rewindTarget(long, 2), 0);
});

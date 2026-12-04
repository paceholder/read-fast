// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Demo page: an input textarea, a "page" that mirrors it, and the selection bubble.
import { openReader } from '../src/reader/Reader.js';
import { installBubble } from '../src/bubble/bubble.js';
import { storage, KEY } from '../src/platform/storage-web.js';

const DEFAULT_TEXT = `Most of us read the way we were taught as children: the eyes jump along a line of text, stop for a moment, jump again, and sometimes slide back to check a word we already passed. Each stop is called a fixation, and each jump is called a saccade. During a saccade we see almost nothing, so a surprising part of reading time is spent simply moving the eyes around.

Rapid serial visual presentation, or RSVP, takes a different approach. Instead of moving your eyes to the words, the words come to your eyes. They appear one after another at exactly the same place on the screen. One letter of each word, close to its optical center, is highlighted in red. Your gaze rests on that letter, and the word is recognized without any movement at all.

Does it really work? Partly. Many people can follow text at four or five hundred words per minute this way, which is noticeably faster than their normal pace. But comprehension is not free. When you read normally, you often glance back to resolve an ambiguous phrase; with RSVP the text keeps moving, and a missed word is simply gone.

That is why this reader lets you pause at any moment. Hold the mouse button or the space bar to read, and let go when your attention drifts. When you pause, the whole line appears around the current word, and the reader gently rewinds to the start of the sentence, so you can recover the context before continuing.

Try different speeds. Start around three hundred words per minute, then increase the pace step by step. Notice how long sentences, numbers like 1,250,000, and unusual words such as "antidisestablishmentarianism" feel compared to short, simple ones. Punctuation adds small pauses, and the end of a paragraph adds a longer one.

Finally, ask yourself honestly: did you understand what you just read, or did you only see it?`;

const $ = id => document.getElementById(id);
const input = $('input'), wpmIn = $('wpm'), rewindIn = $('rewind'), blurIn = $('blur'), rhythmIn = $('rhythm');
const page = $('page');

let settings = await storage.load();

// The demo also keeps the input text under the same key.
let savedText;
try { savedText = JSON.parse(localStorage.getItem(KEY) || '{}').text; } catch { /* ignore */ }
input.value = savedText ?? DEFAULT_TEXT;

function syncControls() {
  wpmIn.value = settings.wpm;
  rewindIn.checked = settings.rewind;
  blurIn.value = settings.blur;
  rhythmIn.value = settings.rhythm;
}
syncControls();

async function update(partial) {
  settings = await storage.save(partial);
  syncControls();
}

wpmIn.addEventListener('change', () => update({ wpm: Math.max(100, Math.min(1200, Math.round(+wpmIn.value / 25) * 25 || 300)) }));
rewindIn.addEventListener('change', () => update({ rewind: rewindIn.checked }));
blurIn.addEventListener('change', () => update({ blur: +blurIn.value }));
rhythmIn.addEventListener('change', () => update({ rhythm: +rhythmIn.value }));
input.addEventListener('input', () => { storage.save({ text: input.value }); renderPage(); });

// Mirror the input into the static page, one <p> per paragraph.
function renderPage() {
  page.replaceChildren(...input.value.split(/\n\s*\n/).map(t => t.trim()).filter(Boolean).map(t => {
    const p = document.createElement('p');
    p.textContent = t;
    return p;
  }));
}
renderPage();

function read(text) {
  openReader({
    text,
    settings,
    onSettingsChange: partial => update(partial),
  });
}

$('readBtn').addEventListener('click', () => {
  const s = input.selectionStart, e = input.selectionEnd;
  read(e > s ? input.value.slice(s, e) : input.value);
});

// The demo shows the bubble for any selection (the extension defaults to minWords 5).
installBubble({ onRead: read, minWords: 1 });

// For tests and debugging.
window.spotread = { read };

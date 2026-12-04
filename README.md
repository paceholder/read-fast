# Spotread

An RSVP (Rapid Serial Visual Presentation) speed reader for the web and PDFs.

Words appear one at a time in the same spot on screen. One letter of each
word is red, and your eyes rest on it. Because your eyes do not travel along
the line, reading can be faster — and when your attention drifts, you just let
go.

![Paused reader with the context line](store/images/shot-2-pause.png)

## Features

- **Hold to read.** Text plays only while you hold Space or the mouse button.
  Release, and it stops. A short tap toggles continuous play.
- **Context on pause.** When you pause, the surrounding line fades in, blurred
  with distance, and the reader slides back to the start of the sentence.
- **Natural timing.** Longer and rarer words stay a little longer; commas,
  sentence ends and paragraph ends add short pauses. The **Rhythm** setting
  controls how much the pace varies, from metronome-steady to fully adaptive.
- **Anywhere.** Read a selection, a whole article (clutter removed) or a PDF.
- **Comfortable type.** Atkinson Hyperlegible by default, Georgia or the system
  font as options, dark and light themes.
- **Private.** No account, no analytics, no remote code. Settings sync through
  your browser profile. See the [privacy policy](store/privacy-policy.md).

## Install

**Chrome / Edge:** Chrome Web Store link coming soon. Until then, build it and
load it unpacked:

```sh
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
and choose `dist/ext`.

## Usage

Select text and press **Alt+Shift+R**, click the toolbar icon, or right-click →
**Read selection with Spotread**. With nothing selected, the whole article is
read. Optionally, turn on the **Spotread** bubble in the options to get a
button next to every selection.

| Input | Action |
|---|---|
| Hold mouse button or Space | Read while held; pause on release |
| Short tap (under 250 ms) | Toggle play / pause |
| Mouse wheel, ← → | Step through the text while paused (Shift + arrow: 10 words) |
| Click a word | Jump to it |
| ↑ ↓ | Speed ± 25 wpm |
| Bottom slider | Jump anywhere in the text |
| ⚙ | Speed, rhythm, blur, rewind, font, theme |
| Esc | Close |

## How it works

### Focus letter

The red letter is pinned to the screen center; the word is positioned around
it. Its position follows the common optimal-recognition-point rule, counted on
letters only (punctuation ignored):

| Letters | Red letter |
|---|---|
| 1 | 1st |
| 2–5 | 2nd |
| 6–9 | 3rd |
| 10–13 | 4th |
| 14+ | 5th |

### Timing

Each word gets a weight:

- Length: `0.7 + 0.05 × min(len, 8) + 0.09 × max(0, len − 8)`, capped at 2.
  Past about 8 letters the eye often needs a second look.
- Common words ("the", "of", "and", … about 150 words): × 0.8.
- Words with digits: × 1.4.
- Comma, semicolon, colon, dash: × 1.5. Sentence end: × 2. Paragraph end: × 2.8.

Weights are rescaled to an average of 1, so the chosen wpm is the true average
speed, pauses included. Rhythm then pulls every weight toward 1
(`k = 1 + rhythm × (k − 1)`). The minimum display time is 100 ms, and the first
4 words after each resume play slightly slower.

### Background

These rules follow eye-tracking and RSVP research. Figures are approximate; see
the papers for details.

- **Frequency** has the strongest effect: rare words take longer, roughly with
  the logarithm of their rarity (Rayner 1998; E-Z Reader, Reichle et al. 1998).
- **Predictability:** easily guessed words are read faster or skipped (Ehrlich
  & Rayner 1981; Smith & Levy 2013).
- **Length:** looking time grows by roughly 20–30 ms per letter (Just &
  Carpenter 1980). Short words are often skipped in normal reading; long ones
  almost never (Brysbaert & Vitu 1998).
- **Clause and sentence ends** get extra "wrap-up" time (Just & Carpenter 1980;
  Rayner et al. 2000).
- **In RSVP**, adaptive timing by length and frequency improved comprehension
  (Öquist & Goldstein 2003), and pauses at punctuation helped (Castelhano &
  Muter 2001).

### Limits

RSVP is not magic, and Spotread does not pretend otherwise:

- Comprehension drops noticeably above roughly 400–500 wpm (Rayner et al.
  2016). Most reading time is spent understanding, not moving the eyes.
- Normal reading includes going back over text; RSVP removes that, which hurts
  difficult material (Schotter, Tran & Rayner 2014). Hold-to-read, rewind and
  the context line exist to soften this.
- People blink less during RSVP, which can strain the eyes (Benedetto et al.
  2015). It suits articles and email better than textbooks or code.

## Development

Requires Node 20+ and Google Chrome (for browser tests).

```sh
npm run build        # dist/demo and dist/ext
npm run watch        # rebuild on change
npm test             # unit tests
npm run test:e2e     # browser tests against installed Chrome (set CHROME_PATH to override)
npm run package      # build and zip dist/ext into spotread.zip
```

Try the demo page without installing the extension:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/demo
```

See [docs/architecture.md](docs/architecture.md) for the code layout and
module APIs. Store listing material lives in [store/](store/).

## Roadmap

- Firefox build; Google Docs support; Chinese and Japanese text.
- Focus point left of center (about 40%) so long words fit better.
- Split very long words into two steps.
- A real word-frequency list instead of the common-word set.
- Break reminders to reduce eye strain.
- Show the whole current sentence in the context line.
- Touch support.

## License

[MIT](LICENSE). Atkinson Hyperlegible is licensed under the
[SIL Open Font License](src/reader/fonts/OFL.txt).

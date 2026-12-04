# Architecture

Spotread is plain ES modules with no runtime framework. The same modules power
the demo page and the Chrome extension; esbuild bundles them
(`npm run build` → `dist/demo/`, `dist/ext/`).

## Layout

```
src/core/        tokenize.js, orp.js, timing.js, segment.js   pure logic, no DOM
src/reader/      Reader.js, reader.css, fonts/                 the RSVP overlay
src/bubble/      bubble.js                                     "Spotread" selection bubble
src/platform/    storage-web.js, storage-chrome.js             settings adapters
src/extract/     article.js, pdf.js, pdf-layout.js             text extraction
demo/            index.html, main.js                           standalone demo page
ext/             manifest.json, background.js, inject.js, bubble-cs.js,
                 reader.html/js, options.html/js, icons/, _locales/
store/           Web Store listing, privacy policy, promo image sources
scripts/build.mjs
test/unit/       node --test (core, extraction)
test/e2e/        playwright-core against installed Chrome
```

## Module APIs

Keep this section in sync when a signature changes.

```js
// src/core/tokenize.js
export function tokenize(text, lang?)      // -> Word[]  { t: string, para: boolean }
// src/core/segment.js
export function graphemes(str)              // Intl.Segmenter grapheme split
// src/core/orp.js
export function orpIndex(graphemes)         // -> index of the red grapheme
// src/core/timing.js
export function prepareTiming(words, { rhythm })   // sets w.k (mean 1), returns words
export function baseDelay(w, wpm)                  // ms, >= MIN_MS
export function isSentenceEnd(w)
export function rewindTarget(words, i)
export function weight(w); export const MIN_MS, COMMON;

// src/platform/storage-web.js, storage-chrome.js
export const storage = {
  async load(),          // -> Settings, defaults filled in
  async save(partial),   // merge, validate, persist; returns Settings
}
// Settings = { wpm: 300, rewind: true, blur: 1.2, rhythm: 0.4,
//              font: 'atkinson' | 'georgia' | 'system', theme: 'dark' | 'light',
//              bubble: 'always' | 'alt' | 'never', denylist: string[] }
// storage-chrome.js uses chrome.storage.sync and never stores page text.

// src/reader/Reader.js
export function openReader({ text, settings, onSettingsChange, onClose, title? })
//   -> { close() }
//   Mounts <spotread-reader> on document.documentElement with a shadow root and
//   renders inside a <dialog> opened with showModal() (top layer). CSS is applied via
//   adoptedStyleSheets; keys are captured on window only while open; focus is
//   restored on close. A second call closes the first. Safe in arbitrary pages.

// src/bubble/bubble.js
export function installBubble({ onRead, minWords = 5, mode = 'always',
                                isDenied = () => false })   // -> uninstall()
//   <spotread-bubble> in its own shadow root. Shows after mouseup/keyup, hides on
//   collapse, scroll-out or Esc; ignores input, textarea and contenteditable.

// src/extract/article.js
export function extractArticle(doc, { minWords = 40 }?)
//   -> { title, text, method: 'readability' | 'fallback' }
//   Readability on a clone (the live document is untouched); DOM APIs only.

// src/extract/pdf.js
export async function extractPdf(source, { onProgress, workerSrc, pdfjs, password, signal }?)
//   -> { title, text, pages }
//   Errors: PdfExtractError subclasses with .code —
//   NoTextError 'no-text', PasswordError 'password', InvalidPdfError 'invalid'.
//   Layout heuristics (lines, columns, paragraphs, hyphenation, headers/footers)
//   live in pdf-layout.js as pure functions.
```

pdf.js is large (~450 KB plus a 1.3 MB worker). Import it only from
`ext/reader.js`, never from content scripts.

## Extension (Chrome MV3)

- **Permissions at install:** `activeTab`, `scripting`, `contextMenus`,
  `storage`. No host permissions, so no install warning.
- **Entry points:** context menu (selection), toolbar button and `Alt+Shift+R`
  (selection, otherwise the article). Each injects `inject.js`, which bundles
  the reader, into the active tab with `chrome.scripting.executeScript`.
- **Selection bubble:** off by default. Enabling it in options requests the
  optional `<all_urls>` permission and registers `bubble-cs.js` with
  `chrome.scripting.registerContentScripts`. Clicking the bubble asks the
  background to inject the reader into the top frame.
- **Reader page:** `reader.html` is used where injection is not possible
  (Chrome's PDF viewer, `chrome://` pages, the Web Store). Text arrives through
  `chrome.storage.session`; PDFs by URL, file picker or drag and drop.
- **Privacy:** settings live in `chrome.storage.sync`. No network requests other
  than fetching a PDF the user opened, no analytics, no remote code.

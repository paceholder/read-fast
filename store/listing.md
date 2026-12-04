# Spotread – Chrome Web Store listing copy

Copy-paste source for the Chrome Web Store developer dashboard (and Edge Add-ons).
Character limits are checked; counts are in brackets.

---

## Name  [43 / 75]

```
Spotread – RSVP Speed Reader for Web & PDF
```

The store title comes from the manifest `name` (`extName` in
`ext/_locales/en/messages.json`), which is set to this string. `short_name` is `Spotread`
(used where space is tight). "Web" and "PDF" are there because people search for them.

## Summary (short description)  [129 / 132]

```
Speed reading with RSVP: one word at a time, hold to read, rewind on pause. For web pages and PDF. Free, no account, no tracking.
```

This is the manifest `description` (`extDescription` in `ext/_locales/en/messages.json`); the
store shows it as the summary. The current `extDescription` does not mention RSVP; replace it
with the line above.

## Category

**Productivity → Tools** (Chrome Web Store category "Tools"). Alternative: "Education".
Tools fits best: it is used on everyday reading (articles, email, docs), not for learning content.

## Language

English (primary). Add other languages later via `_locales/` if the UI is translated.

---

## Full description

Plain text, no Markdown (the store does not render it). Line breaks and the "•" bullets survive.
[about 3,300 characters; the limit is 16,000]

```
Spotread helps you get through articles, email and PDFs faster, at a pace that stays comfortable.

It uses RSVP (rapid serial visual presentation): words appear one at a time in the same spot, with one letter of each word marked in red. Your eyes rest on that letter instead of moving along the line, so you can read at a steady pace with less effort.

HOW IT WORKS
1. Select text on any page, or just click the toolbar button to read the whole article.
2. Hold Space (or the mouse button) to read. Let go to pause.
3. When you pause, the whole line fades back in around the current word and rewinds to the start of the sentence, so you can pick up the thread before you go on.

WHAT MAKES IT DIFFERENT
• Hold to read: words only move while you hold the key. If your attention drifts, let go and nothing is lost. A short tap toggles play for long sessions.
• Context on pause: the surrounding line appears, sharp near the current word and softly blurred further away, with the current word underlined.
• Rewind to the sentence start: softens the main weakness of RSVP, which is that you cannot glance back.
• Natural word timing: longer and rarer words stay on screen a little longer, common short words a little less, and punctuation adds small pauses, based on reading research. A Rhythm slider lets you choose between a steady and a more varied pace. The speed you set is your real average speed, pauses included.
• PDF support: read PDFs opened in Chrome, or drop a PDF file into the reader. Page numbers, repeated headers and line-break hyphens are removed.
• Gentle start: the first few words after each pause play a little slower.

FEATURES
• Read a selection, the main article of a page, or pasted text
• Right-click menu, toolbar button and keyboard shortcut (Alt+Shift+R)
• Optional "Spotread" bubble above selected text (off until you enable it)
• Speed from 100 to 1200 words per minute
• Progress bar with time left; click any word or drag the bar to jump
• Dark and light themes, a choice of fonts, adjustable blur
• Settings sync across your Chrome browsers

KEYBOARD
• Hold Space or mouse: read while held
• Tap Space or click: play / pause
• Left / Right arrows or mouse wheel: move through the line while paused (Shift: 10 words)
• Up / Down arrows: speed +/- 25 wpm
• Esc: close the reader
• Alt+Shift+R: open the reader on the current page (change it at chrome://extensions/shortcuts)

PRIVACY
• No account, no sign-up, no ads, no analytics.
• Spotread does not collect, store or send any of your data. Text is processed on your device and never leaves your browser.
• No access to websites at install. The extension only reads a page when you ask it to (toolbar button, right-click menu or shortcut). The selection bubble is optional and asks for permission when you turn it on.
• Free and open source: https://github.com/paceholder/spotread

AN HONEST NOTE
Reading research is clear that understanding, not eye movement, takes most of the time when we read. Comprehension usually starts to drop above about 400–500 words per minute, and RSVP can tire the eyes because people blink less. Spotread works best for articles, email and everyday reading at a pace a bit above your normal one. For dense textbooks, code or anything you need to study closely, read the normal way. Take breaks.

Questions, bugs and ideas: https://github.com/paceholder/spotread/issues
```


---

## Single purpose statement

```
Spotread shows text from the current web page or a PDF one word at a time (rapid serial visual presentation) in a reading overlay, so the user can speed-read text they choose.
```

## Permission justifications

Paste each into the matching field under **Privacy practices → Permission justification**.

**activeTab**
```
When the user clicks the toolbar button, uses the right-click menu item or presses the keyboard shortcut, Spotread needs temporary access to that one tab to read the selected text (or the main article) and open the reading overlay. Access ends when the tab is navigated or closed. No other tabs are accessed.
```

**scripting**
```
Used with activeTab to inject the reader script into the current tab after the user invokes Spotread, so it can get the selected text or main article and display the reading overlay on the page. If the user enables the optional selection bubble, it is also used to register the bubble content script. No remote code is executed; all scripts are part of the extension package.
```

**contextMenus**
```
Adds a single "Read selection with Spotread" item to the right-click menu when text is selected, so the user can open the reader on the selection.
```

**storage**
```
Saves the user's reading settings (speed, rhythm, rewind, blur, font, theme, bubble mode and the list of sites where the bubble is off) with chrome.storage.sync so they persist and follow the user's Chrome profile. chrome.storage.session briefly holds the text being read when it is opened in the extension's own reader page (for PDFs and pages where the overlay cannot be shown). No data is sent anywhere.
```

**Optional host permission: <all_urls>**
```
Optional and not granted at install. It is requested in two cases, each only after a user click: (1) if the user turns on the "Spotread" selection bubble in the options page; (2) for a single site, if the user opens a PDF from that site in Spotread's reader and Chrome blocks reading the file (the reader shows an "Allow access to <site>" button). With it, a small content script shows a "Spotread" button above text the user selects on web pages, so they can start reading without opening a menu. The script does not read page content until the user clicks the button, sends nothing anywhere, and can be turned off per site or entirely (which removes the permission).
```

**Remote code**: select **"No, I am not using remote code."** (All JavaScript, including pdf.js and
Readability, is bundled in the package.)


## Data usage (Privacy practices tab)

**What user data do you plan to collect from users now or in the future?** Leave **all boxes
unchecked**:

| Data type | Collected? |
|---|---|
| Personally identifiable information | No |
| Health information | No |
| Financial and payment information | No |
| Authentication information | No |
| Personal communications | No |
| Location | No |
| Web history | No |
| User activity | No |
| Website content | No |

Note on "Website content": the extension reads page text only locally, in the user's browser, to
display it, and never transmits or stores it. Under the Chrome Web Store definition, data that is
handled only on the device and not sent off it is not "collected", so this box stays unchecked.

**Certifications** – check all three:

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL**: the GitHub Pages URL of `privacy-policy.html`, e.g.
`https://paceholder.github.io/spotread/store/privacy-policy.html` (after enabling GitHub Pages on `main`, root folder).

---

## Keywords to use naturally

Use these in the summary and description where they read naturally. Do not add a keyword list
or repeat terms; the store treats that as spam ("keyword stuffing") and may reject the item.

- speed reading, speed reader, read faster
- RSVP, rapid serial visual presentation
- one word at a time, focus letter
- PDF reader, read PDF
- articles, email, web pages
- reading speed, words per minute (wpm)
- focus, distraction-free
- privacy, no tracking, free, open source

Already covered in the copy above: speed reading, RSVP, rapid serial visual presentation, one
word at a time, PDF, articles, email, words per minute, no tracking, free, open source.

---

## Launch blurb (Show HN / Reddit)

**Title:** Show HN: Spotread – an open-source RSVP speed reader that only plays while you hold Space

```
I built a small Chrome extension that shows text one word at a time with a red focus letter (RSVP). The twist: it only plays while you hold Space or the mouse, and when you let go the whole line fades back in and rewinds to the start of the sentence, which fixes the "can't look back" problem RSVP usually has.
Word timing follows reading research (longer and rarer words stay longer, punctuation adds pauses), it handles PDFs, and it needs no account and no site access at install.
It's free and open source, and it won't make you read 1000 wpm with full comprehension – research says that doesn't work – but for articles and email it's a calm way to go a bit faster. Feedback very welcome.
```

For Reddit (r/chrome_extensions, r/productivity, r/speedreading): same text, without "Show HN",
and add the store link plus one screenshot or a short GIF. Check each subreddit's
self-promotion rules first.

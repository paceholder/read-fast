# Spotread – Privacy Policy

_Last updated: December 4, 2026_

Spotread is a browser extension that shows text one word at a time so you can read it faster
(rapid serial visual presentation). This policy explains what the extension does with your data.

## Summary

Spotread does not collect, store, sell or share any personal data. It has no account, no
analytics, no ads and no servers. Everything happens on your device.

## What the extension reads

When you start Spotread (toolbar button, right-click menu, keyboard shortcut, or the optional
selection bubble), it reads the text you selected, or the main article of the current page, or the
PDF you opened or dropped into the reader. This text is used only to show it in the reader on your
screen. It is not saved after you close the reader and is never sent anywhere.

The extension makes no network requests to us or to any third party. When you read a PDF that is
open in your browser, the extension may load that same file from the address you already opened,
in order to extract its text; nothing is sent to any other address.

## What is stored

Spotread saves your reading settings, such as speed, rhythm, rewind, blur, font, theme, selection
bubble mode and the list of sites where you turned the bubble off. They are stored with Chrome's
`chrome.storage.sync`. If you are signed in to Chrome with sync turned on, Chrome syncs these
settings between your browsers through your Google account, as it does for other extension
settings. This is handled by Chrome under Google's privacy policy; the developer of Spotread has
no access to it.

While a text is open in the extension's own reader page (used for PDFs and for pages where the
overlay cannot be shown), the text is kept briefly in `chrome.storage.session`, which lives in
memory and is cleared when the browser closes.

You can delete all stored settings at any time by removing the extension.

## Permissions

- **activeTab** and **scripting**: let the extension read the current tab and show the reader
  only when you start it there. No other tabs are accessed.
- **contextMenus**: adds a "Read selection with Spotread" item to the right-click menu.
- **storage**: saves your settings as described above.
- **Access to websites (optional, off by default)**: requested only if you turn on the "Read
  Fast" selection bubble in the options. It lets the extension show the bubble above text you
  select on web pages. The bubble does not read the page until you click it. You can turn it off
  for a single site or entirely, and you can remove the permission at any time in the extension
  options or at `chrome://extensions`.

## Data sharing

None. No data is sold, transferred or shared with anyone, and no data is used for advertising,
credit decisions or any purpose other than showing you the text you chose to read.

## Children

Spotread does not collect any data from anyone, including children.

## Changes

If this policy changes, the new version will be published at this address with a new date. A
version of the extension that collects data would require a new policy and your consent first.

## Contact

Questions about privacy: dimitry.pinaev@gmail.com

The source code is open; you can check what the extension does in the project repository.

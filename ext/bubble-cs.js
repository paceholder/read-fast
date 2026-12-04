// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Selection-bubble content script, registered dynamically from the options
// page (chrome.scripting.registerContentScripts, all frames, document_idle)
// once the user grants the optional <all_urls> permission.
//
// Clicking the bubble does NOT open the reader from here. It sends the text to
// the service worker, which injects inject.js into the tab's TOP frame and
// opens the reader there. Reasons: the reader then always covers the whole
// tab (a reader opened inside a small iframe would be clipped to it), the
// heavy Reader/Readability bundle is only loaded when actually used instead
// of in every frame of every page, and there is a single code path for
// opening the reader.

import { installBubble } from '../src/bubble/bubble.js';
import { storage } from '../src/platform/storage-chrome.js';
import { hostDenied } from './shared.js';

const FLAG = '__spotreadBubble';

if (!window[FLAG]) {
  window[FLAG] = true;
  let uninstall = null;
  let settings = null;

  // Deny by the top-level site, so iframes inside a denied site stay quiet too.
  const topHost = (() => {
    try {
      const anc = location.ancestorOrigins;
      return anc && anc.length ? new URL(anc[anc.length - 1]).hostname : location.hostname;
    } catch {
      return location.hostname;
    }
  })();

  const isDenied = () => !settings || hostDenied(topHost, settings.denylist) || hostDenied(location.hostname, settings.denylist);

  function apply(next) {
    settings = next;
    uninstall?.();
    uninstall = null;
    if (settings.bubble === 'never' || isDenied()) return;
    uninstall = installBubble({
      mode: settings.bubble,
      isDenied,
      onRead(text) {
        if (!text?.trim()) return;
        try {
          chrome.runtime.sendMessage({ cmd: 'read-text', text }).catch(() => {});
        } catch {
          // Extension was reloaded/updated: this orphaned script can't talk to it.
          uninstall?.();
          uninstall = null;
        }
      },
    });
  }

  storage.load().then(apply);
  storage.onChange(apply);
}

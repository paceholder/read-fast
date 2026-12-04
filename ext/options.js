// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Options page: reading settings, selection-bubble mode (+ host permission and
// dynamic content-script registration), site denylist, onboarding.

import { openReader } from '../src/reader/Reader.js';
import { storage } from '../src/platform/storage-chrome.js';
import { syncBubbleRegistration, normalizeHost, ALL_URLS } from './shared.js';

// About 100 words: roughly 20 seconds at the default 300 wpm.
const SAMPLE = `Welcome to Spotread. Words appear one at a time, right where your eyes already are. Keep your gaze on the red letter and let the words come to you.

Hold the space bar or the mouse button to read, and let go to pause. When you pause, the full line fades in and slides back to the start of the sentence, so you never lose your place.

Use the arrow keys up and down to change the speed. Most people are comfortable at three hundred words per minute. Try four hundred next time. Press Escape when you are done.`;

const $ = id => document.getElementById(id);

// No top-level await: the build may bundle this as an IIFE.
main().catch(e => console.error('Spotread options:', e));

async function main() {
  const form = $('settings');
  let settings = await storage.load();
  let reader = null;

  // ---------- onboarding ----------

  const { onboarding } = await chrome.storage.local.get('onboarding');
  if (onboarding || location.hash === '#welcome') $('welcome').hidden = false;

  $('dismiss').addEventListener('click', async () => {
    $('welcome').hidden = true;
    await chrome.storage.local.remove('onboarding');
    history.replaceState(null, '', location.pathname);
  });

  function tryReader(text) {
    reader?.close();
    reader = openReader({
      text,
      title: 'Spotread sample',
      settings,
      onSettingsChange: partial => { storage.save(partial); },
      onClose: () => { reader = null; },
    });
  }
  $('tryIt').addEventListener('click', () => tryReader(SAMPLE));
  $('tryIt2').addEventListener('click', () => tryReader(SAMPLE));

  // ---------- shortcut ----------

  async function showShortcut() {
    const cmds = await chrome.commands.getAll();
    const key = cmds.find(c => c.name === 'read')?.shortcut || '';
    for (const id of ['shortcut1', 'shortcut2']) $(id).textContent = key || 'not set';
  }
  showShortcut();
  $('shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  // The user may change it in another tab and come back.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) showShortcut(); });

  // ---------- reading settings ----------

  function fillForm(s) {
    form.wpm.value = s.wpm;
    form.rhythm.value = s.rhythm;
    form.blur.value = s.blur;
    form.rewind.checked = s.rewind;
    form.font.value = s.font;
    form.theme.value = s.theme;
    for (const r of document.querySelectorAll('input[name="bubble"]')) r.checked = r.value === s.bubble;
    $('bubbleOffer').hidden = s.bubble !== 'never';
    $('bubbleOn').hidden = s.bubble === 'never';
    if (document.activeElement !== $('denylist')) $('denylist').value = s.denylist.join('\n');
  }
  fillForm(settings);

  let savedTimer;
  function flashSaved() {
    $('saved').classList.remove('hide');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => $('saved').classList.add('hide'), 1200);
  }

  form.addEventListener('change', async e => {
    const el = e.target;
    let value;
    if (el.type === 'checkbox') value = el.checked;
    else if (el.type === 'number' || el.type === 'range') {
      value = Number(el.value);
      if (el.name === 'wpm') value = Math.max(100, Math.min(1200, Math.round(value / 25) * 25 || 300));
    } else value = el.value;
    settings = await storage.save({ [el.name]: value });
    fillForm(settings);
    flashSaved();
  });
  form.addEventListener('submit', e => e.preventDefault());

  // Keep in sync with changes made elsewhere (the reader, another device).
  storage.onChange(s => { settings = s; fillForm(s); });

  // ---------- selection bubble ----------

  const bubbleError = $('bubbleError');

  for (const radio of document.querySelectorAll('input[name="bubble"]')) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      // permissions.request must run synchronously inside the user gesture,
      // so call it before any await.
      if (radio.value !== 'never') {
        chrome.permissions.request(ALL_URLS).then(
          granted => setBubble(granted ? radio.value : null),
          err => setBubble(null, err),
        );
      } else {
        setBubble('never');
      }
    });
  }

  $('enableBubble').addEventListener('click', () => {
    // Same rule as above: request inside the click, before any await.
    chrome.permissions.request(ALL_URLS).then(
      granted => setBubble(granted ? 'always' : null),
      err => setBubble(null, err),
    );
  });

  if (location.hash === '#bubble') {
    const card = $('bubble-card');
    card.scrollIntoView({ block: 'center' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1500);
  }

  async function setBubble(mode, err) {
    bubbleError.hidden = true;
    if (mode === null) {
      // Permission refused: fall back to the stored mode.
      fillForm(settings);
      bubbleError.textContent = err
        ? `Could not request permission: ${err.message || err}`
        : 'The bubble needs access to all sites to work. You can still use the shortcut, toolbar button or right-click menu.';
      bubbleError.hidden = false;
      return;
    }
    try {
      settings = await storage.save({ bubble: mode });
      await syncBubbleRegistration(mode);
      if (mode === 'never') {
        // Give the broad permission back; it is only needed for the bubble.
        await chrome.permissions.remove(ALL_URLS).catch(() => {});
      }
      flashSaved();
    } catch (e) {
      bubbleError.textContent = `Could not update the bubble: ${e.message || e}`;
      bubbleError.hidden = false;
    }
    fillForm(settings);
  }

  // If the permission was revoked elsewhere, show the bubble as off.
  (async () => {
    if (settings.bubble !== 'never' && !(await chrome.permissions.contains(ALL_URLS))) {
      settings = await storage.save({ bubble: 'never' });
      await syncBubbleRegistration('never');
      fillForm(settings);
    }
  })();

  // ---------- denylist ----------

  $('saveDeny').addEventListener('click', async () => {
    const lines = $('denylist').value.split(/[\s,]+/);
    const hosts = [...new Set(lines.map(normalizeHost).filter(Boolean))];
    settings = await storage.save({ denylist: hosts });
    $('denylist').value = settings.denylist.join('\n');
    $('denySaved').textContent = `Saved ${hosts.length} site${hosts.length === 1 ? '' : 's'}.`;
    setTimeout(() => { $('denySaved').textContent = ''; }, 2000);
  });
}

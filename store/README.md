# store/ – Chrome Web Store and Edge Add-ons materials

Everything needed to publish Spotread, except the extension package itself (built from `ext/`).

## Files

| File | What it is | Where it goes |
|---|---|---|
| `listing.md` | Name, summary, full description, category, single purpose, permission justifications, data-usage answers, keywords, launch blurb | Store listing and Privacy practices tabs |
| `privacy-policy.md` | Privacy policy (source text) | Repo / reference |
| `privacy-policy.html` | Same policy as a standalone page for GitHub Pages | Publish, then paste its URL in the dashboard |
| `icon.svg` | Icon master (128 canvas, 96 art + 16 transparent padding) | Source |
| `icon-16.svg` | Simplified 16px master (full-bleed, no ticks) | Source |
| `icons/icon-{16,32,48,128}.png` | Rendered icons | Copy into `ext/icons/` for the manifest; `icon-128.png` also goes in the store listing |
| `images/promo-small.png` | Small promo tile 440×280 | Store listing → Small promo tile (required) |
| `images/promo-marquee.png` | Marquee 1400×560 | Store listing → Marquee promo tile (optional, used if featured) |
| `images/shot-1-reader.png` … `shot-5-options.png` | Screenshots 1280×800 | Store listing → Screenshots (upload in this order) |
| `src/*.html`, `src/common.css`, `src/common.js` | HTML sources of the promo images and screenshots | Edit these, then re-render |
| `render.mjs` | Renders icons and images | `node store/render.mjs` |

Screenshot order and message:

1. `shot-1-reader` – One word at a time. Your eyes stay still. (hold to read)
2. `shot-2-pause` – Pause, and the whole line comes back. (context line, blur, rewind)
3. `shot-3-bubble` – Select text. Click Spotread. (entry points)
4. `shot-4-pdf` – PDFs too.
5. `shot-5-options` – Your pace, your rhythm. (settings, privacy)

## Regenerating the images

```sh
node store/render.mjs            # all icons and images
node store/render.mjs icons      # icons only
node store/render.mjs shot-2     # any source whose name contains "shot-2"
```

Needs `playwright-core` (already a devDependency) and Google Chrome at
`/Applications/Google Chrome.app` (or set `CHROME_PATH`). Screenshots and tiles are written as
24-bit PNG without alpha, which the store requires; icons keep transparency.

The screenshots are mockups made from HTML that recreates the product UI. Once the extension is
built, consider replacing one or two with real captures at 1280×800 (same captions), so the
listing matches exactly what users get. Keep the captions; they are short and large on purpose.

`privacy-policy.html` was converted from `privacy-policy.md`; if you edit the policy, update both.

## Submission checklist

### Before you start

- [ ] Developer account registered (one-time fee) and 2-step verification on.
- [ ] Contact email set and verified in the dashboard (Account tab).
- [ ] Check the contact email and date in `privacy-policy.md` / `.html` and the privacy policy URL
      in `listing.md`.
- [ ] Publish `privacy-policy.html` on GitHub Pages (or any public URL) and open the URL to
      check it loads.
- [ ] Build the package: `npm run build`, then zip the **contents** of `dist/ext/`
      (`manifest.json` must be at the root of the zip).
- [ ] `manifest.json`: `name` / `description` (`extName` / `extDescription` in
      `ext/_locales/en/messages.json`) match `listing.md` – the store title and summary come from them; `version` bumped, icons
      16/32/48/128 from `store/icons/`, permissions are exactly
      `activeTab, scripting, contextMenus, storage` plus `optional_host_permissions: ["<all_urls>"]`.
      Anything extra needs a justification (see below) – remove what is not used.
- [ ] No remote code: no `eval`, no scripts or wasm loaded from a CDN. pdf.js worker and
      Readability are bundled.
- [ ] Load the zip contents unpacked in a clean Chrome profile and test: selection, article,
      context menu, shortcut, PDF, the options page, enabling and disabling the bubble.

### Dashboard → Package

- [ ] Upload the zip.

### Dashboard → Store listing

- [ ] Description: paste the full description from `listing.md` (the summary comes from the
      manifest `description`).
- [ ] Category: Tools (or Productivity group, depending on the dashboard's current list).
- [ ] Language: English.
- [ ] Store icon: `icons/icon-128.png`.
- [ ] Screenshots: `images/shot-1` … `shot-5` (1280×800, up to 5).
- [ ] Small promo tile: `images/promo-small.png` (440×280).
- [ ] Marquee promo tile: `images/promo-marquee.png` (1400×560).
- [ ] Optional: a YouTube promo video (a 30-second screen capture of hold-to-read and pause
      helps more than any image).
- [ ] Official URL / homepage: the GitHub repo. Support URL: the repo's Issues page.

### Dashboard → Privacy practices

- [ ] Single purpose: paste from `listing.md`.
- [ ] Permission justification: one field per permission – paste from `listing.md`
      (activeTab, scripting, contextMenus, storage, host permission `<all_urls>`).
- [ ] Remote code: "No".
- [ ] Data usage: leave every data type unchecked; tick the three certifications.
- [ ] Privacy policy URL.

### Dashboard → Distribution

- [ ] Payments: free. Visibility: Public. Regions: all.
- [ ] Submit for review. Turn on "publish automatically after approval" only if you are ready
      for it to go live at any time.

## Review tips

- **Justify every permission** in one or two concrete sentences: what user action triggers it and
  what it is used for. Unexplained or broad permissions are the most common cause of rejections
  and long reviews.
- **No install-time host permissions** is a big advantage: items that ask for "read and change
  all your data on all websites" at install get extra review and scare users. Keep the bubble
  opt-in via `optional_host_permissions` and `chrome.permissions.request` from a user gesture.
- **Single purpose**: keep every feature about reading text with RSVP. Unrelated extras (a
  dictionary, a summariser, a new-tab page) can break the single-purpose policy.
- **No keyword stuffing**: no keyword lists, no repeated terms, no names of other products in
  the description. The copy in `listing.md` uses keywords only in normal sentences.
- **No misleading claims**: no promises of a specific speed multiplier or of full comprehension
  at very high speeds. The listing already includes an honest note.
- **Screenshots must show the real product.** The mockups follow the actual UI; if the UI
  changes before launch, update `src/` and re-render.
- **Updates** that add permissions disable the extension for users until they accept. Plan
  permissions up front; adding an optional one later does not do this.
- First reviews of new developer accounts can take from a day to a couple of weeks; later updates
  are usually faster. If rejected, the email names the policy – fix and resubmit rather than
  appealing unless the reviewer is clearly wrong.

## Microsoft Edge Add-ons

Edge accepts the same MV3 package. Publish there too:

- [ ] Register at Microsoft Partner Center (Edge program; free).
- [ ] Upload the same zip. Chrome-only API usage: none expected (`chrome.*` works in Edge).
- [ ] Reuse the same name, description, icon, screenshots, small tile (Edge calls it the
      "small promotional tile", 440×280) and the large tile 1400×560.
- [ ] Same privacy policy URL. Edge also asks for permission notes and a short "notes for
      certification" field: say how to test (select text on any article, press Alt+Shift+R; open
      a PDF; enable the bubble in options).
- [ ] In the description, "your Chrome profile" / "chrome://extensions" should read "your
      browser profile" / "edge://extensions" – adjust those two phrases for Edge.

## Releasing updates

1. Bump `version` in `ext/manifest.json` (for example `0.2.0`) and commit.
2. Tag and push: `git tag -a v0.2.0 -m "Spotread 0.2.0" && git push origin v0.2.0`.
3. The **Release** workflow checks that the tag matches the manifest version, runs all tests,
   builds `spotread.zip` and attaches it to a GitHub release.

To have it also upload the package and submit it for review, add these repository secrets
(Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `CWS_EXTENSION_ID` | The item ID (32 letters) from the item's URL in the developer dashboard |
| `CWS_PUBLISHER_ID` | Your publisher ID from the developer dashboard (Account page, or the ID in the dashboard URL) |
| `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET` | An OAuth client of type "Desktop app" in a Google Cloud project with the Chrome Web Store API enabled |
| `CWS_REFRESH_TOKEN` | Generated once with `npx chrome-webstore-upload-keys`, using that client |

Getting the OAuth values, following
[chrome-webstore-upload-keys](https://github.com/fregante/chrome-webstore-upload-keys):

1. In Google Cloud, create a project, open **Google Auth Platform → Get started**, and set it up.
   With a personal Google account the audience is **External**: add yourself as a test user, then
   **Publish app** to production, otherwise the refresh token expires after 7 days.
2. Create an OAuth client of type **Desktop app**; note its client ID and secret.
3. Enable the **Chrome Web Store API** for the project.
4. Run `npx chrome-webstore-upload-keys` and follow the prompts to get the refresh token.

The upload is a separate step from review: Google still reviews every update, and an upload
fails while a previous version is still pending review.

Without them, the upload step is skipped and you upload the zip from the release by hand.
Every update still goes through store review before users get it.

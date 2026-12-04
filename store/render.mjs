// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Renders the Chrome Web Store assets from the HTML/SVG sources in store/src/.
//
//   node store/render.mjs            # everything
//   node store/render.mjs icons      # only icons
//   node store/render.mjs shot-1     # only sources whose name contains "shot-1"
//
// Uses playwright-core with the locally installed Google Chrome (override with CHROME_PATH).
// Output: store/icons/*.png, store/images/*.png.
// Screenshots and promo tiles are written as 24-bit PNG (no alpha), as the Web Store requires.

import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync, deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, 'src');
const OUT_IMG = join(here, 'images');
const OUT_ICON = join(here, 'icons');
const CHROME = process.env.CHROME_PATH
  || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const filter = process.argv[2] || '';

// name -> [width, height]. Sizes are fixed by the Web Store.
const PAGES = {
  'promo-small':   [440, 280],
  'promo-marquee': [1400, 560],
  'shot-1-reader':  [1280, 800],
  'shot-2-pause':   [1280, 800],
  'shot-3-bubble':  [1280, 800],
  'shot-4-pdf':     [1280, 800],
  'shot-5-options': [1280, 800],
};

// Icon sizes. 16px uses a simplified master (icon-16.svg) so it stays crisp.
// `pad` = transparent padding of the 128 canvas kept at that size (16 = Chrome's 128px rule;
// smaller sizes trim it so the mark is not tiny in the toolbar and on chrome://extensions).
const ICONS = [
  { size: 16, svg: 'icon-16.svg', pad: 0 },
  { size: 32, svg: 'icon.svg', pad: 14 },
  { size: 48, svg: 'icon.svg', pad: 12 },
  { size: 128, svg: 'icon.svg', pad: 16 },
];

mkdirSync(OUT_IMG, { recursive: true });
mkdirSync(OUT_ICON, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  if (!filter || filter === 'icons') {
    for (const { size, svg, pad } of ICONS) {
      const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
      const url = 'data:image/svg+xml;base64,' + readFileSync(join(here, svg)).toString('base64');
      // icon.svg has 16 units of padding; crop (16 - pad) units on each side
      const crop = svg === 'icon.svg' ? 16 - pad : 0;
      const full = size * 128 / (128 - 2 * crop), shift = full * crop / 128;
      await page.setContent(
        `<html><body style="margin:0;background:transparent;overflow:hidden">
           <img src="${url}" style="display:block;width:${full}px;height:${full}px;margin:-${shift}px"></body></html>`);
      await page.waitForFunction(() => document.images[0].complete);
      const file = join(OUT_ICON, `icon-${size}.png`);
      await page.screenshot({ path: file, omitBackground: true });
      console.log('icon', file);
      await page.close();
    }
  }

  for (const [name, [width, height]] of Object.entries(PAGES)) {
    if (filter && filter !== 'icons' && !name.includes(filter)) continue;
    if (filter === 'icons') continue;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(join(SRC, `${name}.html`)).href);
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 10000 });
    await page.waitForTimeout(100);
    const png = await page.screenshot({ type: 'png' });
    const file = join(OUT_IMG, `${name}.png`);
    writeFileSync(file, stripAlpha(png));
    console.log('image', file, `${width}x${height}`);
    await page.close();
  }
} finally {
  await browser.close();
}

// ---- minimal PNG re-encoder: RGBA 8-bit -> RGB 8-bit (composited on white, page is opaque anyway)
function stripAlpha(buf) {
  const sig = buf.subarray(0, 8);
  let off = 8, ihdr, idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') ihdr = Buffer.from(data);
    else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const w = ihdr.readUInt32BE(0), h = ihdr.readUInt32BE(4), depth = ihdr[8], color = ihdr[9];
  if (depth !== 8 || color !== 6) return buf;            // already RGB (or unexpected): keep
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = w * bpp;
  const px = Buffer.alloc(h * stride);
  // undo PNG filters
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = v & 255;
    }
  }
  const out = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) {
    out[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const s = y * stride + x * 4, d = y * (w * 3 + 1) + 1 + x * 3, al = px[s + 3] / 255;
      for (let k = 0; k < 3; k++) out[d + k] = Math.round(px[s + k] * al + 255 * (1 - al));
    }
  }
  const hdr = Buffer.from(ihdr); hdr[9] = 2;
  return Buffer.concat([sig, chunk('IHDR', hdr), chunk('IDAT', deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

function crc32(b) {
  let c = ~0;
  for (let i = 0; i < b.length; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); }
  return ~c;
}

// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Build: dist/demo/ (demo page + bundle) and dist/ext/ (Chrome MV3 extension).
//   node scripts/build.mjs           one-off build
//   node scripts/build.mjs --watch   rebuild on change
import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile, watch as fsWatch } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const watch = process.argv.includes('--watch');
const require = createRequire(import.meta.url);

const common = {
  bundle: true,
  target: ['chrome111'],      // adoptedStyleSheets, Intl.Segmenter, top-level await
  loader: { '.css': 'text', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
  logLevel: 'info',
  legalComments: 'none',
  sourcemap: watch ? 'inline' : false,
  minify: !watch,
};

// Extension entry points; missing ones are skipped.
const EXT_ENTRIES = [
  { file: 'background.js', format: 'esm' },    // MV3 module service worker
  { file: 'inject.js', format: 'iife' },       // content scripts
  { file: 'bubble-cs.js', format: 'iife' },
  { file: 'reader.js', format: 'esm' },        // extension pages
  { file: 'options.js', format: 'esm' },
];
// shared.js is imported by the entry points, so it is not copied on its own.
const EXT_BUNDLED = new Set([...EXT_ENTRIES.map(e => e.file), 'shared.js']);

async function copyExtStatic() {
  const extDir = join(root, 'ext');
  if (!existsSync(extDir)) return;
  const out = join(dist, 'ext');
  await mkdir(out, { recursive: true });
  await cp(extDir, out, {
    recursive: true,
    filter: src => !EXT_BUNDLED.has(relative(extDir, src)),
  });
  const worker = join(dirname(require.resolve('pdfjs-dist/package.json')), 'build', 'pdf.worker.min.mjs');
  if (existsSync(worker)) await cp(worker, join(out, 'pdf.worker.min.mjs'));
  await writeLicenses(out);
}

// The bundles strip comments, so ship our license and the licenses of the bundled
// third-party code and font next to them.
const pkgFile = (pkg, file) => join(dirname(require.resolve(`${pkg}/package.json`)), file);
const THIRD_PARTY = [
  ['Mozilla Readability (Apache-2.0)', pkgFile('@mozilla/readability', 'LICENSE.md')],
  ['PDF.js (Apache-2.0)', pkgFile('pdfjs-dist', 'LICENSE')],
  ['Atkinson Hyperlegible font (SIL Open Font License 1.1)', join(root, 'src/reader/fonts/OFL.txt')],
];

async function writeLicenses(out) {
  await cp(join(root, 'LICENSE'), join(out, 'LICENSE'));
  const rule = '='.repeat(78);
  const parts = ['Spotread includes the following third-party software and fonts.\n'];
  for (const [name, path] of THIRD_PARTY) {
    parts.push(`${rule}\n${name}\n${rule}\n\n${(await readFile(path, 'utf8')).trim()}\n`);
  }
  await writeFile(join(out, 'THIRD_PARTY_NOTICES.txt'), parts.join('\n'));
}

async function copyDemoStatic() {
  const out = join(dist, 'demo');
  await mkdir(out, { recursive: true });
  for (const f of await readdir(join(root, 'demo'))) {
    if (f.endsWith('.html')) await cp(join(root, 'demo', f), join(out, f));
  }
}

function buildOptions() {
  const list = [{
    ...common,
    entryPoints: [join(root, 'demo', 'main.js')],
    outfile: join(dist, 'demo', 'main.js'),
    format: 'esm',
  }];
  for (const { file, format } of EXT_ENTRIES) {
    const src = join(root, 'ext', file);
    if (!existsSync(src)) continue;
    list.push({ ...common, entryPoints: [src], outfile: join(dist, 'ext', file), format });
  }
  return list;
}

async function copyStatic() {
  await Promise.all([copyDemoStatic(), copyExtStatic()]);
}

if (!watch) {
  await rm(dist, { recursive: true, force: true });
  await copyStatic();
  // Build every bundle even if one fails, then report.
  const results = await Promise.allSettled(buildOptions().map(o => esbuild.build(o)));
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) {
    console.error(`build failed: ${failed.length} bundle(s) had errors (see above)`);
    process.exitCode = 1;
  } else {
    console.log('built dist/demo and dist/ext');
  }
} else {
  await copyStatic();
  let contexts = [];
  const start = async () => {
    await Promise.all(contexts.map(c => c.dispose()));
    contexts = await Promise.all(buildOptions().map(o => esbuild.context(o)));
    await Promise.all(contexts.map(c => c.watch()));
  };
  await start();
  console.log('watching… (Ctrl+C to stop)');
  // Re-copy static files on change; restart bundling when ext entries appear or vanish.
  let known = buildOptions().length, pending = null;
  const onChange = () => {
    clearTimeout(pending);
    pending = setTimeout(async () => {
      try {
        await copyStatic();
        const now = buildOptions().length;
        if (now !== known) { known = now; await start(); }
      } catch (e) { console.error(e); }
    }, 100);
  };
  for (const dir of ['ext', 'demo']) {
    const p = join(root, dir);
    if (!existsSync(p)) continue;
    (async () => { for await (const _ of fsWatch(p, { recursive: true })) onChange(); })().catch(console.error);
  }
}

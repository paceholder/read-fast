// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Build: dist/demo/ (demo page + bundle).
//   node scripts/build.mjs           one-off build
//   node scripts/build.mjs --watch   rebuild on change
import * as esbuild from 'esbuild';
import { cp, mkdir, readdir, rm, watch as fsWatch } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const watch = process.argv.includes('--watch');

const common = {
  bundle: true,
  target: ['chrome111'],      // adoptedStyleSheets, Intl.Segmenter, top-level await
  loader: { '.css': 'text', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
  logLevel: 'info',
  legalComments: 'none',
  sourcemap: watch ? 'inline' : false,
  minify: !watch,
};

async function copyDemoStatic() {
  const out = join(dist, 'demo');
  await mkdir(out, { recursive: true });
  for (const f of await readdir(join(root, 'demo'))) {
    if (f.endsWith('.html')) await cp(join(root, 'demo', f), join(out, f));
  }
}

function buildOptions() {
  return [{
    ...common,
    entryPoints: [join(root, 'demo', 'main.js')],
    outfile: join(dist, 'demo', 'main.js'),
    format: 'esm',
  }];
}

async function copyStatic() {
  await copyDemoStatic();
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
    console.log('built dist/demo');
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
  // Re-copy static files on change.
  let pending = null;
  const onChange = () => {
    clearTimeout(pending);
    pending = setTimeout(async () => {
      try {
        await copyStatic();
      } catch (e) { console.error(e); }
    }, 100);
  };
  (async () => { for await (const _ of fsWatch(join(root, 'demo'), { recursive: true })) onChange(); })().catch(console.error);
}

// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Shared helpers for the extract tests and fixture generator (no side effects).
import { existsSync } from 'node:fs';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

/** Path to a local Chrome binary, or null when none is installed. */
export function chromePath() {
  return CANDIDATES.find((p) => p && existsSync(p)) ?? null;
}

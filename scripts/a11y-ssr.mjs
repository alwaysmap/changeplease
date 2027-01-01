#!/usr/bin/env node
/**
 * Boots the built Astro Node SSR server on a local port against offline JSON
 * fixtures, runs pa11y-ci against key routes, and shuts the server down cleanly.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const PORT = process.env.A11Y_PORT || '4323';
const BASE = `http://127.0.0.1:${PORT}`;
const fixtures = JSON.parse(readFileSync('public/fixtures/locations.json', 'utf8'));
const firstSlug = fixtures[0]?.slug ?? 'change-please';
const URLS = [
  `${BASE}/`,
  `${BASE}/denver`,
  `${BASE}/suggest`,
  `${BASE}/location/${firstSlug}`,
  `${BASE}/denver/location/${firstSlug}`,
];

async function waitForServer(url, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await delay(200);
  }
  throw new Error(`Timed out waiting for SSR server at ${url}`);
}

const server = spawn('node', ['dist/server/entry.mjs'], {
  env: {
    ...process.env,
    USE_FIXTURES: '1',
    HOST: '127.0.0.1',
    PORT,
  },
  stdio: 'inherit',
});

try {
  await waitForServer(`${BASE}/`);
  const pa11y = spawn('pnpm', ['exec', 'pa11y-ci', ...URLS], {
    stdio: 'inherit',
  });
  const exitCode = await new Promise((resolve) => {
    pa11y.on('exit', (code) => resolve(code ?? 1));
  });
  process.exitCode = exitCode;
} finally {
  server.kill('SIGTERM');
}

#!/usr/bin/env node
// Fail-fast pre-push guard: prevents pushing a stacked branch while its
// upstream base branch has a failing GitHub Actions CI run.
//
// Pushing a fix directly to the failing branch itself is always allowed.
// Gracefully skips when `gh` is unavailable or offline.

import { execFileSync } from 'node:child_process';

if (process.env.SKIP_UPSTREAM_CI_CHECK === '1') {
  process.exit(0);
}

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

let branch = '';
try {
  branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
} catch {
  process.exit(0);
}

if (!branch || branch === 'HEAD' || branch === 'main') {
  process.exit(0);
}

// Find whether an open PR exists for this branch and what its base branch is.
let baseBranch = '';
try {
  const prJson = run('gh', ['pr', 'view', branch, '--json', 'baseRefName']);
  const parsed = JSON.parse(prJson);
  baseBranch = parsed.baseRefName || '';
} catch {
  // No PR yet for this branch.
}

if (!baseBranch || baseBranch === branch) {
  process.exit(0);
}

try {
  const runsJson = run('gh', [
    'run',
    'list',
    '--branch',
    baseBranch,
    '--limit',
    '1',
    '--json',
    'status,conclusion,url,displayTitle',
  ]);
  const runs = JSON.parse(runsJson);
  const latest = runs[0];
  if (latest && latest.status === 'completed' && latest.conclusion && latest.conclusion !== 'success') {
    console.error(
      `[pre-push] FAIL: Upstream base branch "${baseBranch}" has a failing CI run (${latest.conclusion}).`,
    );
    console.error(`  Run: ${latest.displayTitle}`);
    console.error(`  URL: ${latest.url}`);
    console.error(
      '  Hard rule: understand and fix upstream GitHub Actions failures before pushing stacked code.',
    );
    process.exit(1);
  }
} catch {
  // Offline or unauthenticated `gh` — skip gracefully without blocking local dev.
}

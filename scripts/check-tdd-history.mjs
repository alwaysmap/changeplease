#!/usr/bin/env node
/**
 * Fail-fast Red -> Green TDD commit history checker.
 *
 * Inspects commits in BASE..HEAD and verifies that every `feat:` or `fix:`
 * commit modifying production files under `src/` (excluding `*.test.ts` and
 * `*.spec.ts`) is preceded by a `test(red):` commit that touched at least one
 * test file.
 */
import { execFileSync } from 'node:child_process';

const TEST_FILE_RE = /(^tests\/.*\.spec\.ts$|\.test\.ts$)/;
const PROD_SRC_RE = /^src\//;
const RED_SUBJECT_RE = /^test\(red\):/i;
const GREEN_SUBJECT_RE = /^(feat|fix)(\([^)]+\))?:/i;

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function resolveBaseRef() {
  if (process.env.TDD_BASE_REF) return process.env.TDD_BASE_REF;
  if (process.env.GITHUB_BASE_REF) {
    const candidate = `origin/${process.env.GITHUB_BASE_REF}`;
    try {
      git(['rev-parse', '--quiet', '--verify', candidate]);
      return candidate;
    } catch {
      // fall through
    }
  }
  for (const ref of ['@{push}', '@{upstream}', 'origin/main', 'main']) {
    try {
      git(['rev-parse', '--quiet', '--verify', ref]);
      return ref;
    } catch {
      // try next
    }
  }
  return null;
}

export function validateTddCommits(commits) {
  let pendingRed = false;
  const violations = [];

  for (const commit of commits) {
    const hasTestFile = commit.files.some((f) => TEST_FILE_RE.test(f));
    const hasProdSrcFile = commit.files.some(
      (f) => PROD_SRC_RE.test(f) && !TEST_FILE_RE.test(f),
    );

    if (RED_SUBJECT_RE.test(commit.subject)) {
      if (!hasTestFile) {
        violations.push(
          `${commit.hash} ("${commit.subject}"): test(red): commit must modify at least one test file.`,
        );
      }
      if (hasProdSrcFile) {
        violations.push(
          `${commit.hash} ("${commit.subject}"): test(red): commit must NOT modify production files under src/.`,
        );
      }
      if (hasTestFile && !hasProdSrcFile) {
        pendingRed = true;
      }
      continue;
    }

    if (GREEN_SUBJECT_RE.test(commit.subject) && hasProdSrcFile) {
      if (!pendingRed) {
        violations.push(
          `${commit.hash} ("${commit.subject}"): touches production code under src/ without a preceding test(red): commit.`,
        );
      }
      pendingRed = false;
    }
  }

  return violations;
}

function loadCommits(baseRef) {
  const range = `${baseRef}..HEAD`;
  const raw = git(['log', '--reverse', '--format=%H%x1f%s', range]);
  if (!raw) return [];
  return raw.split('\n').map((line) => {
    const [hash, subject] = line.split('\x1f');
    const filesRaw = git(['diff-tree', '--no-commit-id', '--name-only', '-r', hash]);
    const files = filesRaw ? filesRaw.split('\n').filter(Boolean) : [];
    return { hash: hash.slice(0, 8), subject, files };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const baseRef = resolveBaseRef();
  if (!baseRef) {
    console.log('[tdd:check] No base ref found; skipping history check.');
    process.exit(0);
  }

  const commits = loadCommits(baseRef);
  if (commits.length === 0) {
    console.log(`[tdd:check] No new commits since ${baseRef}.`);
    process.exit(0);
  }

  const violations = validateTddCommits(commits);
  if (violations.length > 0) {
    console.error('[tdd:check] FAIL — Red -> Green TDD discipline violated:');
    for (const v of violations) console.error(`  - ${v}`);
    console.error(
      '\nExpected sequence: commit failing test(s) first as `test(red): ...`, then implement with `feat:` or `fix:`.',
    );
    process.exit(1);
  }

  console.log(`[tdd:check] OK — ${commits.length} commit(s) since ${baseRef} adhere to Red -> Green TDD.`);
}

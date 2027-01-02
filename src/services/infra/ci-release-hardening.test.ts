import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(process.cwd());
const readRepoFile = (relPath: string): string => readFileSync(resolve(ROOT, relPath), 'utf8');

function readLockedPlaywrightVersion(): string {
  const lockfile = readRepoFile('pnpm-lock.yaml');
  const match = lockfile.match(
    /'@playwright\/test':\s*\n\s*specifier:[^\n]+\n\s*version:\s*([^\s(]+)/,
  );
  return match?.[1] ?? '';
}

describe('CI & release Playwright/Cloud Run hardening', () => {
  it('runs E2E inside the pre-baked Playwright container pinned to pnpm-lock.yaml', () => {
    const playwrightVersion = readLockedPlaywrightVersion();
    expect(playwrightVersion).not.toBe('');

    const ci = readRepoFile('.github/workflows/ci.yml');
    expect(ci).toContain(`image: mcr.microsoft.com/playwright:v${playwrightVersion}-resolute`);
    expect(ci).toMatch(/e2e:[\s\S]*?defaults:\s*\n\s*run:\s*\n\s*shell:\s*bash/);
    expect(ci).toContain('options: --ipc=host');
    expect(ci).toContain('PLAYWRIGHT_BROWSERS_PATH: /ms-playwright');
    expect(ci).toContain('MISE_DISABLE_TOOLS: java,terraform');
    expect(ci).toContain('install_args: node pnpm');
    expect(ci).toContain('cache_key_prefix: mise-playwright-container-v0');
    expect(ci).toContain('Using pre-installed Playwright ${BROWSER} from ${BROWSERS_DIR}');
  });

  it('caches Playwright browsers and apt archives as a bare-runner fallback', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');

    expect(ci).toContain("if: env.PLAYWRIGHT_BROWSERS_PATH != '/ms-playwright'");
    expect(ci).toContain('uses: actions/cache@v4');
    expect(ci).toContain('~/.cache/ms-playwright');
    expect(ci).toContain('~/.cache/playwright-apt-debs');
    expect(ci).toContain('dpkg -i');
  });

  it('avoids duplicate CI runs on version tags while preserving PR, main, and workflow_call triggers', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');

    expect(ci).toContain('workflow_call:');
    expect(ci).toContain('pull_request:');
    expect(ci).toContain('branches: [main]');
    expect(ci).not.toMatch(/tags:\s*\[/);
  });

  it('serializes Cloud Run releases, bounds job timeouts, and sets apt fast-failover', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');
    const release = readRepoFile('.github/workflows/release.yml');

    expect(release).toContain('group: cloud-run-release');
    expect(release).toContain('cancel-in-progress: true');
    expect(release).toMatch(/deploy:[\s\S]*?timeout-minutes:\s*\d+/);

    const ciTimeoutMatches = ci.match(/^\s*timeout-minutes:\s*\d+/gm) ?? [];
    expect(ciTimeoutMatches.length).toBeGreaterThanOrEqual(4);

    expect(ci).toContain('Acquire::http::Timeout "15"');
    expect(ci).toContain('Acquire::Retries "3"');
  });

  it('decommissions legacy Cloudflare Pages scripts, env vars, and deploy hooks', () => {
    expect(existsSync(resolve(ROOT, 'scripts/setup-cloudflare.mjs'))).toBe(false);

    const pkg = readRepoFile('package.json');
    expect(pkg).not.toContain('setup:cloudflare');
    expect(pkg).not.toContain('setup-cloudflare.mjs');

    const envExample = readRepoFile('.env.example');
    expect(envExample).not.toContain('CLOUDFLARE_');
    expect(envExample).not.toContain('pages.dev');

    const doctor = readRepoFile('scripts/doctor.mjs');
    expect(doctor).not.toContain('CLOUDFLARE_');
    expect(doctor).not.toContain('api.cloudflare.com');

    const appsScript = readRepoFile('scripts/apps-script.gs');
    expect(appsScript).not.toContain('CLOUDFLARE_DEPLOY_HOOK_URL');
    expect(appsScript).not.toContain('api.cloudflare.com');
  });

  it('parallelizes lint & unit jobs, shards slow E2E matrices, and caches Docker build layers in release.yml', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');
    const release = readRepoFile('.github/workflows/release.yml');

    // Lint and Unit/Rules run in parallel; a11y and e2e gate on both
    expect(ci).not.toMatch(/unit-and-rules:[\s\S]*?needs:\s*tdd-and-lint/);
    expect(ci).toMatch(/a11y:[\s\S]*?needs:\s*\[tdd-and-lint,\s*unit-and-rules\]/);
    expect(ci).toMatch(/e2e:[\s\S]*?needs:\s*\[tdd-and-lint,\s*unit-and-rules\]/);

    // WebKit (mobile & desktop) and chromium-mobile are sharded 1/2 and 2/2
    expect(ci).toContain('shard: 1/2');
    expect(ci).toContain('shard: 2/2');
    expect(ci).toContain('--shard=${{ matrix.shard }}');

    // Release Docker build uses Buildx with GitHub Actions layer cache
    expect(release).toContain('docker/setup-buildx-action@v3');
    expect(release).toContain('docker/build-push-action@v6');
    expect(release).toContain('cache-from: type=gha');
    expect(release).toContain('cache-to: type=gha,mode=max');
  });
});

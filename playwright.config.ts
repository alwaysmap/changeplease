import { defineConfig, devices } from '@playwright/test';

// We run against `npm run dev:bigdata` (50-pin dense fixture) so tests
// exercise the at-scale behavior rather than the 3-entry production data.
// webServer boots it automatically per-run.
export default defineConfig({
  testDir: './tests',
  // 8s per test accommodates map tile loads + filter renders + VT settle
  // without masking real failures. The previous 4s cap was tight enough
  // that multi-step tests (anchor toggle, radius lift + pin click) flaked
  // under parallel-worker CPU contention even though they passed isolated.
  timeout: 8_000,
  expect: { timeout: 4_000 },
  fullyParallel: true,
  // Astro's preview server is single-threaded. At 8 workers (8 browsers ×
  // 10+ requests each = 80+ concurrent requests) it chokes and tests time
  // out. 4 workers is the sweet spot: enough parallelism to finish in
  // ~3 min, low enough that the server keeps up.
  workers: 4,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4322',
    trace: 'retain-on-failure',
    // Honor prefers-reduced-motion via context options — the app respects
    // it via an `@media (prefers-reduced-motion: reduce)` block that zeroes
    // out transitions and animations. This makes smooth-scrolls, MapLibre
    // animations, and CSS transitions resolve instantly in tests.
    contextOptions: { reducedMotion: 'reduce' },
  },
  webServer: {
    // Build-once + preview server. Much faster per request than `astro dev`
    // (no on-demand bundling), and serves the real production HTML so tests
    // exercise what users will actually see. Playwright builds before each
    // run — dev loop uses `npm run test:unit` for fast feedback.
    command: 'npm run build:bigdata && USE_FIXTURES=1 FIXTURE_FILE=locations.dense.json astro preview --host --port 4322',
    url: 'http://localhost:4322',
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  },
  // Three projects: two engines × two extremes (mobile + desktop). The
  // tablet viewport and extra webkit-mobile/chromium-tablet permutations
  // added breadth but caught nothing the remaining three didn't — and
  // they doubled suite time from ~3 min to ~10 min. Add them back as a
  // nightly/pre-release gate if regression patterns emerge at tablet width.
  projects: [
    { name: 'chromium-mobile',  use: { ...devices['Desktop Chrome'],  viewport: { width: 390,  height: 844 } } },
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'],  viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-desktop',   use: { ...devices['Desktop Safari'],  viewport: { width: 1440, height: 900 } } },
  ],
});

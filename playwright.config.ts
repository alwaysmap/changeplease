import { defineConfig, devices } from '@playwright/test';

// We run against `npm run dev:bigdata` (50-pin dense fixture) so tests
// exercise the at-scale behavior rather than the 3-entry production data.
// webServer boots it automatically per-run.
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  // 8s per test accommodates map tile loads + filter renders + VT settle
  // without masking real failures. The previous 4s cap was tight enough
  // that multi-step tests (anchor toggle, radius lift + pin click) flaked
  // under parallel-worker CPU contention even though they passed isolated.
  timeout: process.env.CI ? 25_000 : 15_000,
  expect: { timeout: process.env.CI ? 8_000 : 5_000 },
  fullyParallel: true,
  // Each test spins up a browser context that runs MapLibre (WebGL) plus
  // DOM rendering. The per-test execution time (~1-2s) is the bottleneck,
  // not server throughput — workers=4 and workers=2 both finish in ~5 min.
  // At workers ≥ 4, CPU contention causes ~5% flake rate (tests time out
  // waiting for map renders that are starved for cycles). workers=2 drops
  // the flake rate to <1% with no runtime penalty.
  workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : 2,
  retries: process.env.CI ? 2 : 1,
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
    // Build once, then serve the static output via `npx serve`. Astro's
    // `astro preview` is single-threaded Node and chokes under 4+ parallel
    // browsers (80+ concurrent requests). `serve` handles static files
    // with less overhead and no request serialization, which eliminates
    // the contention-driven timeouts that were the #1 source of flakes.
    command: 'pnpm build:bigdata && USE_FIXTURES=1 FIXTURE_FILE=locations.dense.json HOST=127.0.0.1 PORT=4322 node dist/server/entry.mjs',
    url: 'http://127.0.0.1:4322',
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  },
  // Multi-phone + desktop regression matrix protecting mobile layout,
  // touch-drag, search, and filter invariants across Chromium & WebKit.
  projects: [
    { name: 'chromium-mobile-small', use: { ...devices['Desktop Chrome'], viewport: { width: 375,  height: 667 } } },
    { name: 'chromium-mobile',       use: { ...devices['Desktop Chrome'], viewport: { width: 390,  height: 844 } } },
    { name: 'webkit-mobile',         use: { ...devices['Desktop Safari'], viewport: { width: 390,  height: 844 } } },
    { name: 'chromium-desktop',      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-desktop',        use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
  ],
});

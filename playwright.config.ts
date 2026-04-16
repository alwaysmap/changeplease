import { defineConfig, devices } from '@playwright/test';

// We run against `npm run dev:bigdata` (50-pin dense fixture) so tests
// exercise the at-scale behavior rather than the 3-entry production data.
// webServer boots it automatically per-run.
export default defineConfig({
  testDir: './tests',
  // Static site — a single test should resolve in well under a second after
  // navigation. 4s total covers `page.goto` warm-up on a cold dev server
  // plus a poll wait; longer than that means a real issue, not test flake.
  timeout: 4_000,
  expect: { timeout: 2_000 },
  fullyParallel: true,
  // Static-preview server (pre-built HTML) handles parallel load fine —
  // unlike `dev`, which choked at workers > 2 and forced us to run serial.
  // 8 workers finish the full 6-project suite in under a minute.
  workers: 8,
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
  // Test in both Chromium and WebKit at each viewport. Firefox skipped for
  // now — two engines cover the real-world split (Chrome+Safari ≈ 90%).
  projects: [
    { name: 'chromium-mobile',  use: { ...devices['Desktop Chrome'],  viewport: { width: 390,  height: 844 } } },
    { name: 'chromium-tablet',  use: { ...devices['Desktop Chrome'],  viewport: { width: 800,  height: 900 } } },
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'],  viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-mobile',    use: { ...devices['Desktop Safari'],  viewport: { width: 390,  height: 844 } } },
    { name: 'webkit-tablet',    use: { ...devices['Desktop Safari'],  viewport: { width: 800,  height: 900 } } },
    { name: 'webkit-desktop',   use: { ...devices['Desktop Safari'],  viewport: { width: 1440, height: 900 } } },
  ],
});

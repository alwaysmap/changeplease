---
title: "Cap Playwright parallelism for WebGL-heavy tests (MapLibre, Mapbox GL, etc.)"
date: 2026-04-17
category: best-practices
module: e2e-testing
problem_type: best_practice
component: testing_framework
severity: medium
applies_when:
  - "Playwright (or similar browser automation) runs against pages with WebGL render loops"
  - "Random different tests fail on each run, always with timeouts, never assertion mismatches"
  - "Every failing test passes when run in isolation"
  - "Reducing worker count reduces failure rate roughly linearly"
  - "Total suite wall-clock time barely changes as worker count increases"
root_cause: config_error
resolution_type: config_change
tags:
  - playwright
  - maplibre
  - webgl
  - flaky-tests
  - parallelism
  - test-infrastructure
  - cpu-contention
---

# Cap Playwright parallelism for WebGL-heavy tests (MapLibre, Mapbox GL, etc.)

## Context

A Playwright e2e suite tested a static Astro site with a MapLibre GL JS interactive map. The suite ran 6 projects (3 viewports × 2 browser engines) at 8 parallel workers. Tests intermittently failed — different tests each run, never the same one twice, always passing in isolation.

Five rounds of investigation narrowed the cause (session history):

1. **Blamed cold-start contention.** Early parallel flakes were dismissed as "cold-start contention, not a real failure" after serial runs were green. Partly right but incomplete.
2. **Blamed the preview server.** Astro's `astro preview` is single-threaded Node. Switched to `npx serve` (a lighter static file server). Failure counts barely changed — same pattern at every worker count.
3. **Rewrote test assertions.** Pixel-based pin measurements were replaced with lat/lng API checks, `readPixels` scrim tests were replaced with GeoJSON source queries, and `isMoving()`/`isZooming()` readiness gates were replaced with MapLibre's `idle` event. Each fix resolved a specific real bug but did not change the systemic "random test fails each run" pattern.
4. **Tried workers=4.** Failures dropped from ~35% to ~5%. Still too many.
5. **Measured total runtime across worker counts.** workers=4 finished in 5.3 min. workers=2 finished in 5.4 min. **Same runtime** — parallelism was providing zero throughput benefit. The bottleneck was per-test WebGL render cost, not cross-test I/O parallelism.

A 684MB Chrome trace (`Trace-20260415T185934.json`) confirmed the constraint was GPU/compositor-side: the main renderer thread had no tasks over 50ms, but the compositor thread had three multi-second stalls (3.3s, 2.0s, 1.6s) each correlated with 13,000–17,000 `UpdateLayer` events from MapLibre's per-marker composited layers. (session history)

## Guidance

When running Playwright against WebGL-heavy pages (MapLibre GL JS, Mapbox GL, Cesium, deck.gl, Three.js), constrain parallelism to 2 workers and give tests enough timeout headroom for GPU-starved frames.

### 1. Set `workers: 2`

Each browser context runs a continuous `requestAnimationFrame` WebGL render loop. At workers ≥ 4, contexts compete for GPU compute and CPU cycles. Map operations (`fitBounds`, `panTo`, `flyTo`) need multiple frames to complete — under contention, frames are delayed or dropped and Playwright's timeout fires first.

### 2. Increase the default timeout

Multi-step map interaction tests (e.g., set radius → click pin → assert radius lifted) legitimately need multiple map animation settle cycles. 4s is too tight when a second browser is sharing the GPU. 8s gives headroom without masking real failures.

### 3. Trim redundant projects

Test two engines (Chromium + WebKit) at two layout extremes (mobile + desktop). Tablet viewports and the second mobile engine add breadth but historically catch nothing the remaining three don't — and they double the suite time and contention.

### 4. Use a static file server, not an app server

`npx serve dist` (no `-s` SPA flag) is lighter than `astro preview` for serving pre-built static files. The improvement is marginal (the bottleneck is browser-side, not server-side), but it removes one variable and avoids the SPA flag pitfall where `/about` falls back to root `index.html` instead of resolving to `/about/index.html`.

### 5. Reduce composited-layer overhead from markers

A `transition: transform` CSS rule on map markers caused every per-frame `translate()` update from MapLibre to trigger a CSS transition, creating animated composited layers on every pan frame. Removing the transition eliminated a significant contributor to compositor `UpdateLayer` storms. (session history)

## Why This Matters

WebGL maintains a `requestAnimationFrame` render loop in every browser context. When N browsers run simultaneously, they compete for:

- **GPU compute** — shader execution, texture uploads, tile decode
- **CPU cycles** — JavaScript event loop, DOM layout, compositor

No amount of `waitForTimeout`, `expect.poll`, or `idle`-event waiting in test code can compensate for render frames the OS never schedules. The failures are always **timeouts** (the operation didn't complete in time), never **assertion mismatches** (the operation completed but produced wrong results). This distinction is the key diagnostic signal.

Critically, parallelism provides **zero throughput benefit** when the bottleneck is per-test render cost. Each test's map operations are sequential within its browser — more browsers don't make individual tests faster, they just starve each other.

## When to Apply

- Any project running Playwright (or Cypress, or Selenium) against a WebGL-intensive library
- The diagnostic fingerprint:
  - Random different tests fail each run (never the same set)
  - All failures are timeouts, not assertion mismatches
  - Every failing test passes 100% when run in isolation (workers=1)
  - Reducing worker count reduces failure rate roughly linearly
  - Total suite wall-clock time barely changes with worker count (the "flat runtime" signal)
- Also applies to non-WebGL GPU-heavy pages (CSS `will-change: transform` with many composited layers, heavy Canvas 2D, WebGPU)

## Examples

**Before** (`playwright.config.ts`):
```ts
export default defineConfig({
  timeout: 4_000,
  expect: { timeout: 2_000 },
  workers: 8,
  projects: [
    { name: 'chromium-mobile',  use: { ...devices['Desktop Chrome'],  viewport: { width: 390,  height: 844 } } },
    { name: 'chromium-tablet',  use: { ...devices['Desktop Chrome'],  viewport: { width: 800,  height: 900 } } },
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'],  viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-mobile',    use: { ...devices['Desktop Safari'],  viewport: { width: 390,  height: 844 } } },
    { name: 'webkit-tablet',    use: { ...devices['Desktop Safari'],  viewport: { width: 800,  height: 900 } } },
    { name: 'webkit-desktop',   use: { ...devices['Desktop Safari'],  viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: 'npm run build && astro preview --port 4322',
  },
});
// Result: ~108/322 failures (33%), 5.3 min total
```

**After**:
```ts
export default defineConfig({
  timeout: 8_000,
  expect: { timeout: 4_000 },
  workers: 2,
  projects: [
    { name: 'chromium-mobile',  use: { ...devices['Desktop Chrome'],  viewport: { width: 390,  height: 844 } } },
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'],  viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-desktop',   use: { ...devices['Desktop Safari'],  viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: 'npm run build && npx serve dist -l 4322',
  },
});
// Result: ~3/322 failures (<1%), 5.4 min total — same runtime, 97% fewer flakes
```

**Empirical measurements from this project:**

| Workers | Failures | Rate | Total time |
|---------|----------|------|------------|
| 8 | 108/322 | 33% | 5.3 min |
| 4 | 16/322 | 5% | 5.3 min |
| 2 | 3/322 | <1% | 5.4 min |
| 1 | 0/322 | 0% | ~5.7 min |

## Related

- `playwright.config.ts` — the config where these changes are applied, with inline comments explaining each choice
- `docs/review.md` § 10 — earlier partial diagnosis attributing flakes to `waitForTimeout` usage (secondary contributor, not root cause)
- `docs/expectations.md` — project test philosophy: Vitest for pure logic, Playwright for browser behavior; "Tests that assert pixel-level positions during animations are deleted on sight"

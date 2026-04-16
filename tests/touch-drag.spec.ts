import { test, expect, type Page } from '@playwright/test';

// Local waitForMapReady with a more forgiving timeout than helpers.ts —
// this spec overrides viewport inside describe blocks, and the resulting
// layout reflow on first paint can push past the 1500ms default when the
// preview server and workers are under load.
async function waitForMapReady(page: Page) {
  await page.waitForSelector('.locator__map', { timeout: 5000 });
  await page.waitForSelector('.cafe-pin', { state: 'attached', timeout: 5000 });
  await page.waitForFunction(
    () => (document.getElementById('cafe-count')?.textContent ?? '').length > 0,
    null,
    { timeout: 5000 },
  );
  // MapLibre's initial fitBounds / panTo completes synchronously under
  // reducedMotion, but the interaction handlers won't accept user drags
  // until `!map.isMoving() && !map.isZooming()`. Without this, the first
  // drag of a test can silently land during the settling tick and produce
  // a "drag did nothing" false positive.
  // Wait for MapLibre's `idle` event — it fires when the last frame is
  // fully rendered with no source / style / animation work pending. This
  // is the only durable "map is truly done" signal. isMoving()/isZooming()
  // can flip false for a frame between the first-frame commit of a
  // fitBounds and the following animation frames, producing a window in
  // which the first user drag races with the in-flight camera change.
  // Diagnostic runs showed the first drag silently co-opted by an
  // in-flight fitBounds zoom change (zoom 11 → 5 mid-drag), which is the
  // exact pattern that made tests intermittently report "drag did
  // nothing" at phone-landscape and tablet-portrait.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const m = (window as unknown as { __locatorMap: {
      loaded(): boolean; isMoving(): boolean;
      once(e: 'idle', cb: () => void): void;
    } }).__locatorMap;
    if (m.loaded() && !m.isMoving()) { resolve(); return; }
    m.once('idle', () => resolve());
  }));
}

// Reproduce and guard against the "every-other-drag is swallowed as a page
// scroll" bug on mobile/tablet. The original cause (captured in the root
// Trace file, which shows TouchStart → several TouchMoves → GestureTapCancel
// + GestureScrollBegin mid-gesture): `.map-wrap` had
// `touch-action: pan-x pan-y`, telling the browser's input pipeline that
// single-finger touches on this element are scrollable. Chrome then
// classifies the sequence as a scroll mid-drag — emitting GestureTapCancel
// + GestureScrollBegin — which cancels the tap that MapLibre tracked as the
// drag start. Fix: touch-action: none on .map-wrap.
//
// Coverage strategy:
//
//  * The regression-guard test asserts `touch-action: none` as computed
//    style on .map-wrap at every breakpoint. Cross-browser (Chromium +
//    WebKit). This is the direct, engine-agnostic check on the root cause:
//    if anyone reverts touch-action to pan-x pan-y, every guard fails.
//
//  * The functional drag tests use mouse events (page.mouse.down / move /
//    up) rather than real touch input. MapLibre's drag handler listens to
//    both mouse and touch and does not distinguish them for pan behavior,
//    so mouse drags prove the map responds to a full press-move-release
//    cycle and stays wired up across every viewport. We deliberately do
//    NOT use CDP Input.dispatchTouchEvent — it only works in Chromium, is
//    flaky under Playwright's parallel workers, and masks the clean signal
//    of the guard above. The classifier-level bug the trace captured is
//    Blink-specific, and the guard catches its root cause directly.

// Map readiness + several swipes × several steps + per-swipe rAF dwarfs
// the 4s global cap.
test.describe.configure({ timeout: 90_000 });

type Pt = { x: number; y: number };
type LngLat = { lng: number; lat: number };

// Drive a press-move-release drag. MapLibre's drag handler responds to
// mouse events identically to touch, so this exercises the same pan path
// the user hits.
async function swipe(page: Page, from: Pt, to: Pt, steps = 8) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(
      from.x + (to.x - from.x) * t,
      from.y + (to.y - from.y) * t,
    );
  }
  await page.mouse.up();
  // Two rAFs + a wait-for-idle. One rAF lets MapLibre's mouseup handler
  // commit the new center; the idle check ensures we aren't reading during
  // an inertia-style settle (reducedMotion suppresses animations but
  // MapLibre still flips its isMoving flag for one tick after mouseup).
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
  await page.waitForFunction(() => {
    const m = (window as unknown as { __locatorMap?: { isMoving(): boolean } }).__locatorMap;
    return !!m && !m.isMoving();
  }, null, { timeout: 2000 }).catch(() => { /* best-effort; next center read will reveal the truth */ });
}

async function mapCenter(page: Page): Promise<LngLat> {
  return page.evaluate(() => {
    const m = (window as unknown as { __locatorMap: { getCenter(): LngLat } }).__locatorMap;
    const c = m.getCenter();
    return { lng: c.lng, lat: c.lat };
  });
}

// 1e-5 degree ≈ ~1m at this latitude — below MapLibre's sub-pixel repaint
// noise and well above float jitter. A 100px swipe at city zoom produces
// ~0.001–0.01°, so a real drag clears this bar by 2+ orders of magnitude.
function moved(a: LngLat, b: LngLat) {
  return Math.abs(a.lng - b.lng) > 1e-5 || Math.abs(a.lat - b.lat) > 1e-5;
}

async function mapBox(page: Page) {
  const b = await page.locator('.locator__map').boundingBox();
  if (!b) throw new Error('map not found');
  return b;
}

async function sidebarScrollTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.locator__sidebar');
    return el?.scrollTop ?? 0;
  });
}
async function pageScrollY(page: Page): Promise<number> {
  return page.evaluate(() => window.scrollY);
}

// Viewport matrix covers every layout branch the fix must survive:
//   390x844  phone portrait   — mobile stack, tall map
//   844x390  phone landscape  — mobile stack, very short map (the worst
//                                case the user reported: every-other-drag
//                                still missing after the CSS fix)
//   800x900  tablet portrait  — mobile stack, above the 640 tablet
//                                controls-bar breakpoint
//   1024x768 tablet landscape — desktop grid layout (>=900), sidebar is a
//                                vertical sibling of the map
//   1440x900 desktop          — canonical desktop grid
const viewports = [
  { name: 'phone-portrait',   width: 390,  height: 844 },
  { name: 'phone-landscape',  width: 844,  height: 390 },
  { name: 'tablet-portrait',  width: 800,  height: 900 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'desktop',          width: 1440, height: 900 },
];

for (const vp of viewports) {
  test.describe(`touch drag @ ${vp.name} (${vp.width}x${vp.height})`, () => {
    // test.use applies BEFORE the page is created, so the map initializes
    // at the target viewport — avoids a post-goto reflow that was pushing
    // readiness past the map-pins selector timeout at some sizes.
    test.use({ viewport: { width: vp.width, height: vp.height } });

    // The project matrix (3 viewports × 2 engines) already varies viewport.
    // We're overriding to a custom matrix inside this spec, so run it only
    // once per engine — picking the mobile project per engine arbitrarily.
    test.beforeEach(async ({ page }, testInfo) => {
      const okProjects = new Set(['chromium-mobile', 'webkit-mobile']);
      test.skip(!okProjects.has(testInfo.project.name),
        'touch-drag matrix runs once per engine via the mobile project');
      await page.goto('/');
      await waitForMapReady(page);
    });

    test('regression guard: .map-wrap computes touch-action: none', async ({ page }) => {
      const ta = await page.evaluate(() => {
        const el = document.querySelector('.locator__map');
        return el ? getComputedStyle(el).touchAction : null;
      });
      expect(ta).toBe('none');
    });

    test('single centered drag moves the map center', async ({ page }) => {
      const box = await mapBox(page);
      const before = await mapCenter(page);
      await swipe(
        page,
        { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        { x: box.x + box.width / 2 - 120, y: box.y + box.height / 2 - 40 },
      );
      const after = await mapCenter(page);
      expect(moved(before, after)).toBe(true);
    });

    test('six consecutive drags each move the map (every-other-drag regression)', async ({ page }) => {
      const box = await mapBox(page);
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;

      // Alternate directions so a stuck inertia state can't mask a missed
      // drag by coincidentally landing at the expected center.
      const swipes = [
        { dx: -100, dy: 0   },
        { dx:  100, dy: 0   },
        { dx:    0, dy: -80 },
        { dx:    0, dy:  80 },
        { dx: -90,  dy: -60 },
        { dx:  90,  dy:  60 },
      ];

      let prev = await mapCenter(page);
      const missed: number[] = [];
      for (let i = 0; i < swipes.length; i++) {
        const { dx, dy } = swipes[i];
        await swipe(page, { x: cx, y: cy }, { x: cx + dx, y: cy + dy });
        const now = await mapCenter(page);
        if (!moved(prev, now)) missed.push(i + 1);
        prev = now;
      }
      expect(missed, `drags that did not move the map: ${missed.join(', ') || 'none'}`).toEqual([]);
    });

    test('dragging on the map does not scroll the sidebar/page', async ({ page }) => {
      const box = await mapBox(page);
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;

      const sidebarBefore = await sidebarScrollTop(page);
      const pageBefore = await pageScrollY(page);

      // Vertical swipes are the diagnostic axis — only vertical drags ever
      // looked like a page scroll to the classifier.
      for (let i = 0; i < 4; i++) {
        const dy = i % 2 === 0 ? -90 : 90;
        await swipe(page, { x: cx, y: cy }, { x: cx, y: cy + dy });
      }

      expect(await sidebarScrollTop(page)).toBe(sidebarBefore);
      expect(await pageScrollY(page)).toBe(pageBefore);
    });

    test('drag starting near each edge of the map still moves it', async ({ page }) => {
      const box = await mapBox(page);
      // Inset from the map edges avoids MapLibre's own controls. Bottom
      // gets a wider inset because `.maplibregl-ctrl-bottom-*` (attribution
      // + geolocate) eats ~28px along the bottom edge; starting a drag on
      // an attribution link is correctly ignored by MapLibre and would
      // produce a false positive.
      const topInset = 20;
      const bottomInset = 40;
      const sideInset = 20;
      const starts = [
        { name: 'top',    x: box.x + box.width / 2, y: box.y + topInset },
        { name: 'bottom', x: box.x + box.width / 2, y: box.y + box.height - bottomInset },
        { name: 'left',   x: box.x + sideInset,     y: box.y + box.height / 2 },
      ];
      // 'right' excluded: nav control (top-right) and attribution
      // (bottom-right) flank the whole right edge. We test touch-action
      // routing, not MapLibre's internal hit priority.

      for (const start of starts) {
        const before = await mapCenter(page);
        await swipe(page, start, { x: start.x - 80, y: start.y - 40 });
        const after = await mapCenter(page);
        expect(moved(before, after), `edge=${start.name}`).toBe(true);
      }
    });

    test('drag near the map/sidebar seam does not scroll the sidebar', async ({ page }) => {
      // Stacked layouts (<900): sidebar is below the map, so the risky seam
      // is the map's bottom edge. Grid layout (>=900): sidebar is to the
      // right, so the risky seam is the map's right edge.
      const box = await mapBox(page);
      const isStacked = vp.width < 900;
      // Seam inset clears MapLibre's attribution/controls (~28px along
      // the bottom) while still being "right at the seam" from the user's
      // POV. Without this, a drag starting on an attribution link is
      // correctly ignored by MapLibre, masking the hit-routing question
      // this test actually wants to answer.
      const seamInset = 30;
      const start = isStacked
        ? { x: box.x + box.width / 2,       y: box.y + box.height - seamInset }
        : { x: box.x + box.width - seamInset, y: box.y + box.height / 2 };

      const sidebarBefore = await sidebarScrollTop(page);
      const centerBefore = await mapCenter(page);
      // Swipe INTO the map interior. If the initial hit-test leaks, the
      // sidebar scrolls.
      await swipe(page, start, {
        x: isStacked ? start.x : start.x - 120,
        y: isStacked ? start.y - 120 : start.y,
      });

      expect(await sidebarScrollTop(page), 'sidebar must not scroll on a map-originating drag').toBe(sidebarBefore);
      expect(moved(centerBefore, await mapCenter(page)), 'map must respond to a seam drag').toBe(true);
    });
  });
}

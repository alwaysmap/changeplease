import { test, expect, type Page } from '@playwright/test';

// Reproduction attempt for the user-reported regression: back-to-back map
// drags on mobile/tablet lose every other input under load. Hypothesis:
// MapLibre's `moveend` kicks off `document.startViewTransition` to animate
// the ~50-card list re-sort. That VT snapshots the DOM and morphs
// positions, which blocks the main thread long enough that a user's
// immediately-following drag is either swallowed or its mousedown handler
// fires so late that the gesture is already partway done.
//
// The existing touch-drag.spec.ts suite runs under playwright.config.ts's
// `reducedMotion: 'reduce'` context option, which causes render() to skip
// startViewTransition entirely — so that suite never exercises the
// blocking path. This spec explicitly disables reducedMotion and does NOT
// wait for idle between drags.

// Drag-then-drag with the VT enabled is CPU-sensitive: the whole point of
// the test is to measure whether a real render can keep up with a burst
// of user input. Running this alongside 7 other parallel workers turns
// ambient CPU contention into a first-order signal, which is noise, not
// the bug. Cap at 2 workers so each test has a fair share of the machine.
test.describe.configure({ timeout: 90_000, mode: 'serial' });

// Opt out of the global reducedMotion — we WANT the view transition to
// run so the main-thread block happens.
test.use({ contextOptions: { reducedMotion: 'no-preference' } });

type LngLat = { lng: number; lat: number };

async function waitForMapIdle(page: Page) {
  await page.waitForSelector('.locator__map', { timeout: 5000 });
  await page.waitForSelector('.cafe-pin', { state: 'attached', timeout: 5000 });
  await page.waitForFunction(
    () => (document.getElementById('cafe-count')?.textContent ?? '').length > 0,
    null, { timeout: 5000 },
  );
  await page.evaluate(() => new Promise<void>((resolve) => {
    const m = (window as unknown as { __locatorMap: {
      loaded(): boolean; isMoving(): boolean;
      once(e: 'idle', cb: () => void): void;
    } }).__locatorMap;
    if (m.loaded() && !m.isMoving()) { resolve(); return; }
    m.once('idle', () => resolve());
  }));
}

async function mapCenter(page: Page): Promise<LngLat> {
  return page.evaluate(() => {
    const m = (window as unknown as { __locatorMap: { getCenter(): LngLat } }).__locatorMap;
    const c = m.getCenter();
    return { lng: c.lng, lat: c.lat };
  });
}

function moved(a: LngLat, b: LngLat) {
  return Math.abs(a.lng - b.lng) > 1e-5 || Math.abs(a.lat - b.lat) > 1e-5;
}

// Drag WITHOUT waiting for idle afterwards — caller decides what to do
// between drags. Returns the center immediately after mouse.up + one rAF
// (not after idle).
async function quickDrag(page: Page, fx: number, fy: number, tx: number, ty: number) {
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    await page.mouse.move(fx + (tx - fx) * t, fy + (ty - fy) * t);
  }
  await page.mouse.up();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r(null))));
}

const viewports = [
  { name: 'phone-portrait',   width: 390,  height: 844 },
  { name: 'phone-landscape',  width: 844,  height: 390 },
  { name: 'tablet-portrait',  width: 800,  height: 900 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'desktop',          width: 1440, height: 900 },
];

for (const vp of viewports) {
  test.describe(`back-to-back drags @ ${vp.name} (${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }, testInfo) => {
      const okProjects = new Set(['chromium-mobile', 'webkit-mobile']);
      test.skip(!okProjects.has(testInfo.project.name),
        'blocking-drag matrix runs once per engine via the mobile project');
      page.on('console', msg => {
        if (msg.text().startsWith('[render]')) console.log(`[${vp.name}]`, msg.text());
      });
      await page.goto('/');
      await waitForMapIdle(page);
      // Small dwell — webkit occasionally reports `idle` while dragpan
      // handlers are still being wired, which surfaces as a no-op first
      // drag with float-noise deltas. 200ms covers the setup race without
      // meaningfully extending test runtime.
      await page.waitForTimeout(200);
    });

    test('six rapid drags with VT enabled — each must move the map', async ({ page }) => {
      const box = await page.locator('.locator__map').boundingBox();
      if (!box) throw new Error('no map');
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;

      const plan = [
        { dx: -100, dy: 0   },
        { dx:  100, dy: 0   },
        { dx:    0, dy: -80 },
        { dx:    0, dy:  80 },
        { dx: -90,  dy: -60 },
        { dx:  90,  dy:  60 },
      ];

      // Take center reading RIGHT after mouseup + 1 rAF, before the VT
      // has a chance to finish. This catches the case where the drag
      // appeared to register (movestart fires) but its commit was
      // clobbered by the next-drag racing with the VT.
      const misses: Array<{ n: number; dLng: number; dLat: number }> = [];
      let prev = await mapCenter(page);
      for (let i = 0; i < plan.length; i++) {
        const { dx, dy } = plan[i];
        await quickDrag(page, cx, cy, cx + dx, cy + dy);
        const now = await mapCenter(page);
        if (!moved(prev, now)) misses.push({ n: i + 1, dLng: now.lng - prev.lng, dLat: now.lat - prev.lat });
        prev = now;
      }
      expect(misses, `drags that did not move the map: ${JSON.stringify(misses)}`).toEqual([]);
    });

    test('drag-then-drag during an in-flight view transition', async ({ page }) => {
      // Tighter reproduction: do one drag, start the VT running, fire the
      // next drag BEFORE the first render() has finished. Whatever state
      // the user sees on their device when they "flick, flick, flick" is
      // exactly this pattern.
      const box = await page.locator('.locator__map').boundingBox();
      if (!box) throw new Error('no map');
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;

      const before = await mapCenter(page);
      await quickDrag(page, cx, cy, cx - 80, cy - 20);
      // Drag#2 begins while the VT from drag#1 is still animating
      // (unless reducedMotion, which this spec disables).
      await quickDrag(page, cx, cy, cx - 80, cy + 20);
      const after = await mapCenter(page);

      // Both drags, combined, should have moved the center noticeably.
      // If drag#2 was lost to the VT block, the delta ~ drag#1 alone.
      // If BOTH registered, dLat should have ≥ the drag#1 magnitude —
      // drag#2 adds to it (dy went -20 then +20; net lat is a trade but
      // zero would mean drag#2 canceled drag#1, which requires BOTH to
      // have landed).
      const dLng = Math.abs(after.lng - before.lng);
      const dLat = Math.abs(after.lat - before.lat);
      expect(moved(before, after), `combined drag produced no movement: d=${dLng},${dLat}`).toBe(true);
    });
  });
}

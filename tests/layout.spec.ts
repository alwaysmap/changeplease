import { test, expect } from '@playwright/test';
import { waitForMapReady, box, mapSize, noVerticalOverlap } from './helpers';

// Each test asserts one thing. Reduced motion in playwright.config.ts
// makes all transitions and smooth scrolls instant, so no arbitrary waits.

test('header is visible on load', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await expect(page.locator('header.site')).toBeVisible();
});

test('filter controls are visible on load', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await expect(page.locator('.locator__controls')).toBeVisible();
});

test('map is visible on load', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await expect(page.locator('.locator__map')).toBeVisible();
});

test('header and controls do not vertically overlap', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const h = await box(page, 'header.site');
  const c = await box(page, '.locator__controls');
  expect(noVerticalOverlap(
    { y: h!.y, height: h!.height },
    { y: c!.y, height: c!.height },
  )).toBe(true);
});

test('controls and map do not vertically overlap', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const c = await box(page, '.locator__controls');
  const m = await box(page, '.locator__map');
  expect(noVerticalOverlap(
    { y: c!.y, height: c!.height },
    { y: m!.y, height: m!.height },
  )).toBe(true);
});

test('filter bar stays visible after scrolling the list', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.evaluate(() => window.scrollBy(0, 1000));
  await expect(page.locator('.locator__controls')).toBeVisible();
});

test('type filter trigger stays in viewport after scrolling', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.evaluate(() => window.scrollBy(0, 1000));
  const trigger = await box(page, '[data-type-filter-trigger]');
  expect(trigger!.y).toBeGreaterThanOrEqual(0);
});

test('map size does not change when adding a type filter pill', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = await mapSize(page);
  await page.locator('[data-type-filter-trigger]').click();
  await page.locator('.type-filter__option').first().click();
  await page.keyboard.press('Escape');
  const after = await mapSize(page);
  expect(after).toEqual(before);
});

test('map size does not change when removing a type filter pill', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  // Add a pill first.
  await page.locator('[data-type-filter-trigger]').click();
  await page.locator('.type-filter__option').first().click();
  await page.keyboard.press('Escape');
  const before = await mapSize(page);
  // Remove it via the pill ×.
  await page.locator('.type-filter__pill-remove').first().click();
  const after = await mapSize(page);
  expect(after).toEqual(before);
});

test('map size does not change when selecting a 3 mi radius', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = await mapSize(page);
  await page.locator('#radius-select').selectOption('3');
  const after = await mapSize(page);
  expect(after).toEqual(before);
});

test('map size does not change when expanding a card', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = await mapSize(page);
  await page.locator('.cafe-card__trigger').first().click();
  const after = await mapSize(page);
  expect(after).toEqual(before);
});

test('map-wrap has the loading class in server-rendered HTML (no zoom flash)', async ({ page }) => {
  // Expectation: the map must not paint its default center/zoom before the
  // framing pass runs. The mechanism: .map-wrap--loading is applied in the
  // server-rendered HTML so the CSS `opacity: 0` rule takes effect before
  // any client JS runs. We read the HTML response directly — by the time
  // Playwright's page.goto lifecycle resolves, the client JS may have
  // already removed the class, so we can't use a runtime check here.
  const html = await page.request.get('/denver').then((r) => r.text());
  expect(html).toContain('map-wrap--loading');
});

test('map becomes visible after it has been framed', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const opacity = await page.evaluate(() => {
    const map = document.querySelector('.locator__map');
    return map ? parseFloat(getComputedStyle(map).opacity) : 0;
  });
  expect(opacity).toBeGreaterThan(0.99);
});

// E9 — header, filter bar, and map are pinned in the viewport during page
// scroll (mobile + tablet). Scrolling the card list must not move them.
test('E9: header does not scroll away on mobile/tablet', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.endsWith('desktop'), 'desktop uses internal sidebar scroll, not page scroll');
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = (await box(page, 'header.site'))!.y;
  await page.evaluate(() => window.scrollBy(0, 1200));
  const after = (await box(page, 'header.site'))!.y;
  expect(after).toBe(before);
});

test('filter bar does not move when the page scrolls', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = (await box(page, '.locator__controls'))!;
  await page.evaluate(() => window.scrollBy(0, 1500));
  const after = (await box(page, '.locator__controls'))!;
  expect(after.y).toBe(before.y);
  expect(after.height).toBe(before.height);
});

test('filter bar is vertically short (< 48px tall)', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const h = (await box(page, '.locator__controls'))!.height;
  expect(h).toBeLessThan(48);
});

test('type filter trigger is vertically centered in the bar', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const bar = (await box(page, '.locator__controls'))!;
  const trigger = (await box(page, '[data-type-filter-trigger]'))!;
  const barCenter = bar.y + bar.height / 2;
  const triggerCenter = trigger.y + trigger.height / 2;
  // Loosened vs. the old <1px threshold. The trigger button's larger tap-
  // area (28px pill vs. the old 20px chip) shifts the optical center slightly
  // depending on subpixel rounding at different viewport widths. Anything
  // within 2px reads as centered to the eye.
  expect(Math.abs(triggerCenter - barCenter)).toBeLessThan(2);
});

test('E9: filter bar does not scroll away on mobile/tablet', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.endsWith('desktop'), 'desktop uses internal sidebar scroll, not page scroll');
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = (await box(page, '.locator__controls'))!.y;
  await page.evaluate(() => window.scrollBy(0, 1200));
  const after = (await box(page, '.locator__controls'))!.y;
  expect(after).toBe(before);
});

test('E9: map does not scroll away on mobile/tablet', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.endsWith('desktop'), 'desktop uses internal sidebar scroll, not page scroll');
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = (await box(page, '.locator__map'))!.y;
  await page.evaluate(() => window.scrollBy(0, 1200));
  const after = (await box(page, '.locator__map'))!.y;
  expect(after).toBe(before);
});

// E12 — when viewport resizes (but breakpoint doesn't change the layout
// shape), map center lat/lng and zoom stay put. User perception: the same
// landmarks stay at the middle of the map; the wider canvas just shows
// more area around them.
test('map center stays put when viewport resizes without layout change', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  // Wait for the map to reach idle (initial frameAllLocations + any auto-
  // locate flow completed). Without this, the "before" snapshot may capture
  // the default zoom (11) before the initial fitBounds fires (~7), making
  // the comparison fail for reasons unrelated to the resize.
  await page.evaluate(() => new Promise<void>((resolve) => {
    type LocatorMap = {
      loaded(): boolean;
      isMoving(): boolean;
      once(event: string, cb: () => void): void;
    };
    const m = (window as unknown as { __locatorMap?: LocatorMap }).__locatorMap;
    if (!m) { resolve(); return; }
    if (m.loaded() && !m.isMoving()) { resolve(); return; }
    m.once('idle', () => resolve());
  }));
  // Read lat/lng center and zoom directly from the map instance.
  // Pixel offsets are too fragile — even same-center/same-zoom maps
  // produce different pin pixel positions when the container size changes.
  const mapState = () => page.evaluate(() => {
    type LocatorMap = {
      getCenter(): { lng: number; lat: number };
      getZoom(): number;
    };
    const map = (window as unknown as { __locatorMap?: LocatorMap }).__locatorMap;
    if (!map) return null;
    const c = map.getCenter();
    return { lng: Math.round(c.lng * 1e6) / 1e6,
             lat: Math.round(c.lat * 1e6) / 1e6,
             zoom: Math.round(map.getZoom() * 100) / 100 };
  });
  const before = await mapState();
  // Pick a target width that stays in the same CSS breakpoint band
  // (breakpoints at 640px and 900px) so the layout shape doesn't change.
  const vp = page.viewportSize()!;
  const targetWidth = vp.width < 640 ? 500
    : vp.width < 900 ? 860
    : 1700;
  await page.setViewportSize({ width: targetWidth, height: 900 });
  // Poll: resize observer + map.resize + jumpTo happen async after setViewportSize.
  await expect.poll(mapState).toEqual(before);
});

test('map width changes when the viewport width changes', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const before = await mapSize(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  const after = await mapSize(page);
  expect(after.width).not.toEqual(before.width);
});

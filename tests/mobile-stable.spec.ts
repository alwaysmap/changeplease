import { test, expect } from '@playwright/test';
import { waitForMapReady } from './helpers';

// These tests encode a hard contract for mobile/tablet (<900px):
//
//  * Card interactions must NOT move or resize the site header, the sticky
//    map container, or the sticky controls bar. Only explicit map-component
//    calls (e.g. pan, zoom) may affect the map's internal state — never
//    its DOM box.
//  * Pop-to-top lands the expanded card below the full sticky stack with
//    the same ~1rem breathing gap that exists above the first card on a
//    fresh page load. No crushing against the map's bottom edge.
//  * The site header renders from the first paint so refreshing the page
//    never shows a blank bar where it should be.
//
// All tests are mobile/tablet-only. Desktop has a different layout (the
// sidebar scrolls instead of the page) and already tested elsewhere.

function mobileOnly(testInfo: { project: { use: { viewport?: { width: number } | null } } }) {
  const vw = testInfo.project.use.viewport?.width ?? 9999;
  test.skip(vw >= 900, 'mobile/tablet only');
}

test('mobile: header/map/controls do not shift when a card is tapped', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  await page.goto('/');
  await waitForMapReady(page);
  await page.evaluate(() => window.scrollTo(0, 500));
  await page.waitForTimeout(150);

  const snap = () => page.evaluate(() => {
    const rect = (sel: string) => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { y: Math.round(r.y), h: Math.round(r.height) };
    };
    return {
      header: rect('header.site'),
      map: rect('.locator__map'),
      controls: rect('.locator__controls'),
    };
  });
  const before = await snap();

  // Pick a mid-list card — one that's currently in the visible portion so
  // the click is realistic. JS-dispatch the click so Playwright's auto-
  // scroll-before-click doesn't shift the page itself.
  const targetSlug = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.cafe-card'))
      .filter((c) => c.style.display !== 'none');
    return cards[5]?.dataset.slug ?? null;
  });
  expect(targetSlug).not.toBeNull();
  await page.evaluate((slug) => {
    const btn = document.querySelector(`.cafe-card[data-slug="${slug}"] .cafe-card__trigger`) as HTMLButtonElement;
    btn.click();
  }, targetSlug);
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
  await page.waitForTimeout(500);

  const after = await snap();
  // Allow 1px of sub-pixel rounding wobble; anything bigger means a real
  // layout shift of an outer container.
  expect(Math.abs(after.header!.y - before.header!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.header!.h - before.header!.h)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.map!.y - before.map!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.map!.h - before.map!.h)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.controls!.y - before.controls!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.controls!.h - before.controls!.h)).toBeLessThanOrEqual(1);
});

test('mobile: tapping a card pops it to the top of the visible list', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  await page.goto('/');
  await waitForMapReady(page);
  await page.evaluate(() => window.scrollTo(0, 500));
  const targetSlug = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.cafe-card'))
      .filter((c) => c.style.display !== 'none');
    return cards[5]?.dataset.slug ?? null;
  });
  await page.locator(`.cafe-card[data-slug="${targetSlug}"] .cafe-card__trigger`).click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
  // The reorder + map pan + moveend-render chain is async; poll rather
  // than sleep so fast runs don't wait 800ms for nothing.
  await expect.poll(async () => page.evaluate(() => {
    for (const c of Array.from(document.querySelectorAll<HTMLElement>('.cafe-card'))) {
      if (c.style.display !== 'none') return c.dataset.slug;
    }
    return null;
  })).toBe(targetSlug);
});

test('mobile: popped-to-top card lands with a visible gap below the map', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  await page.goto('/');
  await waitForMapReady(page);
  await page.evaluate(() => window.scrollTo(0, 500));
  const targetSlug = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.cafe-card'))
      .filter((c) => c.style.display !== 'none');
    return cards[5]?.dataset.slug ?? null;
  });
  await page.locator(`.cafe-card[data-slug="${targetSlug}"] .cafe-card__trigger`).click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
  // Poll the gap — the map-pan + moveend-render chain is async.
  await expect.poll(async () => page.evaluate(() => {
    const map = document.querySelector('.locator__map') as HTMLElement;
    const expanded = document.querySelector('.cafe-card.is-expanded') as HTMLElement;
    if (!map || !expanded) return -1;
    return Math.round(expanded.getBoundingClientRect().top - map.getBoundingClientRect().bottom);
  })).toBeGreaterThanOrEqual(8);
});

test('mobile: gap above first card is identical on fresh load and after a click', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  await page.goto('/');
  await waitForMapReady(page);

  const measureGap = () => page.evaluate(() => {
    const card = document.querySelector('.cafe-list > .cafe-card:not([style*="display: none"])') as HTMLElement | null;
    const map = document.querySelector('.locator__map') as HTMLElement | null;
    if (!card || !map) return null;
    return Math.round(card.getBoundingClientRect().top - map.getBoundingClientRect().bottom);
  });

  const fresh = await measureGap();
  expect(fresh).not.toBeNull();

  // Pick a mid-list card and tap it.
  const targetSlug = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.cafe-card'))
      .filter((c) => c.style.display !== 'none');
    return cards[3]?.dataset.slug ?? null;
  });
  await page.locator(`.cafe-card[data-slug="${targetSlug}"] .cafe-card__trigger`).click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
  await expect.poll(async () => page.evaluate(() => {
    const first = document.querySelector('.cafe-list > .cafe-card:not([style*="display: none"])') as HTMLElement | null;
    return first?.dataset.slug ?? null;
  })).toBe(targetSlug);
  const afterClick = await measureGap();

  // The gap users see above the first card must be the same shape whether
  // the list is fresh-loaded or has just scrolled a newly-active card to
  // the top. Earlier, the UA-default 1em ul margin-block lived inside the
  // sidebar's scroll container, so fresh load had margin+padding but any
  // scroll ate the margin and snapped the gap smaller.
  expect(Math.abs(afterClick! - fresh!)).toBeLessThanOrEqual(1);
});

test('mobile: site header is visible from first paint on refresh', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  // Fail fast on anything that would render-block the page (render-blocking
  // stylesheets from third parties were the original cause of the "header
  // disappears on refresh" report). The header's server-rendered HTML is
  // always present — we check that it's visibly painted without waiting
  // on network.
  await page.route('https://fonts.googleapis.com/**', async (route) => {
    // Simulate a very slow font CDN — if Google Fonts is render-blocking,
    // this stalls first paint and the header is invisible for seconds.
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
  });
  const nav = page.goto('/', { waitUntil: 'domcontentloaded' });
  // As soon as DOMContentLoaded fires, the header must be visible even if
  // the fonts stylesheet is still pending. One assertion, early.
  await nav;
  const rect = await page.evaluate(() => {
    const h = document.querySelector('header.site') as HTMLElement | null;
    if (!h) return null;
    const r = h.getBoundingClientRect();
    const cs = getComputedStyle(h);
    return {
      y: r.y, h: r.height,
      display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
    };
  });
  expect(rect).not.toBeNull();
  expect(rect!.display).not.toBe('none');
  expect(rect!.visibility).not.toBe('hidden');
  expect(parseFloat(rect!.opacity)).toBeGreaterThan(0);
  expect(rect!.h).toBeGreaterThan(0);
});

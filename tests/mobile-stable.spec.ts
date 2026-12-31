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
  await page.goto('/denver');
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
  await page.goto('/denver');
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
  await page.goto('/denver');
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
  await page.goto('/denver');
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

test('landscape phone: first card is clickable even with a short viewport', async ({ browser }, testInfo) => {
  mobileOnly(testInfo);
  // Landscape phone (844 × 390) is the tightest real-device case. The
  // user contract: we can't guarantee the first card is fully visible,
  // but we must guarantee at least a 44×44 tap target is visible so the
  // user can open it. Earlier, header + controls + map + footer left
  // under a full card's worth of room for the list.
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const p = await ctx.newPage();
  await p.goto('/denver');
  await waitForMapReady(p);
  const m = await p.evaluate(() => {
    const first = document.querySelector('.cafe-list > .cafe-card:not([style*="display: none"])') as HTMLElement | null;
    if (!first) return null;
    const r = first.getBoundingClientRect();
    return {
      top: r.top,
      height: r.height,
      visibleHeight: Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0)),
    };
  });
  await ctx.close();
  expect(m).not.toBeNull();
  // WCAG 2.5.5 tap target minimum: 44px square.
  expect(m!.visibleHeight).toBeGreaterThanOrEqual(44);
});

test('mobile: card list fills all available space between map and footer', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  await page.goto('/denver');
  await waitForMapReady(page);
  // The list is the scroll container; the footer is compact (see
  // global.css: padding: 2px on mobile) but visible. The sidebar's bottom
  // must sit right against the footer's top — no dead band. Earlier,
  // footer.margin-top (3rem) + main.padding-bottom (2rem) stole ~80px
  // and cut off the bottom of any card sitting at the scrollport end.
  const m = await page.evaluate(() => {
    const sidebar = document.querySelector('.locator__sidebar') as HTMLElement | null;
    const footer = document.querySelector('footer.site') as HTMLElement | null;
    if (!sidebar || !footer) return null;
    return {
      sidebarBottom: sidebar.getBoundingClientRect().bottom,
      footerTop: footer.getBoundingClientRect().top,
    };
  });
  expect(m).not.toBeNull();
  // At most 2px of sub-pixel rounding between list bottom and footer top.
  expect(Math.abs(m!.footerTop - m!.sidebarBottom)).toBeLessThanOrEqual(2);
});

test('mobile: cafe-search dropdown results are visible below the input', async ({ page }, testInfo) => {
  mobileOnly(testInfo);
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('#cafe-search-input').fill('coffee');
  await expect(page.locator('.cafe-search__result').first()).toBeAttached();
  // Stronger contract than just "laid out in-viewport": the dropdown must
  // actually paint on top — not be hidden behind the sibling map. A prior
  // `view-transition-name` on .locator__controls created a stacking
  // context that trapped the absolutely-positioned dropdown inside
  // controls' paint layer, and the sibling .locator__map (coming after
  // controls in document order) painted on top. User typed "coff" and
  // saw an empty search. elementFromPoint is the ground-truth check.
  const m = await page.evaluate(() => {
    const r = document.querySelector('.cafe-search__result') as HTMLElement | null;
    if (!r) return null;
    const rect = r.getBoundingClientRect();
    const cx = Math.floor(rect.left + rect.width / 2);
    const cy = Math.floor(rect.top + rect.height / 2);
    const hit = document.elementFromPoint(cx, cy);
    return {
      width: rect.width, height: rect.height,
      inViewport: rect.bottom > 0 && rect.top < window.innerHeight
        && rect.right > 0 && rect.left < window.innerWidth,
      hitIsResult: !!hit && (hit === r || r.contains(hit) || hit.closest('.cafe-search__result') === r),
      hitTag: hit?.tagName.toLowerCase(),
      hitClass: hit?.className,
    };
  });
  expect(m).not.toBeNull();
  expect(m!.height).toBeGreaterThanOrEqual(20);
  expect(m!.inViewport).toBe(true);
  expect(m!.hitIsResult).toBe(true);
});

test('map pins render at distinct positions, not stacked vertically in flow', async ({ page }) => {
  // Regression guard: `.cafe-pin` used to declare `position: relative`,
  // which beat MapLibre's `.maplibregl-marker { position: absolute }` in
  // the cascade once maplibre-gl.css moved into our bundle (before the
  // move, the external <link> was declared after our CSS and won). With
  // the override in place, markers took flow space instead of being
  // positioned by their inline `transform: translate(Xpx, Ypx)`, so the
  // canvas container grew to ~3000px tall and every pin stacked into a
  // single column below the map. This test rejects either failure mode.
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const cc = document.querySelector('.maplibregl-canvas-container') as HTMLElement | null;
    const markers = Array.from(document.querySelectorAll<HTMLElement>('.maplibregl-marker'));
    const positions = new Set(markers.map((el) => getComputedStyle(el).position));
    const xs = new Set(markers.slice(0, 20).map((el) => Math.round(el.getBoundingClientRect().x)));
    return {
      containerHeight: cc?.getBoundingClientRect().height ?? 0,
      markerCount: markers.length,
      positionValues: Array.from(positions),
      uniqueX: xs.size,
    };
  });
  expect(m.markerCount).toBeGreaterThan(5);
  // All markers must be absolutely positioned (the contract MapLibre relies
  // on). If a single one is relative the whole canvas container collapses.
  expect(m.positionValues).toEqual(['absolute']);
  // Markers are geographically diverse enough that at least half the
  // sampled ones sit at distinct x-coordinates. If they all stacked
  // vertically we'd see uniqueX === 1.
  expect(m.uniqueX).toBeGreaterThan(5);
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
  const nav = page.goto('/denver', { waitUntil: 'domcontentloaded' });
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

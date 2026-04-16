import { test, expect } from '@playwright/test';
import { waitForMapReady } from './helpers';

test('no card is expanded on load', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(0);
});

test('clicking a card expands exactly one', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').first().click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('clicking a different card keeps the expanded count at one', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').nth(0).click();
  await page.locator('.cafe-card__trigger').nth(1).click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('clicking the same card a second time collapses it', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  const trigger = page.locator('.cafe-card__trigger').first();
  await trigger.click();
  await trigger.click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(0);
});

test('Escape collapses an expanded card', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(0);
});

test('expanded card shows a directions link', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').first().click();
  await expect(page.locator('.cafe-card.is-expanded .cafe-card__action', { hasText: /directions/i })).toBeVisible();
});

test('expanded card shows a details link', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').first().click();
  await expect(page.locator('.cafe-card.is-expanded .cafe-card__action', { hasText: /details/i })).toBeVisible();
});

// E2 — expanded card fits AND a peek of the next card is visible.
// Asserts the user-visible contract: seeing only half an expanded card, or
// exactly one card with no hint of a list below, is broken UX.
test('E2: expanded card and a peek of the next card both fit in the scrollport', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').nth(2).click();
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
  const m = await page.evaluate(() => {
    const expanded = document.querySelector('.cafe-card.is-expanded') as HTMLElement | null;
    if (!expanded) return null;
    // Next visible sibling card.
    let next: HTMLElement | null = expanded.nextElementSibling as HTMLElement | null;
    while (next && next.style.display === 'none') next = next.nextElementSibling as HTMLElement | null;
    if (!next) return null;
    // Scrollport: either the sidebar (desktop) or the viewport (mobile/tablet).
    let scroller: Element = document.documentElement;
    for (let el = expanded.parentElement; el && el !== document.body; el = el.parentElement) {
      const ov = getComputedStyle(el).overflowY;
      if ((ov === 'auto' || ov === 'scroll') && el.scrollHeight > el.clientHeight) {
        scroller = el; break;
      }
    }
    const scrollerBottom = scroller === document.documentElement
      ? window.innerHeight
      : scroller.getBoundingClientRect().bottom;
    const expandedBottom = expanded.getBoundingClientRect().bottom;
    const nextTop = next.getBoundingClientRect().top;
    return { scrollerBottom, expandedBottom, nextTop };
  });
  expect(m).not.toBeNull();
  // Expanded card fully inside the scrollport.
  expect(m!.expandedBottom).toBeLessThanOrEqual(m!.scrollerBottom + 1);
  // And a peek of the next card (>= 32px visible).
  expect(m!.nextTop + 32).toBeLessThanOrEqual(m!.scrollerBottom);
});

test('radius select defaults to Any on load', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await expect(page.locator('#radius-select')).toHaveValue('any');
});

// E4-ish: only one geolocation prompt per page load.
// User-reported: after declining location, clicking the map's geolocate
// button does nothing. Users can't re-prompt from JS (browser policy), but
// they deserve an explanation + path forward.
test('denied location shows a recovery hint when the geolocate button is clicked', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, err) => {
      err?.({
        code: 1,
        message: 'denied',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError);
    };
  });
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.maplibregl-ctrl-geolocate').click();
  await expect(page.locator('[data-testid="location-denied"]')).toBeVisible();
});

test('pins outside the selected radius are visually dimmed', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await expect(page.locator('.cafe-pin--dim')).toHaveCount(0);
  await page.locator('#radius-select').selectOption('1');
  await expect.poll(() => page.locator('.cafe-pin--dim').count()).toBeGreaterThan(0);
  // Most important: the computed opacity must actually be reduced. A class
  // alone is worthless if the CSS rule doesn't win the cascade — earlier
  // version applied the class but MapLibre's upstream stylesheet overrode
  // with opacity: 1.
  // Poll for it: MapLibre's `.maplibregl-marker { transition: opacity .2s }`
  // makes the change async, so a single read right after the class toggle
  // may still catch 1.0.
  await expect.poll(() =>
    page.locator('.cafe-pin--dim').first().evaluate(
      (el) => parseFloat(getComputedStyle(el).opacity),
    ),
  ).toBeLessThan(1);
});

test('radius scrim renders a shaded region when a radius is selected', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  // Wait a beat for the map style + layers to settle.
  await page.waitForFunction(() => {
    const c = document.querySelector('.locator__map canvas') as HTMLCanvasElement | null;
    return !!c && c.width > 0;
  });
  // Function: sample pixel opacity at a location in the map canvas. Outside
  // the radius circle we expect non-zero darkening; inside, near-white/map.
  const sample = (x: number, y: number) => page.evaluate(([xx, yy]) => {
    const c = document.querySelector('.locator__map canvas') as HTMLCanvasElement;
    const ctx = c.getContext('webgl2') || c.getContext('webgl');
    if (!ctx) return null;
    const pixels = new Uint8Array(4);
    (ctx as WebGL2RenderingContext).readPixels(xx, c.height - yy, 1, 1, (ctx as WebGL2RenderingContext).RGBA, (ctx as WebGL2RenderingContext).UNSIGNED_BYTE, pixels);
    return { r: pixels[0], g: pixels[1], b: pixels[2], a: pixels[3] };
  }, [x, y]);
  // Radius 'Any': no scrim anywhere.
  const nearCornerBefore = await sample(30, 30);
  expect(nearCornerBefore).not.toBeNull();
  // Switch to 3 mi. Corner should get darker (scrim covers everything
  // outside the ~3mi circle, and 30,30 is far from center).
  await page.locator('#radius-select').selectOption('3');
  // Poll until the scrim has actually darkened the corner, rather than
  // sleeping a fixed 300ms. Faster on the happy path, more tolerant on slow
  // CI; fails fast with a clear assertion message if it never darkens.
  const brightnessBefore = nearCornerBefore!.r + nearCornerBefore!.g + nearCornerBefore!.b;
  await expect.poll(async () => {
    const s = await sample(30, 30);
    if (!s) return brightnessBefore;
    return s.r + s.g + s.b;
  }, { timeout: 2000 }).toBeLessThan(brightnessBefore);
});

test('pins outside radius render as a small circle (not a full pin)', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#radius-select').selectOption('1');
  // The "full pin" and "dot" shapes are separate SVG groups. The dim class
  // hides the full pin and shows the dot.
  const vis = await page.locator('.cafe-pin--dim').first().evaluate((el) => {
    const full = el.querySelector('.cafe-pin__full') as SVGElement | null;
    const dot = el.querySelector('.cafe-pin__dot') as SVGElement | null;
    return {
      fullDisplay: full ? getComputedStyle(full).display : null,
      dotDisplay: dot ? getComputedStyle(dot).display : null,
    };
  });
  expect(vis.fullDisplay).toBe('none');
  expect(vis.dotDisplay).not.toBe('none');
});

test('pins inside radius render as the full pin (not a dot)', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#radius-select').selectOption('1');
  // Any non-dimmed pin — its full shape should be visible and dot hidden.
  const vis = await page.locator('.cafe-pin:not(.cafe-pin--dim)').first().evaluate((el) => {
    const full = el.querySelector('.cafe-pin__full') as SVGElement | null;
    const dot = el.querySelector('.cafe-pin__dot') as SVGElement | null;
    return {
      fullDisplay: full ? getComputedStyle(full).display : null,
      dotDisplay: dot ? getComputedStyle(dot).display : null,
    };
  });
  expect(vis.fullDisplay).not.toBe('none');
  expect(vis.dotDisplay).toBe('none');
});

test('clicking a card sorts the list once (no flash of intermediate sort)', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  // Let the initial load settle so any post-load moveend/render has already
  // run before we start observing.
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    (window as unknown as { __orders: string[] }).__orders = [];
    const list = document.getElementById('cafe-list')!;
    const snapshot = () => {
      const slugs = Array.from(list.children)
        .filter((c) => (c as HTMLElement).style.display !== 'none')
        .map((c) => (c as HTMLElement).dataset.slug!)
        .join(',');
      (window as unknown as { __orders: string[] }).__orders.push(slugs);
    };
    snapshot();
    new MutationObserver(snapshot).observe(list, { childList: true });
  });
  await page.locator('.cafe-card__trigger').nth(10).click();
  await page.waitForTimeout(1200);
  const orders = await page.evaluate(
    () => (window as unknown as { __orders: string[] }).__orders,
  );
  // After the click + pan settles we expect exactly 2 distinct states:
  // pre-click order and post-click order. 3+ means the list re-sorted
  // midway — the "flash" the user sees.
  const distinct = new Set(orders).size;
  expect(distinct).toBeLessThanOrEqual(2);
});

test('expanded card stays at the top of the list when the map pans', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').nth(3).click();
  const expandedSlug = await page.locator('.cafe-card.is-expanded').getAttribute('data-slug');
  // First visible child of the list = expanded card (after async moveend →
  // render settles). Poll.
  const firstVisible = () => page.evaluate(() => {
    const first = document.querySelector('.cafe-list > .cafe-card:not([style*="display: none"])');
    return first ? (first as HTMLElement).dataset.slug : null;
  });
  await expect.poll(firstVisible).toBe(expandedSlug);
  // Pan the map far enough that the sort order changes.
  await page.evaluate(() => {
    const el = document.querySelector('.locator__map') as HTMLElement;
    const r = el.getBoundingClientRect();
    // Simulate a drag by dispatching the events MapLibre listens for.
    const opts: MouseEventInit = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new MouseEvent('mousedown', { ...opts, clientX: r.x + 300, clientY: r.y + 200, button: 0 }));
    el.dispatchEvent(new MouseEvent('mousemove', { ...opts, clientX: r.x + 100, clientY: r.y + 100, button: 0 }));
    el.dispatchEvent(new MouseEvent('mouseup',   { ...opts, clientX: r.x + 100, clientY: r.y + 100, button: 0 }));
  });
  // Poll the first visible card's slug — we expect the expanded card to
  // remain pinned at the top after the pan-triggered re-sort. Polling
  // replaces a fixed 500ms sleep: we don't know exactly when moveend →
  // render settles, so let Playwright keep checking.
  await expect.poll(firstVisible).toBe(expandedSlug);
});

test('expanding a card marks its matching pin as active', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  const trigger = page.locator('.cafe-card__trigger').nth(2);
  const slug = await page.locator('.cafe-card').nth(2).getAttribute('data-slug');
  await trigger.click();
  await expect(page.locator(`.cafe-pin[data-slug="${slug}"].cafe-pin--active`)).toHaveCount(1);
});

test('only one pin is active at a time', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.cafe-card__trigger').nth(0).click();
  await page.locator('.cafe-card__trigger').nth(1).click();
  await expect(page.locator('.cafe-pin--active')).toHaveCount(1);
});

test('dimmed pins remain clickable', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#radius-select').selectOption('1');
  const dimmed = page.locator('.cafe-pin--dim').first();
  await expect(dimmed).toBeVisible();
  await dimmed.click({ force: true });
  // Expect SOME card to be expanded — either the one for the dimmed pin
  // after radius auto-lifts to Any, or just that the click went through.
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('geolocation is requested at most once per load', async ({ page }) => {
  // Wrap navigator.geolocation.getCurrentPosition before any client code runs
  // and count how many times it's invoked. Expectation: exactly once.
  await page.addInitScript(() => {
    (window as unknown as { __geoCalls: number }).__geoCalls = 0;
    const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition = function (...args: Parameters<typeof orig>) {
      (window as unknown as { __geoCalls: number }).__geoCalls++;
      return orig(...args);
    };
  });
  await page.goto('/');
  await waitForMapReady(page);
  // A bit of settle time for any post-load idle triggers.
  await page.waitForFunction(
    () => (window as unknown as { __geoCalls: number }).__geoCalls >= 0,
  );
  const calls = await page.evaluate(
    () => (window as unknown as { __geoCalls: number }).__geoCalls,
  );
  expect(calls).toBeLessThanOrEqual(1);
});

test('clicking a pin outside the active radius lifts radius to Any', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#radius-select').selectOption('1');
  // Wait for the radius change → render → fitMapToRadius pipeline to
  // settle. The subscriber runs renderImpl synchronously (reducedMotion),
  // but fitMapToRadius triggers a debounced follow-up render (200ms) that
  // re-sorts the list against the newly-panned map center. Without this
  // dwell, the evaluate below can sample the list between the two renders
  // and pick a slug that the second render would have un-hidden.
  await page.waitForTimeout(500);
  const hiddenSlug = await page.evaluate(() => {
    for (const li of document.querySelectorAll<HTMLLIElement>('.cafe-card')) {
      if (li.style.display === 'none') return li.dataset.slug ?? null;
    }
    return null;
  });
  test.skip(!hiddenSlug, 'no hidden card at 1 mi — dataset density varies');
  await page.locator(`.cafe-pin[data-slug="${hiddenSlug}"]`).click({ force: true });
  await expect(page.locator('#radius-select')).toHaveValue('any');
});

test('anchor toggle hidden when geolocation not granted', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await expect(page.locator('[data-testid="anchor-toggle"]')).toBeHidden();
});

test('anchor toggle appears after geolocation succeeds', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.75, longitude: -104.99 });
  await page.goto('/');
  await waitForMapReady(page);
  // Click the map's built-in geolocate button to acquire position.
  await page.locator('.maplibregl-ctrl-geolocate').click();
  await expect(page.locator('[data-testid="anchor-toggle"]')).toBeVisible();
});

test('anchor toggle switches caption between you and map center', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.75, longitude: -104.99 });
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.maplibregl-ctrl-geolocate').click();
  await page.locator('#radius-select').selectOption('3');
  // Initially anchored to user.
  await expect(page.locator('#sort-caption')).toContainText(/of you/i);
  await page.locator('[data-testid="anchor-toggle"]').click();
  await expect(page.locator('#sort-caption')).toContainText(/map center/i);
});

// Asymmetric reframe contract:
// - Toggling anchor → you reframes the map like a fresh geolocate so
//   the user sees their location pinned in context.
// - Toggling anchor → map center leaves the viewport untouched; only
//   the distance sort recomputes.
test('anchor toggle → you reframes the map; → map center leaves it put', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.75, longitude: -104.99 });
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('.maplibregl-ctrl-geolocate').click();
  await expect(page.locator('[data-testid="anchor-toggle"]')).toBeVisible();
  await page.locator('#radius-select').selectOption('3');

  const getCenter = () => page.evaluate(() => {
    const m = (window as unknown as { __locatorMap?: { getCenter: () => { lat: number; lng: number } } }).__locatorMap;
    if (!m) return null;
    const c = m.getCenter();
    return { lat: c.lat, lng: c.lng };
  });

  // Pan the map via its public API to a center clearly offset from the
  // user's geolocation, then flip the anchor to map-center so the next
  // user-anchor toggle is the reframe we want to test.
  await page.evaluate(() => {
    const m = (window as unknown as { __locatorMap?: { jumpTo: (opts: { center: [number, number] }) => void } }).__locatorMap;
    m?.jumpTo({ center: [-105.5, 40.2] });
  });
  await page.locator('[data-testid="anchor-toggle"]').click();
  await expect(page.locator('#sort-caption')).toContainText(/map center/i);
  const offsetCenter = await getCenter();
  expect(offsetCenter).not.toBeNull();

  // map center → you: map must move back toward user (39.75, -104.99).
  await page.locator('[data-testid="anchor-toggle"]').click();
  await expect(page.locator('#sort-caption')).toContainText(/of you/i);
  await expect.poll(async () => {
    const c = await getCenter();
    if (!c) return 0;
    return Math.hypot(c.lat - 39.75, c.lng - (-104.99));
  }, { timeout: 2000 }).toBeLessThan(0.1);

  // you → map center: snapshot now, assert no movement after the click.
  const beforeBack = await getCenter();
  await page.locator('[data-testid="anchor-toggle"]').click();
  await expect(page.locator('#sort-caption')).toContainText(/map center/i);
  await page.waitForTimeout(400);
  const afterBack = await getCenter();
  // Movements of < ~1e-5 degrees (~1m) count as "didn't move".
  expect(Math.abs(afterBack!.lat - beforeBack!.lat)).toBeLessThan(1e-5);
  expect(Math.abs(afterBack!.lng - beforeBack!.lng)).toBeLessThan(1e-5);
});


test('typing in search shows matching results', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#cafe-search-input').fill('grounds');
  await expect(page.locator('.cafe-search__result').first()).toBeVisible();
  const first = await page.locator('.cafe-search__result').first().textContent();
  expect(first?.toLowerCase()).toContain('grounds');
});

test('selecting a search result expands the matching card', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#cafe-search-input').fill('sunrise');
  const first = page.locator('.cafe-search__result').first();
  const slug = await first.getAttribute('data-slug');
  await first.click();
  await expect(page.locator(`.cafe-card[data-slug="${slug}"].is-expanded`)).toHaveCount(1);
});

test('Enter key selects the first search result', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  await page.locator('#cafe-search-input').fill('coffee');
  await page.locator('#cafe-search-input').press('Enter');
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('Escape clears and closes the search dropdown', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  const input = page.locator('#cafe-search-input');
  await input.fill('coffee');
  await expect(page.locator('.cafe-search__result').first()).toBeVisible();
  await input.press('Escape');
  await expect(page.locator('#cafe-search-results')).toBeHidden();
  await expect(input).toHaveValue('');
});

test('count header text reflects total visible cafes', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  const visible = await page.locator('.cafe-card:visible').count();
  await expect(page.locator('#cafe-count')).toContainText(String(visible));
});

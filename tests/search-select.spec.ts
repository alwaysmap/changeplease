import { test, expect, type Page } from '@playwright/test';
import { waitForMapReady } from './helpers';

// Search → select integration matrix. Covers the starting-state ×
// interaction-mode combinations the selectHit handler has to get right:
//
// Starting states:
//   - no selection, no filters
//   - another card already selected
//   - the same card already selected (idempotent)
//   - type filter excludes the target
//   - radius filter excludes the target
//   - both filters exclude the target
//   - another card selected AND type filter excludes the new target
//
// Interaction modes:
//   - mouse click on the result li
//   - Enter from the input (first result)
//   - ArrowDown + Enter (navigate then commit)
//
// Coverage is deliberately asymmetric: we run the click path across all
// starting states, and the keyboard paths only on a couple (the wiring
// between them is the same `selectHit` call; the keyboard dispatch is
// tested once and the state transitions reuse the click proofs).
//
// All tests run against the dense fixture (via the Playwright config's
// `build:bigdata`) so there's real type variety to exercise filter-lift
// branches. Slugs below are hard-coded to entries that exist in
// public/fixtures/locations.dense.json; if you rebalance the fixture
// you'll need to refresh them.

// Fixture-pinned targets. Slug / name / type must line up with entries in
// public/fixtures/locations.dense.json. Search queries use the `name`
// field (not slug), so the string after // has to be unique enough that
// a fill() finds exactly the target as the top hit.
//
//   sunrise-grounds-denver     name "Sunrise Grounds"  type coffee-shop  0.8mi (inside 1mi radius)
//   kindling-coffee-aurora     name "Kindling Coffee"  type bakery        6.6mi (outside 1mi)
//   park-hill-perch            name "Perch Cafe"       type cafe          3.6mi (outside 1mi)
const COFFEE_SHOP_SLUG = 'sunrise-grounds-denver';
const COFFEE_SHOP_QUERY = 'sunrise';
const BAKERY_SLUG = 'kindling-coffee-aurora';
const BAKERY_QUERY = 'kindling';
const CAFE_SLUG = 'park-hill-perch';
const CAFE_QUERY = 'perch';

async function waitReady(page: Page) {
  await page.goto('/denver');
  await waitForMapReady(page);
}

async function searchFor(page: Page, query: string) {
  const input = page.locator('#cafe-search-input');
  await input.fill(query);
  // results are rendered synchronously on input, but the dropdown shows
  // after the first render pass — wait for at least one result element
  await expect(page.locator('.cafe-search__result').first()).toBeVisible();
  return input;
}

async function clickResultForSlug(page: Page, slug: string) {
  const li = page.locator(`.cafe-search__result[data-slug="${slug}"]`);
  await expect(li).toBeVisible();
  await li.click();
}

async function expectExpanded(page: Page, slug: string) {
  await expect(page.locator(`.cafe-card[data-slug="${slug}"].is-expanded`)).toHaveCount(1);
}

async function expectNotExpanded(page: Page, slug: string) {
  await expect(page.locator(`.cafe-card[data-slug="${slug}"].is-expanded`)).toHaveCount(0);
}

async function selectedPillKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    return Array.from(document.querySelectorAll('.type-filter__pill'))
      .map((li) => (li as HTMLElement).dataset.key ?? '');
  });
}

async function currentRadius(page: Page): Promise<string> {
  return page.evaluate(() => {
    const sel = document.getElementById('radius-select') as HTMLSelectElement | null;
    return sel?.value ?? '';
  });
}

// Helper: apply a type filter via the picker UI (closer to what users do
// than reaching into the store directly).
async function filterByType(page: Page, typeKey: string, typeLabel: string) {
  await page.locator('[data-type-filter-trigger]').click();
  await page.locator(`.type-filter__option[data-key="${typeKey}"]`).click();
  // confirm pill appears before proceeding
  await expect(page.locator(`.type-filter__pill[data-key="${typeKey}"]`)).toBeVisible();
  // close picker by pressing Escape (deterministic across viewports)
  await page.keyboard.press('Escape');
  void typeLabel;
}

async function setRadius(page: Page, value: '1' | '3' | '5' | 'any') {
  await page.locator('#radius-select').selectOption(value);
}

// ---------- Click path ----------

test('click: no selection + no filters → target expanded', async ({ page }) => {
  await waitReady(page);
  await searchFor(page, COFFEE_SHOP_QUERY);
  await clickResultForSlug(page, COFFEE_SHOP_SLUG);
  await expectExpanded(page, COFFEE_SHOP_SLUG);
  // exactly one expansion
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('click: A already selected → picking B expands B and collapses A', async ({ page }) => {
  await waitReady(page);
  // Select A by clicking its card directly (don't go through search first
  // — we want the test setup to not rely on the flow we're testing).
  await page.locator(`.cafe-card[data-slug="${COFFEE_SHOP_SLUG}"] [data-card-trigger]`).click();
  await expectExpanded(page, COFFEE_SHOP_SLUG);

  await searchFor(page, CAFE_QUERY);
  await clickResultForSlug(page, CAFE_SLUG);

  await expectExpanded(page, CAFE_SLUG);
  await expectNotExpanded(page, COFFEE_SHOP_SLUG);
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('click: picking the already-selected card is idempotent', async ({ page }) => {
  await waitReady(page);
  await page.locator(`.cafe-card[data-slug="${COFFEE_SHOP_SLUG}"] [data-card-trigger]`).click();
  await expectExpanded(page, COFFEE_SHOP_SLUG);

  await searchFor(page, COFFEE_SHOP_QUERY);
  await clickResultForSlug(page, COFFEE_SHOP_SLUG);

  await expectExpanded(page, COFFEE_SHOP_SLUG);
  await expect(page.locator('.cafe-card.is-expanded')).toHaveCount(1);
});

test('click: type filter hides target → filter lifts, target expands', async ({ page }) => {
  await waitReady(page);
  await filterByType(page, 'coffee-shop', 'Coffee shop');
  // bakery is hidden under the coffee-shop filter
  await expect(page.locator(`.cafe-card[data-slug="${BAKERY_SLUG}"]`)).toBeHidden();

  await searchFor(page, BAKERY_QUERY);
  await clickResultForSlug(page, BAKERY_SLUG);

  await expectExpanded(page, BAKERY_SLUG);
  // type filter should have been cleared entirely, not extended
  expect(await selectedPillKeys(page)).toEqual([]);
});

test('click: radius filter hides target → radius lifts to any, target expands', async ({ page }) => {
  await waitReady(page);
  // 1-mile radius from the default map center will exclude many dense
  // fixture entries — we pick one and assert it's hidden first.
  await setRadius(page, '1');
  const targetSlug = CAFE_SLUG;
  // If the target happens to be within 1mi of the default center the
  // assertion below fails — in that case pick a farther slug. The dense
  // fixture is spread across Denver metro and rising-roast-lodo sits
  // well outside a 1mi disc from Cherry Creek, the app's default.
  const targetCard = page.locator(`.cafe-card[data-slug="${targetSlug}"]`);
  await expect(targetCard).toBeHidden();

  await searchFor(page, CAFE_QUERY);
  await clickResultForSlug(page, targetSlug);

  await expectExpanded(page, targetSlug);
  expect(await currentRadius(page)).toBe('any');
});

test('click: both filters hide target → both lift, target expands', async ({ page }) => {
  await waitReady(page);
  await setRadius(page, '1');
  await filterByType(page, 'coffee-shop', 'Coffee shop');

  await expect(page.locator(`.cafe-card[data-slug="${BAKERY_SLUG}"]`)).toBeHidden();

  await searchFor(page, BAKERY_QUERY);
  await clickResultForSlug(page, BAKERY_SLUG);

  await expectExpanded(page, BAKERY_SLUG);
  expect(await currentRadius(page)).toBe('any');
  expect(await selectedPillKeys(page)).toEqual([]);
});

test('click: A selected + type filter excludes B → filter clears, A collapses, B expands', async ({ page }) => {
  await waitReady(page);
  // Start with type filter that matches A only.
  await filterByType(page, 'coffee-shop', 'Coffee shop');
  await page.locator(`.cafe-card[data-slug="${COFFEE_SHOP_SLUG}"] [data-card-trigger]`).click();
  await expectExpanded(page, COFFEE_SHOP_SLUG);

  await searchFor(page, BAKERY_QUERY);
  await clickResultForSlug(page, BAKERY_SLUG);

  await expectExpanded(page, BAKERY_SLUG);
  await expectNotExpanded(page, COFFEE_SHOP_SLUG);
  expect(await selectedPillKeys(page)).toEqual([]);
});

// ---------- Keyboard paths ----------

test('Enter: no selection + no filters → first result expands', async ({ page }) => {
  await waitReady(page);
  await page.locator('#cafe-search-input').fill(COFFEE_SHOP_QUERY);
  await page.locator('#cafe-search-input').press('Enter');
  await expectExpanded(page, COFFEE_SHOP_SLUG);
});

test('Enter: type filter hides the top match → filter lifts, match expands', async ({ page }) => {
  await waitReady(page);
  await filterByType(page, 'coffee-shop', 'Coffee shop');

  // Type a name that should only match the filtered-out bakery entry.
  await page.locator('#cafe-search-input').fill(BAKERY_QUERY);
  await expect(page.locator(`.cafe-search__result[data-slug="${BAKERY_SLUG}"]`).first()).toBeVisible();
  await page.locator('#cafe-search-input').press('Enter');

  await expectExpanded(page, BAKERY_SLUG);
  expect(await selectedPillKeys(page)).toEqual([]);
});

// ---------- VT-on regression guard ----------
//
// The rest of the spec runs under the playwright.config default
// `reducedMotion: 'reduce'`, which disables `document.startViewTransition`
// inside `render()` — so the deferred-renderImpl path is never exercised.
// This describe opts out so the filter-lift + immediate cardForSlug
// re-lookup flow runs through the real VT pipeline on engines that have
// it (Chromium 111+, Safari 18+). Without the `render({animate:false})`
// flush in selectHit, the first click after a filter-lift loses the
// expand because renderImpl is deferred to the next tick.

test.describe('VT-on: filter-lift + search-hit must not lose the expand', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('click: type filter hides target, VT-deferred render does not swallow the expand', async ({ page }) => {
    await waitReady(page);
    await filterByType(page, 'bookstore', 'Bookstore');
    await expect(page.locator(`.cafe-card[data-slug="${BAKERY_SLUG}"]`)).toBeHidden();

    await searchFor(page, BAKERY_QUERY);
    await clickResultForSlug(page, BAKERY_SLUG);

    // Both must land on the FIRST search-pick (not after a second try).
    // The assertion uses Playwright's auto-wait, so if the expand happens
    // on a follow-up tick we'd still pass — but we also check the pills
    // are cleared, which only holds if the lift actually completed AND
    // the expand landed in the same user gesture.
    await expectExpanded(page, BAKERY_SLUG);
    expect(await selectedPillKeys(page)).toEqual([]);
  });
});

test('ArrowDown + Enter: navigate then commit the second result', async ({ page }) => {
  await waitReady(page);
  // Query that returns multiple hits so we can navigate past the first.
  const input = page.locator('#cafe-search-input');
  await input.fill('coffee');
  await expect(page.locator('.cafe-search__result').nth(1)).toBeVisible();

  const secondSlug = await page.locator('.cafe-search__result').nth(1).getAttribute('data-slug');
  expect(secondSlug).toBeTruthy();

  await input.press('ArrowDown'); // first
  await input.press('ArrowDown'); // second
  await input.press('Enter');

  await expectExpanded(page, secondSlug!);
});

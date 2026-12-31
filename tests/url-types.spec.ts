import { test, expect } from '@playwright/test';
import { waitForMapReady } from './helpers';

// ?types= URL param: pre-assignable filter state that round-trips via
// history.replaceState. Uses the same dense fixture as the type-filter spec
// (50 locations across coffee-shop, cafe, bakery, other).

test('?types=coffee-shop pre-populates a pill and narrows the list', async ({ page }) => {
  // With 50 locations in the dense fixture split across 4 types, any single
  // type filter narrows the list to fewer than 50 cards. We assert the pill
  // is present and the visible-card count is strictly less than the total
  // card count in the DOM.
  await page.goto('/denver?types=coffee-shop');
  await waitForMapReady(page);

  // Pill present (seed flowed through the store → setSelected subscriber).
  await expect(page.locator('.type-filter__pill[data-key="coffee-shop"]')).toHaveCount(1);

  // List narrowed: fewer visible than total (hidden cards are display:none).
  const visible = await page.locator('.cafe-card:visible').count();
  const total = await page.locator('.cafe-card').count();
  expect(visible).toBeLessThan(total);
  expect(visible).toBeGreaterThan(0);
});

test('?types= composes with ?focus= — both apply independently', async ({ page }) => {
  // Use a slug we know is present in the dense fixture.
  const slug = 'sunrise-grounds-denver';

  await page.goto(`/denver?types=coffee-shop&focus=${slug}`);
  await waitForMapReady(page);

  // Filter is applied (pill present).
  await expect(page.locator('.type-filter__pill[data-key="coffee-shop"]')).toHaveCount(1);

  // Focused card is expanded. focusOnSlug calls expandCard unconditionally,
  // so both params apply independently regardless of whether the focused
  // location's type matches the filter.
  await expect(page.locator(`.cafe-card[data-slug="${slug}"]`)).toHaveClass(/is-expanded/);
});

test('param order does not matter: ?focus=<slug>&types=<k> also works', async ({ page }) => {
  const slug = 'sunrise-grounds-denver';
  await page.goto(`/denver?focus=${slug}&types=coffee-shop`);
  await waitForMapReady(page);

  await expect(page.locator('.type-filter__pill[data-key="coffee-shop"]')).toHaveCount(1);
  await expect(page.locator(`.cafe-card[data-slug="${slug}"]`)).toHaveClass(/is-expanded/);
});

test('changing the filter via UI updates the URL without a history entry', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);

  const historyLenBefore = await page.evaluate(() => window.history.length);

  // Toggle a type via the picker.
  await page.locator('[data-type-filter-trigger]').click();
  const firstOption = page.locator('.type-filter__option').first();
  const key = await firstOption.getAttribute('data-key');
  await firstOption.click();

  // URL now carries ?types=<key>.
  await expect.poll(() => page.url()).toContain(`types=${key}`);

  // No new history entry — history.replaceState was used, not pushState.
  const historyLenAfter = await page.evaluate(() => window.history.length);
  expect(historyLenAfter).toBe(historyLenBefore);
});

test('?types=zebra (unknown key) is silently dropped; no crash; filter empty', async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (err) => pageErrors.push(err));

  await page.goto('/denver?types=zebra');
  await waitForMapReady(page);

  // No pill because "zebra" is not a known type.
  await expect(page.locator('.type-filter__pill')).toHaveCount(0);

  // List is unfiltered (pass-through semantics): at least one card visible.
  expect(await page.locator('.cafe-card:visible').count()).toBeGreaterThan(0);

  // No runtime crashes triggered by the unknown key.
  expect(pageErrors).toHaveLength(0);
});

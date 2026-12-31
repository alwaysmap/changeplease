import { test, expect } from '@playwright/test';
import { waitForMapReady } from './helpers';

// All tests use the dense fixture (50 locations across 4 types — coffee-shop,
// cafe, bakery, other — seeded by tests fixture). The tag-input filter picker
// shows one row per type, with counts reflecting the current viewport +
// radius. Default state (no pills) is pass-through.

test('trigger is visible on load and picker starts closed', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await expect(page.locator('[data-type-filter-trigger]')).toBeVisible();
  await expect(page.locator('[data-type-filter-picker]')).toBeHidden();
  await expect(page.locator('.type-filter__pill')).toHaveCount(0);
});

test('tapping the trigger opens the picker with one row per type', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('[data-type-filter-trigger]').click();
  await expect(page.locator('[data-type-filter-picker]')).toBeVisible();
  // 8 types in the fixtures (public/fixtures/types.json).
  await expect(page.locator('.type-filter__option')).toHaveCount(8);
});

test('selecting a type adds a pill and narrows the list', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const initialCount = await page.locator('.cafe-card:visible').count();
  await page.locator('[data-type-filter-trigger]').click();
  // Click whichever type has the highest count (first row after sort).
  const firstOption = page.locator('.type-filter__option').first();
  const firstKey = await firstOption.getAttribute('data-key');
  await firstOption.click();
  // Pill appears for the selected type.
  await expect(page.locator(`.type-filter__pill[data-key="${firstKey}"]`)).toHaveCount(1);
  // List narrows (fewer visible cards than before).
  await expect.poll(() => page.locator('.cafe-card:visible').count()).toBeLessThan(initialCount);
});

test("removing a pill via its × restores the full list", async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  const initialCount = await page.locator('.cafe-card:visible').count();
  await page.locator('[data-type-filter-trigger]').click();
  const firstOption = page.locator('.type-filter__option').first();
  const key = await firstOption.getAttribute('data-key');
  await firstOption.click();
  // Close the picker so the pill × is reliably reachable (the picker may
  // overlay it on mobile).
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-type-filter-picker]')).toBeHidden();
  // Click the pill's remove button.
  await page.locator(`.type-filter__pill[data-key="${key}"] .type-filter__pill-remove`).click();
  await expect(page.locator('.type-filter__pill')).toHaveCount(0);
  await expect.poll(() => page.locator('.cafe-card:visible').count()).toBe(initialCount);
});

test('Clear all appears with 2+ pills and clears them all', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('[data-type-filter-trigger]').click();
  // Select two types.
  await page.locator('.type-filter__option').nth(0).click();
  await page.locator('.type-filter__option').nth(1).click();
  await expect(page.locator('.type-filter__pill')).toHaveCount(2);
  // Close picker so Clear all is visible inline.
  await page.keyboard.press('Escape');
  const clear = page.locator('[data-type-filter-clear]');
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(page.locator('.type-filter__pill')).toHaveCount(0);
  await expect(clear).toBeHidden();
});

test('single pill does NOT show Clear all', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('[data-type-filter-trigger]').click();
  await page.locator('.type-filter__option').first().click();
  await expect(page.locator('.type-filter__pill')).toHaveCount(1);
  await expect(page.locator('[data-type-filter-clear]')).toBeHidden();
});

test('Esc closes the open picker', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('[data-type-filter-trigger]').click();
  await expect(page.locator('[data-type-filter-picker]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-type-filter-picker]')).toBeHidden();
});

test('clicking the scrim closes the picker', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('[data-type-filter-trigger]').click();
  await expect(page.locator('[data-type-filter-picker]')).toBeVisible();
  await page.locator('[data-type-filter-scrim]').click({ position: { x: 10, y: 10 } });
  await expect(page.locator('[data-type-filter-picker]')).toBeHidden();
});

test('zero-results state shows Clear filters link and dims the map pins', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  // Set a tight radius (1 mi) AND a type to create a likely zero-match window.
  await page.locator('#radius-select').selectOption('1');
  await page.locator('[data-type-filter-trigger]').click();
  // Try each type option until we find one with zero-count in the current view.
  const options = page.locator('.type-filter__option');
  const n = await options.count();
  let matched = false;
  for (let i = 0; i < n; i++) {
    const opt = options.nth(i);
    const countText = (await opt.locator('.type-filter__option-count').textContent()) ?? '';
    if (countText.trim() === '0') {
      await opt.click();
      matched = true;
      break;
    }
  }
  test.skip(!matched, 'dataset has no zero-count type at 1 mi — dataset density varies');
  // Close the picker so its scrim doesn't intercept clicks on the list's
  // empty-state region below.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-type-filter-picker]')).toBeHidden();
  // The empty-state banner + Clear link appear.
  await expect(page.locator('#empty-filter')).toBeVisible();
  await expect(page.locator('#empty-filter-clear')).toBeVisible();
  // Pins dim (opacity < 1 on the map container, CSS handles descendants).
  const mapClass = await page.locator('.locator__map').getAttribute('class');
  expect(mapClass).toContain('locator__map--filtered-empty');
  // Clicking Clear filters clears the pills and restores the list.
  await page.locator('#empty-filter-clear').click();
  await expect(page.locator('.type-filter__pill')).toHaveCount(0);
  await expect(page.locator('#empty-filter')).toBeHidden();
});

test('arrow keys navigate options and Enter toggles', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);
  await page.locator('[data-type-filter-trigger]').click();
  // TypeFilter focuses the first option inside requestAnimationFrame — wait
  // deterministically for focus to land before sending ArrowDown / Enter so
  // slower WebKit frames never drop the keypress.
  const options = page.locator('.type-filter__option');
  await expect(options.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  // One pill appears for the second option.
  await expect(page.locator('.type-filter__pill')).toHaveCount(1);
});

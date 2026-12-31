import { test, expect } from '@playwright/test';
import { waitForMapReady } from './helpers';

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  const horiz = a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5;
  const vert = a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
  return horiz && vert;
}

test('map reveals and renders pins even when external tile requests fail (never stuck on Locating)', async ({ page }) => {
  // Simulate an offline/blocked external tile server (e.g., OpenFreeMap blocked or slow)
  // so MapLibre never fires a clean tile 'load' event.
  await page.route('**://tiles.openfreemap.org/**', (route) => route.abort('failed'));

  await page.goto('/denver');
  await waitForMapReady(page);

  const mapEl = page.locator('#map');
  // Verify deterministic component state: loading class cleared, pending overlay hidden, pins visible.
  await expect(mapEl).not.toHaveClass(/map-wrap--loading/);
  await expect(page.locator('.map-wrap__pending')).toBeHidden();
  await expect(page.locator('.cafe-pin').first()).toBeVisible();
});

test('Filter by type button does not overlap Within control on narrow mobile viewports', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);

  const controlsBox = await page.locator('.locator__controls').boundingBox();
  const triggerBox = await page.locator('.type-filter__trigger').boundingBox();
  const radiusBox = await page.locator('.radius-select').boundingBox();

  expect(controlsBox).not.toBeNull();
  expect(triggerBox).not.toBeNull();
  expect(radiusBox).not.toBeNull();
  expect(controlsBox!.height).toBeLessThan(48);
  expect(rectsOverlap(triggerBox!, radiusBox!)).toBe(false);
});

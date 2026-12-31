import type { Page } from '@playwright/test';

/** Wait for the map and the locator's setup to be complete. Pin attachment
 *  alone isn't enough — card click handlers bind after pins, so we wait
 *  for the cafe-count text to populate, which only happens after the first
 *  render() runs (i.e. all setup is done). */
export async function waitForMapReady(page: Page) {
  await page.waitForSelector('.locator__map', { timeout: 3000 });
  await page.waitForSelector('.cafe-pin', { state: 'attached', timeout: 3000 });
  await page.waitForFunction(
    () => (document.getElementById('cafe-count')?.textContent ?? '').length > 0,
    null,
    { timeout: 3000 },
  );
  await page.waitForSelector('#map:not(.map-wrap--loading)', { timeout: 4000 });
}

/** Box for any element matching the selector; null if absent. */
export async function box(page: Page, selector: string) {
  return page.locator(selector).first().boundingBox();
}

/** Dimensions of the map's rendered box — the primary "did it resize?" signal. */
export async function mapSize(page: Page) {
  const b = await box(page, '.locator__map');
  if (!b) throw new Error('map not found');
  return { width: Math.round(b.width), height: Math.round(b.height) };
}

/** Assert two rects don't overlap vertically — used for sticky-overlap checks. */
export function noVerticalOverlap(
  a: { y: number; height: number },
  b: { y: number; height: number },
) {
  return a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
}


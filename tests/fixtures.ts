import { test as base, expect } from '@playwright/test';

// Minimal valid MapLibre style JSON so MapLibre fires `load` immediately in <20ms
// without downloading or CPU-rendering dozens of live vector tiles on Linux WebKit.
// `tests/basemap.spec.ts` imports directly from `@playwright/test` so real live
// basemap tiles are still tested end-to-end.
const OFFLINE_STYLE_JSON = JSON.stringify({
  version: 8,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#f4efe6' },
    },
  ],
});

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route(/^https:\/\/tiles\.openfreemap\.org\//, (route) => {
      if (route.request().url().includes('/styles/')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: OFFLINE_STYLE_JSON,
        });
      }
      return route.abort();
    });
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
    await use(page);
  },
});

export { expect };
export type { Page } from '@playwright/test';

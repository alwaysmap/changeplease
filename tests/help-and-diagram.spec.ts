import { test, expect } from '@playwright/test';

test.describe('Help Center & Collective visual diagram', () => {
  test('landing page displays responsive Collective vs Business SVG diagram and links to /help', async ({
    page,
  }) => {
    await page.goto('/');

    // Top nav has Help link
    await expect(page.locator('header.site nav a[href="/help"]')).toBeVisible();

    // Responsive diagram renders cleanly within the viewport (no horizontal overflow)
    const figure = page.locator('figure[data-diagram="collective-model"]');
    await expect(figure).toBeVisible();
    const svg = figure.locator('svg');
    await expect(svg).toBeVisible();

    const box = await svg.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(200);
    expect(box!.height).toBeGreaterThan(100);
    if (viewport) {
      expect(box!.width).toBeLessThanOrEqual(viewport.width);
    }

    // Main content links to /help for deeper details
    await expect(page.locator('main a[href="/help"]').first()).toBeVisible();
  });

  test('/help explains Collectives vs Individual Businesses, QR flyers, website maps, and data backups in plain English', async ({
    page,
  }) => {
    const resp = await page.goto('/help');
    expect(resp?.status()).toBe(200);

    await expect(page.locator('main h1')).toContainText(/how .* works/i);
    await expect(page.locator('figure[data-diagram="collective-model"] svg')).toBeVisible();

    const text = ((await page.locator('main').textContent()) ?? '').toLowerCase();
    expect(text).toContain('collective');
    expect(text).toContain('individual business');
    expect(text).toContain('qr');
    expect(text).toContain('backup');
    expect(text).not.toContain('iframe');
    expect(text).not.toContain('multi-tenant');
    expect(text).not.toContain('url slug');
  });

  test('homepage embeds only the /example sample map and Example QR flyer with no visible coalition slugs, and /login signs in as Site Owner', async ({
    page,
  }) => {
    await page.goto('/');
    // Only the fictional /example map is embedded — never a real coalition like /denver
    await expect(page.locator('iframe[src^="/example/embed"]')).toBeVisible();
    await expect(page.locator('iframe[src*="/denver/embed"]')).toHaveCount(0);

    // Sample QR code uses /example and is clearly marked as an Example
    const sampleQr = page.locator('[data-sample-qr]');
    await expect(sampleQr.locator('svg')).toBeVisible();
    await expect(sampleQr).toContainText(/example/i);
    await expect(sampleQr.locator('[data-qr-coalition]')).toContainText(
      'Part of the Riverbend Community Network',
    );
    await expect(sampleQr.locator('[data-qr-url]')).toContainText('/example/location/');
    await expect(sampleQr.locator('a[href^="/example/location/"][href*="/flyer"]')).toBeVisible();

    // No confusing raw coalition slugs (/denver, /example, /your-group) rendered on the landing page
    await expect(page.locator('.slug')).toHaveCount(0);
    await expect(page.locator('.sample-map__caption')).not.toContainText('/example');
    await expect(page.locator('.dir-grid')).not.toContainText('/denver');
    await expect(page.locator('.dir-grid')).not.toContainText('/example');

    // Sign in from top-level /login as Site Owner -> lands directly on /site-owner
    await page.goto('/login');
    await page.getByRole('button', { name: /site owner/i }).click();
    await expect(page).toHaveURL(/\/site-owner$/);
  });
});

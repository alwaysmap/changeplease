import { test, expect } from '@playwright/test';

test.describe('Landing page mobile layout & live /example sample map', () => {
  test('header, hero title, and page stay strictly inside viewport without clipping', async ({
    page,
  }) => {
    await page.goto('/');

    const viewport = page.viewportSize()!;

    // No horizontal overflow at any viewport size
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Brand link stays on a single compact line and inside viewport
    const brandBox = await page.locator('header.site h1 a').boundingBox();
    expect(brandBox).not.toBeNull();
    expect(brandBox!.x).toBeGreaterThanOrEqual(0);
    expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(brandBox!.height).toBeLessThan(36);

    // Every nav link is visible and never clipped off the right edge
    const navLinks = page.locator('header.site nav a');
    const count = await navLinks.count();
    expect(count).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < count; i++) {
      const link = navLinks.nth(i);
      await expect(link).toBeVisible();
      const rect = await link.boundingBox();
      expect(rect).not.toBeNull();
      expect(rect!.x).toBeGreaterThanOrEqual(0);
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport.width + 1);
    }

    // Hero title is well-proportioned on phones (not oversized) and fits inside viewport
    const heroH1 = page.locator('.hero h1');
    await expect(heroH1).toBeVisible();
    const h1Metrics = await heroH1.evaluate((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        fontSize: parseFloat(style.fontSize),
        right: rect.right,
      };
    });
    expect(h1Metrics.right).toBeLessThanOrEqual(viewport.width + 1);
    if (viewport.width <= 420) {
      expect(h1Metrics.fontSize).toBeLessThanOrEqual(28);
    }
  });

  test('landing page embeds the live /example sample map and links to /example', async ({
    page,
  }) => {
    await page.goto('/');

    const iframe = page.locator('iframe[src^="/example/embed"]');
    await expect(iframe).toBeVisible();

    const viewport = page.viewportSize()!;
    const frameBox = await iframe.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(frameBox!.width).toBeGreaterThan(200);
    expect(frameBox!.x + frameBox!.width).toBeLessThanOrEqual(viewport.width + 1);

    // Sample map iframe renders real interactive pins from /example
    const frame = page.frameLocator('iframe[src^="/example/embed"]');
    await expect(frame.locator('.embed-pin').first()).toBeVisible({ timeout: 10_000 });
    await frame.locator('.embed-pin').first().click();
    await expect(frame.locator('#embed-card')).toBeVisible();
    await expect(frame.locator('#embed-card-link')).toHaveAttribute('href', /^\/example\/location\//);

    // Direct link to /example opens the full sample directory map
    await page.locator('.sample-map__open').click();
    await expect(page).toHaveURL(/\/example$/);
    await expect(page.locator('header.site h1 a')).toContainText('Riverbend Community Network');
    await expect(page.locator('.cafe-card').first()).toBeVisible();
  });

  test('tapping an embedded map pin does not reset or jump parent page vertical scroll', async ({
    page,
  }) => {
    await page.goto('/');

    const iframe = page.locator('iframe[src^="/example/embed"]');
    await expect(iframe).toBeVisible();

    const frame = page.frameLocator('iframe[src^="/example/embed"]');
    const pin = frame.locator('.cafe-pin.embed-pin').last();
    await expect(pin).toBeVisible({ timeout: 10_000 });

    // Scroll parent page so the sample map is comfortably positioned in the viewport.
    const targetScrollY = await iframe.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const target = Math.max(0, Math.round(window.scrollY + rect.top - 120));
      window.scrollTo(0, target);
      return window.scrollY;
    });
    expect(targetScrollY).toBeGreaterThan(50);

    // Click the pin via raw mouse coordinates so Playwright does not perform its own scrollIntoView.
    const pinBox = await pin.boundingBox();
    expect(pinBox).not.toBeNull();
    await page.mouse.click(pinBox!.x + pinBox!.width / 2, pinBox!.y + pinBox!.height / 2);

    await expect(frame.locator('.maplibregl-popup #embed-card')).toBeVisible();

    const scrollYAfter = await page.evaluate(() => window.scrollY);
    expect(
      Math.abs(scrollYAfter - targetScrollY),
      `Parent scrollY jumped from ${targetScrollY} to ${scrollYAfter} after tapping embedded pin`,
    ).toBeLessThanOrEqual(2);
  });
});

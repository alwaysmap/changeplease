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
    // Sample map iframe must appear completely above the fold on both mobile and desktop viewports
    expect(frameBox!.y).toBeLessThan(viewport.height);
    expect(frameBox!.y + frameBox!.height).toBeLessThanOrEqual(viewport.height);

    // Pronunciation eyebrow sits lower on the page (below the sample map, not above the hero H1)
    const sampleMapBox = await page.locator('figure.sample-map').boundingBox();
    const eyebrowBox = await page
      .locator('.eyebrow', { hasText: /easy maps/i })
      .boundingBox();
    expect(sampleMapBox).not.toBeNull();
    expect(eyebrowBox).not.toBeNull();
    expect(eyebrowBox!.y).toBeGreaterThanOrEqual(sampleMapBox!.y + sampleMapBox!.height - 1);

    // Sample map iframe renders real interactive pins from /example
    const frame = page.frameLocator('iframe[src^="/example/embed"]');
    await expect(frame.locator('.embed-pin').last()).toBeVisible({ timeout: 10_000 });
    await frame.locator('.embed-pin').last().click();
    await expect(frame.locator('#embed-card')).toBeVisible();
    await expect(frame.locator('#embed-card-link')).toHaveAttribute('href', /^\/example\/location\//);

    // Direct link to /example opens the full sample directory map
    await page.locator('.sample-map__open').click();
    await expect(page).toHaveURL(/\/example$/);
    await expect(page.locator('header.site h1 a')).toContainText('Riverbend Community Network');
    const firstCard = page.locator('.cafe-card').first();
    await expect(firstCard).toBeVisible();

    // Expanding a card and clicking Details must open a real /example/location/<slug> detail page (not 404)
    await firstCard.locator('.cafe-card__trigger').click();
    const detailsLink = firstCard.locator('.cafe-card__action--primary');
    await expect(detailsLink).toHaveAttribute('href', /^\/example\/location\//);
    const detailHref = await detailsLink.getAttribute('href');
    const detailResp = await page.goto(detailHref!);
    expect(detailResp?.status()).toBe(200);
    await expect(page.locator('article.cafe-page')).toBeVisible();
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

  test('embedded map popups toggle and close cleanly and touch-action prevents scroll hijacking', async ({
    page,
  }) => {
    await page.goto('/example/embed?compact=1');

    const mapEl = page.locator('#embed-map');
    await expect(mapEl).toBeVisible();
    const touchAction = await mapEl.evaluate((el) => getComputedStyle(el).touchAction);
    expect(touchAction).toBe('none');

    const pin = page.locator('.cafe-pin.embed-pin').last();
    await expect(pin).toBeVisible({ timeout: 10_000 });

    // Tapping a pin opens its popup; tapping the same pin again closes it.
    await pin.click();
    await expect(page.locator('.maplibregl-popup #embed-card')).toBeVisible();
    await expect(pin).toHaveClass(/cafe-pin--active/);

    await pin.click();
    await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
    await expect(pin).not.toHaveClass(/cafe-pin--active/);

    // Reopen and close via Escape.
    await pin.click();
    await expect(page.locator('.maplibregl-popup #embed-card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
    await expect(pin).not.toHaveClass(/cafe-pin--active/);

    // Reopen and close via the X button.
    await pin.click();
    await expect(page.locator('.maplibregl-popup #embed-card')).toBeVisible();
    await page.locator('.popup__close').click();
    await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
    await expect(pin).not.toHaveClass(/cafe-pin--active/);
  });
});

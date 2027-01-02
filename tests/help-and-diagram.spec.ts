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

    // Hero explains WHY ESE Maps matters (mission, customers, word-of-mouth, funding evidence)
    // instead of a dry technical feature list.
    const heroText = ((await page.locator('.hero').textContent()) ?? '').toLowerCase();
    expect(heroText).toContain('employment social enterprises');
    expect(heroText).toContain('customers');
    expect(heroText).toContain('word-of-mouth');
    expect(heroText).toContain('funders');
    expect(heroText).not.toContain('1-click full backups');
    expect(heroText).not.toContain('cookie-free visit tracking');

    // Measure of success is stated right up front in plain human English, and a clear 3-step How It Works section explains the cycle.
    await expect(page.locator('[data-measure-of-success]')).toBeVisible();
    await expect(page.locator('[data-measure-of-success]')).toContainText(/measure of success|how we measure success/i);
    await expect(page.locator('[data-how-it-works]')).toBeVisible();
    expect(await page.locator('[data-how-it-works] [data-step]').count()).toBe(3);

    const mainText = ((await page.locator('main').textContent()) ?? '').toLowerCase();
    expect(mainText).toContain('easy maps');
    expect(mainText).not.toContain('trustworthy proof connecting');
    expect(mainText).not.toContain('measurable momentum');
    expect(mainText).not.toContain('bot-filtered and deduplicated');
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

    // Sample QR code uses /example, is clearly marked as Example, and shows no raw URL
    const sampleQr = page.locator('[data-sample-qr]');
    await expect(sampleQr.locator('svg')).toBeVisible();
    await expect(sampleQr).toContainText(/example/i);
    await expect(sampleQr.locator('[data-qr-coalition]')).toContainText(
      'Part of the Riverbend Community Network',
    );
    await expect(sampleQr.locator('[data-qr-url]')).toHaveCount(0);
    await expect(sampleQr).toContainText(/in-store/i);
    const flyerHref = await sampleQr
      .locator('a[href^="/example/location/"][href*="/flyer"]')
      .getAttribute('href');
    expect(flyerHref).toBeTruthy();

    // Sample Impact Dashboard preview shows example QR visit & share metrics (clearly marked Example Data)
    const sampleDash = page.locator('[data-sample-dashboard]');
    await expect(sampleDash).toBeVisible();
    await expect(sampleDash).toContainText(/example data/i);
    await expect(sampleDash).toContainText(/in-store qr visits/i);
    await expect(sampleDash).toContainText(/harbor & hearth roasters/i);

    // Printable counter QR flyer specifically frames the in-shop QR sign as counting real human in-store visits
    await page.goto(flyerHref!);
    await expect(page.locator('[data-qr-business-card]')).toContainText(/in-store visit/i);
    await expect(page.locator('[data-qr-business-card]')).toContainText(/i was here/i);
    await page.goto('/');

    // No confusing raw coalition slugs (/denver, /example, /your-group) rendered on the landing page
    await expect(page.locator('.slug')).toHaveCount(0);
    await expect(page.locator('.sample-map__caption')).not.toContainText('/example');
    await expect(page.locator('.dir-grid')).not.toContainText('/denver');
    await expect(page.locator('.dir-grid')).not.toContainText('/example');

    // /example map disables GPS geolocation so it stays centered on fictional Riverbend sample data
    await page.goto('/example');
    await expect(page.locator('#map')).toHaveAttribute('data-disable-geolocation', '1');
    const cardCount = await page.locator('.cafe-card').count();
    expect(cardCount).toBeGreaterThanOrEqual(15);
    await expect(page.locator('footer.site a[data-platform-home-link][href="/"]')).toBeVisible();

    // Opening a sample business detail page works (no 404) and includes a tiny footer link back to /
    const detailHref = await page
      .locator('.cafe-card a[href^="/example/location/"]')
      .first()
      .getAttribute('href');
    expect(detailHref).toMatch(/^\/example\/location\/.+/);
    const detailResp = await page.goto(detailHref!);
    expect(detailResp?.status()).toBe(200);
    await expect(page.locator('article.cafe-page h1')).toBeVisible();
    await expect(page.locator('article.cafe-page .actions a', { hasText: 'Website' })).toHaveAttribute(
      'href',
      'https://example.org/',
    );
    const footerHomeLink = page.locator('footer.site a[data-platform-home-link][href="/"]');
    await expect(footerHomeLink).toBeVisible();
    await footerHomeLink.click();
    await expect(page).toHaveURL(/\/$/);

    // Sign in from top-level /login as Site Owner -> lands directly on /site-owner
    await page.goto('/login');
    await page.getByRole('button', { name: /site owner/i }).click();
    await expect(page).toHaveURL(/\/site-owner$/);
  });

  test('/map aggregates approved businesses from public directories only (never unlisted or fictional /example)', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('header.site nav a[href="/map"]')).toBeVisible();

    const resp = await page.goto('/map');
    expect(resp?.status()).toBe(200);
    await expect(page.locator('main h1')).toContainText(/community map/i);
    await expect(page.locator('#community-map')).toBeVisible();

    // Public `denver` coalition is included; unlisted `portland-arts` and fictional `example` are excluded.
    const bodyText = (await page.locator('main').textContent()) ?? '';
    expect(bodyText).toContain('Denver Social Impact Coalition');
    expect(bodyText).not.toContain('Portland Community Arts Alliance');
    expect(bodyText).not.toContain('Riverbend Community Network');
  });
});

import { test, expect } from '@playwright/test';

// Unit 5 copy guard: the site no longer frames itself as an "impact cafes"
// site. The words "cafe" and "coffee shop" may still appear on a
// per-location card as that location's type-badge value — those are the
// data, not the framing. These assertions target hero/title/meta/footer
// elements specifically so the per-card type values don't false-positive.

const FRAMING = /\b(cafe|coffee\s*shop)\b/i;

test('homepage title and OG meta do not use old cafe framing', async ({ page }) => {
  await page.goto('/');

  // <title> tag.
  const title = await page.title();
  expect(title).not.toMatch(FRAMING);
  expect(title).toContain('ESE Maps');

  // <meta property="og:title">.
  const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
  expect(ogTitle).not.toBeNull();
  expect(ogTitle!).not.toMatch(FRAMING);

  // <meta property="og:description">.
  const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
  expect(ogDesc).not.toBeNull();
  expect(ogDesc!).not.toMatch(FRAMING);

  // <meta name="description">.
  const metaDesc = await page.locator('meta[name="description"]').getAttribute('content');
  expect(metaDesc).not.toBeNull();
  expect(metaDesc!).not.toMatch(FRAMING);

  // Themable SVG favicon.
  await expect(page.locator('link[rel="icon"][href="/favicon.svg"]')).toHaveCount(1);
});

test('site header brand, cute themable logo, and footer tagline do not use old cafe framing', async ({ page }) => {
  await page.goto('/');

  // Brand lives in <header class="site"> <h1><a href="/">…</a></h1> with an inline SVG logo.
  const brandLink = page.locator('header.site h1 a');
  const brand = await brandLink.textContent();
  expect(brand).not.toBeNull();
  expect(brand!).not.toMatch(FRAMING);
  expect(brand!.trim()).toBe('ESE Maps');
  await expect(brandLink.locator('svg[data-brand-logo]')).toBeVisible();

  // Footer tagline.
  const footer = await page.locator('footer.site p').textContent();
  expect(footer).not.toBeNull();
  expect(footer!).not.toMatch(FRAMING);
});

test('about page mission paragraphs do not use old cafe framing', async ({ page }) => {
  await page.goto('/about');

  // The mission/context paragraphs live inside <article class="prose">.
  // Scope strictly to that article so any future type-value mentions in a
  // sidebar or nav would not false-positive (today there aren't any, but
  // this keeps the test honest about what it's guarding).
  const prose = await page.locator('article.prose').textContent();
  expect(prose).not.toBeNull();
  expect(prose!).not.toMatch(FRAMING);

  // And the page <title>.
  const title = await page.title();
  expect(title).not.toMatch(FRAMING);
  expect(title).toContain('ESE Maps');
});

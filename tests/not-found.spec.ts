import { test, expect } from '@playwright/test';

test.describe('404 Not Found & plain-language landing copy', () => {
  test('unknown nested route renders a styled 404 page with navigation back to /', async ({
    page,
  }) => {
    const resp = await page.goto('/this/does/not/exist');
    expect(resp?.status()).toBe(404);
    await expect(page.locator('main h1')).toContainText(/not found|couldn't find/i);
    await expect(page.locator('header.site nav a[href="/"]')).toBeVisible();
    await expect(page.locator('main a[href="/"]')).toBeVisible();
    await expect(page.locator('main a[href="/enroll"]')).toBeVisible();
  });

  test('unknown organization slug renders styled 404 instead of an empty map', async ({ page }) => {
    const resp = await page.goto('/totally-unknown-org-xyz');
    expect(resp?.status()).toBe(404);
    await expect(page.locator('#map')).toHaveCount(0);
    await expect(page.locator('main h1')).toContainText(/not found|couldn't find/i);
    await expect(page.locator('main a[href="/"]')).toBeVisible();
  });

  test('landing page uses plain human language (no iframe or multi-tenant jargon)', async ({
    page,
  }) => {
    await page.goto('/');
    const bodyText = (await page.locator('main').textContent()) ?? '';
    expect(bodyText.toLowerCase()).not.toContain('iframe');
    expect(bodyText.toLowerCase()).not.toContain('multi-tenant');
  });

  test('/enroll clearly explains Coalition/Collective vs Individual Business upfront without jargon', async ({
    page,
  }) => {
    await page.goto('/enroll');
    await expect(page.locator('input[type="radio"][name="mode"][value="coalition"]')).toBeVisible();
    await expect(page.locator('input[type="radio"][name="mode"][value="single"]')).toBeVisible();
    const bodyText = (await page.locator('main').textContent()) ?? '';
    expect(bodyText.toLowerCase()).toContain('collective');
    expect(bodyText.toLowerCase()).toContain('individual business');
    expect(bodyText.toLowerCase()).not.toContain('url slug');
  });
});

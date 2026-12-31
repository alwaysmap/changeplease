import { test, expect } from '@playwright/test';

test.describe('Multi-tenant isolation across unrelated tenants (denver vs portland-arts)', () => {
  test('portland-arts admin manages /portland-arts/admin cleanly and gets 403 on /denver/admin', async ({
    page,
  }) => {
    // 1. Public map for portland-arts shows Oregon orgs and zero Denver orgs
    await page.goto('/portland-arts');
    await expect(page.getByText('Rose City Print Collective').first()).toBeVisible();
    await expect(page.getByText('Dirt Coffee Bar')).toHaveCount(0);

    // 2. Sign in as Portland Organization Admin
    await page.goto('/portland-arts/login');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/portland-arts\/admin$/);
    await expect(page.locator('#locations-table')).toContainText('Rose City Print Collective');
    await expect(page.locator('#locations-table')).not.toContainText('Dirt Coffee Bar');

    // 3. Cross-tenant isolation: Portland admin is blocked with 403 on /denver/admin and its APIs
    const denverAdminResp = await page.goto('/denver/admin');
    expect(denverAdminResp?.status()).toBe(403);

    const denverApiResp = await page.request.post('/api/denver/admin/locations', {
      data: { name: 'Cross-Tenant Intrusion' },
    });
    expect(denverApiResp.status()).toBe(403);

    // 4. Per-tenant About page for portland-arts renders its own website & text
    await page.goto('/portland-arts/about');
    await expect(page.getByRole('heading', { name: /Portland Community Arts Alliance/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /visit main website/i })).toHaveAttribute(
      'href',
      'https://portlandarts.net/',
    );
  });
});

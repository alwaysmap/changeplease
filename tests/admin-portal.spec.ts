import { test, expect } from '@playwright/test';

test.describe('Phase 2 — Auth, Business Owner Portal & Regional Admin Dashboard', () => {
  test('unauthenticated requests redirect to tenant login with frame-ancestors none CSP', async ({
    page,
  }) => {
    const resp = await page.goto('/denver/admin');
    expect(resp?.status()).toBe(200);
    await expect(page).toHaveURL(/\/denver\/login/);
    expect(resp?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();
  });

  test('business owner submits a draft in portal and regional admin reviews diff and approves it', async ({
    page,
  }, testInfo) => {
    const uniqueMission = `Updated community mission (${testInfo.project.name}-${testInfo.retry}).`;

    // 1. Sign in as Business Owner (Apple) in fixture mode
    await page.goto('/denver/login?next=/denver/portal');
    await page.getByRole('button', { name: /business owner/i }).click();
    await expect(page).toHaveURL(/\/denver\/portal/);

    // 2. Business Owner cannot access Regional Admin Dashboard
    const forbiddenResp = await page.goto('/denver/admin');
    expect(forbiddenResp?.status()).toBe(403);

    // 3. Return to portal and submit an edit draft
    await page.goto('/denver/portal');
    const missionInput = page.locator('textarea[name="mission"]');
    await expect(missionInput).toBeVisible();
    await missionInput.fill(uniqueMission);
    await page.locator('input[name="note"]').fill('Refreshed our mission statement');
    await page.getByRole('button', { name: /submit for approval/i }).click();
    await expect(page.locator('#portal-status')).toContainText(/pending approval/i);

    // 4. Sign out and sign in as Regional Admin (Google)
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/denver\/login/);
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin/);

    // 5. Inspect the diff view and approve the draft
    await expect(page.getByText(uniqueMission)).toBeVisible();
    await page.getByRole('button', { name: /approve/i }).first().click();
    await expect(page.locator('#draft-action-status')).toContainText(/approved/i);

    // 6. Verify org settings & export endpoints are accessible to admin
    await page.getByRole('tab', { name: /settings/i }).click();
    await expect(page.locator('select[name="releaseChannel"]')).toBeVisible();
    const exportResp = await page.request.get('/api/denver/admin/export?format=json');
    expect(exportResp.status()).toBe(200);
    const exported = await exportResp.json();
    expect(exported.tenantId).toBe('denver');
  });
});

import { test, expect } from '@playwright/test';

test.describe('Phase 5 — Platform Hub, Enrollment, Site Owner APIs & Bulk Export', () => {
  test('platform hub lists only opted-in public directories, and Site Owner approves & deletes enrollment via API/UI', async ({
    page,
  }, testInfo) => {
    const tag = `${testInfo.project.name}-${testInfo.retry}`.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const newSlug = `oakland-${tag}`;
    const newName = `Oakland Community Hub ${tag}`;

    // 1. Root / is the Platform Landing Page (no default tenant map), has platform nav,
    //    lists denver (listedPublicly=true), and hides portland-arts (listedPublicly=false)
    await page.goto('/');
    await expect(page.locator('#map')).toHaveCount(0);
    await expect(page.locator('header.site nav a[href="/enroll"]')).toBeVisible();
    await expect(page.locator('header.site nav a[href="/login"]')).toBeVisible();
    await expect(page.getByText('Denver Social Impact Coalition')).toBeVisible();
    await expect(page.getByText('Portland Community Arts Alliance')).toHaveCount(0);

    // Top-level /login works without a hardcoded tenant prefix
    const loginResp = await page.goto('/login');
    expect(loginResp?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();

    // 2. Submit a public enrollment request on /enroll
    await page.goto('/enroll');
    await page.locator('input[name="displayName"]').fill(newName);
    await page.locator('input[name="slug"]').fill(newSlug);
    await page.locator('input[name="contactEmail"]').fill(`lead-${tag}@oaklandhub.org`);
    await page.locator('input[name="listedPublicly"]').check();
    await page.getByRole('button', { name: /request enrollment/i }).click();
    await expect(page.locator('#enroll-status')).toContainText(/submitted/i);

    // 3. Organization Admin cannot access /site-owner (403)
    await page.goto('/denver/login');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin$/);
    const forbiddenResp = await page.goto('/site-owner');
    expect(forbiddenResp?.status()).toBe(403);

    // 4. Sign out -> Sign in as Site Owner -> lands automatically on /site-owner
    await page.goto('/denver/admin');
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/denver\/login/);
    await page.getByRole('button', { name: /site owner/i }).click();
    await expect(page).toHaveURL(/\/site-owner$/);

    // 5. Approve enrollment in 1 click -> new org appears in tenants list & /platform
    const enrollRow = page.locator('#enrollments-table tbody tr', { hasText: newSlug });
    await expect(enrollRow).toBeVisible();
    await enrollRow.getByRole('button', { name: /approve/i }).click();
    await expect(page.locator('#tenants-table')).toContainText(newSlug);

    // 6. Verify Site Owner API bulk export & tenant listing
    const exportResp = await page.request.get('/api/site-owner/export');
    expect(exportResp.status()).toBe(200);
    const bulk = await exportResp.json();
    expect(bulk.tenants.some((t: { tenant: { slug: string } }) => t.tenant.slug === newSlug)).toBe(
      true,
    );

    // 7. Undo: delete the test tenant cleanly via Site Owner UI/API
    const tenantRow = page.locator('#tenants-table tbody tr', { hasText: newSlug });
    await tenantRow.getByRole('button', { name: /delete/i }).click();
    await expect(page.locator('#tenants-table')).not.toContainText(newSlug);
  });
});

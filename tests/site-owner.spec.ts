import { test, expect } from './fixtures';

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
    await expect(page.getByRole('heading', { name: 'Denver Social Impact Coalition' })).toBeVisible();
    await expect(page.getByText('Portland Community Arts Alliance')).toHaveCount(0);

    // Top-level /login works without a hardcoded tenant prefix
    const loginResp = await page.goto('/login');
    expect(loginResp?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();

    // 2. Submit a public enrollment request on /enroll with region, website & note
    await page.goto('/enroll');
    await page.locator('input[name="displayName"]').fill(newName);
    await page.locator('input[name="slug"]').fill(newSlug);
    await page.locator('input[name="contactEmail"]').fill(`lead-${tag}@oaklandhub.org`);
    await page.locator('input[name="region"]').fill('Oakland, CA');
    await page.locator('input[name="websiteUrl"]').fill('https://oaklandhub.org');
    await page.locator('textarea[name="note"]').fill('Regional collective of Oakland social enterprises.');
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

    // 5. Open dedicated per-request review page, verify full decision context, then approve
    const enrollRow = page.locator('#enrollments-table tbody tr', { hasText: newSlug });
    await expect(enrollRow).toBeVisible();
    await expect(enrollRow).toContainText('Organization / Coalition');
    await enrollRow.getByRole('link', { name: /review request/i }).click();
    await expect(page).toHaveURL(/\/site-owner\/enrollments\/enr-/);
    await expect(page.getByRole('heading', { name: newName })).toBeVisible();
    await expect(page.getByText('Organization / Coalition').first()).toBeVisible();
    await expect(page.getByText('Oakland, CA')).toBeVisible();
    await expect(page.getByText('https://oaklandhub.org/')).toBeVisible();
    await expect(page.getByText('Regional collective of Oakland social enterprises.')).toBeVisible();

    await page.getByRole('button', { name: /approve & create directory/i }).click();
    await expect(page).toHaveURL(/\/site-owner$/);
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

  test('business owner opts a business into a coalition organization and org admin approves it', async ({
    page,
  }, testInfo) => {
    const tag = `${testInfo.project.name}-${testInfo.retry}`.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const bizName = `OptIn Roasters ${tag}`;

    // 1. Create a uniquely tagged business in portland-arts (owned by demo business owner)
    await page.goto('/portland-arts/login');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/portland-arts\/admin$/);
    const createRes = await page.request.post('/api/portland-arts/admin/locations', {
      data: {
        name: bizName,
        address: '777 Burnside St',
        city: 'Portland',
        state: 'OR',
        mission: 'Youth-run specialty coffee training program.',
      },
    });
    expect(createRes.ok()).toBe(true);
    const createdLoc = (await createRes.json()) as { location: { id: string } };
    const createdLocId = createdLoc.location.id;

    // 2. Sign out -> Sign in as Portland business owner -> pick the business and opt into Denver
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/portland-arts\/login/);
    await page.getByRole('button', { name: /business owner/i }).click();
    await expect(page).toHaveURL(/\/portland-arts\/portal$/);
    await expect(page.locator('[data-tabs][data-tabs-ready="1"]')).toBeVisible();

    await page.getByRole('tab', { name: /organizations/i }).click();
    const joinForm = page.locator('#join-orgs-form');
    await expect(joinForm).toBeVisible();
    // Uncheck any pre-checked default business and explicitly pick our test business
    const allBizBoxes = joinForm.locator('input[name="locationIds"]');
    const count = await allBizBoxes.count();
    for (let i = 0; i < count; i++) {
      await allBizBoxes.nth(i).uncheck();
    }
    await joinForm.locator(`input[name="locationIds"][value="${createdLocId}"]`).check();
    await joinForm.locator('input[name="targetTenantIds"][value="denver"]').check();
    await joinForm
      .locator('textarea[name="joinNote"]')
      .fill(`Expanding ${bizName} to Denver partners.`);
    await joinForm.getByRole('button', { name: /request to join/i }).click();

    await expect(page.locator('#owner-join-requests')).toContainText(bizName);
    await expect(page.locator('#owner-join-requests')).toContainText('Pending approval');

    // 3. Sign out -> Sign in as Denver Organization Admin -> approve the join request
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/portland-arts\/login/);
    await page.goto('/denver/login');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin$/);

    const joinCard = page.locator('#join-requests-list .draft-card', {
      hasText: bizName,
    });
    await expect(joinCard).toBeVisible();
    await expect(joinCard).toContainText(`Expanding ${bizName} to Denver partners.`);
    await joinCard.getByRole('button', { name: /approve & add business/i }).click();

    // 4. Business now appears in Denver's Businesses table; clean up in Denver
    const addedRow = page.locator('#locations-table tbody tr', { hasText: bizName });
    await expect(addedRow).toBeVisible();
    await addedRow.getByRole('button', { name: /delete/i }).click();
    await expect(page.locator('#locations-table')).not.toContainText(bizName);
  });
});

import { test, expect } from './fixtures';

test.describe('Phase 3 — Non-linear human CRUD journeys, QR tracking, flyers & embeds', () => {
  test('admin creates, uses, tracks, and undoes business, member, and QR campaign across pages', async ({
    page,
  }, testInfo) => {
    const tag = `${testInfo.project.name}-${testInfo.retry}`.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const bizName = `Journey Coffee ${tag}`;
    const campCode = `market-${tag}`;

    // 1. Sign in as Regional Admin
    await page.goto('/denver/login?next=/denver/admin');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin/);

    // 2. Create a new business in Admin via the Add a Business modal
    await page.locator('#open-add-business-btn').click();
    await page.locator('#mode-create-btn').click();
    const addBizForm = page.locator('#add-location-form');
    await addBizForm.locator('input[name="name"]').fill(bizName);
    await addBizForm.locator('input[name="address"]').fill('1234 Impact Way');
    await addBizForm.locator('input[name="city"]').fill('Denver');
    await addBizForm.locator('input[name="state"]').fill('CO');
    await addBizForm.locator('.coords-details summary').click();
    await addBizForm.locator('input[name="lat"]').fill('39.74');
    await addBizForm.locator('input[name="lng"]').fill('-104.99');
    await addBizForm.locator('textarea[name="mission"]').fill('Non-linear journey mission.');
    await addBizForm.getByRole('button', { name: /add business/i }).click();
    await expect(page.locator('#locations-table')).toContainText(bizName);

    // Capture generated slug from the new row
    const bizRow = page.locator('#locations-table tbody tr', { hasText: bizName });
    const bizSlug = (await bizRow.locator('code').textContent())?.trim() ?? '';
    expect(bizSlug.length).toBeGreaterThan(0);

    // 3. Hop over to the public map and verify the new business appears
    await page.goto('/denver');
    await expect(page.getByText(bizName).first()).toBeVisible();

    // 4. Hop back to Admin -> Team tab -> add a member -> then remove (undo)
    await page.goto('/denver/admin');
    await page.getByRole('tab', { name: /team/i }).click();
    const memberForm = page.locator('#add-member-form');
    const memberEmail = `member-${tag}@example.org`;
    await memberForm.locator('input[name="displayName"]').fill('Sam Coalition');
    await memberForm.locator('input[name="email"]').fill(memberEmail);
    await memberForm.locator('select[name="role"]').selectOption('business_owner');
    await memberForm.getByRole('button', { name: /add member/i }).click();
    await page.getByRole('tab', { name: /team/i }).click();
    await expect(page.locator('#members-table')).toContainText(memberEmail);

    const memberRow = page.locator('#members-table tbody tr', { hasText: memberEmail });
    await memberRow.getByRole('button', { name: /remove/i }).click();
    await expect(page.locator('#members-table')).not.toContainText(memberEmail);

    // 5. Switch to QR & Embed tab -> create a QR tracking campaign for the new business
    await page.getByRole('tab', { name: /qr & embed/i }).click();
    const campForm = page.locator('#add-campaign-form');
    await campForm.locator('select[name="locationId"]').selectOption({ label: bizName });
    await campForm.locator('input[name="name"]').fill('Farmers Market');
    await campForm.locator('input[name="code"]').fill(campCode);
    await campForm.getByRole('button', { name: /create tracking link/i }).click();
    await page.getByRole('tab', { name: /qr & embed/i }).click();
    await expect(page.locator('#campaigns-table')).toContainText(campCode);

    // 6. Open the printable counter flyer and verify BOTH local SVG QR codes
    //    (Business Share QR + Coalition Discovery QR) and coalition label render with no raw URLs
    await page.goto(`/denver/location/${bizSlug}/flyer?c=${campCode}`);
    await expect(page.getByRole('heading', { name: bizName })).toBeVisible();
    await expect(page.locator('.flyer-qr svg')).toBeVisible();
    await expect(page.locator('[data-qr-coalition]')).toContainText(
      'Part of the Denver Social Impact Coalition',
    );
    await expect(page.locator('[data-qr-url]')).toHaveCount(0);
    await expect(page.locator('[data-qr-coalition-card] svg')).toBeVisible();
    await expect(page.locator('[data-qr-coalition-url]')).toHaveCount(0);
    await expect(page.locator('.flyer-toolbar a[href*="mode=share"]')).toBeVisible();
    await expect(page.locator('.flyer-toolbar a[href*="mode=coalition"]')).toBeVisible();

    // 7. Visit the scanned landing page with ?c=<code>&share=1 and check SSR OG tags + social share panel
    await page.goto(`/denver/location/${bizSlug}?c=${campCode}&share=1`);
    await expect(page.getByRole('heading', { name: bizName })).toBeVisible();
    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
    expect(ogTitle).toContain(bizName);
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogImage).toMatch(/^https?:\/\/.+\/png(\?|$)/);
    await expect(page.locator('[data-share-panel]')).toBeVisible();
    await expect(page.locator('[data-share-panel] [data-native-share]')).toBeVisible();
    await expect(
      page.locator('[data-share-panel] a[href^="https://www.linkedin.com/feed/?shareActive=true&text="]'),
    ).toBeVisible();
    await expect(page.locator('[data-share-panel] a[href*="facebook.com"]')).toBeVisible();

    // 8. Hop back to Admin -> QR & Embed tab -> verify rolled-up scan count incremented -> delete campaign (undo)
    await page.goto('/denver/admin');
    await page.getByRole('tab', { name: /qr & embed/i }).click();
    const campRow = page.locator('#campaigns-table tbody tr', { hasText: campCode });
    await expect(campRow).toContainText('1');
    await campRow.getByRole('button', { name: /delete/i }).click();
    await expect(page.locator('#campaigns-table')).not.toContainText(campCode);

    // 9. Switch back to Businesses tab -> delete the test business (undo) -> verify it disappears
    await page.getByRole('tab', { name: /businesses/i }).click();
    const bizRowAgain = page.locator('#locations-table tbody tr', { hasText: bizName });
    await bizRowAgain.getByRole('button', { name: /delete/i }).click();
    await expect(page.locator('#locations-table')).not.toContainText(bizName);

    await page.goto('/denver');
    await expect(page.getByText(bizName)).toHaveCount(0);
  });

  test('embeddable maps (/tenant/embed and /tenant/slug/embed) and Embed Builder work cleanly', async ({
    page,
  }) => {
    // 1. Tenant-wide embed with CSP frame-ancestors * and compact mode
    const tenantEmbedResp = await page.goto('/denver/embed?compact=1');
    expect(tenantEmbedResp?.status()).toBe(200);
    expect(tenantEmbedResp?.headers()['content-security-policy']).toContain('frame-ancestors *');
    await expect(page.locator('header.site-header')).toHaveCount(0);
    await expect(page.locator('.embed-pin').first()).toBeVisible();

    // Click the topmost visible pin to open the compact detail card with "View full page" link
    await page.locator('.embed-pin').last().click();
    const card = page.locator('#embed-card');
    await expect(card).toBeVisible();
    const fullLink = card.getByRole('link', { name: /view full page/i });
    const href = await fullLink.getAttribute('href');
    expect(href).toMatch(/^\/denver\/location\/.+/);

    // 2. Single-business embed
    const singleSlug = (href ?? '').replace('/denver/location/', '');
    const singleResp = await page.goto(`/denver/${singleSlug}/embed`);
    expect(singleResp?.status()).toBe(200);
    expect(singleResp?.headers()['content-security-policy']).toContain('frame-ancestors *');
    await expect(page.locator('.embed-pin')).toHaveCount(1);
    await expect(page.locator('#embed-card')).toBeVisible();

    // 3. Embed Builder in Admin (QR & Embed tab) updates iframe snippet between tenant-wide and single-business
    await page.goto('/denver/login?next=/denver/admin');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin/);

    await page.getByRole('tab', { name: /qr & embed/i }).click();
    const snippetArea = page.locator('#embed-snippet');
    await expect(snippetArea).toBeVisible();
    expect(await snippetArea.inputValue()).toContain('/denver/embed');

    await page.locator('#embed-scope').selectOption(singleSlug);
    expect(await snippetArea.inputValue()).toContain(`/denver/${singleSlug}/embed`);
  });
});

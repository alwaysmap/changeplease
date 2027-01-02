import { test, expect } from '@playwright/test';

test.describe('Mobile phone role scenarios — Business Owner, Org Admin, and Site Owner', () => {
  test('Business Owner edits listing with multiple category tags, geocodes address, and sees clear role banner vs public site', async ({
    page,
  }) => {
    await page.goto('/denver/login?next=/denver/portal');
    await page.getByRole('button', { name: /business owner/i }).click();
    await expect(page).toHaveURL(/\/denver\/portal$/);

    // Unmistakable Business Owner role banner in workspace mode
    const banner = page.locator('[data-role-banner="owner"]');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-view-context', 'workspace');
    await expect(banner).toContainText('Business Owner');
    await expect(banner).toContainText('Business Owner Portal');

    // No horizontal overflow on mobile
    const portalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(portalOverflow).toBe(true);

    // Multi-select category tags (multiple options available, not a 1-option dropdown)
    const tagCheckboxes = page.locator('#portal-draft-form input[name="types"]');
    expect(await tagCheckboxes.count()).toBeGreaterThanOrEqual(8);
    await page.locator('#portal-draft-form input[name="types"][value="bakery"]').check();
    await page.locator('#portal-draft-form input[name="types"][value="community"]').check();

    // Single location search box + interactive draggable pin map (no "geocode" jargon)
    const portalText = ((await page.locator('.portal-shell').textContent()) ?? '').toLowerCase();
    expect(portalText).not.toContain('geocode');
    expect(portalText).not.toContain('organization slug');
    expect(portalText).not.toContain('riverbend community network');

    await page.locator('#portal-location-search').fill('5767 S Rapp St, Littleton, CO');
    await page.locator('#portal-geocode-btn').click();
    await expect(page.locator('#portal-geocode-status')).toContainText('Pinned');
    await expect(page.locator('#portal-pin-map')).toBeVisible();

    // Optional collapsible display-address override lets the owner customize what customers see
    const addressOverride = page.locator('#portal-address-override');
    await addressOverride.locator('summary').click();
    await addressOverride.locator('input[name="address"]').fill('5767 S Rapp St, Suite 200');
    await addressOverride.locator('input[name="city"]').fill('Littleton');
    await addressOverride.locator('input[name="state"]').fill('CO');

    // Submit draft
    await page.getByRole('button', { name: /submit for approval/i }).click();
    await expect(page.locator('#portal-status')).toBeVisible();

    // Switch to public map via banner and verify unmistakable "Viewing Public Site" indicator
    await banner.getByRole('link', { name: /view public map/i }).click();
    await expect(page).toHaveURL(/\/denver$/);
    const publicBanner = page.locator('[data-role-banner="owner"]');
    await expect(publicBanner).toBeVisible();
    await expect(publicBanner).toHaveAttribute('data-view-context', 'public');
    await expect(publicBanner).toContainText('Viewing Public Site');
    await expect(publicBanner.getByRole('link', { name: /my business portal/i })).toBeVisible();
  });

  test('Org Admin sees Businesses list first, opens Add a Business modal (Existing or Create New), and switches tabs cleanly on mobile', async ({
    page,
  }) => {
    await page.goto('/denver/login?next=/denver/admin');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin$/);

    const banner = page.locator('[data-role-banner="admin"]');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-view-context', 'workspace');
    await expect(banner).toContainText('Org Admin');
    await expect(banner).toContainText('Directory Admin');

    // No horizontal overflow on mobile
    const adminOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(adminOverflow).toBe(true);

    // Businesses list is first and upfront; the inline geocoder is NOT cluttering the main page
    await expect(page.locator('#locations-table')).toBeVisible();
    await expect(page.locator('#add-location-form')).not.toBeVisible();

    // Tapping "+ Add a Business" opens the native modal with both Existing and Create New options
    await page.locator('#open-add-business-btn').click();
    await expect(page.locator('#add-business-dialog')).toBeVisible();
    await expect(page.locator('#mode-existing-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#add-existing-pane')).toBeVisible();

    // Switch to Create New Business, geocode 1-tap, pick multiple tags, and save
    await page.locator('#mode-create-btn').click();
    await expect(page.locator('#add-location-form')).toBeVisible();

    const uniqueName = `Mobile Bakery ${Date.now()}`;
    await page.locator('#add-location-form input[name="name"]').fill(uniqueName);
    await page.locator('#add-location-form input[name="address"]').fill('1600 Broadway');
    await page.locator('#add-location-form input[name="city"]').fill('Denver');
    await page.locator('#add-location-form input[name="state"]').fill('CO');
    await page.locator('#admin-geocode-btn').click();
    await expect(page.locator('#admin-geocode-status')).toContainText('Pinned');

    await page.locator('#add-location-form input[name="types"][value="bakery"]').check();
    await page.locator('#add-location-form input[name="types"][value="community"]').check();
    await page
      .locator('#add-location-form textarea[name="mission"]')
      .fill('Youth culinary training and community gathering space.');

    await page.locator('#add-location-form button[type="submit"]').click();
    await expect(page.locator('#locations-table')).toContainText(uniqueName);

    // Switch across tabs cleanly
    await page.getByRole('tab', { name: /team/i }).click();
    await expect(page.locator('#add-member-form')).toBeVisible();
    await page.getByRole('tab', { name: /settings/i }).click();
    await expect(page.locator('#settings-form')).toBeVisible();
  });

  test('Site Owner navigates tabbed Console (Directories & Site Owners) with unmistakable Site Owner banner', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /site owner/i }).click();
    await expect(page).toHaveURL(/\/site-owner$/);

    const banner = page.locator('[data-role-banner="site-owner"]');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-view-context', 'workspace');
    await expect(banner).toContainText('Site Owner');
    await expect(banner).toContainText('Site Owner Console');

    // No horizontal overflow on mobile
    const ownerOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(ownerOverflow).toBe(true);

    // Directories tab is active first with 1-tap Admin, Map, and Portal links
    const exampleRow = page.locator('#tenants-table tr[data-tenant-slug="example"]');
    await expect(exampleRow.getByRole('link', { name: 'Map', exact: true })).toBeVisible();
    await expect(exampleRow.getByRole('link', { name: 'Admin', exact: true })).toBeVisible();
    await expect(exampleRow.getByRole('link', { name: 'Portal', exact: true })).toBeVisible();

    // Switch to Site Owners tab and verify table renders
    await page.getByRole('tab', { name: /site owners/i }).click();
    await expect(page.locator('#site-owners-table')).toBeVisible();

    // Switch back to Directories and jump to public /example map
    await page.getByRole('tab', { name: /directories/i }).click();
    await exampleRow.getByRole('link', { name: 'Map', exact: true }).click();
    await expect(page).toHaveURL(/\/example$/);
    const publicBanner = page.locator('[data-role-banner="site-owner"]');
    await expect(publicBanner).toHaveAttribute('data-view-context', 'public');
    await expect(publicBanner).toContainText('Viewing Public Site');
    await expect(publicBanner.getByRole('link', { name: /manage \/example/i })).toBeVisible();
  });
});

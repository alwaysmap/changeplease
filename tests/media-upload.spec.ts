import { test, expect } from '@playwright/test';

// Minimal valid 1x1 transparent PNG
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

test.describe('Phase 4 — Business photo upload, replace, remove & role default landing', () => {
  test('owner uploads photo draft, spoofed SVG is rejected, admin approves, and admin removes photo (undo)', async ({
    page,
  }) => {
    const pngBytes = Buffer.from(TINY_PNG_BASE64, 'base64');

    // 1. Business Owner signs in from /denver/login (no ?next) and lands automatically on /denver/portal
    await page.goto('/denver/login');
    await page.getByRole('button', { name: /business owner/i }).click();
    await expect(page).toHaveURL(/\/denver\/portal$/);

    // 2. Upload a valid PNG photo via portal file input
    const fileInput = page.locator('#portal-photo-input');
    await expect(fileInput).toBeVisible();
    await fileInput.setInputFiles({
      name: 'storefront.png',
      mimeType: 'image/png',
      buffer: pngBytes,
    });
    await expect(page.locator('#portal-photo-status')).toContainText(/photo uploaded/i);
    await page.getByRole('button', { name: /submit for approval/i }).click();
    await expect(page.locator('#portal-status')).toContainText(/pending approval/i);

    // 3. Spoofed HTML disguised as PNG is rejected by the media upload API with 400
    const badResp = await page.request.post('/api/denver/media/upload', {
      multipart: {
        locationId: 'loc-1',
        file: {
          name: 'evil.png',
          mimeType: 'image/png',
          buffer: Buffer.from('<script>alert(1)</script>'),
        },
      },
    });
    expect(badResp.status()).toBe(400);

    // 4. Sign out -> Organization Admin signs in from /denver/login and lands automatically on /denver/admin
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/denver\/login/);
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin$/);

    // 5. Approve the pending draft containing the uploaded photo
    await page.getByRole('button', { name: /approve/i }).first().click();
    await expect(page.locator('#draft-action-status')).toContainText(/approved/i);

    // 6. Verify listedPublicly opt-in checkbox is present in Organization Settings
    await page.getByRole('tab', { name: /settings/i }).click();
    await expect(page.locator('input[name="listedPublicly"]')).toBeVisible();

    // 7. Visit the business detail page and verify the uploaded photo loads cleanly
    await page.getByRole('tab', { name: /businesses/i }).click();
    const firstBizLink = page.locator('#locations-table tbody tr a').first();
    const bizHref = (await firstBizLink.getAttribute('href')) ?? '';
    const firstLocId = (await page.locator('#locations-table tbody tr').first().getAttribute('data-location-id')) ?? '';
    await page.goto(bizHref);
    const photoImg = page.locator('img.cafe-photo');
    await expect(photoImg).toBeVisible();
    const imgSrc = (await photoImg.getAttribute('src')) ?? '';
    expect(imgSrc).toContain('/api/denver/media/');
    const imgResp = await page.request.get(imgSrc);
    expect(imgResp.status()).toBe(200);
    expect(imgResp.headers()['content-type']).toBe('image/png');
    const ogImage = (await page.locator('meta[property="og:image"]').getAttribute('content')) ?? '';
    expect(ogImage).toMatch(/^https?:\/\//);
    expect(ogImage).toContain(imgSrc);

    // 8. Undo: remove the photo via API and confirm it is gone from the business page
    const delResp = await page.request.delete('/api/denver/media/upload', {
      data: { locationId: firstLocId, url: imgSrc },
    });
    expect(delResp.status()).toBe(200);
    await page.goto(bizHref);
    await expect(page.locator('img.cafe-photo')).toHaveCount(0);
  });
});

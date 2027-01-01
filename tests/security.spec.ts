import { test, expect } from '@playwright/test';

test.describe('Official Security Regression Suite', () => {
  test('neutralizes open-redirect attempts on login ?next= parameter', async ({ page }) => {
    await page.goto('/denver/login?next=https://evil.example.com/phish');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin$/);
  });

  test('rejects unauthenticated mutations, cross-origin CSRF POSTs, and javascript: website URLs', async ({
    page,
  }) => {
    // 1. Unauthenticated POST returns 401 with hardened headers
    const unauthResp = await page.request.post('/api/denver/admin/locations', {
      data: { name: 'Unauthorized Shop' },
    });
    expect(unauthResp.status()).toBe(401);
    expect(unauthResp.headers()['x-content-type-options']).toBe('nosniff');
    expect(unauthResp.headers()['content-security-policy']).toContain("frame-ancestors 'none'");

    // 2. Sign in as Regional Admin
    await page.goto('/denver/login?next=/denver/admin');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin/);

    // 3. Cross-origin CSRF POST is blocked with 403
    const csrfResp = await page.request.post('/api/denver/admin/locations', {
      headers: { origin: 'https://evil.example.com' },
      data: { name: 'CSRF Shop' },
    });
    expect(csrfResp.status()).toBe(403);

    // 4. javascript: URL in website field is rejected with 400
    const xssUrlResp = await page.request.post('/api/denver/admin/locations', {
      data: {
        name: 'Bad URL Shop',
        website: 'javascript:alert(1)',
        city: 'Denver',
        state: 'CO',
      },
    });
    expect(xssUrlResp.status()).toBe(400);

    // 5. Cross-tenant admin API call (denver admin -> boulder) is blocked with 403
    const crossTenantResp = await page.request.post('/api/boulder/admin/locations', {
      data: { name: 'Cross Tenant Leak' },
    });
    expect(crossTenantResp.status()).toBe(403);
  });

  test('escapes HTML/script payloads in business name and mission without executing XSS', async ({
    page,
  }, testInfo) => {
    const tag = `${testInfo.project.name}-${testInfo.retry}`.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const xssName = `Safe <img src=x onerror="window.__xss=1"> ${tag}`;

    await page.goto('/denver/login?next=/denver/admin');
    await page.getByRole('button', { name: /organization admin/i }).click();
    await expect(page).toHaveURL(/\/denver\/admin/);

    // Create a location containing an HTML/XSS payload
    const createResp = await page.request.post('/api/denver/admin/locations', {
      data: {
        name: xssName,
        city: 'Denver',
        state: 'CO',
        mission: '<script>window.__xss=2</script> Mission text',
      },
    });
    expect(createResp.status()).toBe(200);
    const { location } = (await createResp.json()) as { location: { id: string; slug: string } };

    // Visit the public location page and verify no script executed and payload is escaped text
    await page.goto(`/denver/location/${location.slug}`);
    const xssFlag = await page.evaluate(
      () => (window as unknown as { __xss?: number }).__xss ?? null,
    );
    expect(xssFlag).toBeNull();
    await expect(page.locator('article.cafe-page h1')).toContainText(xssName);

    // Clean up (undo)
    const delResp = await page.request.delete('/api/denver/admin/locations', {
      data: { id: location.id },
    });
    expect(delResp.status()).toBe(200);
  });
});

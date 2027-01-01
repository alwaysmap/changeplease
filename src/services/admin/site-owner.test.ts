import { describe, expect, it } from 'vitest';
import { createMemoryAdminStore } from './store';

describe('Site Owner APIs — public opt-in listing, enrollment approval, tenant CRUD & bulk export', () => {
  it('lists only listedPublicly=true organizations when onlyPublic is requested', async () => {
    const store = createMemoryAdminStore();
    await store.updateTenantSettings('denver', {
      displayName: 'Denver Coalition',
      listedPublicly: true,
    });
    await store.updateTenantSettings('portland-arts', {
      displayName: 'Portland Arts',
      listedPublicly: false,
    });

    const publicOrgs = await store.listTenants({ onlyPublic: true });
    expect(publicOrgs.map((t) => t.slug)).toEqual(['denver']);

    const allOrgs = await store.listTenants();
    expect(allOrgs.map((t) => t.slug).sort()).toEqual(['denver', 'portland-arts']);
  });

  it('supports enrollment request -> 1-click approve -> tenant created + admin member -> delete tenant (undo)', async () => {
    const store = createMemoryAdminStore();

    const req = await store.requestEnrollment({
      slug: 'austin-impact',
      displayName: 'Austin Impact Network',
      mode: 'coalition',
      contactEmail: 'lead@austinimpact.org',
      listedPublicly: true,
      note: 'Launching our regional directory',
    });
    expect(req.slug).toBe('austin-impact');
    expect(await store.listEnrollments()).toHaveLength(1);

    // Approve enrollment -> creates tenant + seeds contact as tenant_admin
    const tenant = await store.approveEnrollment(req.id);
    expect(tenant.slug).toBe('austin-impact');
    expect(tenant.displayName).toBe('Austin Impact Network');
    expect(tenant.listedPublicly).toBe(true);
    expect(await store.listEnrollments()).toHaveLength(0);

    const members = await store.listMembers('austin-impact');
    expect(members.some((m) => m.email === 'lead@austinimpact.org' && m.role === 'tenant_admin')).toBe(
      true,
    );

    // Undo / delete tenant cleanly
    expect(await store.deleteTenant('austin-impact')).toBe(true);
    expect((await store.listTenants()).map((t) => t.slug)).not.toContain('austin-impact');
  });

  it('supports rejecting an enrollment request cleanly', async () => {
    const store = createMemoryAdminStore();
    const req = await store.requestEnrollment({
      slug: 'spam-org',
      displayName: 'Spam Org',
      mode: 'single',
      contactEmail: 'spam@example.com',
      listedPublicly: false,
    });
    expect(await store.rejectEnrollment(req.id)).toBe(true);
    expect(await store.listEnrollments()).toHaveLength(0);
  });

  it('exports a full-platform multi-tenant JSON archive with media asset manifest', async () => {
    const store = createMemoryAdminStore();
    await store.updateTenantSettings('denver', { displayName: 'Denver', listedPublicly: true });
    await store.upsertLocation('denver', {
      id: 'loc-1',
      name: 'Denver Org',
      city: 'Denver',
      state: 'CO',
      photo: { url: 'https://storage.googleapis.com/bucket/tenants/denver/p1.png' },
    });
    await store.updateTenantSettings('portland-arts', { displayName: 'Portland', listedPublicly: false });

    const bundle = await store.exportPlatform();
    expect(bundle.tenants.map((t) => t.tenant.slug).sort()).toEqual(['denver', 'portland-arts']);
    expect(bundle.assets).toHaveLength(1);
    expect(bundle.assets[0].url).toContain('p1.png');
  });

  it('findTenant returns null for unknown slugs without auto-creating a phantom tenant', async () => {
    const store = createMemoryAdminStore();
    await store.updateTenantSettings('denver', { displayName: 'Denver', listedPublicly: true });
    expect(await store.findTenant('denver')).not.toBeNull();
    expect(await store.findTenant('nonexistent-org')).toBeNull();
    expect((await store.listTenants()).map((t) => t.slug)).toEqual(['denver']);
  });

  it('stores full enrollment details (mode, websiteUrl, region, note) and retrieves them by id for per-request review', async () => {
    const store = createMemoryAdminStore();
    const req = await store.requestEnrollment({
      slug: 'sunrise-roasters',
      displayName: 'Sunrise Roasters',
      mode: 'single',
      contactEmail: 'owner@sunriseroasters.org',
      websiteUrl: 'https://sunriseroasters.org',
      region: 'Boulder, CO',
      listedPublicly: false,
      note: 'Youth barista training coffee shop.',
    });

    const fetched = await store.getEnrollment(req.id);
    expect(fetched).not.toBeNull();
    expect(fetched?.mode).toBe('single');
    expect(fetched?.websiteUrl).toBe('https://sunriseroasters.org/');
    expect(fetched?.region).toBe('Boulder, CO');
    expect(fetched?.note).toBe('Youth barista training coffee shop.');

    const tenant = await store.approveEnrollment(req.id);
    expect(tenant.mode).toBe('single');
    expect(tenant.websiteUrl).toBe('https://sunriseroasters.org/');
    expect(await store.getEnrollment(req.id)).toBeNull();
  });

  it('allows a business owner to opt businesses into coalition orgs, requiring org-admin approval before listing', async () => {
    const store = createMemoryAdminStore();
    await store.updateTenantSettings('denver', {
      displayName: 'Denver Coalition',
      mode: 'coalition',
      listedPublicly: true,
    });
    await store.updateTenantSettings('portland-arts', {
      displayName: 'Portland Arts Alliance',
      mode: 'coalition',
      listedPublicly: true,
    });
    await store.updateTenantSettings('solo-shop', {
      displayName: 'Solo Coffee',
      mode: 'single',
      listedPublicly: false,
    });

    const biz = await store.upsertLocation('solo-shop', {
      id: 'solo-loc-1',
      name: 'Solo Coffee Roasters',
      city: 'Denver',
      state: 'CO',
      address: '100 Main St',
      mission: 'Fair-chance barista training.',
      ownerUid: 'owner-1',
    });

    // Cannot join an individual business directory or own tenant
    await expect(
      store.requestOrganizationJoin({
        sourceTenantId: 'solo-shop',
        sourceLocationId: biz.id,
        targetTenantId: 'solo-shop',
        ownerUid: 'owner-1',
        ownerEmail: 'owner@solo.org',
        ownerDisplayName: 'Solo Owner',
      }),
    ).rejects.toThrow(/already part/i);

    // Request to join both Denver and Portland coalitions
    const reqDenver = await store.requestOrganizationJoin({
      sourceTenantId: 'solo-shop',
      sourceLocationId: biz.id,
      targetTenantId: 'denver',
      ownerUid: 'owner-1',
      ownerEmail: 'owner@solo.org',
      ownerDisplayName: 'Solo Owner',
      note: 'We serve Denver neighborhoods.',
    });
    const reqPortland = await store.requestOrganizationJoin({
      sourceTenantId: 'solo-shop',
      sourceLocationId: biz.id,
      targetTenantId: 'portland-arts',
      ownerUid: 'owner-1',
      ownerEmail: 'owner@solo.org',
      ownerDisplayName: 'Solo Owner',
      note: 'We host art nights.',
    });

    expect(reqDenver.status).toBe('pending');
    expect(reqPortland.status).toBe('pending');

    // Duplicate pending request is blocked
    await expect(
      store.requestOrganizationJoin({
        sourceTenantId: 'solo-shop',
        sourceLocationId: biz.id,
        targetTenantId: 'denver',
        ownerUid: 'owner-1',
        ownerEmail: 'owner@solo.org',
        ownerDisplayName: 'Solo Owner',
      }),
    ).rejects.toThrow(/pending request/i);

    // Neither target coalition lists the business before approval
    expect((await store.listLocations('denver')).map((l) => l.name)).not.toContain(
      'Solo Coffee Roasters',
    );
    expect((await store.listLocations('portland-arts')).map((l) => l.name)).not.toContain(
      'Solo Coffee Roasters',
    );

    // Denver org admin approves -> business is added to Denver & owner is added as member
    const approved = await store.approveOrganizationJoin('denver', reqDenver.id);
    expect(approved.request.status).toBe('approved');
    expect(approved.location.name).toBe('Solo Coffee Roasters');
    expect((await store.listLocations('denver')).map((l) => l.name)).toContain(
      'Solo Coffee Roasters',
    );
    expect(
      (await store.listMembers('denver')).some(
        (m) => m.email === 'owner@solo.org' && m.role === 'business_owner',
      ),
    ).toBe(true);

    // Portland org admin rejects -> business is NOT added to Portland
    const rejected = await store.rejectOrganizationJoin('portland-arts', reqPortland.id);
    expect(rejected.status).toBe('rejected');
    expect((await store.listLocations('portland-arts')).map((l) => l.name)).not.toContain(
      'Solo Coffee Roasters',
    );

    // Owner sees both statuses in their request history
    const ownerHistory = await store.listOrganizationJoinRequestsByOwner('owner-1', 'solo-shop');
    expect(ownerHistory.map((r) => `${r.targetTenantId}:${r.status}`).sort()).toEqual([
      'denver:approved',
      'portland-arts:rejected',
    ]);
  });
});

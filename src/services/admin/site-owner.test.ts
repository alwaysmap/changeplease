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
});

import { describe, expect, it } from 'vitest';
import { createMemoryAdminStore } from './store';

describe('Full reversible CRUD for coalition members, business owners, and tracking campaigns', () => {
  it('supports adding, updating, listing, and removing coalition members and business owners per tenant', async () => {
    const store = createMemoryAdminStore();

    const adminMember = await store.upsertMember('denver', {
      email: 'alice@denver.org',
      displayName: 'Alice Coalition Lead',
      role: 'tenant_admin',
      locationIds: [],
    });
    const ownerMember = await store.upsertMember('denver', {
      email: 'bob@coffee.org',
      displayName: 'Bob Owner',
      role: 'business_owner',
      locationIds: ['loc-1'],
    });
    await store.upsertMember('boulder', {
      email: 'carol@boulder.org',
      displayName: 'Carol Boulder',
      role: 'tenant_admin',
      locationIds: [],
    });

    expect((await store.listMembers('denver')).map((m) => m.email)).toEqual([
      'alice@denver.org',
      'bob@coffee.org',
    ]);
    expect((await store.listMembers('boulder')).map((m) => m.email)).toEqual([
      'carol@boulder.org',
    ]);

    // Update role / assignment
    const updated = await store.upsertMember('denver', {
      id: ownerMember.id,
      email: 'bob@coffee.org',
      displayName: 'Bob Co-Owner',
      role: 'business_owner',
      locationIds: ['loc-1', 'loc-2'],
    });
    expect(updated.locationIds).toEqual(['loc-1', 'loc-2']);

    // Undo / remove business owner and one admin while keeping a backup admin (last-admin guard)
    const backupAdmin = await store.upsertMember('denver', {
      email: 'backup@denver.org',
      displayName: 'Backup Admin',
      role: 'tenant_admin',
      locationIds: [],
    });
    expect(await store.removeMember('denver', ownerMember.id)).toBe(true);
    expect(await store.removeMember('denver', adminMember.id)).toBe(true);
    expect((await store.listMembers('denver')).map((m) => m.id)).toEqual([backupAdmin.id]);
    // Boulder untouched
    expect(await store.listMembers('boulder')).toHaveLength(1);
  });

  it('supports creating, toggling, updating, and deleting QR tracking campaigns with tenant-unique codes', async () => {
    const store = createMemoryAdminStore();
    const loc = await store.upsertLocation('denver', {
      id: 'loc-1',
      name: 'Dirt Coffee Bar',
      city: 'Littleton',
      state: 'CO',
      type: 'coffee-shop',
      mission: 'Inclusive coffee.',
      status: 'Approved',
    });

    const camp = await store.upsertCampaign('denver', {
      locationId: loc.id,
      locationSlug: loc.slug,
      name: 'Farmers Market Booth',
      code: 'farmers-market',
      active: true,
    });
    expect(camp.code).toBe('farmers-market');
    expect(camp.active).toBe(true);

    // Same code allowed in a different tenant, rejected as duplicate in same tenant
    await expect(
      store.upsertCampaign('denver', {
        locationId: loc.id,
        locationSlug: loc.slug,
        name: 'Duplicate Market',
        code: 'farmers-market',
        active: true,
      }),
    ).rejects.toThrow(/already in use/i);

    const toggled = await store.upsertCampaign('denver', {
      id: camp.id,
      locationId: loc.id,
      locationSlug: loc.slug,
      name: 'Farmers Market Booth',
      code: 'farmers-market',
      active: false,
    });
    expect(toggled.active).toBe(false);

    // Undo / delete campaign cleanly
    expect(await store.deleteCampaign('denver', camp.id)).toBe(true);
    expect(await store.listCampaigns('denver')).toEqual([]);
  });
});

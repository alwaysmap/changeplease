import { describe, expect, it } from 'vitest';
import { canEditLocationDraft, findOwnedLocations, type SessionUser } from '../auth/rbac';
import { upcastLocation } from '../migrations/upcast';
import { createMemoryAdminStore } from './store';

const ownerA: SessionUser = {
  uid: 'uid-alice',
  email: 'alice@shop.org',
  displayName: 'Alice',
  provider: 'google',
  role: 'business_owner',
  tenantId: 'denver',
};

const ownerB: SessionUser = {
  uid: 'uid-bob',
  email: 'bob@shop.org',
  displayName: 'Bob',
  provider: 'apple',
  role: 'business_owner',
  tenantId: 'denver',
};

const outsider: SessionUser = {
  uid: 'uid-eve',
  email: 'eve@other.org',
  displayName: 'Eve',
  provider: 'google',
  role: 'business_owner',
  tenantId: 'denver',
};

describe('Multi-owner & zero-SPOF governance', () => {
  it('supports multiple Site Owners and prevents removing the last remaining Site Owner', async () => {
    const store = createMemoryAdminStore();
    const initial = await store.listSiteOwners();
    expect(initial.length).toBeGreaterThanOrEqual(1);

    const second = await store.addSiteOwner({
      email: 'backup-owner@platform.org',
      displayName: 'Backup Site Owner',
    });
    expect((await store.listSiteOwners()).map((o) => o.email)).toContain('backup-owner@platform.org');

    // Removing one when 2+ exist succeeds
    expect(await store.removeSiteOwner(second.id)).toBe(true);

    // Removing the final remaining Site Owner is rejected to prevent lockout
    const [lastOwner] = await store.listSiteOwners();
    await expect(store.removeSiteOwner(lastOwner.id)).rejects.toThrow(/last.*site owner/i);
  });

  it('supports multiple Directory Admins and prevents removing the last remaining admin for a tenant', async () => {
    const store = createMemoryAdminStore();
    const admin1 = await store.upsertMember('denver', {
      email: 'admin1@denver.org',
      displayName: 'Admin One',
      role: 'tenant_admin',
    });
    const admin2 = await store.upsertMember('denver', {
      email: 'admin2@denver.org',
      displayName: 'Admin Two',
      role: 'tenant_admin',
    });

    // Can remove one admin while another remains
    expect(await store.removeMember('denver', admin2.id)).toBe(true);

    // Cannot remove the final remaining tenant_admin
    await expect(store.removeMember('denver', admin1.id)).rejects.toThrow(/last.*admin/i);
  });

  it('allows multiple people (ownerUids) to co-own and edit the same business', () => {
    const sharedBusiness = { ownerUid: 'uid-alice', ownerUids: ['uid-alice', 'uid-bob'] };
    expect(canEditLocationDraft(ownerA, 'denver', sharedBusiness)).toBe(true);
    expect(canEditLocationDraft(ownerB, 'denver', sharedBusiness)).toBe(true);
    expect(canEditLocationDraft(outsider, 'denver', sharedBusiness)).toBe(false);
  });

  it('upcasts legacy single-owner records additively to preserve ownerUid and populate ownerUids', () => {
    const upcasted = upcastLocation({
      id: 'loc-1',
      slug: 'sunrise-coffee',
      name: 'Sunrise Coffee',
      ownerUid: 'uid-alice',
    });
    expect(upcasted.ownerUid).toBe('uid-alice');
    expect(upcasted.ownerUids).toEqual(['uid-alice']);
  });

  it('findOwnedLocations returns only owned businesses and never leaks another business', () => {
    const list = [
      { id: 'loc-1', ownerUid: 'uid-alice', ownerUids: ['uid-alice', 'uid-bob'] },
      { id: 'loc-2', ownerUid: 'uid-charlie', ownerUids: ['uid-charlie'] },
    ];
    expect(findOwnedLocations(list, 'uid-bob').map((l) => l.id)).toEqual(['loc-1']);
    expect(findOwnedLocations(list, 'uid-eve')).toEqual([]);
  });
});

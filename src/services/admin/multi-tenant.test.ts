import { describe, expect, it } from 'vitest';
import { getAdminStore } from './index';
import { createMemoryAdminStore } from './store';

describe('Multi-tenant dev seed isolation (denver vs portland-arts)', () => {
  it('seeds two unrelated tenants with distinct domains, visibility opt-in, and zero overlapping organizations', async () => {
    const store = await getAdminStore();

    const denverTenant = await store.getTenant('denver');
    const portlandTenant = await store.getTenant('portland-arts');

    expect(denverTenant.listedPublicly).toBe(true);
    expect(portlandTenant.listedPublicly).toBe(false);
    expect(portlandTenant.websiteUrl).toBe('https://portlandarts.net/');

    const denverLocs = await store.listLocations('denver');
    const portlandLocs = await store.listLocations('portland-arts');

    expect(denverLocs.length).toBeGreaterThan(0);
    expect(portlandLocs.length).toBeGreaterThan(0);

    const denverNames = new Set(denverLocs.map((l) => l.name));
    for (const loc of portlandLocs) {
      expect(denverNames.has(loc.name)).toBe(false);
      expect(loc.state).toBe('OR');
    }
  });

  it('supports a completely empty first-run environment with zero seeded data and listedPublicly=false', async () => {
    const empty = createMemoryAdminStore();
    const tenant = await empty.getTenant('fresh-org');
    expect(tenant.listedPublicly).toBe(false);
    expect(await empty.listLocations('fresh-org')).toEqual([]);
    expect(await empty.listTypes('fresh-org')).toEqual([]);
    expect(await empty.listMembers('fresh-org')).toEqual([]);
    expect(await empty.listCampaigns('fresh-org')).toEqual([]);
    expect(await empty.listDrafts('fresh-org')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { PlatformReadOnlyError } from '../portability';
import { createMemoryAdminStore } from './store';

describe('Tenant-scoped AdminStore', () => {
  it('isolates locations, drafts, and settings strictly per tenant', async () => {
    const store = createMemoryAdminStore();

    await store.upsertLocation('denver', {
      id: 'loc-den-1',
      name: 'Denver Roasters',
      address: '100 Colfax Ave',
      city: 'Denver',
      state: 'CO',
      lat: 39.74,
      lng: -104.99,
      type: 'coffee-shop',
      mission: 'Denver mission',
      status: 'Approved',
    });

    await store.upsertLocation('boulder', {
      id: 'loc-bld-1',
      name: 'Boulder Bakery',
      address: '200 Pearl St',
      city: 'Boulder',
      state: 'CO',
      lat: 40.015,
      lng: -105.27,
      type: 'bakery',
      mission: 'Boulder mission',
      status: 'Approved',
    });

    const denverLocs = await store.listLocations('denver');
    const boulderLocs = await store.listLocations('boulder');
    expect(denverLocs.map((l) => l.name)).toContain('Denver Roasters');
    expect(denverLocs.map((l) => l.name)).not.toContain('Boulder Bakery');
    expect(boulderLocs.map((l) => l.name)).toContain('Boulder Bakery');
    expect(boulderLocs.map((l) => l.name)).not.toContain('Denver Roasters');
  });

  it('handles business-owner draft submission, diff listing, approval, and rejection', async () => {
    const store = createMemoryAdminStore();
    const created = await store.upsertLocation('denver', {
      id: 'loc-1',
      name: 'Dirt Coffee Bar',
      address: '5767 S Rapp St',
      city: 'Littleton',
      state: 'CO',
      lat: 39.613,
      lng: -105.016,
      type: 'coffee-shop',
      mission: 'Original mission',
      status: 'Approved',
      ownerUid: 'uid-owner-1',
    });

    await store.submitDraft('denver', {
      locationId: created.id,
      ownerUid: 'uid-owner-1',
      mission: 'Updated mission from owner portal',
      note: 'Updated hours & mission',
    });

    const drafts = await store.listDrafts('denver');
    expect(drafts).toHaveLength(1);
    expect(drafts[0].diff.some((d) => d.field === 'mission')).toBe(true);

    const approved = await store.approveDraft('denver', created.id);
    expect(approved.mission).toBe('Updated mission from owner portal');
    expect(await store.listDrafts('denver')).toHaveLength(0);

    await store.submitDraft('denver', {
      locationId: created.id,
      ownerUid: 'uid-owner-1',
      mission: 'Rejected draft text',
    });
    await store.rejectDraft('denver', created.id);
    expect(await store.listDrafts('denver')).toHaveLength(0);
    const afterReject = (await store.listLocations('denver')).find((l) => l.id === created.id);
    expect(afterReject?.mission).toBe('Updated mission from owner portal');
  });

  it('updates tenant settings including mode and releaseChannel', async () => {
    const store = createMemoryAdminStore();
    const updated = await store.updateTenantSettings('denver', {
      displayName: 'Denver Metro Impact',
      mode: 'single',
      releaseChannel: 'latest',
      defaultZoom: 12,
    });
    expect(updated.displayName).toBe('Denver Metro Impact');
    expect(updated.mode).toBe('single');
    expect(updated.releaseChannel).toBe('latest');
    expect(updated.defaultZoom).toBe(12);
  });

  it('exports JSON/CSV and supports dry-run + apply import', async () => {
    const store = createMemoryAdminStore();
    await store.upsertLocation('denver', {
      id: 'loc-export-1',
      name: 'Export Coffee',
      address: '1 Main St',
      city: 'Denver',
      state: 'CO',
      lat: 39.74,
      lng: -104.99,
      type: 'coffee-shop',
      mission: 'Exportable mission',
      status: 'Approved',
    });

    const jsonText = await store.exportTenant('denver', 'json');
    const csvText = await store.exportTenant('denver', 'csv');
    expect(jsonText).toContain('Export Coffee');
    expect(csvText).toContain('Export Coffee');

    const bundle = JSON.parse(jsonText);
    const plan = await store.importTenant('denver', bundle, { dryRun: true });
    expect(plan.valid).toBe(true);
    expect(plan.locationCount).toBeGreaterThanOrEqual(1);
  });

  it('supports location deletion, type CRUD, and full import apply', async () => {
    const store = createMemoryAdminStore({
      seed: {
        tenantId: 'denver',
        types: [{ key: 'coffee-shop', label: 'Coffee Shop', color: '#8b4513', icon: 'coffee' }],
      },
    });
    expect((await store.listTypes('denver')).map((t) => t.key)).toEqual(['coffee-shop']);

    await store.upsertType('denver', {
      key: 'bakery',
      label: 'Bakery',
      color: '#d2691e',
      icon: 'coffee',
    });
    expect(await store.listTypes('denver')).toHaveLength(2);
    expect(await store.deleteType('denver', 'bakery')).toBe(true);

    const loc = await store.upsertLocation('denver', {
      name: 'Temp Cafe',
      city: 'Denver',
      state: 'CO',
    });
    expect(await store.deleteLocation('denver', loc.id)).toBe(true);
    await expect(store.approveDraft('denver', 'missing-id')).rejects.toThrow(/No pending draft/);

    const badImport = await store.importTenant('denver', '{invalid json', { dryRun: true });
    expect(badImport.valid).toBe(false);

    const exported = await store.exportTenant('denver', 'json');
    const applied = await store.importTenant('denver', exported, { dryRun: false });
    expect(applied.valid).toBe(true);
  });

  it('blocks all mutations when PLATFORM_READ_ONLY is active', async () => {
    const store = createMemoryAdminStore({ env: { PLATFORM_READ_ONLY: '1' } });
    await expect(
      store.updateTenantSettings('denver', { displayName: 'Blocked' }),
    ).rejects.toThrow(PlatformReadOnlyError);
  });
});

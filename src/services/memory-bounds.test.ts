import { describe, expect, it } from 'vitest';
import { createScrimState } from '../locator/scrim-state';
import { createMemoryAdminStore } from './admin/store';
import { createMemoryMediaStore, normalizeTenantMediaKey } from './media/storage';
import { createMemoryCampaignTracker } from './tracking/tracker';

const TINY_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

describe('Wave 3 — Memory bounds, LRU eviction, non-mutating reads & teardown', () => {
  it('createMemoryMediaStore enforces maxEntries LRU eviction and rejects traversal keys', async () => {
    expect(normalizeTenantMediaKey('denver', '../other/a.png')).toBeNull();
    expect(normalizeTenantMediaKey('denver', 'locations\\loc-1\\a.png')).toBeNull();
    expect(normalizeTenantMediaKey('denver', 'locations/loc-1/a.png')).toBe(
      'tenants/denver/locations/loc-1/a.png',
    );

    const store = createMemoryMediaStore({ maxEntries: 2 });
    const a = await store.uploadLocationPhoto('denver', 'loc-1', TINY_PNG, 'image/png');
    const b = await store.uploadLocationPhoto('denver', 'loc-2', TINY_PNG, 'image/png');
    // Touch `a` so `b` becomes least-recently-used
    expect(await store.getObject('denver', a.key)).not.toBeNull();
    const c = await store.uploadLocationPhoto('denver', 'loc-3', TINY_PNG, 'image/png');

    expect(await store.getObject('denver', a.key)).not.toBeNull();
    expect(await store.getObject('denver', c.key)).not.toBeNull();
    expect(await store.getObject('denver', b.key)).toBeNull();
  });

  it('createMemoryCampaignTracker bounds dailyScans rolling window and bucket count', async () => {
    const tracker = createMemoryCampaignTracker({ maxBuckets: 2, maxDays: 2 });
    await tracker.recordScan({
      tenantId: 'denver',
      locationId: 'loc-1',
      campaignCode: 'c1',
      day: '2026-01-01',
    });
    await tracker.recordScan({
      tenantId: 'denver',
      locationId: 'loc-1',
      campaignCode: 'c1',
      day: '2026-01-02',
    });
    await tracker.recordScan({
      tenantId: 'denver',
      locationId: 'loc-1',
      campaignCode: 'c1',
      day: '2026-01-03',
    });

    const summary = await tracker.getBusinessSummary('denver', 'loc-1');
    expect(Object.keys(summary.dailyScans).sort()).toEqual(['2026-01-02', '2026-01-03']);
    expect(summary.totalScans).toBe(3);

    // Adding 2 more distinct buckets evicts the oldest bucket
    await tracker.recordScan({ tenantId: 'denver', locationId: 'loc-2', campaignCode: 'c2' });
    await tracker.recordScan({ tenantId: 'denver', locationId: 'loc-3', campaignCode: 'c3' });
    const evicted = await tracker.getBusinessSummary('denver', 'loc-1');
    expect(evicted.totalScans).toBe(0);
  });

  it('MemoryAdminStore read methods do not create phantom tenants and enrollments enforce a cap', async () => {
    const store = createMemoryAdminStore({ maxPendingEnrollments: 2 });
    expect(await store.listLocations('ghost-city')).toEqual([]);
    expect(await store.listTypes('ghost-city')).toEqual([]);
    expect(await store.listMembers('ghost-city')).toEqual([]);
    expect(await store.listCampaigns('ghost-city')).toEqual([]);
    expect(await store.listTenants()).toEqual([]);

    await store.requestEnrollment({
      slug: 'city-1',
      displayName: 'City 1',
      contactEmail: 'a@city1.org',
    });
    // Duplicate pending slug is rejected
    await expect(
      store.requestEnrollment({
        slug: 'city-1',
        displayName: 'City 1 Dup',
        contactEmail: 'b@city1.org',
      }),
    ).rejects.toThrow(/pending/i);

    await store.requestEnrollment({
      slug: 'city-2',
      displayName: 'City 2',
      contactEmail: 'a@city2.org',
    });
    await expect(
      store.requestEnrollment({
        slug: 'city-3',
        displayName: 'City 3',
        contactEmail: 'a@city3.org',
      }),
    ).rejects.toThrow(/too many/i);
  });

  it('ScrimState exposes destroy() to cancel in-flight tweens cleanly', () => {
    let canceled = false;
    const state = createScrimState({
      getZoom: () => 12,
      render: () => {},
      tween: () => () => {
        canceled = true;
      },
    });
    state.set({ lat: 39.7, lng: -104.9, radiusMi: 3 }, { animate: true });
    state.destroy();
    expect(canceled).toBe(true);
  });
});

// Singleton AdminStore accessor for Astro SSR pages and API routes.
//
// In offline/fixture mode (`USE_FIXTURES=1`), lazily seeds two completely
// unrelated tenants on distinct domains so developers and E2E tests can verify
// strict multi-tenant isolation honestly:
//   - `denver`        (listedPublicly: true,  denvercoalition.org, CO)
//   - `portland-arts` (listedPublicly: false, portlandarts.net,    OR)

import { DEFAULT_TENANT_ID } from '../../lib/tenant-slugs';
import { dataSource } from '../index';
import { createMemoryAdminStore, type AdminStore } from './store';

let storePromise: Promise<AdminStore> | null = null;

export async function getAdminStore(): Promise<AdminStore> {
  if (!storePromise) {
    storePromise = (async () => {
      if (process.env.EMPTY_SEED === '1') {
        return createMemoryAdminStore();
      }

      const [locations, types] = await Promise.all([
        dataSource.fetchLocations(DEFAULT_TENANT_ID),
        dataSource.fetchTypes(DEFAULT_TENANT_ID),
      ]);
      // Assign the first fixture location to the demo business owner so
      // offline portal testing has an immediately editable listing.
      const seededLocations = locations.map((loc, idx) =>
        idx === 0 && !loc.ownerUid ? { ...loc, ownerUid: 'demo-owner-1' } : loc,
      );

      const store = createMemoryAdminStore({
        seed: {
          tenantId: DEFAULT_TENANT_ID,
          locations: seededLocations,
          types,
        },
      });

      await store.updateTenantSettings(DEFAULT_TENANT_ID, {
        displayName: 'Denver Social Impact Coalition',
        listedPublicly: true,
        aboutText:
          'A regional coalition of Denver-area social enterprises, nonprofits, and community organizations.',
        websiteUrl: 'https://denvercoalition.org/',
      });

      // Second completely unrelated tenant on a different domain & state (unlisted by default)
      await store.updateTenantSettings('portland-arts', {
        displayName: 'Portland Community Arts Alliance',
        mode: 'coalition',
        defaultCenter: { lat: 45.5152, lng: -122.6784 },
        defaultZoom: 12,
        listedPublicly: false,
        aboutText:
          'An independent Portland network of nonprofit print shops, community studios, and tool libraries.',
        websiteUrl: 'https://portlandarts.net/',
      });

      await store.upsertType('portland-arts', {
        key: 'community-studio',
        label: 'Community Studio',
        color: '#2563eb',
        icon: 'hands',
      });

      await store.upsertLocation('portland-arts', {
        id: 'pdx-loc-1',
        name: 'Rose City Print Collective',
        address: '412 SE Morrison St',
        city: 'Portland',
        state: 'OR',
        lat: 45.5172,
        lng: -122.6615,
        website: 'https://rosecityprint.net/',
        mission: 'Nonprofit screen-printing studio offering paid youth apprenticeships.',
        type: 'community-studio',
        status: 'Approved',
        ownerUid: 'demo-owner-portland-arts',
      });

      await store.upsertLocation('portland-arts', {
        id: 'pdx-loc-2',
        name: 'Willamette Tool Library',
        address: '2108 NE Alberta St',
        city: 'Portland',
        state: 'OR',
        lat: 45.5589,
        lng: -122.6442,
        website: 'https://portlandarts.net/tools',
        mission: 'Free community lending library of woodworking and repair tools.',
        type: 'community-studio',
        status: 'Approved',
      });

      return store;
    })();
  }
  return storePromise;
}

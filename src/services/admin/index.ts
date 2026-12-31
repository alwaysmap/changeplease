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

      // Live public sample directory at `/example` (embedded on the landing page)
      await store.updateTenantSettings('example', {
        displayName: 'Riverbend Community Network',
        mode: 'coalition',
        defaultCenter: { lat: 43.0731, lng: -89.4012 },
        defaultZoom: 12,
        listedPublicly: true,
        aboutText:
          'A live sample directory demonstrating how local nonprofits, social enterprises, and neighborhood initiatives appear on an interactive community map.',
        websiteUrl: 'https://example.org/',
      });

      await store.upsertType('example', {
        key: 'community-kitchen',
        label: 'Community Kitchen',
        color: '#c2410c',
        icon: 'restaurant',
      });
      await store.upsertType('example', {
        key: 'youth-hub',
        label: 'Youth & Learning',
        color: '#2563eb',
        icon: 'book',
      });
      await store.upsertType('example', {
        key: 'green-coop',
        label: 'Urban Farm & Reuse',
        color: '#15803d',
        icon: 'leaf',
      });
      await store.upsertType('example', {
        key: 'social-enterprise',
        label: 'Social Enterprise',
        color: '#7c3aed',
        icon: 'shop',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-1',
        name: 'Harbor & Hearth Kitchen',
        address: '214 State St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0747,
        lng: -89.3895,
        website: 'https://example.org/harbor-hearth',
        mission:
          'Paid culinary apprenticeship kitchen supporting adults rebuilding careers after housing insecurity.',
        populationsServed: ['Job Seekers', 'Reentry'],
        hiringModel: 'Paid 16-week culinary fellowship',
        type: 'community-kitchen',
        featured: true,
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-2',
        name: 'Northside Tool & Bike Co-op',
        address: '1120 Williamson St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0802,
        lng: -89.3668,
        website: 'https://example.org/northside-coop',
        mission:
          'Community workshop offering free bicycle repairs, tool lending, and youth mechanic classes.',
        populationsServed: ['Youth', 'Neighbors'],
        type: 'green-coop',
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-3',
        name: 'Meadowbrook Youth Studio',
        address: '805 S Park St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0585,
        lng: -89.4018,
        website: 'https://example.org/meadowbrook-studio',
        mission:
          'After-school recording, design, and coding studio providing free mentorship for local teens.',
        populationsServed: ['Youth'],
        type: 'youth-hub',
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-4',
        name: 'Loom & Thread Goods',
        address: '1840 Monroe St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0654,
        lng: -89.4176,
        website: 'https://example.org/loom-thread',
        mission:
          'Fair-wage textile studio and storefront employing refugee and newcomer artisans.',
        populationsServed: ['Refugees & Newcomers'],
        hiringModel: 'Living-wage cooperative employment',
        type: 'social-enterprise',
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-5',
        name: 'Cedar Grove Urban Farm',
        address: '2410 Atwood Ave',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0924,
        lng: -89.3498,
        website: 'https://example.org/cedar-grove',
        mission:
          'Neighborhood farm stand and greenhouse growing fresh produce for pay-what-you-can markets.',
        populationsServed: ['Families', 'Seniors'],
        type: 'green-coop',
        status: 'Approved',
      });

      return store;
    })().catch((err) => {
      storePromise = null;
      throw err;
    });
  }
  return storePromise;
}

import { describe, expect, it } from 'vitest';
import {
  buildAdminActionSummary,
  collectPublicDirectoryBusinesses,
  filterPublicDirectoryBusinesses,
} from './admin-dashboard';
import type { Location, Tenant } from '../services/schemas';

const makeTenant = (overrides: Partial<Tenant>): Tenant => ({
  schemaVersion: 1,
  slug: 'denver',
  displayName: 'Denver Coalition',
  mode: 'coalition',
  releaseChannel: 'stable',
  listedPublicly: true,
  aboutText: '',
  ...overrides,
});

const makeLocation = (overrides: Partial<Location>): Location => ({
  schemaVersion: 1,
  id: 'loc-1',
  name: 'Sunrise Coffee',
  slug: 'sunrise-coffee',
  type: 'coffee-shop',
  types: ['coffee-shop'],
  address: '100 Main St',
  city: 'Denver',
  state: 'CO',
  lat: 39.74,
  lng: -104.99,
  status: 'active',
  mission: 'Youth barista training.',
  ownerUids: [],
  ...overrides,
});

describe('collectPublicDirectoryBusinesses', () => {
  it('collects active public businesses from other public tenants and excludes already-added ones', () => {
    const tenants = [
      makeTenant({ slug: 'denver', displayName: 'Denver Coalition', listedPublicly: true }),
      makeTenant({ slug: 'boulder', displayName: 'Boulder Collective', listedPublicly: true }),
      makeTenant({ slug: 'private-org', displayName: 'Private Org', listedPublicly: false }),
    ];

    const locationsByTenant: Record<string, Location[]> = {
      denver: [makeLocation({ id: 'd1', name: 'Sunrise Coffee', slug: 'sunrise-coffee' })],
      boulder: [
        makeLocation({
          id: 'b1',
          name: 'Sunrise Coffee',
          slug: 'sunrise-coffee',
          city: 'Boulder',
        }),
        makeLocation({
          id: 'b2',
          name: 'Mountain Bakery',
          slug: 'mountain-bakery',
          type: 'bakery',
          types: ['bakery', 'community'],
          city: 'Boulder',
        }),
        makeLocation({
          id: 'b3',
          name: 'Archived Shop',
          slug: 'archived-shop',
          status: 'archived',
          city: 'Boulder',
        }),
      ],
      'private-org': [
        makeLocation({ id: 'p1', name: 'Secret Cafe', slug: 'secret-cafe', city: 'Austin' }),
      ],
    };

    const result = collectPublicDirectoryBusinesses({
      currentTenantId: 'denver',
      currentLocations: locationsByTenant.denver,
      publicTenants: tenants.filter((t) => t.listedPublicly),
      locationsByTenant,
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      sourceTenantId: 'boulder',
      sourceTenantName: 'Boulder Collective',
      name: 'Mountain Bakery',
      slug: 'mountain-bakery',
      city: 'Boulder',
      types: ['bakery', 'community'],
    });
  });

  it('filters public directory businesses by name, city, or category tag', () => {
    const items = [
      {
        id: 'b2',
        sourceTenantId: 'boulder',
        sourceTenantName: 'Boulder Collective',
        name: 'Mountain Bakery',
        slug: 'mountain-bakery',
        type: 'bakery',
        types: ['bakery', 'community'],
        address: '200 Pearl St',
        city: 'Boulder',
        state: 'CO',
        lat: 40.015,
        lng: -105.27,
        mission: 'Artisan bread with second-chance hiring.',
      },
      {
        id: 'm1',
        sourceTenantId: 'madison',
        sourceTenantName: 'Madison Hub',
        name: 'Lakeside Bikes',
        slug: 'lakeside-bikes',
        type: 'retail',
        types: ['retail'],
        address: '10 State St',
        city: 'Madison',
        state: 'WI',
        lat: 43.073,
        lng: -89.4,
        mission: 'Community bike repair.',
      },
    ];

    expect(filterPublicDirectoryBusinesses(items, '')).toHaveLength(2);
    expect(filterPublicDirectoryBusinesses(items, 'bakery').map((i) => i.slug)).toEqual([
      'mountain-bakery',
    ]);
    expect(filterPublicDirectoryBusinesses(items, 'madison').map((i) => i.slug)).toEqual([
      'lakeside-bikes',
    ]);
    expect(filterPublicDirectoryBusinesses(items, 'community').map((i) => i.slug)).toEqual([
      'mountain-bakery',
    ]);
  });
});

describe('buildAdminActionSummary', () => {
  it('computes upfront action item counts and plain-English summary', () => {
    expect(buildAdminActionSummary({ pendingJoinRequests: 0, pendingDrafts: 0 })).toEqual({
      total: 0,
      hasActions: false,
      headline: 'All caught up',
      detail: 'No pending approvals or join requests right now.',
    });

    expect(buildAdminActionSummary({ pendingJoinRequests: 2, pendingDrafts: 1 })).toEqual({
      total: 3,
      hasActions: true,
      headline: '3 items need your review',
      detail: '2 business join requests · 1 business edit',
    });

    expect(buildAdminActionSummary({ pendingJoinRequests: 0, pendingDrafts: 1 })).toEqual({
      total: 1,
      hasActions: true,
      headline: '1 item needs your review',
      detail: '1 business edit',
    });
  });
});

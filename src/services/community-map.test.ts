import { describe, expect, it } from 'vitest';
import { buildCommunityMap } from './community-map';
import type { Location, LocationType, Tenant } from './types';

function makeTenant(overrides: Partial<Tenant> & { slug: string; displayName: string }): Tenant {
  return {
    schemaVersion: 1,
    mode: 'coalition',
    defaultCenter: { lat: 39.7392, lng: -104.9903 },
    defaultZoom: 11,
    releaseChannel: 'stable',
    listedPublicly: true,
    aboutText: '',
    websiteUrl: null,
    heroGraphic: null,
    createdAt: null,
    ...overrides,
  };
}

function makeLocation(overrides: Partial<Location> & { id: string; name: string; slug: string }): Location {
  return {
    schemaVersion: 1,
    address: '100 Main St',
    city: 'Denver',
    state: 'CO',
    lat: 39.74,
    lng: -104.99,
    website: null,
    mission: 'Mission-driven local business.',
    populationsServed: [],
    hiringModel: '',
    photo: null,
    type: 'coffee-shop',
    types: ['coffee-shop'],
    featured: false,
    status: 'Approved',
    lastModified: null,
    ownerUid: null,
    pendingDraft: null,
    ...overrides,
  };
}

const DEFAULT_TYPES: LocationType[] = [
  { key: 'coffee-shop', label: 'Coffee Shop', color: '#5d4037', icon: 'coffee' },
  { key: 'bakery', label: 'Bakery', color: '#b45309', icon: 'bakery' },
];

describe('buildCommunityMap', () => {
  it('aggregates approved mappable locations across public tenants only and excludes unlisted & example tenants', () => {
    const result = buildCommunityMap([
      {
        tenant: makeTenant({ slug: 'denver', displayName: 'Denver Coalition', listedPublicly: true }),
        types: DEFAULT_TYPES,
        locations: [
          makeLocation({ id: 'd1', name: 'Mile High Roasters', slug: 'mile-high-roasters' }),
          makeLocation({
            id: 'd2',
            name: 'Hidden Shop',
            slug: 'hidden-shop',
            status: 'Hidden',
          }),
          makeLocation({
            id: 'd3',
            name: 'Ungeocoded Shop',
            slug: 'ungeocoded-shop',
            lat: null,
            lng: null,
          }),
        ],
      },
      {
        tenant: makeTenant({
          slug: 'boulder',
          displayName: 'Boulder Collective',
          listedPublicly: true,
        }),
        types: DEFAULT_TYPES,
        locations: [
          makeLocation({
            id: 'b1',
            name: 'Flatirons Bakery',
            slug: 'flatirons-bakery',
            type: 'bakery',
            types: ['bakery'],
            lat: 40.015,
            lng: -105.2705,
          }),
        ],
      },
      {
        tenant: makeTenant({
          slug: 'private-net',
          displayName: 'Private Network',
          listedPublicly: false,
        }),
        types: DEFAULT_TYPES,
        locations: [
          makeLocation({ id: 'p1', name: 'Secret Studio', slug: 'secret-studio' }),
        ],
      },
      {
        tenant: makeTenant({
          slug: 'example',
          displayName: 'Riverbend Community Network',
          listedPublicly: true,
        }),
        types: DEFAULT_TYPES,
        locations: [
          makeLocation({ id: 'e1', name: 'Fictional Cafe', slug: 'fictional-cafe' }),
        ],
      },
    ]);

    expect(result.truncated).toBe(false);
    expect(result.totalCount).toBe(2);
    expect(result.directories).toEqual([
      { slug: 'denver', displayName: 'Denver Coalition', count: 1 },
      { slug: 'boulder', displayName: 'Boulder Collective', count: 1 },
    ]);
    expect(result.locations.map((l) => l.name)).toEqual(['Mile High Roasters', 'Flatirons Bakery']);
    expect(result.locations[0]).toMatchObject({
      tenantSlug: 'denver',
      tenantName: 'Denver Coalition',
      detailUrl: '/denver/location/mile-high-roasters',
      coalitionUrl: '/denver',
      typeLabel: 'Coffee Shop',
      typeColor: '#5d4037',
    });
    expect(result.locations[1]).toMatchObject({
      tenantSlug: 'boulder',
      tenantName: 'Boulder Collective',
      detailUrl: '/boulder/location/flatirons-bakery',
      coalitionUrl: '/boulder',
      typeLabel: 'Bakery',
      typeColor: '#b45309',
    });
  });

  it('caps aggregated locations at maxLocations and reports truncated=true', () => {
    const result = buildCommunityMap(
      [
        {
          tenant: makeTenant({ slug: 'denver', displayName: 'Denver Coalition', listedPublicly: true }),
          types: DEFAULT_TYPES,
          locations: [
            makeLocation({ id: '1', name: 'One', slug: 'one' }),
            makeLocation({ id: '2', name: 'Two', slug: 'two' }),
            makeLocation({ id: '3', name: 'Three', slug: 'three' }),
          ],
        },
      ],
      { maxLocations: 2 },
    );

    expect(result.locations).toHaveLength(2);
    expect(result.totalCount).toBe(3);
    expect(result.truncated).toBe(true);
  });
});

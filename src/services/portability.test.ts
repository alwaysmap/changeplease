import { describe, it, expect } from 'vitest';
import {
  assertWritable,
  createSnapshotRecord,
  exportLocationsCsv,
  exportPlatformBundle,
  exportTenantBundle,
  isPlatformReadOnly,
  planPlatformImport,
  planTenantImport,
} from './portability';
import type { Location, LocationType, Tenant } from './types';

const TENANT: Tenant = {
  schemaVersion: 1,
  slug: 'denver',
  displayName: 'Denver Social Impact',
  mode: 'coalition',
  defaultCenter: { lat: 39.7392, lng: -104.9903 },
  defaultZoom: 11,
  releaseChannel: 'stable',
  listedPublicly: false,
  aboutText: '',
  websiteUrl: null,
  heroGraphic: null,
  createdAt: '2026-01-01T00:00:00Z',
};

const TYPES: LocationType[] = [
  { schemaVersion: 1, key: 'coffee', label: 'Coffee', color: '#6f4e37', icon: 'coffee' },
];

const LOCATIONS: Location[] = [
  {
    schemaVersion: 1,
    id: 'loc-1',
    name: 'Purple Door Coffee, Inc.',
    slug: 'purple-door-coffee',
    address: '2962 Welton St',
    city: 'Denver',
    state: 'CO',
    lat: 39.7576,
    lng: -104.9748,
    website: 'https://purpledoorcoffee.com',
    mission: 'Employing "youth" exiting homelessness',
    populationsServed: ['Youth', 'Recovery'],
    hiringModel: 'Apprenticeship',
    photo: null,
    type: 'coffee',
    featured: true,
    lastModified: '2026-05-01T00:00:00Z',
    status: 'Approved',
    ownerUid: null,
    pendingDraft: null,
  },
];

describe('tenant data portability (JSON/CSV export, dry-run import, snapshots)', () => {
  it('exports a lossless JSON bundle with schemaVersion and tenant data', () => {
    const bundle = exportTenantBundle(TENANT, TYPES, LOCATIONS, []);
    expect(bundle.schemaVersion).toBe(1);
    expect(bundle.tenant.slug).toBe('denver');
    expect(bundle.types).toHaveLength(1);
    expect(bundle.locations).toHaveLength(1);
    expect(bundle.campaigns).toEqual([]);
    expect(bundle.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('exports locations as RFC 4180 CSV with proper quote and comma escaping', () => {
    const csv = exportLocationsCsv(LOCATIONS);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('id,slug,name,status,type,address,city,state,lat,lng,website,mission,populationsServed,hiringModel,featured');
    expect(lines[1]).toContain('"Purple Door Coffee, Inc."');
    expect(lines[1]).toContain('"Employing ""youth"" exiting homelessness"');
    expect(lines[1]).toContain('"Youth; Recovery"');
  });

  it('plans a non-destructive import with read-time upcasting and diff counts', () => {
    const legacyExport = JSON.stringify({
      tenant: {
        slug: 'denver',
        displayName: 'Denver Social Impact',
        defaultCenter: { lat: 39.7392, lng: -104.9903 },
        defaultZoom: 11,
      },
      types: [{ key: 'coffee', label: 'Coffee', color: '#6f4e37', icon: 'coffee' }],
      locations: [
        { ...LOCATIONS[0], mission: 'Updated mission' },
        {
          ...LOCATIONS[0],
          id: 'loc-2',
          name: 'New Bakery',
          slug: 'new-bakery',
          lat: null,
          lng: null,
          status: 'Pending',
        },
      ],
      campaigns: [],
    });

    const plan = planTenantImport(legacyExport, LOCATIONS);
    expect(plan.bundle.tenant.mode).toBe('coalition');
    expect(plan.toCreate).toEqual(['new-bakery']);
    expect(plan.toUpdate).toEqual(['purple-door-coffee']);
    expect(plan.unchanged).toEqual([]);
  });

  it('rejects malformed JSON on import', () => {
    expect(() => planTenantImport('{not valid json', [])).toThrow(/Invalid JSON/);
  });

  it('creates a pre-migration snapshot record', () => {
    const bundle = exportTenantBundle(TENANT, TYPES, LOCATIONS, []);
    const snap = createSnapshotRecord(bundle, 'pre-import', 'admin-uid-1');
    expect(snap.reason).toBe('pre-import');
    expect(snap.createdBy).toBe('admin-uid-1');
    expect(snap.schemaVersion).toBe(1);
    expect(snap.payloadJson).toContain('"purple-door-coffee"');
  });

  it('enforces platform-wide read-only freeze before mass export/migration', () => {
    expect(isPlatformReadOnly({ PLATFORM_READ_ONLY: '1' })).toBe(true);
    expect(isPlatformReadOnly({ PLATFORM_READ_ONLY: 'true' })).toBe(true);
    expect(isPlatformReadOnly({})).toBe(false);
    expect(() => assertWritable({ PLATFORM_READ_ONLY: '1' })).toThrow(/read-only/i);
    expect(() => assertWritable({})).not.toThrow();
  });

  it('exports and plans bulk import of all tenants with a media asset manifest', () => {
    const withPhoto: Location[] = [
      { ...LOCATIONS[0], photo: { url: 'https://storage.googleapis.com/sib-media/denver/pdc.jpg' } },
    ];
    const denverBundle = exportTenantBundle(TENANT, TYPES, withPhoto, []);
    const boulderBundle = exportTenantBundle(
      { ...TENANT, slug: 'boulder', displayName: 'Boulder Impact' },
      TYPES,
      [],
      [],
    );

    const platform = exportPlatformBundle([denverBundle, boulderBundle]);
    expect(platform.schemaVersion).toBe(1);
    expect(platform.tenants).toHaveLength(2);
    expect(platform.assets).toEqual([
      {
        tenantSlug: 'denver',
        locationSlug: 'purple-door-coffee',
        url: 'https://storage.googleapis.com/sib-media/denver/pdc.jpg',
      },
    ]);

    const plan = planPlatformImport(JSON.stringify(platform), new Set(['denver']));
    expect(plan.toUpdateTenants).toEqual(['denver']);
    expect(plan.toCreateTenants).toEqual(['boulder']);
    expect(plan.totalLocations).toBe(1);
    expect(plan.assetCount).toBe(1);
  });
});

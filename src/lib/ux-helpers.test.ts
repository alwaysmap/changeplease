import { describe, expect, it } from 'vitest';
import { parseUpsertLocationBody } from './api-helpers';
import { DEFAULT_LOCATION_TYPES, resolveSelectableTypes } from './default-types';
import { filterLocations } from './filterLocations';
import { geocodeAddress, normalizeGeocodeQuery, parseNominatimResults } from './geocode';
import { resolveRoleBanner } from './role-context';
import { upcastLocation } from '../services/migrations/upcast';

describe('default-types catalog', () => {
  it('provides a rich multi-option starter catalog when a tenant has no custom types', () => {
    expect(DEFAULT_LOCATION_TYPES.length).toBeGreaterThanOrEqual(8);
    expect(resolveSelectableTypes([])).toEqual(DEFAULT_LOCATION_TYPES);

    const custom = [
      { key: 'bakery', label: 'Artisan Bakery', color: '#112233', icon: 'bakery' },
    ];
    // Merges custom tenant types with defaults so owners always have multiple tags to pick from
    const merged = resolveSelectableTypes(custom);
    expect(merged[0]).toEqual(custom[0]);
    expect(merged.length).toBeGreaterThanOrEqual(DEFAULT_LOCATION_TYPES.length);
    // Does not duplicate keys already defined by the tenant
    expect(merged.filter((t) => t.key === 'bakery')).toHaveLength(1);
  });
});

describe('geocode helpers', () => {
  it('normalizes address queries and parses Nominatim JSON cleanly', () => {
    expect(normalizeGeocodeQuery('  123 Main St ,  Denver, CO  ')).toBe('123 Main St, Denver, CO');
    expect(normalizeGeocodeQuery('   ')).toBe('');

    const parsed = parseNominatimResults([
      {
        display_name: '123 Main St, Denver, CO 80202, USA',
        lat: '39.7392',
        lon: '-104.9903',
        address: {
          house_number: '123',
          road: 'Main St',
          city: 'Denver',
          state: 'Colorado',
        },
      },
      { display_name: 'Invalid', lat: 'not-a-number', lon: '0' },
    ]);
    expect(parsed).toEqual([
      {
        label: '123 Main St, Denver, CO 80202, USA',
        lat: 39.7392,
        lng: -104.9903,
        address: '123 Main St',
        city: 'Denver',
        state: 'Colorado',
      },
    ]);
  });

  it('returns deterministic offline geocode results in fixture mode', async () => {
    const results = await geocodeAddress('214 State St, Madison, WI', { fixtureMode: true });
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].lat).toBeGreaterThan(-90);
    expect(results[0].lat).toBeLessThan(90);
    expect(results[0].lng).toBeGreaterThan(-180);
    expect(results[0].lng).toBeLessThan(180);
    expect(results[0].label).toContain('214 State St');
    expect(await geocodeAddress('ab', { fixtureMode: true })).toEqual([]);
  });

  it('calls Nominatim fetch when fixtureMode is false and handles non-OK responses', async () => {
    const okFetch = (async () =>
      new Response(
        JSON.stringify([
          {
            lat: '43.0731',
            lon: '-89.4012',
            address: { town: 'Madison', state: 'Wisconsin' },
          },
          { lat: '999', lon: '0', display_name: 'Out of bounds' },
          null,
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    const okResults = await geocodeAddress('Madison, WI', { fetchImpl: okFetch });
    expect(okResults).toHaveLength(1);
    expect(okResults[0].city).toBe('Madison');
    expect(okResults[0].label).toContain('43.0731');

    const errFetch = (async () => new Response('rate limited', { status: 429 })) as unknown as typeof fetch;
    expect(await geocodeAddress('Madison, WI', { fetchImpl: errFetch })).toEqual([]);
    expect(parseNominatimResults('not-an-array')).toEqual([]);
  });
});

describe('resolveRoleBanner', () => {
  it('clearly distinguishes Business Owner viewing public site vs Owner Portal', () => {
    const owner = {
      uid: 'u1',
      email: 'shop@example.org',
      displayName: 'Shop Owner',
      provider: 'google' as const,
      role: 'business_owner' as const,
      tenantId: 'denver',
    };

    const onPublic = resolveRoleBanner(owner, '/denver', 'denver');
    expect(onPublic.tone).toBe('owner');
    expect(onPublic.roleLabel).toBe('Business Owner');
    expect(onPublic.isViewingPublic).toBe(true);
    expect(onPublic.viewContextLabel).toBe('Viewing Public Site');
    expect(onPublic.primaryAction).toEqual({ label: 'My Business Portal', href: '/denver/portal' });

    const onPortal = resolveRoleBanner(owner, '/denver/portal', 'denver');
    expect(onPortal.isViewingPublic).toBe(false);
    expect(onPortal.viewContextLabel).toBe('Business Owner Portal');
    expect(onPortal.primaryAction).toEqual({ label: 'View Public Map', href: '/denver' });
  });

  it('clearly distinguishes Org Admin and Site Owner contexts', () => {
    const admin = {
      uid: 'u2',
      email: 'admin@denver.org',
      displayName: 'Admin',
      provider: 'google' as const,
      role: 'tenant_admin' as const,
      tenantId: 'denver',
    };
    const adminOnPublic = resolveRoleBanner(admin, '/denver', 'denver');
    expect(adminOnPublic.tone).toBe('admin');
    expect(adminOnPublic.isViewingPublic).toBe(true);
    expect(adminOnPublic.primaryAction).toEqual({ label: 'Org Admin', href: '/denver/admin' });

    const adminOnAdmin = resolveRoleBanner(admin, '/denver/admin', 'denver');
    expect(adminOnAdmin.isViewingPublic).toBe(false);
    expect(adminOnAdmin.viewContextLabel).toBe('Org Admin Dashboard');
    expect(adminOnAdmin.primaryAction).toEqual({ label: 'View Public Map', href: '/denver' });
    expect(adminOnAdmin.secondaryAction).toEqual({ label: 'Owner Portal', href: '/denver/portal' });

    const adminOnPortal = resolveRoleBanner(admin, '/denver/portal', 'denver');
    expect(adminOnPortal.secondaryAction).toEqual({ label: 'Org Admin', href: '/denver/admin' });

    const siteOwner = {
      uid: 'u3',
      email: 'dylan@alwaysmap.com',
      displayName: 'Dylan',
      provider: 'google' as const,
      role: 'super_admin' as const,
      tenantId: null,
    };
    const ownerOnSiteOwner = resolveRoleBanner(siteOwner, '/site-owner', undefined);
    expect(ownerOnSiteOwner.tone).toBe('site-owner');
    expect(ownerOnSiteOwner.isViewingPublic).toBe(false);
    expect(ownerOnSiteOwner.viewContextLabel).toBe('Site Owner Console');
    expect(ownerOnSiteOwner.primaryAction).toEqual({ label: 'View Public Site', href: '/' });

    const ownerOnTenant = resolveRoleBanner(siteOwner, '/denver', 'denver');
    expect(ownerOnTenant.isViewingPublic).toBe(true);
    expect(ownerOnTenant.primaryAction).toEqual({ label: 'Site Owner Console', href: '/site-owner' });
    expect(ownerOnTenant.secondaryAction).toEqual({ label: 'Manage /denver', href: '/denver/admin' });

    const ownerOnAdmin = resolveRoleBanner(siteOwner, '/denver/admin', 'denver');
    expect(ownerOnAdmin.secondaryAction).toEqual({ label: 'View /denver', href: '/denver' });

    const ownerOnPortal = resolveRoleBanner(siteOwner, '/denver/portal', 'denver');
    expect(ownerOnPortal.secondaryAction).toEqual({ label: 'Admin /denver', href: '/denver/admin' });
  });
});

describe('multi-type location tagging', () => {
  it('upcasts legacy single-type locations and preserves additive types array', () => {
    const legacy = upcastLocation({
      id: 'loc-1',
      name: 'Sunrise Cafe',
      slug: 'sunrise-cafe',
      type: 'coffee-shop',
      lat: 39.74,
      lng: -104.99,
    });
    expect(legacy.type).toBe('coffee-shop');
    expect(legacy.types).toEqual(['coffee-shop']);

    const multi = upcastLocation({
      id: 'loc-2',
      name: 'Sunrise Cafe & Bakery',
      slug: 'sunrise-cafe-bakery',
      type: 'coffee-shop',
      types: ['coffee-shop', 'bakery', 'community'],
      lat: 39.74,
      lng: -104.99,
    });
    expect(multi.type).toBe('coffee-shop');
    expect(multi.types).toEqual(['coffee-shop', 'bakery', 'community']);
  });

  it('matches locations by any of their assigned types in filterLocations', () => {
    const locs = [
      { id: '1', type: 'coffee-shop', types: ['coffee-shop', 'bakery'], lat: 39.74, lng: -104.99 },
      { id: '2', type: 'thrift', types: ['thrift'], lat: 39.74, lng: -104.99 },
    ];
    const filtered = filterLocations({
      locations: locs,
      types: new Set(['bakery']),
      radius: 'any',
      reference: { lat: 39.74, lng: -104.99 },
    });
    expect(filtered.map((r) => r.location.id)).toEqual(['1']);
  });

  it('parses multi-type arrays in parseUpsertLocationBody and derives primary type', () => {
    const parsed = parseUpsertLocationBody({
      name: 'Multi-Tag Shop',
      types: ['bakery', 'coffee-shop', 'community'],
    });
    expect(parsed.type).toBe('bakery');
    expect(parsed.types).toEqual(['bakery', 'coffee-shop', 'community']);
  });
});

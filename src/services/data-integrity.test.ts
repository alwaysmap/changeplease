import { describe, expect, it } from 'vitest';
import { haversineMeters } from '../lib/distance';
import { animate } from '../locator/animate';
import { createMemoryAdminStore } from './admin/store';
import { exportTenantBundle, planTenantImport } from './portability';
import { LocationSchema } from './schemas';
import { parseLocationsFromCsv } from './sheets';

describe('Wave 4 — Data integrity, import/export round-trip & numeric edge cases', () => {
  it('importTenant preserves campaigns, avoids ghost buckets on dryRun, and reconciles by slug', async () => {
    const source = createMemoryAdminStore();
    await source.updateTenantSettings('denver', { displayName: 'Denver Coalition' });
    const loc = await source.upsertLocation('denver', {
      id: 'loc-1',
      name: 'Sunrise Coffee',
      slug: 'sunrise-coffee',
      city: 'Denver',
      state: 'CO',
    });
    await source.upsertCampaign('denver', {
      locationId: loc.id,
      locationSlug: loc.slug,
      name: 'Spring Market',
      code: 'spring-market',
    });

    const exportedJson = await source.exportTenant('denver', 'json');
    const target = createMemoryAdminStore();

    // Dry run must NOT create a ghost tenant bucket
    const dry = await target.importTenant('denver', JSON.parse(exportedJson), { dryRun: true });
    expect(dry.valid).toBe(true);
    expect(await target.listTenants()).toEqual([]);

    // Actual import preserves locations AND campaigns
    const res = await target.importTenant('denver', JSON.parse(exportedJson));
    expect(res.valid).toBe(true);
    expect((await target.listCampaigns('denver')).map((c) => c.code)).toEqual(['spring-market']);

    // Re-importing same slug with a different id updates in place without duplicating the slug
    const modified = JSON.parse(exportedJson);
    modified.locations[0].id = 'loc-different-id';
    modified.locations[0].mission = 'Updated mission';
    await target.importTenant('denver', modified);
    const after = await target.listLocations('denver');
    expect(after).toHaveLength(1);
    expect(after[0].mission).toBe('Updated mission');
  });

  it('planTenantImport ignores JSON key order when comparing existing vs incoming locations', () => {
    const existing = LocationSchema.parse({
      schemaVersion: 1,
      id: 'loc-1',
      name: 'Sunrise Coffee',
      slug: 'sunrise-coffee',
      address: '123 Main',
      city: 'Denver',
      state: 'CO',
      lat: 39.7,
      lng: -104.9,
      website: null,
      mission: 'Jobs',
      populationsServed: [],
      hiringModel: null,
      photo: null,
      type: 'coffee-shop',
      featured: false,
      lastModified: null,
      status: 'Approved',
      ownerUid: null,
      pendingDraft: null,
    });
    // Same object with reversed key insertion order
    const reordered = Object.fromEntries(Object.entries(existing).reverse()) as typeof existing;
    const bundle = exportTenantBundle(
      {
        schemaVersion: 1,
        slug: 'denver',
        displayName: 'Denver',
        mode: 'coalition',
        defaultCenter: { lat: 39.7, lng: -104.9 },
        defaultZoom: 11,
        releaseChannel: 'stable',
        listedPublicly: true,
        aboutText: '',
        websiteUrl: null,
        heroGraphic: null,
        createdAt: null,
      },
      [],
      [reordered],
      [],
    );
    const plan = planTenantImport(JSON.stringify(bundle), [existing]);
    expect(plan.toUpdate).toHaveLength(0);
    expect(plan.unchanged).toHaveLength(1);
  });

  it('parseLocationsFromCsv maps blank Lat/Lng to null (not 0,0) and avoids slug collisions', () => {
    const csv = [
      'Name,Slug,Address,City,State,Lat,Lng,Geocoded Address,Website,Mission,Populations Served,Hiring Model,Photo URL,Type,Featured,Status,Notes,Last Modified',
      'Cafe One,,1 Main,Denver,CO,,,,,,,Direct,,coffee-shop,false,Approved,,',
      'Cafe One,,2 Main,Denver,CO,39.7,-104.9,,,,,Direct,,coffee-shop,false,Approved,,',
      'Cafe One 2,,3 Main,Denver,CO,39.7,-104.9,,,,,Direct,,coffee-shop,false,Approved,,',
    ].join('\n');
    const rows = parseLocationsFromCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[0].lat).toBeNull();
    expect(rows[0].lng).toBeNull();
    const slugs = rows.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('LocationSchema enforces latitude [-90, 90] and longitude [-180, 180] bounds', () => {
    const bad = LocationSchema.safeParse({
      id: 'loc-bad',
      name: 'Bad Coords',
      slug: 'bad-coords',
      address: '',
      city: '',
      state: '',
      lat: 95,
      lng: -200,
      website: null,
      mission: '',
      populationsServed: [],
      hiringModel: null,
      photo: null,
      type: 'coffee-shop',
      featured: false,
      lastModified: null,
      status: 'Approved',
    });
    expect(bad.success).toBe(false);
  });

  it('haversineMeters and animate handle antipodal points and ms<=0 without NaN', () => {
    const antipodal = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    expect(Number.isFinite(antipodal)).toBe(true);
    expect(antipodal).toBeGreaterThan(20_000_000);

    const ticks: number[] = [];
    animate({
      from: 0,
      to: 10,
      ms: 0,
      lerp: (a, b, t) => a + (b - a) * t,
      onTick: (v) => ticks.push(v),
    });
    expect(ticks.every((v) => Number.isFinite(v))).toBe(true);
  });
});

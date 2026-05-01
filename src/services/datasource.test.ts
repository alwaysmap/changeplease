import { describe, it, expect } from 'vitest';
import { chooseDataSource, sheetSource, fixtureSource } from './index';

describe('chooseDataSource', () => {
  it('returns SheetSource by default (no env)', () => {
    expect(chooseDataSource({})).toBe(sheetSource);
  });

  it('returns FixtureSource when DATA_SOURCE=fixture', () => {
    expect(chooseDataSource({ DATA_SOURCE: 'fixture' })).toBe(fixtureSource);
  });

  it('returns SheetSource when DATA_SOURCE=sheet', () => {
    expect(chooseDataSource({ DATA_SOURCE: 'sheet' })).toBe(sheetSource);
  });

  it('returns FixtureSource when USE_FIXTURES=1 (back-compat)', () => {
    expect(chooseDataSource({ USE_FIXTURES: '1' })).toBe(fixtureSource);
  });

  it('DATA_SOURCE wins over USE_FIXTURES when both are set', () => {
    expect(chooseDataSource({ DATA_SOURCE: 'sheet', USE_FIXTURES: '1' })).toBe(sheetSource);
  });

  it('throws on DATA_SOURCE=directus until U6 ships the adapter', () => {
    expect(() => chooseDataSource({ DATA_SOURCE: 'directus' })).toThrow(/U6/);
  });
});

describe('FixtureSource shape parity with SheetSource', () => {
  it('FixtureSource.fetchLocations returns an array of valid Locations', async () => {
    const locations = await fixtureSource.fetchLocations();
    expect(Array.isArray(locations)).toBe(true);
    expect(locations.length).toBeGreaterThan(0);
    // Spot-check that the shape carries the fields Astro consumers depend on.
    const first = locations[0];
    expect(first).toHaveProperty('id');
    expect(first).toHaveProperty('slug');
    expect(first).toHaveProperty('lat');
    expect(first).toHaveProperty('lng');
    expect(first).toHaveProperty('status');
  });

  it('FixtureSource.fetchTypes returns an array of valid Types', async () => {
    const types = await fixtureSource.fetchTypes();
    expect(Array.isArray(types)).toBe(true);
    expect(types.length).toBeGreaterThan(0);
    const first = types[0];
    expect(first).toHaveProperty('key');
    expect(first).toHaveProperty('label');
    expect(first).toHaveProperty('color');
    expect(first).toHaveProperty('icon');
  });

  it('FixtureSource.fetchStories returns an empty array when stories.json is absent', async () => {
    const stories = await fixtureSource.fetchStories();
    expect(Array.isArray(stories)).toBe(true);
    // No stories.json fixture exists in v1; rendering ships in v1.5.
    expect(stories).toHaveLength(0);
  });

  it('SheetSource.fetchStories returns an empty array (Sheet has no Stories collection)', async () => {
    const stories = await sheetSource.fetchStories();
    expect(stories).toEqual([]);
  });
});

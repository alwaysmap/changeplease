import { describe, it, expect } from 'vitest';
import { filterLocations, selectFeaturedSlugs, resolveReference, scrollTargetTop, anchorLabel } from './filterLocations';

// Small fixture — 5 locations in a predictable grid around Denver, so assertions
// can hard-code expected distances without math mistakes hiding bugs.
const origin = { lat: 39.74, lng: -104.99 }; // Denver-ish
const locations = [
  { slug: 'a', name: 'A', type: 'coffee-shop', lat: 39.74, lng: -104.99, featured: false }, // 0 mi
  { slug: 'b', name: 'B', type: 'cafe',        lat: 39.76, lng: -104.99, featured: false }, // ~1.4 mi N
  { slug: 'c', name: 'C', type: 'other',       lat: 39.74, lng: -104.95, featured: false }, // ~2.1 mi E
  { slug: 'd', name: 'D', type: 'coffee-shop', lat: 39.80, lng: -104.99, featured: true  }, // ~4.1 mi N, featured
  { slug: 'e', name: 'E', type: 'coffee-shop', lat: 39.90, lng: -104.99, featured: false }, // ~11 mi N
];

const allTypes = new Set(['coffee-shop', 'cafe', 'other']);

describe('filterLocations', () => {
  it('returns all locations when radius is "any" and all types active', () => {
    const result = filterLocations({ locations, types: allTypes, radius: 'any', reference: origin });
    expect(result.length).toBe(5);
  });

  it('filters by type', () => {
    const result = filterLocations({ locations, types: new Set(['cafe']), radius: 'any', reference: origin });
    expect(result.map((r) => r.location.slug)).toEqual(['b']);
  });

  it('filters by multiple types', () => {
    const result = filterLocations({ locations, types: new Set(['coffee-shop', 'other']), radius: 'any', reference: origin });
    expect(result.map((r) => r.location.slug)).toEqual(['a', 'c', 'd', 'e']);
  });

  it('filters by radius (3 miles keeps locations within 3 mi of reference)', () => {
    const result = filterLocations({ locations, types: allTypes, radius: 3, reference: origin });
    const slugs = result.map((r) => r.location.slug);
    expect(slugs).toContain('a');
    expect(slugs).toContain('b');
    expect(slugs).toContain('c');
    expect(slugs).not.toContain('d'); // > 3 mi
    expect(slugs).not.toContain('e');
  });

  it('sorts strictly by distance, ignoring featured status', () => {
    const result = filterLocations({ locations, types: allTypes, radius: 'any', reference: origin });
    // d is featured but that no longer affects order — it's farther than
    // a/b/c and should land after them.
    expect(result.map((r) => r.location.slug)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns ALL locations when types set is empty (pass-through)', () => {
    const result = filterLocations({ locations, types: new Set(), radius: 'any', reference: origin });
    expect(result.length).toBe(5);
    expect(result.map((r) => r.location.slug)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('excludes locations whose type is not in the filter set', () => {
    const result = filterLocations({ locations, types: new Set(['bakery']), radius: 'any', reference: origin });
    expect(result).toEqual([]);
  });

  it('recalculates distances when reference changes', () => {
    const far = { lat: 40.0, lng: -104.99 };
    const fromDenver = filterLocations({ locations, types: allTypes, radius: 'any', reference: origin });
    const fromFar = filterLocations({ locations, types: allTypes, radius: 'any', reference: far });
    const aDenver = fromDenver.find((r) => r.location.slug === 'a')!.meters;
    const aFar = fromFar.find((r) => r.location.slug === 'a')!.meters;
    expect(aFar).toBeGreaterThan(aDenver);
  });

  it('includes the reference itself at distance 0', () => {
    const result = filterLocations({ locations, types: allTypes, radius: 1, reference: origin });
    const a = result.find((r) => r.location.slug === 'a');
    expect(a?.meters).toBeCloseTo(0, 1);
  });
});

describe('scrollTargetTop', () => {
  it('returns 0 when card is at scroller top', () => {
    expect(scrollTargetTop({
      cardViewportTop: 100, scrollerViewportTop: 100,
      currentScrollTop: 0, scrollPaddingTop: 0,
    })).toBe(0);
  });

  it('accounts for current scroll offset', () => {
    expect(scrollTargetTop({
      cardViewportTop: 150, scrollerViewportTop: 100,
      currentScrollTop: 200, scrollPaddingTop: 0,
    })).toBe(250);
  });

  it('subtracts scroll-padding-top', () => {
    expect(scrollTargetTop({
      cardViewportTop: 400, scrollerViewportTop: 100,
      currentScrollTop: 0, scrollPaddingTop: 60,
    })).toBe(240);
  });

  it('clamps to 0 when target would be negative', () => {
    expect(scrollTargetTop({
      cardViewportTop: 120, scrollerViewportTop: 100,
      currentScrollTop: 0, scrollPaddingTop: 100,
    })).toBe(0);
  });
});

describe('anchorLabel', () => {
  const loc = { lat: 0, lng: 0 };
  it('returns "you" when anchored to user and location is known', () => {
    expect(anchorLabel({ anchorToUser: true, userLocation: loc })).toBe('you');
  });
  it('returns "map center" when not anchored to user', () => {
    expect(anchorLabel({ anchorToUser: false, userLocation: loc })).toBe('map center');
  });
  it('returns "map center" when anchored but no user location', () => {
    expect(anchorLabel({ anchorToUser: true, userLocation: null })).toBe('map center');
  });
});

describe('resolveReference', () => {
  const user = { lat: 39.75, lng: -104.99 };
  const map = { lat: 40.0, lng: -105.1 };

  it('returns user location when anchored and available', () => {
    expect(resolveReference({ anchorToUser: true, userLocation: user, mapCenter: map })).toEqual(user);
  });

  it('returns map center when not anchored to user, even if user location is known', () => {
    expect(resolveReference({ anchorToUser: false, userLocation: user, mapCenter: map })).toEqual(map);
  });

  it('falls back to map center when anchored to user but no user location yet', () => {
    expect(resolveReference({ anchorToUser: true, userLocation: null, mapCenter: map })).toEqual(map);
  });

  it('returns map center when neither anchored nor located', () => {
    expect(resolveReference({ anchorToUser: false, userLocation: null, mapCenter: map })).toEqual(map);
  });
});

describe('selectFeaturedSlugs', () => {
  const base = { status: 'Approved' as const };

  it('returns at most `cap` slugs', () => {
    const input = [
      { slug: 'x', featured: true, lastModified: '2026-01-01', ...base },
      { slug: 'y', featured: true, lastModified: '2026-02-01', ...base },
      { slug: 'z', featured: true, lastModified: '2026-03-01', ...base },
      { slug: 'w', featured: true, lastModified: '2026-04-01', ...base },
    ];
    const result = selectFeaturedSlugs(input, 2);
    expect(result.size).toBe(2);
  });

  it('picks the most recently-updated', () => {
    const input = [
      { slug: 'x', featured: true, lastModified: '2026-01-01', ...base },
      { slug: 'y', featured: true, lastModified: '2026-04-01', ...base },
      { slug: 'z', featured: true, lastModified: '2026-02-01', ...base },
    ];
    const result = selectFeaturedSlugs(input, 1);
    expect(result.has('y')).toBe(true);
  });

  it('ignores non-featured locations', () => {
    const input = [
      { slug: 'x', featured: false, lastModified: '2026-04-01', ...base },
      { slug: 'y', featured: true,  lastModified: '2026-01-01', ...base },
    ];
    const result = selectFeaturedSlugs(input, 2);
    expect(result.has('x')).toBe(false);
    expect(result.has('y')).toBe(true);
  });

  it('ignores non-live statuses (Pending, Hidden)', () => {
    const input = [
      { slug: 'x', featured: true, lastModified: '2026-04-01', status: 'Pending' as const },
      { slug: 'y', featured: true, lastModified: '2026-01-01', status: 'Hidden'  as const },
      { slug: 'z', featured: true, lastModified: '2026-03-01', status: 'Approved' as const },
    ];
    const result = selectFeaturedSlugs(input, 3);
    expect(result).toEqual(new Set(['z']));
  });

  it('breaks ties by slug (deterministic)', () => {
    const input = [
      { slug: 'b', featured: true, lastModified: '2026-01-01', ...base },
      { slug: 'a', featured: true, lastModified: '2026-01-01', ...base },
    ];
    const result = selectFeaturedSlugs(input, 1);
    expect(result.has('a')).toBe(true);
  });

  it('treats null lastModified as oldest', () => {
    const input = [
      { slug: 'x', featured: true, lastModified: null, ...base },
      { slug: 'y', featured: true, lastModified: '2026-01-01', ...base },
    ];
    const result = selectFeaturedSlugs(input, 1);
    expect(result.has('y')).toBe(true);
  });
});

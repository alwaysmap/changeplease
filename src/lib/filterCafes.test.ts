import { describe, it, expect } from 'vitest';
import { filterCafes, selectFeaturedSlugs, resolveReference, scrollTargetTop, anchorLabel } from './filterCafes';
import type { CafeCategory } from '../services/types';

// Small fixture — 5 cafes in a predictable grid around Denver, so assertions
// can hard-code expected distances without math mistakes hiding bugs.
const origin = { lat: 39.74, lng: -104.99 }; // Denver-ish
const cafes = [
  { slug: 'a', name: 'A', category: 'coffeeshop' as CafeCategory, lat: 39.74, lng: -104.99, featured: false }, // 0 mi
  { slug: 'b', name: 'B', category: 'cafe' as CafeCategory,       lat: 39.76, lng: -104.99, featured: false }, // ~1.4 mi N
  { slug: 'c', name: 'C', category: 'other' as CafeCategory,      lat: 39.74, lng: -104.95, featured: false }, // ~2.1 mi E
  { slug: 'd', name: 'D', category: 'coffeeshop' as CafeCategory, lat: 39.80, lng: -104.99, featured: true  }, // ~4.1 mi N, featured
  { slug: 'e', name: 'E', category: 'coffeeshop' as CafeCategory, lat: 39.90, lng: -104.99, featured: false }, // ~11 mi N
];

const allCats = new Set<CafeCategory>(['coffeeshop', 'cafe', 'other']);

describe('filterCafes', () => {
  it('returns all cafes when radius is "any" and all categories active', () => {
    const result = filterCafes({ cafes, categories: allCats, radius: 'any', reference: origin });
    expect(result.length).toBe(5);
  });

  it('filters by category', () => {
    const result = filterCafes({ cafes, categories: new Set(['cafe']), radius: 'any', reference: origin });
    expect(result.map((r) => r.cafe.slug)).toEqual(['b']);
  });

  it('filters by radius (3 miles keeps cafes within 3 mi of reference)', () => {
    const result = filterCafes({ cafes, categories: allCats, radius: 3, reference: origin });
    const slugs = result.map((r) => r.cafe.slug);
    expect(slugs).toContain('a');
    expect(slugs).toContain('b');
    expect(slugs).toContain('c');
    expect(slugs).not.toContain('d'); // > 3 mi
    expect(slugs).not.toContain('e');
  });

  it('sorts strictly by distance, ignoring featured status', () => {
    const result = filterCafes({ cafes, categories: allCats, radius: 'any', reference: origin });
    // d is featured but that no longer affects order — it's farther than
    // a/b/c and should land after them.
    expect(result.map((r) => r.cafe.slug)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns empty when no cafes match', () => {
    const result = filterCafes({ cafes, categories: new Set(), radius: 'any', reference: origin });
    expect(result).toEqual([]);
  });

  it('recalculates distances when reference changes', () => {
    const far = { lat: 40.0, lng: -104.99 };
    const fromDenver = filterCafes({ cafes, categories: allCats, radius: 'any', reference: origin });
    const fromFar = filterCafes({ cafes, categories: allCats, radius: 'any', reference: far });
    const aDenver = fromDenver.find((r) => r.cafe.slug === 'a')!.meters;
    const aFar = fromFar.find((r) => r.cafe.slug === 'a')!.meters;
    expect(aFar).toBeGreaterThan(aDenver);
  });

  it('includes the reference itself at distance 0', () => {
    const result = filterCafes({ cafes, categories: allCats, radius: 1, reference: origin });
    const a = result.find((r) => r.cafe.slug === 'a');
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
    // Card is 50px below scroller top in viewport, scroller scrolled 200px.
    // Card's actual position relative to scroller = 200 + 50 = 250.
    expect(scrollTargetTop({
      cardViewportTop: 150, scrollerViewportTop: 100,
      currentScrollTop: 200, scrollPaddingTop: 0,
    })).toBe(250);
  });

  it('subtracts scroll-padding-top', () => {
    expect(scrollTargetTop({
      cardViewportTop: 400, scrollerViewportTop: 100,
      currentScrollTop: 0, scrollPaddingTop: 60,
    })).toBe(240); // 300 - 60
  });

  it('clamps to 0 when target would be negative', () => {
    // Padding bigger than card position — can't scroll past the top.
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

  it('ignores non-featured cafes', () => {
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

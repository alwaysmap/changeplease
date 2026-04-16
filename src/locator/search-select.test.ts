import { describe, it, expect } from 'vitest';
import { planFilterLiftForSearchHit } from './search-select';

describe('planFilterLiftForSearchHit', () => {
  const noFilters = { radius: 'any' as const, types: new Set<string>() };

  it('no filters active: no lifts needed', () => {
    expect(planFilterLiftForSearchHit('coffee-shop', noFilters)).toEqual({
      liftRadius: false,
      clearTypes: false,
    });
  });

  it('radius set, type filter empty: lifts radius only', () => {
    expect(
      planFilterLiftForSearchHit('coffee-shop', { radius: 3, types: new Set() }),
    ).toEqual({ liftRadius: true, clearTypes: false });
  });

  it('radius any, type filter includes target: no lifts', () => {
    expect(
      planFilterLiftForSearchHit('coffee-shop', {
        radius: 'any',
        types: new Set(['coffee-shop', 'cafe']),
      }),
    ).toEqual({ liftRadius: false, clearTypes: false });
  });

  it('radius any, type filter excludes target: clears types only', () => {
    expect(
      planFilterLiftForSearchHit('bakery', {
        radius: 'any',
        types: new Set(['coffee-shop', 'cafe']),
      }),
    ).toEqual({ liftRadius: false, clearTypes: true });
  });

  it('both radius and type filter exclude target: lifts both', () => {
    expect(
      planFilterLiftForSearchHit('bakery', {
        radius: 1,
        types: new Set(['coffee-shop']),
      }),
    ).toEqual({ liftRadius: true, clearTypes: true });
  });

  it('radius set, type filter includes target: lifts radius only', () => {
    // Picking a matching type but outside the radius — the radius is the
    // only thing that could hide the target, so only it gets lifted.
    expect(
      planFilterLiftForSearchHit('coffee-shop', {
        radius: 5,
        types: new Set(['coffee-shop']),
      }),
    ).toEqual({ liftRadius: true, clearTypes: false });
  });

  it('single-entry type filter with a different type: clears', () => {
    expect(
      planFilterLiftForSearchHit('nonprofit', {
        radius: 'any',
        types: new Set(['coffee-shop']),
      }),
    ).toEqual({ liftRadius: false, clearTypes: true });
  });

  it('type filter of size 1 matching target: no clear', () => {
    expect(
      planFilterLiftForSearchHit('coffee-shop', {
        radius: 'any',
        types: new Set(['coffee-shop']),
      }),
    ).toEqual({ liftRadius: false, clearTypes: false });
  });
});

import { describe, it, expect } from 'vitest';
import { sortTypesByCount, shouldShowClearAll } from './type-filter';
import type { LocationType } from '../services/types';

const makeType = (key: string, label: string): LocationType => ({
  key,
  label,
  color: '#000000',
  icon: 'heart',
});

describe('sortTypesByCount', () => {
  it('sorts by count descending', () => {
    const types = [
      makeType('coffee-shop', 'Coffee shop'),
      makeType('bakery', 'Bakery'),
      makeType('other', 'Other'),
    ];
    const counts = { 'coffee-shop': 3, bakery: 10, other: 1 };
    const out = sortTypesByCount(types, counts);
    expect(out.map((t) => t.key)).toEqual(['bakery', 'coffee-shop', 'other']);
  });

  it('breaks count ties alphabetically by label', () => {
    const types = [
      makeType('zebra', 'Zebra'),
      makeType('apple', 'Apple'),
      makeType('mango', 'Mango'),
    ];
    const counts = { zebra: 5, apple: 5, mango: 5 };
    const out = sortTypesByCount(types, counts);
    expect(out.map((t) => t.key)).toEqual(['apple', 'mango', 'zebra']);
  });

  it('treats missing counts as zero', () => {
    const types = [
      makeType('bakery', 'Bakery'),
      makeType('other', 'Other'),
    ];
    const counts = { bakery: 2 };
    const out = sortTypesByCount(types, counts);
    expect(out.map((t) => t.key)).toEqual(['bakery', 'other']);
  });

  it('is pure — does not mutate input', () => {
    const types = [
      makeType('b', 'B'),
      makeType('a', 'A'),
    ];
    const before = types.map((t) => t.key);
    sortTypesByCount(types, {});
    expect(types.map((t) => t.key)).toEqual(before);
  });
});

describe('shouldShowClearAll', () => {
  it('returns false for 0 selected', () => {
    expect(shouldShowClearAll(0)).toBe(false);
  });
  it('returns false for 1 selected', () => {
    expect(shouldShowClearAll(1)).toBe(false);
  });
  it('returns true for 2 selected', () => {
    expect(shouldShowClearAll(2)).toBe(true);
  });
  it('returns true for larger counts', () => {
    expect(shouldShowClearAll(5)).toBe(true);
  });
});

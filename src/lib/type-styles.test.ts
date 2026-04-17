import { describe, it, expect } from 'vitest';
import { resolveTypeStyle } from './type-styles';
import { LOCATION_TYPE_ICONS } from './location-type-icons';
import type { LocationType } from '../services/types';

const TYPES: LocationType[] = [
  { key: 'coffee-shop', label: 'Coffee Shop', color: '#5d4037', icon: 'coffee' },
  { key: 'cafe', label: 'Cafe', color: '#c97551', icon: 'restaurant' },
  { key: 'bakery', label: 'Bakery', color: '#8d6e63', icon: 'bakery' },
];

describe('resolveTypeStyle', () => {
  it('returns matching color, svgPath, and label for a known type key', () => {
    const style = resolveTypeStyle('coffee-shop', TYPES);
    expect(style.color).toBe('#5d4037');
    expect(style.label).toBe('Coffee Shop');
    expect(style.svgPath).toBe(LOCATION_TYPE_ICONS.coffee.svgPath);
  });

  it('resolves another known key independently', () => {
    const style = resolveTypeStyle('bakery', TYPES);
    expect(style.color).toBe('#8d6e63');
    expect(style.label).toBe('Bakery');
    expect(style.svgPath).toBe(LOCATION_TYPE_ICONS.bakery.svgPath);
  });

  it('returns the fallback style for an unknown type key', () => {
    const style = resolveTypeStyle('unknown-key', TYPES);
    expect(style.color).toBe('#888888');
    expect(style.label).toBe('Other');
    expect(style.svgPath).toBe(LOCATION_TYPE_ICONS.heart.svgPath);
  });

  it('returns the fallback style when the types array is empty', () => {
    const style = resolveTypeStyle('coffee-shop', []);
    expect(style.color).toBe('#888888');
    expect(style.label).toBe('Other');
    expect(style.svgPath).toBe(LOCATION_TYPE_ICONS.heart.svgPath);
  });

  it('fallback style has a non-empty svgPath and a valid hex color', () => {
    const style = resolveTypeStyle('anything', []);
    expect(style.svgPath).toBeTruthy();
    expect(style.svgPath.length).toBeGreaterThan(0);
    expect(style.color).toMatch(/^#[0-9a-fA-F]{6}$/);
  });
});

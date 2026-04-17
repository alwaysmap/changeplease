import { describe, it, expect } from 'vitest';
import { LOCATION_TYPE_ICONS, hasIcon } from './location-type-icons';

const SEEDED_SLUGS = [
  'coffee',
  'restaurant',
  'shop',
  'bag',
  'bakery',
  'heart',
  'book',
  'leaf',
  'sparkle',
  'hands',
] as const;

describe('hasIcon', () => {
  it.each(SEEDED_SLUGS)('returns true for seeded slug "%s"', (slug) => {
    expect(hasIcon(slug)).toBe(true);
  });

  it('returns false for a slug with a file extension', () => {
    expect(hasIcon('coffee.svg')).toBe(false);
  });

  it('returns false for an unknown slug', () => {
    expect(hasIcon('unknown-slug')).toBe(false);
  });
});

describe('LOCATION_TYPE_ICONS', () => {
  it('every entry has a non-empty svgPath', () => {
    for (const [slug, entry] of Object.entries(LOCATION_TYPE_ICONS)) {
      expect(entry.svgPath, `svgPath for "${slug}" should be non-empty`).toBeTruthy();
      expect(typeof entry.svgPath).toBe('string');
      expect(entry.svgPath.length).toBeGreaterThan(0);
    }
  });

  it('contains exactly the 10 seeded slugs', () => {
    expect(Object.keys(LOCATION_TYPE_ICONS).sort()).toEqual([...SEEDED_SLUGS].sort());
  });
});

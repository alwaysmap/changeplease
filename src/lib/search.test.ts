import { describe, it, expect } from 'vitest';
import { levenshtein, searchCafes } from './search';

describe('levenshtein', () => {
  it('returns 0 for identical strings', () => {
    expect(levenshtein('abc', 'abc')).toBe(0);
  });

  it('returns length when one string is empty', () => {
    expect(levenshtein('', 'abcd')).toBe(4);
    expect(levenshtein('abcd', '')).toBe(4);
  });

  it('counts single-character edits', () => {
    expect(levenshtein('cat', 'car')).toBe(1);
    expect(levenshtein('cat', 'cats')).toBe(1);
    expect(levenshtein('cat', 'at')).toBe(1);
  });

  it('counts multiple edits', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
  });
});

describe('searchCafes', () => {
  const cafes = [
    { slug: 'change-please', name: 'Change Please' },
    { slug: 'dirt-coffee', name: 'DIRT Coffee Bar' },
    { slug: 'convict-coffee', name: 'Convict Coffee Company' },
    { slug: 'ember-coffee', name: 'Ember Coffee' },
    { slug: 'sunrise-grounds', name: 'Sunrise Grounds' },
  ];

  it('returns empty for empty query', () => {
    expect(searchCafes(cafes, '')).toEqual([]);
    expect(searchCafes(cafes, '   ')).toEqual([]);
  });

  it('finds exact match case-insensitively', () => {
    const hits = searchCafes(cafes, 'change please');
    expect(hits[0].cafe.slug).toBe('change-please');
    expect(hits[0].score).toBe(0);
  });

  it('prefers prefix matches over substring matches', () => {
    const hits = searchCafes(cafes, 'change');
    expect(hits[0].cafe.slug).toBe('change-please');
  });

  it('finds substring matches (case-insensitive)', () => {
    const hits = searchCafes(cafes, 'COFFEE');
    const slugs = hits.map((h) => h.cafe.slug);
    expect(slugs).toContain('dirt-coffee');
    expect(slugs).toContain('convict-coffee');
    expect(slugs).toContain('ember-coffee');
  });

  it('tolerates typos via Levenshtein', () => {
    const hits = searchCafes(cafes, 'dert');
    expect(hits[0].cafe.slug).toBe('dirt-coffee');
  });

  it('rejects unreasonable matches (high edit distance)', () => {
    const hits = searchCafes(cafes, 'xyz');
    expect(hits).toEqual([]);
  });

  it('respects the limit', () => {
    const hits = searchCafes(cafes, 'coffee', 2);
    expect(hits).toHaveLength(2);
  });

  it('sorts by score ascending (best first)', () => {
    const hits = searchCafes(cafes, 'coffee');
    for (let i = 1; i < hits.length; i++) {
      expect(hits[i].score).toBeGreaterThanOrEqual(hits[i - 1].score);
    }
  });
});

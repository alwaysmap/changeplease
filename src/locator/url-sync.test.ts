import { describe, it, expect } from 'vitest';
import { parseFocus, withFocus, parseTypes, withTypes } from './url-sync';

describe('parseFocus', () => {
  it('returns the focus slug when present', () => {
    expect(parseFocus('?focus=lift-off')).toBe('lift-off');
  });

  it('returns null when missing', () => {
    expect(parseFocus('')).toBe(null);
    expect(parseFocus('?other=x')).toBe(null);
  });

  it('returns the first focus value when duplicated', () => {
    expect(parseFocus('?focus=a&focus=b')).toBe('a');
  });
});

describe('withFocus', () => {
  it('adds ?focus= when slug provided', () => {
    const out = withFocus('https://example.test/locator', 'sunrise');
    expect(new URL(out).searchParams.get('focus')).toBe('sunrise');
  });

  it('removes ?focus= when slug is null', () => {
    const out = withFocus('https://example.test/locator?focus=sunrise', null);
    expect(new URL(out).searchParams.has('focus')).toBe(false);
  });

  it('replaces an existing focus without duplicating', () => {
    const out = withFocus('https://example.test/?focus=a', 'b');
    const params = new URL(out).searchParams.getAll('focus');
    expect(params).toEqual(['b']);
  });

  it('preserves unrelated query params', () => {
    const out = withFocus('https://example.test/?q=x&focus=a', 'b');
    const u = new URL(out);
    expect(u.searchParams.get('q')).toBe('x');
    expect(u.searchParams.get('focus')).toBe('b');
  });
});

describe('parseTypes', () => {
  it('parses a comma-separated list', () => {
    expect(parseTypes('?types=coffee-shop,bakery')).toEqual(['coffee-shop', 'bakery']);
  });

  it('returns [] when the query string is empty', () => {
    expect(parseTypes('')).toEqual([]);
  });

  it('returns [] when types param is missing', () => {
    expect(parseTypes('?other=x')).toEqual([]);
  });

  it('returns [] when types param is empty string', () => {
    expect(parseTypes('?types=')).toEqual([]);
  });

  it('trims whitespace around each key', () => {
    expect(parseTypes('?types= coffee-shop ,bakery ')).toEqual(['coffee-shop', 'bakery']);
  });

  it('dedupes repeated keys preserving first occurrence', () => {
    expect(parseTypes('?types=coffee-shop,coffee-shop')).toEqual(['coffee-shop']);
    expect(parseTypes('?types=a,b,a')).toEqual(['a', 'b']);
  });

  it('lowercases keys', () => {
    expect(parseTypes('?types=COFFEE-SHOP')).toEqual(['coffee-shop']);
    expect(parseTypes('?types=Coffee-Shop,BAKERY')).toEqual(['coffee-shop', 'bakery']);
  });

  it('drops empty segments from stray commas', () => {
    expect(parseTypes('?types=,,coffee-shop,,bakery,')).toEqual(['coffee-shop', 'bakery']);
  });
});

describe('withTypes', () => {
  it('adds ?types= when keys are provided', () => {
    const out = withTypes('https://example.test/locator', ['coffee-shop']);
    expect(new URL(out).searchParams.get('types')).toBe('coffee-shop');
  });

  it('joins multiple keys with commas', () => {
    const out = withTypes('https://example.test/', ['coffee-shop', 'bakery']);
    expect(new URL(out).searchParams.get('types')).toBe('coffee-shop,bakery');
  });

  it('omits the types param entirely when keys is empty', () => {
    const out = withTypes('https://example.test/locator', []);
    expect(new URL(out).searchParams.has('types')).toBe(false);
  });

  it('removes an existing types param when called with []', () => {
    const out = withTypes('https://example.test/?types=coffee-shop,bakery', []);
    expect(new URL(out).searchParams.has('types')).toBe(false);
  });

  it('replaces an existing types value without duplicating the param', () => {
    const out = withTypes('https://example.test/?types=cafe', ['coffee-shop']);
    const params = new URL(out).searchParams.getAll('types');
    expect(params).toEqual(['coffee-shop']);
  });

  it('preserves an existing focus param when adding types', () => {
    const out = withTypes('https://example.test/?focus=sunrise', ['coffee-shop']);
    const u = new URL(out);
    expect(u.searchParams.get('focus')).toBe('sunrise');
    expect(u.searchParams.get('types')).toBe('coffee-shop');
  });

  it('preserves an existing focus param when removing types', () => {
    const out = withTypes('https://example.test/?focus=sunrise&types=cafe', []);
    const u = new URL(out);
    expect(u.searchParams.get('focus')).toBe('sunrise');
    expect(u.searchParams.has('types')).toBe(false);
  });

  it('param order in the input URL does not matter', () => {
    const focusFirst = withTypes('https://example.test/?focus=a&types=cafe', ['bakery']);
    const typesFirst = withTypes('https://example.test/?types=cafe&focus=a', ['bakery']);
    expect(new URL(focusFirst).searchParams.get('focus')).toBe('a');
    expect(new URL(focusFirst).searchParams.get('types')).toBe('bakery');
    expect(new URL(typesFirst).searchParams.get('focus')).toBe('a');
    expect(new URL(typesFirst).searchParams.get('types')).toBe('bakery');
  });
});

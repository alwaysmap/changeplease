import { describe, it, expect } from 'vitest';
import { parseFocus, withFocus } from './url-sync';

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

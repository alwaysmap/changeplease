import { describe, expect, it } from 'vitest';
import { buildLocationPath, serializeJsonForScript } from './html';
import { hasIcon } from './location-type-icons';
import { parseOwnedMediaKey, sanitizeMediaUrl } from './security';
import { resolveTypeStyle, sanitizeCssColor } from './type-styles';

describe('Wave 2 — Pure security, XSS, media ownership & tenant path helpers', () => {
  it('serializeJsonForScript neutralizes </script> breakout and round-trips via JSON.parse', () => {
    const payload = { name: 'Cafe </script><script>alert(1)</script> & Co\u2028\u2029' };
    const serialized = serializeJsonForScript(payload);
    expect(serialized).not.toContain('</script>');
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('sanitizeCssColor allows only safe hex colors and blocks attribute injection', () => {
    expect(sanitizeCssColor('#2c5e3b')).toBe('#2c5e3b');
    expect(sanitizeCssColor('#abc')).toBe('#abc');
    expect(sanitizeCssColor('#fff" onload="alert(1)')).toBe('#888888');
    expect(sanitizeCssColor('javascript:alert(1)')).toBe('#888888');
    const style = resolveTypeStyle('bad', [
      { key: 'bad', label: 'Bad', color: '#fff"><img src=x>', icon: 'toString' },
    ]);
    expect(style.color).toBe('#888888');
    expect(style.svgPath.length).toBeGreaterThan(0);
  });

  it('hasIcon rejects Object.prototype properties', () => {
    expect(hasIcon('coffee')).toBe(true);
    expect(hasIcon('toString')).toBe(false);
    expect(hasIcon('constructor')).toBe(false);
    expect(hasIcon('__proto__')).toBe(false);
  });

  it('sanitizeMediaUrl allows safe https and tenant media paths while blocking javascript/data/traversal', () => {
    expect(sanitizeMediaUrl('/api/denver/media/locations/loc-1/photo.png')).toBe(
      '/api/denver/media/locations/loc-1/photo.png',
    );
    expect(sanitizeMediaUrl('https://storage.googleapis.com/bucket/photo.png')).toBe(
      'https://storage.googleapis.com/bucket/photo.png',
    );
    expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMediaUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMediaUrl('/api/denver/media/../../etc/passwd')).toBeNull();
  });

  it('parseOwnedMediaKey verifies a media key strictly belongs to the given location', () => {
    expect(parseOwnedMediaKey('denver', 'loc-1', 'locations/loc-1/123.png')).toBe(
      'locations/loc-1/123.png',
    );
    expect(
      parseOwnedMediaKey('denver', 'loc-1', '/api/denver/media/locations/loc-1/123.png'),
    ).toBe('locations/loc-1/123.png');
    // Cross-business deletion attempt must be rejected
    expect(parseOwnedMediaKey('denver', 'loc-1', 'locations/loc-2/123.png')).toBeNull();
    expect(parseOwnedMediaKey('denver', 'loc-1', 'locations/loc-1/../loc-2/123.png')).toBeNull();
    expect(parseOwnedMediaKey('denver', 'loc-1', 'tenant/hero.png')).toBeNull();
  });

  it('buildLocationPath scopes detail URLs to the tenant slug when provided', () => {
    expect(buildLocationPath('sunrise-coffee', 'portland-arts')).toBe(
      '/portland-arts/location/sunrise-coffee',
    );
    expect(buildLocationPath('sunrise-coffee')).toBe('/location/sunrise-coffee');
  });
});

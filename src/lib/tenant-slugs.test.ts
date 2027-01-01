import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TENANT_ID,
  generateUniqueSlug,
  isValidTenantSlug,
  resolveTenantId,
  slugifyName,
} from './tenant-slugs';

describe('tenant-slugs', () => {
  it('slugifies business and organization names to readable kebab-case', () => {
    expect(slugifyName('Purple Door Coffee')).toBe('purple-door-coffee');
    expect(slugifyName("  Women's Bean Project & Co.! ")).toBe('womens-bean-project-co');
    expect(slugifyName('Café 5280 — Denver')).toBe('cafe-5280-denver');
  });

  it('throws on empty or punctuation-only names', () => {
    expect(() => slugifyName('   ')).toThrow();
    expect(() => slugifyName('!!!')).toThrow();
  });

  it('returns the clean readable slug when unused within a tenant', () => {
    const existing = new Set<string>(['other-cafe']);
    expect(generateUniqueSlug('Purple Door Coffee', existing)).toBe('purple-door-coffee');
  });

  it('appends a short unambiguous random suffix on collision within a tenant', () => {
    const existing = new Set<string>(['purple-door-coffee']);
    const slug = generateUniqueSlug('Purple Door Coffee', existing);
    expect(slug).toMatch(/^purple-door-coffee-[a-hjkmnp-z2-9]{4}$/);
    expect(existing.has(slug)).toBe(false);
  });

  it('validates tenant slugs and rejects path traversal or uppercase', () => {
    expect(isValidTenantSlug('denver')).toBe(true);
    expect(isValidTenantSlug('front-range-2026')).toBe(true);
    expect(isValidTenantSlug('Denver')).toBe(false);
    expect(isValidTenantSlug('../etc')).toBe(false);
    expect(isValidTenantSlug('a/b')).toBe(false);
    expect(isValidTenantSlug('')).toBe(false);
  });

  it('resolves tenant ID with fallback to DEFAULT_TENANT_ID', () => {
    expect(resolveTenantId('boulder')).toBe('boulder');
    expect(resolveTenantId(undefined)).toBe(DEFAULT_TENANT_ID);
    expect(() => resolveTenantId('../bad')).toThrow();
  });
});

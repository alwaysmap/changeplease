// Trustworthy, tenant-unique slug helpers for business locations, campaigns,
// and tenant IDs.

import { randomInt } from 'node:crypto';

export const DEFAULT_TENANT_ID = 'denver';

const TENANT_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Unambiguous lowercase alphabet (excludes 0, o, 1, l, i) for readable suffixes.
const SUFFIX_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Convert a human-readable business or organization name into kebab-case. */
export function slugifyName(name: string): string {
  const normalized = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!normalized) {
    throw new Error('Cannot generate slug from an empty or punctuation-only name.');
  }
  return normalized;
}

/** Generate a short, readable, unambiguous random suffix (default 4 chars). */
export function randomReadableSuffix(length = 4): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SUFFIX_ALPHABET[randomInt(0, SUFFIX_ALPHABET.length)];
  }
  return out;
}

/**
 * Generate a human-readable slug unique within `existingSlugs`.
 * Returns the clean slug if unused; otherwise appends a short random suffix
 * (e.g. `purple-door-coffee-7k2m`).
 */
export function generateUniqueSlug(
  name: string,
  existingSlugs: ReadonlySet<string>,
  suffixLength = 4,
): string {
  const base = slugifyName(name);
  if (!existingSlugs.has(base)) return base;

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `${base}-${randomReadableSuffix(suffixLength)}`;
    if (!existingSlugs.has(candidate)) return candidate;
  }
  throw new Error(`Failed to generate unique slug for "${name}" after 20 attempts.`);
}

/** Strictly validate a tenant ID / slug (lowercase kebab-case, no path separators). */
export function isValidTenantSlug(value: string): boolean {
  return value.length > 0 && value.length <= 64 && TENANT_SLUG_RE.test(value);
}

/** Resolve a tenant ID from route params, defaulting to DEFAULT_TENANT_ID. */
export function resolveTenantId(param: string | undefined): string {
  if (param === undefined) return DEFAULT_TENANT_ID;
  if (!isValidTenantSlug(param)) {
    throw new Error(`Invalid tenant slug: "${param}"`);
  }
  return param;
}

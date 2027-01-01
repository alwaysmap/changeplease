// Curated starter catalog of social-impact business categories.
// Merged with any tenant-specific custom types so organizations and business
// owners always have multiple tags to pick from — never a 1-option dropdown.

import type { LocationType } from '../services/types';

export const DEFAULT_LOCATION_TYPES: readonly LocationType[] = [
  { key: 'coffee-shop', label: 'Coffee & Cafe', color: '#8b4513', icon: 'coffee' },
  { key: 'bakery', label: 'Bakery', color: '#d4882a', icon: 'bakery' },
  { key: 'restaurant', label: 'Restaurant & Kitchen', color: '#c85a32', icon: 'restaurant' },
  { key: 'retail', label: 'Retail & Goods', color: '#6b3fa0', icon: 'shop' },
  { key: 'thrift', label: 'Thrift & Reuse', color: '#2c6e7a', icon: 'bag' },
  { key: 'books', label: 'Books & Media', color: '#2563eb', icon: 'book' },
  { key: 'arts', label: 'Arts & Studio', color: '#be185d', icon: 'sparkle' },
  { key: 'farm', label: 'Farm & Garden', color: '#2c5e3b', icon: 'leaf' },
  { key: 'services', label: 'Services & Repair', color: '#475569', icon: 'hands' },
  { key: 'community', label: 'Community Space', color: '#0f766e', icon: 'heart' },
];

/**
 * Return the tenant's custom types first, followed by any default starter
 * categories whose keys aren't already defined by the tenant.
 */
export function resolveSelectableTypes(tenantTypes: readonly LocationType[]): LocationType[] {
  if (tenantTypes.length === 0) return [...DEFAULT_LOCATION_TYPES];
  const seen = new Set(tenantTypes.map((t) => t.key));
  const merged: LocationType[] = [...tenantTypes];
  for (const fallback of DEFAULT_LOCATION_TYPES) {
    if (!seen.has(fallback.key)) {
      merged.push(fallback);
    }
  }
  return merged;
}

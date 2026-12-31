// Runtime lookup that resolves a location's `type` key (kebab-case string) into
// everything the pin renderer needs to draw: fill color, inline SVG path, and
// the human-readable label used in aria-labels.
//
// Replaces the hardcoded CATEGORY_STYLES record that used to live in
// src/lib/categories.ts. The admin now defines types in the Google Sheet's
// Types tab (key/label/color/icon), and the icon catalog in
// src/lib/location-type-icons.ts supplies the SVG path for each icon slug.
// Keeping this function pure (no module state, no side effects) means pin
// rendering is trivially testable and callers can pass in whatever types
// array they have at hand.

import type { LocationType } from '../services/types';
import { hasIcon, LOCATION_TYPE_ICONS } from './location-type-icons';

export interface TypeStyle {
  color: string;
  /** Inline SVG path data, designed for a 24x24 viewBox, filled white. */
  svgPath: string;
  label: string;
}

const HEX_COLOR_SAFE_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Strictly validate a CSS hex color to prevent HTML/style attribute injection. */
export function sanitizeCssColor(raw: string | null | undefined, fallback = '#888888'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return HEX_COLOR_SAFE_RE.test(trimmed) ? trimmed : fallback;
}

// Neutral fallback for locations whose `type` key isn't in the Types tab.
// Shouldn't happen in practice — the sheet's data validation on the Type
// column prevents it — but defensive so a sheet-vs-types-tab drift never
// crashes a pin render. Grey + heart icon + generic "Other" label reads as
// "something we don't have specific styling for."
const FALLBACK_STYLE: TypeStyle = {
  color: '#888888',
  svgPath: LOCATION_TYPE_ICONS.heart.svgPath,
  label: 'Other',
};

/**
 * Resolve a `LocationType`'s presentation shape (color, svgPath, label) from
 * the Types data, falling back to a neutral grey + heart pin when the key
 * isn't present in `types` or its icon isn't in the catalog.
 */
export function resolveTypeStyle(
  typeKey: string,
  types: LocationType[],
): TypeStyle {
  const match = types.find((t) => t.key === typeKey);
  if (!match) return FALLBACK_STYLE;
  const icon = hasIcon(match.icon) ? LOCATION_TYPE_ICONS[match.icon] : undefined;
  if (!icon) {
    return {
      color: sanitizeCssColor(match.color, FALLBACK_STYLE.color),
      svgPath: FALLBACK_STYLE.svgPath,
      label: match.label,
    };
  }
  return {
    color: sanitizeCssColor(match.color, FALLBACK_STYLE.color),
    svgPath: icon.svgPath,
    label: match.label,
  };
}

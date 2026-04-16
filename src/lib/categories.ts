// Single source of truth for the three cafe categories: their colors, their
// human-readable labels, and the inline SVG path for their pin icon.
//
// Used by Locator.astro (the main map) and MiniMap.astro (the per-cafe map on
// the detail page).
//
// DEPRECATED: slated for deletion in Unit 6 (type-driven pin styling). The
// three keys (`coffeeshop`, `cafe`, `other`) are legacy internal keys; the
// callers translate from the new `Location.type` kebab-case values
// (`coffee-shop`, `cafe`, `other`) via a local lookup.

type LegacyCategoryKey = 'coffeeshop' | 'cafe' | 'other';

export interface CategoryStyle {
  color: string;
  label: string;
  /** Inline SVG path data, designed for a 24x24 viewBox, filled white. */
  icon: string;
}

export const CATEGORY_STYLES: Record<LegacyCategoryKey, CategoryStyle> = {
  coffeeshop: {
    color: '#5d4037',
    label: 'Coffee shop',
    // Material "local_cafe" filled
    icon: '<path d="M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.89 2-2V5c0-1.11-.89-2-2-2zm0 5h-2V5h2v3zM2 19h18v2H2v-2z"/>',
  },
  cafe: {
    color: '#c97551',
    label: 'Cafe',
    // Material "restaurant" filled
    icon: '<path d="M8.1 13.34l2.83-2.83L3.91 3.5c-1.56 1.56-1.56 4.09 0 5.66l4.19 4.18zm6.78-1.81c1.53.71 3.68.21 5.27-1.38 1.91-1.91 2.28-4.65.81-6.12-1.46-1.46-4.2-1.1-6.12.81-1.59 1.59-2.09 3.74-1.38 5.27L3.7 19.87l1.41 1.41L12 14.41l6.88 6.88 1.41-1.41L13.41 13l1.47-1.47z"/>',
  },
  other: {
    color: '#4a7c59',
    label: 'Other',
    // Material "favorite" filled — reads as care/impact
    icon: '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
  },
};

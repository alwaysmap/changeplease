// Curated catalog of Material-style SVG icons for location types.
// Each svgPath is designed for a 24×24 viewBox, filled white — matching the
// convention in categories.ts for rendering inside colored pin teardrops.
//
// Icons are keyed by bare kebab-case slug (no extension, no path).
// The build validator (Unit 2) uses hasIcon() to verify that every type row
// in the Google Sheet references a slug that exists here.

export const LOCATION_TYPE_ICONS: Record<string, { svgPath: string }> = {
  coffee: {
    // Material "local_cafe" filled
    svgPath:
      'M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.89 2-2V5c0-1.11-.89-2-2-2zm0 5h-2V5h2v3zM2 19h18v2H2v-2z',
  },
  restaurant: {
    // Material "restaurant" filled
    svgPath:
      'M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z',
  },
  shop: {
    // Material "storefront" filled
    svgPath:
      'M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z',
  },
  bag: {
    // Material "shopping_bag" filled
    svgPath:
      'M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm6 16H6V8h2v2c0 .55.45 1 1 1s1-.45 1-1V8h4v2c0 .55.45 1 1 1s1-.45 1-1V8h2v12z',
  },
  bakery: {
    // Material "bakery_dining" filled
    svgPath:
      'M20.5 10.94c.13-.32.1-.23.15-.39.3-1.21-.34-2.47-1.5-2.93l-2.01-.8c-.46-.18-.95-.21-1.41-.12-.11-.33-.29-.63-.52-.89-.48-.52-1.15-.81-1.85-.81h-2.71c-.71 0-1.38.29-1.85.81-.24.26-.42.56-.53.88-.46-.09-.95-.06-1.41.12l-2.01.8c-1.16.46-1.8 1.72-1.5 2.93l.15.38C1.1 12.55 0 14.15 0 16c0 .55.45 1 1 1h22c.55 0 1-.45 1-1 0-1.85-1.1-3.45-2.5-5.06zM12 6c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2z',
  },
  heart: {
    // Material "favorite" filled
    svgPath:
      'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  },
  book: {
    // Material "menu_book" filled
    svgPath:
      'M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z',
  },
  leaf: {
    // Material "eco" filled
    svgPath:
      'M6.05 8.05c-2.73 2.73-2.73 7.17 0 9.9C7.42 19.32 9.21 20 11 20s3.58-.68 4.95-2.05C19.43 14.47 20 4 20 4S9.53 4.57 6.05 8.05zm8.49 8.49c-.95.94-2.2 1.46-3.54 1.46-.89 0-1.73-.25-2.48-.68.92-2.88 2.62-5.41 4.88-7.32-2.63 1.36-4.84 3.46-6.37 6-1.48-1.96-1.35-4.75.44-6.54C9.21 7.72 14.04 5.61 17.4 4.98c-.3 3.6-2.5 8.27-4.86 10.56z',
  },
  sparkle: {
    // Material "auto_awesome" filled
    svgPath:
      'M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z',
  },
  hands: {
    // Material "volunteer_activism" filled
    svgPath:
      'M16 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm4 18v-6h2.5l-2.54-7.63A2.01 2.01 0 0 0 18.06 7h-.12a2 2 0 0 0-1.9 1.37l-1.41 4.24L12.8 11.4c-.39-.28-.88-.4-1.36-.29L2 13v2l9.34-1.87 2.28 1.52-1.12 3.36L2 20v2l10.34-2.07 1.01-3.03L15.5 18.5l.37 3.5h2.13l-.37-3.5L20 22z',
  },
};

/** Returns true when the catalog contains an icon for the given bare slug. */
export function hasIcon(slug: string): boolean {
  return Object.hasOwn(LOCATION_TYPE_ICONS, slug);
}

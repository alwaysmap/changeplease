// Distance math + locale-aware formatting. Pure functions, no DOM.

interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in meters between two lat/lng points. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const aa =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(aa));
}

/** Pick imperial vs metric based on the browser's locale. */
function usesImperial(locale: string): boolean {
  // en-US is the dominant imperial locale; a couple of others exist (Liberia,
  // Myanmar) but their browser locales rarely surface here.
  return /^en-US/.test(locale);
}

/** Render a meter distance as the nearest sensible "X mi" / "X km" / etc. */
export function formatDistance(meters: number, locale: string = navigator.language || 'en-US'): string {
  const fmt = (n: number, digits: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);

  if (usesImperial(locale)) {
    const miles = meters / 1609.344;
    if (miles >= 0.1) return `${fmt(miles, 1)} mi`;
    return `${fmt(meters * 3.281, 0)} ft`;
  }
  if (meters >= 1000) return `${fmt(meters / 1000, 1)} km`;
  return `${fmt(meters, 0)} m`;
}

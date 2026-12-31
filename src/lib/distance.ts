// Distance math + locale-aware formatting. Pure functions, no DOM.

import { METERS_PER_MILE } from './filterLocations';

interface LatLng {
  lat: number;
  lng: number;
}

/** Degrees → radians. */
export const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Meters-per-degree at the equator for latitude. Longitude scales by
 *  cos(lat) because degrees of longitude shrink as you move away from it.
 *  111320 is the first-order approximation used throughout — accurate to
 *  ~0.1% for distances under a few hundred km, which is plenty for the
 *  scrim/bounds/threshold math that uses it. */
const METERS_PER_DEG = 111320;

/** Convert a meter offset at a given latitude into lat/lng degree deltas.
 *  Use when you need to build a geographic circle or bounding box from a
 *  radius in meters. */
export function metersToLatLngDelta(meters: number, lat: number): { dLat: number; dLng: number } {
  const cosLat = Math.max(1e-6, Math.abs(Math.cos(toRad(lat))));
  return {
    dLat: meters / METERS_PER_DEG,
    dLng: meters / (METERS_PER_DEG * cosLat),
  };
}

/** Convert a lat/lng degree delta back to a meter offset, using the given
 *  latitude for the longitude correction. Inverse of metersToLatLngDelta.
 *  Use for cheap drift checks where haversine precision is overkill. */
export function latLngDeltaToMeters(dLat: number, dLng: number, lat: number): { dLatM: number; dLngM: number } {
  return {
    dLatM: dLat * METERS_PER_DEG,
    dLngM: dLng * METERS_PER_DEG * Math.cos(toRad(lat)),
  };
}

/** Great-circle distance in meters between two lat/lng points. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const aa =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, aa)));
}

/** Pick imperial vs metric based on the browser's locale. */
function usesImperial(locale: string): boolean {
  // en-US is the dominant imperial locale; a couple of others exist (Liberia,
  // Myanmar) but their browser locales rarely surface here.
  return /^en-US/.test(locale);
}

const numberFormatCache = new Map<string, Intl.NumberFormat>();

function getNumberFormat(locale: string, digits: number): Intl.NumberFormat {
  const key = `${locale}:${digits}`;
  let nf = numberFormatCache.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(locale, { maximumFractionDigits: digits });
    numberFormatCache.set(key, nf);
  }
  return nf;
}

/** Render a meter distance as the nearest sensible "X mi" / "X km" / etc. */
export function formatDistance(meters: number, locale: string = navigator.language || 'en-US'): string {
  const fmt = (n: number, digits: number) => getNumberFormat(locale, digits).format(n);

  if (usesImperial(locale)) {
    const miles = meters / METERS_PER_MILE;
    if (miles >= 0.1) return `${fmt(miles, 1)} mi`;
    return `${fmt(meters * 3.281, 0)} ft`;
  }
  if (meters >= 1000) return `${fmt(meters / 1000, 1)} km`;
  return `${fmt(meters, 0)} m`;
}

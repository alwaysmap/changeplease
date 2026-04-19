import { metersToLatLngDelta } from '../lib/distance';

/** Pure: build a GeoJSON polygon-with-hole Feature that covers everything
 *  OUTSIDE a circle of `radiusMeters` around `center`. MapLibre fills the
 *  outer ring minus the inner ring — so the inside of the circle is clear
 *  and the rest of the world is tinted by whatever fill-color the layer
 *  paints. 64 vertices is enough for a visually smooth circle. */
export function radiusScrimFeature(
  center: { lat: number; lng: number },
  radiusMeters: number,
  steps = 64,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const ring: [number, number][] = [];
  const { dLat, dLng } = metersToLatLngDelta(radiusMeters, center.lat);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([
      center.lng + Math.sin(a) * dLng,
      center.lat + Math.cos(a) * dLat,
    ]);
  }
  // Outer: inset a hair from ±180/±90 to avoid antimeridian edge cases.
  const outer: [number, number][] = [
    [-179.9, -85], [179.9, -85], [179.9, 85], [-179.9, 85], [-179.9, -85],
  ];
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [outer, ring] },
  };
}

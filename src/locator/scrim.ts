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
  const latRad = (center.lat * Math.PI) / 180;
  const dLatPerM = 1 / 111320;
  const dLngPerM = 1 / (111320 * Math.cos(latRad));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([
      center.lng + Math.sin(a) * radiusMeters * dLngPerM,
      center.lat + Math.cos(a) * radiusMeters * dLatPerM,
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

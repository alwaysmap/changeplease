import type * as maplibregl from 'maplibre-gl';
import { metersToLatLngDelta } from '../lib/distance';

/** Animation timings. Named so every `flyTo`/`panTo` site doesn't pick its
 *  own cocktail — tempo tweaks happen in one place. */
export const TIMINGS = {
  /** Focus a specific location at high zoom (click on zoom button, ?focus=). */
  focus: { duration: 700, zoom: 15 },
  /** Pan to a location, preserving current zoom (expand card). */
  pan: { duration: 600 },
  /** Pan to a cafe when its popup opens (short, nestled under the map header). */
  popupPan: { duration: 350 },
  /** Fit-to-radius animation when the user picks a radius. */
  fitRadius: { duration: 600 },
  /** Initial framing animations. */
  frame: { duration: 700 },
} as const;

/** Fly-and-zoom to a specific location (highest-intent focus). */
export function focusLocation(
  map: maplibregl.Map,
  coords: { lat: number; lng: number },
): void {
  map.flyTo({
    center: [coords.lng, coords.lat],
    zoom: TIMINGS.focus.zoom,
    duration: TIMINGS.focus.duration,
    essential: true,
  });
}

/** Pan to a location without changing zoom (card expansion). */
export function panToLocation(
  map: maplibregl.Map,
  coords: { lat: number; lng: number },
): void {
  map.panTo([coords.lng, coords.lat], {
    duration: TIMINGS.pan.duration,
    essential: true,
  });
}

/** Ease the map to a cafe when its popup opens. Padding keeps the cafe
 *  visible below the map header without being pushed off by the popup
 *  bubble. Called from the `popup.on('open', ...)` handler. */
export function panToPinOnPopup(
  map: maplibregl.Map,
  coords: { lat: number; lng: number },
): void {
  map.easeTo({
    center: [coords.lng, coords.lat],
    padding: { top: 200, bottom: 60, left: 40, right: 40 },
    duration: TIMINGS.popupPan.duration,
  });
}

function computeFitPadding(map: maplibregl.Map, maxPad = 60) {
  const container = typeof map.getContainer === 'function' ? map.getContainer() : null;
  const padY = container?.clientHeight
    ? Math.min(maxPad, Math.max(16, Math.floor(container.clientHeight * 0.15)))
    : maxPad;
  const padX = container?.clientWidth
    ? Math.min(maxPad, Math.max(16, Math.floor(container.clientWidth * 0.15)))
    : maxPad;
  return { top: padY, bottom: padY, left: padX, right: padX };
}

/** Fit the map to a circle of `miles` around a given center. */
export function frameRadius(
  map: maplibregl.Map,
  mapLib: typeof maplibregl,
  center: { lat: number; lng: number },
  miles: number,
  metersPerMile: number,
): void {
  const meters = miles * metersPerMile * 1.15; // 15% buffer around the edge
  const { dLat, dLng } = metersToLatLngDelta(meters, center.lat);
  const bounds = new mapLib.LngLatBounds(
    [center.lng - dLng, center.lat - dLat],
    [center.lng + dLng, center.lat + dLat],
  );
  map.fitBounds(bounds, {
    padding: computeFitPadding(map, 60),
    duration: TIMINGS.fitRadius.duration,
  });
}

/** Frame all locations (first-load fallback when no location / no ?focus). */
export function frameAll(
  map: maplibregl.Map,
  mapLib: typeof maplibregl,
  locations: Array<{ lat: number; lng: number }>,
  animate: boolean,
): void {
  if (locations.length === 0) return;
  const duration = animate ? TIMINGS.frame.duration : 0;
  if (locations.length === 1) {
    map.flyTo({
      center: [locations[0].lng, locations[0].lat],
      zoom: 12,
      duration,
      animate,
    });
    return;
  }
  const bounds = new mapLib.LngLatBounds(
    [locations[0].lng, locations[0].lat],
    [locations[0].lng, locations[0].lat],
  );
  for (const c of locations) bounds.extend([c.lng, c.lat]);
  map.fitBounds(bounds, {
    padding: computeFitPadding(map, 60),
    maxZoom: 12,
    duration,
    animate,
  });
}

/** Frame user location + N nearest locations (geolocate success). */
export function frameUserAndNearest(
  map: maplibregl.Map,
  mapLib: typeof maplibregl,
  userLat: number,
  userLng: number,
  nearest: Array<{ lat: number; lng: number }>,
  animate: boolean,
): void {
  if (nearest.length === 0) {
    map.flyTo({
      center: [userLng, userLat],
      zoom: 13,
      duration: animate ? TIMINGS.frame.duration : 0,
      animate,
    });
    return;
  }
  const bounds = new mapLib.LngLatBounds(
    [nearest[0].lng, nearest[0].lat],
    [nearest[0].lng, nearest[0].lat],
  );
  for (const c of nearest) bounds.extend([c.lng, c.lat]);
  bounds.extend([userLng, userLat]);
  map.fitBounds(bounds, {
    padding: computeFitPadding(map, 80),
    maxZoom: 13,
    duration: animate ? TIMINGS.frame.duration : 0,
    animate,
  });
}

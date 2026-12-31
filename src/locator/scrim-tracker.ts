import type * as maplibregl from 'maplibre-gl';
import type { Radius } from '../lib/filterLocations';

/** Drives the per-frame scrim reprojection used in map-center anchor mode.
 *  Attaches a MapLibre `move` listener that re-centers the scrim GeoJSON
 *  at `map.getCenter()` every frame, so the circle stays visually locked
 *  to the viewport during drag / inertia / zoom instead of drifting and
 *  snapping back after moveend. State is read fresh on every event — the
 *  handler is a no-op when the anchor flips to user-pinned or the radius
 *  goes to 'any'. Delegates "source not ready" handling to `setScrimData`,
 *  which already early-returns when the MapLibre source is undefined. */

export interface ScrimTrackerState {
  anchorToUser: boolean;
  radius: Radius;
}

export interface ScrimTrackerDeps {
  map: maplibregl.Map;
  setScrimData: (center: { lat: number; lng: number }) => void;
  getState: () => ScrimTrackerState;
}

export interface ScrimTracker {
  start(): void;
  stop(): void;
}

export function createScrimTracker(deps: ScrimTrackerDeps): ScrimTracker {
  const { map, setScrimData, getState } = deps;
  let attached = false;

  const onMove = () => {
    // MapLibre may deliver one more `move` to this listener *after*
    // `map.off` because event dispatch walks a snapshot of the listener
    // array. Guard against the late call so a post-stop() frame can't
    // overwrite the scrim (e.g., during a map→user anchor toggle).
    if (!attached) return;
    const { anchorToUser, radius } = getState();
    if (anchorToUser || radius === 'any') return;
    const c = map.getCenter();
    setScrimData({ lat: c.lat, lng: c.lng });
  };

  return {
    start() {
      if (attached) return;
      map.on('move', onMove);
      attached = true;
    },
    stop() {
      if (!attached) return;
      map.off('move', onMove);
      attached = false;
    },
  };
}

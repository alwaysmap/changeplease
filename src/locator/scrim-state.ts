import type * as maplibregl from 'maplibre-gl';
import { radiusScrimFeature } from './scrim';
import { createScrimTracker } from './scrim-tracker';
import { animate, lerpLatLng, type AnimateHandle } from './animate';
import { METERS_PER_MILE, type Radius } from '../lib/filterLocations';

/** Owns the scrim's runtime state — current geographic center, in-flight
 *  tween, and the per-frame move tracker — and exposes a two-method API to
 *  the component: `render(target)` for settle-point geometry writes and
 *  `syncLifecycle()` for tween/tracker start/stop on filter change.
 *
 *  The previous split had three collaborators (`scrimCurrent`, `scrimHandle`,
 *  `scrimTracker`) coordinating through module-scope `let`s in Locator.astro,
 *  which produced two real bugs: the tracker couldn't update `scrimCurrent`
 *  (so the map→user tween started from a stale point), and tween cancel was
 *  duplicated across four sites. Consolidating makes the invariants local:
 *  every write to `current` goes through `writeScrim`, and every tween has
 *  exactly one cancellation path. */

export interface ScrimStateFilters {
  anchorToUser: boolean;
  radius: Radius;
}

export interface ScrimStateDeps {
  map: maplibregl.Map;
  /** ID of the GeoJSON source added to the map (e.g. `'radius-scrim'`). */
  sourceId: string;
  /** Called per event. Reading fresh per tick lets mid-session anchor or
   *  radius changes take effect on the next frame without stop/start. */
  getFilters: () => ScrimStateFilters;
  /** Tween duration. Default 300ms matches the prior SCRIM_MS. */
  tweenMs?: number;
}

export interface ScrimState {
  /** Apply the scrim for `target` under the current filter state. Called
   *  at the settle point (moveend-driven render, programmatic pan, initial
   *  render). `radius === 'any'` clears; map-center snaps; user-anchor
   *  tweens from the last `current` to `target`. */
  render(target: { lat: number; lng: number }): void;
  /** Synchronously reconcile tween and tracker lifecycle against the
   *  current filter state. Call from the filter-store subscription BEFORE
   *  `render()` so tracker state is coherent even when `render()` is
   *  deferred by a View Transition. */
  syncLifecycle(): void;
  /** Cancel any active tween and detach map move listeners. */
  destroy(): void;
}

export function createScrimState(deps: ScrimStateDeps): ScrimState {
  const { map, sourceId, getFilters, tweenMs = 300 } = deps;

  let current: { lat: number; lng: number } | null = null;
  let handle: AnimateHandle | null = null;

  function writeScrim(c: { lat: number; lng: number } | null) {
    current = c;
    const src = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const r = getFilters().radius;
    if (!c || r === 'any') {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({
      type: 'FeatureCollection',
      features: [radiusScrimFeature(c, r * METERS_PER_MILE)],
    });
  }

  function cancelTween() {
    handle?.cancel();
    handle = null;
  }

  // Tracker's write routes through `writeScrim` so `current` stays in sync
  // with whatever the viewport is painting. Without this, a user→map drag
  // followed by a map→user toggle would tween from `current`'s stale
  // position-at-mode-entry rather than the position the user is looking at.
  const tracker = createScrimTracker({
    map,
    setScrimData: (c) => writeScrim(c),
    getState: getFilters,
  });

  return {
    render(target) {
      const { anchorToUser, radius } = getFilters();
      if (radius === 'any') {
        cancelTween();
        writeScrim(null);
        return;
      }
      if (!anchorToUser) {
        // Map-center settle point — tracker owns ongoing motion; here we
        // just snap. Cancel any user-anchor tween that might still be
        // ticking (defense-in-depth; syncLifecycle() cancels it first on
        // the toggle path, but `render()` can also run from other sources).
        cancelTween();
        writeScrim({ ...target });
        return;
      }
      if (!current) {
        writeScrim({ ...target });
        return;
      }
      cancelTween();
      handle = animate({
        from: current,
        to: target,
        ms: tweenMs,
        lerp: lerpLatLng,
        onTick: (c) => writeScrim(c),
      });
    },

    syncLifecycle() {
      const { anchorToUser, radius } = getFilters();
      if (!anchorToUser && radius !== 'any') {
        // Entering map-center + radius: cancel any user-anchor tween so
        // its onTick can't race with the tracker's per-frame writes, then
        // start the tracker.
        cancelTween();
        tracker.start();
      } else {
        tracker.stop();
      }
    },

    destroy() {
      cancelTween();
      tracker.stop();
    },
  };
}

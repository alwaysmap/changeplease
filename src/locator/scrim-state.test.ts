import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createScrimState, type ScrimStateFilters } from './scrim-state';
import { METERS_PER_MILE } from '../lib/filterLocations';

// Fake MapLibre surface — enough to satisfy the tracker (`on`/`off`/`getCenter`)
// and the scrim-data writer (`getSource` returning a stub with `setData`).
// Exposes `__fire` to dispatch captured 'move' handlers synchronously.
function fakeMap(initialCenter = { lat: 0, lng: 0 }) {
  const handlers = new Map<string, Array<() => void>>();
  const src = { setData: vi.fn() };
  let center = initialCenter;
  const map = {
    on: vi.fn((evt: string, cb: () => void) => {
      const list = handlers.get(evt) ?? [];
      list.push(cb);
      handlers.set(evt, list);
    }),
    off: vi.fn((evt: string, cb: () => void) => {
      const list = handlers.get(evt);
      if (!list) return;
      const i = list.indexOf(cb);
      if (i >= 0) list.splice(i, 1);
    }),
    getCenter: vi.fn(() => center),
    getSource: vi.fn(() => src),
    __fire(evt: string) {
      for (const cb of (handlers.get(evt) ?? []).slice()) cb();
    },
    __setCenter(c: { lat: number; lng: number }) { center = c; },
    __src: src,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return map as any;
}

function stateFactory(initial: ScrimStateFilters) {
  let state = { ...initial };
  return {
    getFilters: () => state,
    setFilters: (next: ScrimStateFilters) => { state = next; },
  };
}

describe('createScrimState', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Polyfill rAF onto fake timers so tween cancellation behavior is
    // deterministic.
    const rafs = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = nextId++;
      rafs.set(id, cb);
      // Schedule on the microtask queue so fake timers can advance it.
      setTimeout(() => {
        const fn = rafs.get(id);
        if (fn) { rafs.delete(id); fn(performance.now()); }
      }, 16);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { rafs.delete(id); });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('render()', () => {
    it("radius='any' clears the scrim source", () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: false, radius: 'any' });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.render({ lat: 39.75, lng: -104.99 });
      expect(map.__src.setData).toHaveBeenCalledWith({ type: 'FeatureCollection', features: [] });
    });

    it('map-center mode snaps setData with a polygon centered at target', () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: false, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.render({ lat: 39.75, lng: -104.99 });
      expect(map.__src.setData).toHaveBeenCalledOnce();
      const payload = map.__src.setData.mock.calls[0][0];
      expect(payload.features).toHaveLength(1);
      // Geometry matches radiusScrimFeature(target, 5 * METERS_PER_MILE) — sanity-check
      // that the radius was threaded through correctly (not the spec assertion,
      // just a smoke check that the polygon isn't empty/nonsense).
      const inner = payload.features[0].geometry.coordinates[1];
      expect(inner).toHaveLength(65);
    });

    it('user-anchor mode with no `current` snaps (first render)', () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: true, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.render({ lat: 10, lng: 20 });
      // First user-anchor render: snap, no tween yet.
      expect(map.__src.setData).toHaveBeenCalledOnce();
    });

    it('user-anchor mode with existing `current` starts a tween (defers setData across frames)', () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: true, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters, tweenMs: 300 });
      // Prime `current` with a first render.
      scrim.render({ lat: 10, lng: 20 });
      expect(map.__src.setData).toHaveBeenCalledTimes(1);
      // Second render kicks off a tween — first frame runs via the polyfilled rAF.
      scrim.render({ lat: 11, lng: 21 });
      vi.advanceTimersByTime(16);
      expect(map.__src.setData.mock.calls.length).toBeGreaterThan(1);
    });

    it('does nothing when the source is absent (e.g., pre-style-load)', () => {
      const map = fakeMap();
      map.getSource.mockReturnValue(undefined);
      const s = stateFactory({ anchorToUser: false, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.render({ lat: 0, lng: 0 });
      expect(map.__src.setData).not.toHaveBeenCalled();
    });
  });

  describe('syncLifecycle()', () => {
    it('starts the tracker when entering map-center + radius', () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: false, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.syncLifecycle();
      expect(map.on).toHaveBeenCalledWith('move', expect.any(Function));
    });

    it("stops the tracker when leaving map-center mode", () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: false, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.syncLifecycle();
      s.setFilters({ anchorToUser: true, radius: 5 });
      scrim.syncLifecycle();
      expect(map.off).toHaveBeenCalledWith('move', expect.any(Function));
    });

    it("stops the tracker when radius becomes 'any'", () => {
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: false, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters });
      scrim.syncLifecycle();
      s.setFilters({ anchorToUser: false, radius: 'any' });
      scrim.syncLifecycle();
      expect(map.off).toHaveBeenCalledWith('move', expect.any(Function));
    });

    it('cancels an in-flight user-anchor tween on map-center entry (race prevention)', () => {
      // Scenario: user-anchor mode with an in-flight tween; user toggles
      // to map-center. The tween's onTick must not keep firing after the
      // toggle — otherwise it writes stale centers concurrent with the
      // tracker's per-frame writes.
      const map = fakeMap();
      const s = stateFactory({ anchorToUser: true, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters, tweenMs: 300 });
      scrim.render({ lat: 10, lng: 20 });   // prime current
      scrim.render({ lat: 11, lng: 21 });   // start tween
      const callsBeforeToggle = map.__src.setData.mock.calls.length;

      // Toggle to map-center mid-tween.
      s.setFilters({ anchorToUser: false, radius: 5 });
      scrim.syncLifecycle();
      const callsAfterToggle = map.__src.setData.mock.calls.length;

      // Advance enough to allow any stale tween frames to fire if cancel failed.
      vi.advanceTimersByTime(500);
      // The tracker is attached now, so it can still write via onMove events —
      // but no onMove has fired yet; any new setData call after the toggle
      // would be a stale tween tick. Assert zero new setData between toggle
      // and the 500ms advance.
      expect(map.__src.setData.mock.calls.length).toBe(callsAfterToggle);
      expect(callsAfterToggle).toBeGreaterThanOrEqual(callsBeforeToggle);
    });
  });

  describe('tracker writes current through writeScrim (regression for stale-tween-origin bug)', () => {
    it('after a map-center drag, the next user-anchor tween starts from the last tracked position, not stale mode-entry snapshot', () => {
      // Reproduces the bug fixed by routing the tracker through writeScrim:
      // 1. Enter map-center mode at center A; render (snaps to A).
      // 2. Drag (fires move events; tracker writes centers B, C, D).
      // 3. Toggle to user-anchor mode and render targeting user pin E.
      // The tween must start from D (the last tracked position, the scrim
      // the user sees), not A (the mode-entry snapshot).
      const map = fakeMap({ lat: 0, lng: 0 });
      const s = stateFactory({ anchorToUser: false, radius: 5 });
      const scrim = createScrimState({ map, sourceId: 'radius-scrim', getFilters: s.getFilters, tweenMs: 300 });

      // Enter map-center and snap to A.
      scrim.syncLifecycle();
      scrim.render({ lat: 0, lng: 0 });

      // Drag: fire 3 move events with changing getCenter().
      const tracked = [
        { lat: 0.1, lng: 0.1 },
        { lat: 0.2, lng: 0.2 },
        { lat: 0.3, lng: 0.3 },
      ];
      for (const c of tracked) {
        map.__setCenter(c);
        map.__fire('move');
      }

      // Reset mock state so we can isolate the tween's first frame.
      map.__src.setData.mockClear();

      // Toggle to user-anchor and render targeting E.
      s.setFilters({ anchorToUser: true, radius: 5 });
      scrim.syncLifecycle();
      scrim.render({ lat: 10, lng: 10 });

      // First tween frame should be very close to D (the last tracked center),
      // not A (mode-entry). We inspect the first setData payload's inner-ring
      // centroid to confirm the tween origin.
      vi.advanceTimersByTime(16);
      const firstCall = map.__src.setData.mock.calls[0];
      expect(firstCall).toBeTruthy();
      const feature = firstCall[0].features[0];
      const inner = feature.geometry.coordinates[1].slice(0, -1);
      const cLng = inner.reduce((acc: number, p: [number, number]) => acc + p[0], 0) / inner.length;
      const cLat = inner.reduce((acc: number, p: [number, number]) => acc + p[1], 0) / inner.length;
      // Expected tween origin (D=0.3,0.3) is closer to (0.3,0.3) than to (0,0).
      const distFromD = Math.hypot(cLat - 0.3, cLng - 0.3);
      const distFromA = Math.hypot(cLat - 0, cLng - 0);
      expect(distFromD).toBeLessThan(distFromA);
    });
  });
});

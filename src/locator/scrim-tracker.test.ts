import { describe, it, expect, vi } from 'vitest';
import { createScrimTracker, type ScrimTrackerState } from './scrim-tracker';
import { radiusScrimFeature } from './scrim';
import { METERS_PER_MILE } from '../lib/filterLocations';

// Minimal fake map. Mirrors the shape in `map-effects.test.ts` — the tracker
// uses `on` / `off` / `getCenter`, so we stub those and expose a test-only
// `__fire` to trigger the captured handlers synchronously (what MapLibre
// does during a drag). Cast to `any` at return so callers can pass it where
// a `maplibregl.Map` is expected without building a full type surface.
function fakeMap() {
  const handlers = new Map<string, Array<() => void>>();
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
    getCenter: vi.fn(() => ({ lat: 0, lng: 0 })),
    __fire(evt: string) {
      for (const cb of (handlers.get(evt) ?? []).slice()) cb();
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return map as any;
}

function stateFactory(initial: ScrimTrackerState) {
  let state = { ...initial };
  return {
    getState: () => state,
    setState: (next: ScrimTrackerState) => { state = next; },
  };
}

const MAP_CENTER: ScrimTrackerState = { anchorToUser: false, radius: 5 };
const USER_ANCHOR: ScrimTrackerState = { anchorToUser: true, radius: 5 };
const RADIUS_ANY: ScrimTrackerState = { anchorToUser: false, radius: 'any' };

describe('createScrimTracker', () => {
  it("start() attaches a 'move' listener", () => {
    const map = fakeMap();
    const setScrimData = vi.fn();
    const s = stateFactory(MAP_CENTER);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();

    expect(map.on).toHaveBeenCalledWith('move', expect.any(Function));
  });

  it('fires setScrimData with map.getCenter() in map-center mode', () => {
    const map = fakeMap();
    map.getCenter.mockReturnValue({ lat: 39.75, lng: -104.99 });
    const setScrimData = vi.fn();
    const s = stateFactory(MAP_CENTER);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();
    map.__fire('move');

    expect(setScrimData).toHaveBeenCalledTimes(1);
    expect(setScrimData).toHaveBeenCalledWith({ lat: 39.75, lng: -104.99 });
  });

  it("polygon inner-ring centroid stays within 1m of map.getCenter() across sequential moves (R7)", () => {
    // Round-trip check: feed setScrimData's captured center into
    // radiusScrimFeature (the same function used in production), compute
    // the centroid of the resulting inner ring's vertices, and verify the
    // centroid matches the input center within ~1m. Catches any wiring bug
    // where the tracker would pass a stale center to setScrimData.
    const map = fakeMap();
    const centers = [
      { lat: 39.75, lng: -104.99 },
      { lat: 39.76, lng: -104.98 },
      { lat: 39.77, lng: -104.97 },
    ];
    const captured: Array<{ lat: number; lng: number }> = [];
    const setScrimData = vi.fn((c: { lat: number; lng: number }) => { captured.push(c); });
    const s = stateFactory(MAP_CENTER);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });
    tracker.start();

    for (const c of centers) {
      map.getCenter.mockReturnValue(c);
      map.__fire('move');
    }

    expect(captured).toHaveLength(3);
    for (let i = 0; i < centers.length; i++) {
      const polygon = radiusScrimFeature(captured[i], 5 * METERS_PER_MILE);
      const inner = polygon.geometry.coordinates[1];
      // Vertices of the generated circle — exclude the duplicate closing
      // vertex so the centroid isn't biased.
      const vs = inner.slice(0, -1);
      const cLng = vs.reduce((acc, p) => acc + p[0], 0) / vs.length;
      const cLat = vs.reduce((acc, p) => acc + p[1], 0) / vs.length;
      // Convert lat/lng drift to meters using the same first-order approx
      // radiusScrimFeature uses internally.
      const dLat = (cLat - centers[i].lat) * 111320;
      const dLng = (cLng - centers[i].lng) * 111320 * Math.cos((centers[i].lat * Math.PI) / 180);
      const drift = Math.hypot(dLat, dLng);
      expect(drift).toBeLessThan(1);
    }
  });

  it('no-op when anchorToUser is true', () => {
    const map = fakeMap();
    const setScrimData = vi.fn();
    const s = stateFactory(USER_ANCHOR);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();
    map.__fire('move');

    expect(setScrimData).not.toHaveBeenCalled();
  });

  it("no-op when radius is 'any'", () => {
    const map = fakeMap();
    const setScrimData = vi.fn();
    const s = stateFactory(RADIUS_ANY);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();
    map.__fire('move');

    expect(setScrimData).not.toHaveBeenCalled();
  });

  it('reads state fresh on every event (mid-session flip)', () => {
    const map = fakeMap();
    const setScrimData = vi.fn();
    const s = stateFactory(MAP_CENTER);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();
    map.__fire('move');
    expect(setScrimData).toHaveBeenCalledTimes(1);

    s.setState(USER_ANCHOR);
    map.__fire('move');

    // State flipped mid-session; subsequent move is a no-op without needing
    // stop()/start(). Confirms the tracker doesn't cache state.
    expect(setScrimData).toHaveBeenCalledTimes(1);
  });

  it('stop() detaches — subsequent moves do not call setScrimData', () => {
    const map = fakeMap();
    const setScrimData = vi.fn();
    const s = stateFactory(MAP_CENTER);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();
    const attachedCb = map.on.mock.calls[0][1];
    tracker.stop();

    expect(map.off).toHaveBeenCalledWith('move', attachedCb);
    map.__fire('move');
    expect(setScrimData).not.toHaveBeenCalled();
  });

  it('double start() does not double-attach', () => {
    const map = fakeMap();
    const setScrimData = vi.fn();
    const s = stateFactory(MAP_CENTER);
    const tracker = createScrimTracker({ map, setScrimData, getState: s.getState });

    tracker.start();
    tracker.start();

    expect(map.on).toHaveBeenCalledTimes(1);
  });
});

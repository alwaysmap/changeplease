import { describe, it, expect, vi } from 'vitest';
import {
  TIMINGS,
  focusLocation,
  panToLocation,
  frameRadius,
  frameAll,
  frameUserAndNearest,
} from './map-effects';

// Minimal fake map + maplibregl surface for call-contract assertions. These
// tests aren't about MapLibre — they're about the adapter layer passing the
// right arguments to the right method at the right time.
function fakeMap() {
  return {
    flyTo: vi.fn(),
    panTo: vi.fn(),
    fitBounds: vi.fn(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

class FakeBounds {
  sw: [number, number];
  ne: [number, number];
  extended: Array<[number, number]> = [];
  constructor(sw: [number, number], ne: [number, number]) {
    this.sw = sw;
    this.ne = ne;
  }
  extend(p: [number, number]) {
    this.extended.push(p);
    return this;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fakeLib: any = { LngLatBounds: FakeBounds };

describe('focusLocation', () => {
  it('flies to [lng, lat] at the focus zoom', () => {
    const map = fakeMap();
    focusLocation(map, { lat: 39.75, lng: -104.99 });
    expect(map.flyTo).toHaveBeenCalledWith({
      center: [-104.99, 39.75],
      zoom: TIMINGS.focus.zoom,
      duration: TIMINGS.focus.duration,
      essential: true,
    });
  });
});

describe('panToLocation', () => {
  it('pans to [lng, lat] without a zoom arg', () => {
    const map = fakeMap();
    panToLocation(map, { lat: 1, lng: 2 });
    expect(map.panTo).toHaveBeenCalledWith([2, 1], {
      duration: TIMINGS.pan.duration,
      essential: true,
    });
  });
});

describe('frameRadius', () => {
  it('fits a square bounds around the center with a 15% buffer', () => {
    const map = fakeMap();
    frameRadius(map, fakeLib, { lat: 0, lng: 0 }, 1, 1609);
    const call = map.fitBounds.mock.calls[0];
    const bounds = call[0] as FakeBounds;
    // At lat 0, dLng == dLat. Check ne > 0 > sw and roughly symmetric.
    expect(bounds.sw[0]).toBeLessThan(0);
    expect(bounds.ne[0]).toBeGreaterThan(0);
    expect(bounds.sw[0]).toBeCloseTo(-bounds.ne[0], 6);
    expect(bounds.sw[1]).toBeCloseTo(-bounds.ne[1], 6);
  });

  it('buffer makes bounds larger than the raw radius', () => {
    const map = fakeMap();
    frameRadius(map, fakeLib, { lat: 0, lng: 0 }, 1, 1609);
    const bounds = map.fitBounds.mock.calls[0][0] as FakeBounds;
    const rawDeg = 1609 / 111320;
    expect(bounds.ne[1]).toBeGreaterThan(rawDeg);
  });

  it('uses symmetric bounded padding on compact mobile maps so fitBounds does not shift center', () => {
    const map = fakeMap();
    map.getContainer = () => ({ clientWidth: 375, clientHeight: 180 });
    frameRadius(map, fakeLib, { lat: 39.7392, lng: -104.9903 }, 3, 1609);
    const opts = map.fitBounds.mock.calls[0][1] as {
      padding: { top: number; bottom: number; left: number; right: number };
    };
    expect(opts.padding.top).toBe(opts.padding.bottom);
    expect(opts.padding.left).toBe(opts.padding.right);
    expect(opts.padding.top + opts.padding.bottom).toBeLessThanOrEqual(72);
  });
});

describe('frameAll', () => {
  it('no-ops on empty list', () => {
    const map = fakeMap();
    frameAll(map, fakeLib, [], false);
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it('flies to the single location when only one is present', () => {
    const map = fakeMap();
    frameAll(map, fakeLib, [{ lat: 5, lng: 6 }], false);
    expect(map.flyTo).toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it('fitBounds extends through every location', () => {
    const map = fakeMap();
    const locations = [
      { lat: 1, lng: 2 },
      { lat: 3, lng: 4 },
      { lat: 5, lng: 6 },
    ];
    frameAll(map, fakeLib, locations, true);
    const bounds = map.fitBounds.mock.calls[0][0] as FakeBounds;
    expect(bounds.extended.length).toBe(locations.length);
  });

  it('duration is 0 when animate=false', () => {
    const map = fakeMap();
    frameAll(map, fakeLib, [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }], false);
    const opts = map.fitBounds.mock.calls[0][1];
    expect(opts.duration).toBe(0);
  });

  it('uses symmetric bounded padding on compact mobile maps', () => {
    const map = fakeMap();
    map.getContainer = () => ({ clientWidth: 375, clientHeight: 165 });
    frameAll(map, fakeLib, [{ lat: 39.73, lng: -104.99 }, { lat: 39.76, lng: -104.97 }], false);
    const opts = map.fitBounds.mock.calls[0][1] as {
      padding: { top: number; bottom: number; left: number; right: number };
    };
    expect(opts.padding.top).toBe(opts.padding.bottom);
    expect(opts.padding.left).toBe(opts.padding.right);
    expect(opts.padding.top + opts.padding.bottom).toBeLessThanOrEqual(66);
  });
});

describe('frameUserAndNearest', () => {
  it('flies to user when no nearest locations', () => {
    const map = fakeMap();
    frameUserAndNearest(map, fakeLib, 10, 20, [], true);
    expect(map.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [20, 10] }),
    );
  });

  it('bounds extend through every nearest location AND the user', () => {
    const map = fakeMap();
    const nearest = [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }];
    frameUserAndNearest(map, fakeLib, 10, 20, nearest, true);
    const bounds = map.fitBounds.mock.calls[0][0] as FakeBounds;
    // nearest.length extends + 1 user extend.
    expect(bounds.extended.length).toBe(nearest.length + 1);
    // Last extend should be the user's [lng, lat].
    expect(bounds.extended.at(-1)).toEqual([20, 10]);
  });
});

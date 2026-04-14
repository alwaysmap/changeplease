import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { animate, lerpLatLng } from './animate';

describe('lerpLatLng', () => {
  it('returns from at k=0', () => {
    const a = { lat: 10, lng: -20 };
    const b = { lat: 30, lng: 40 };
    expect(lerpLatLng(a, b, 0)).toEqual(a);
  });

  it('returns to at k=1', () => {
    const a = { lat: 10, lng: -20 };
    const b = { lat: 30, lng: 40 };
    expect(lerpLatLng(a, b, 1)).toEqual(b);
  });

  it('returns midpoint at k=0.5', () => {
    const a = { lat: 0, lng: 0 };
    const b = { lat: 10, lng: 20 };
    expect(lerpLatLng(a, b, 0.5)).toEqual({ lat: 5, lng: 10 });
  });
});

describe('animate', () => {
  let now = 0;
  let rafQueue: Array<(t: number) => void> = [];

  beforeEach(() => {
    now = 1000;
    rafQueue = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      rafQueue[id - 1] = () => {};
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function flushFrame(advanceMs: number) {
    now += advanceMs;
    const next = rafQueue.shift();
    if (next) next(now);
  }

  it('calls onTick with the from value on the first frame', () => {
    const ticks: number[] = [];
    animate({
      from: 0, to: 100, ms: 1000,
      lerp: (a, b, k) => a + (b - a) * k,
      onTick: (v) => ticks.push(v),
      ease: (t) => t, // linear
    });
    flushFrame(0);
    expect(ticks[0]).toBe(0);
  });

  it('reaches the to value when elapsed >= ms', () => {
    const ticks: number[] = [];
    animate({
      from: 0, to: 100, ms: 500,
      lerp: (a, b, k) => a + (b - a) * k,
      onTick: (v) => ticks.push(v),
      ease: (t) => t,
    });
    flushFrame(0);
    flushFrame(500);
    expect(ticks.at(-1)).toBe(100);
  });

  it('stops scheduling frames after completion', () => {
    animate({
      from: 0, to: 1, ms: 100,
      lerp: (a, b, k) => a + (b - a) * k,
      onTick: () => {},
      ease: (t) => t,
    });
    flushFrame(0);
    flushFrame(100);
    // After reaching t=1, no more frames should be queued.
    expect(rafQueue.length).toBe(0);
  });

  it('cancel() stops further ticks', () => {
    const ticks: number[] = [];
    const h = animate({
      from: 0, to: 100, ms: 1000,
      lerp: (a, b, k) => a + (b - a) * k,
      onTick: (v) => ticks.push(v),
      ease: (t) => t,
    });
    flushFrame(0);
    h.cancel();
    // Drain any remaining queued frames — they should all be no-ops.
    while (rafQueue.length) flushFrame(100);
    expect(ticks).toEqual([0]);
  });

  it('applies easing to progress', () => {
    const ticks: number[] = [];
    animate({
      from: 0, to: 100, ms: 1000,
      lerp: (a, b, k) => a + (b - a) * k,
      onTick: (v) => ticks.push(v),
      ease: (t) => t * t, // ease-in: slower start
    });
    flushFrame(0);
    flushFrame(500); // halfway in time, but ease(0.5) = 0.25
    expect(ticks.at(-1)).toBeCloseTo(25, 5);
  });
});

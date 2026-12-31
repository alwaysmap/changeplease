/** Generic rAF-driven tween. Returns a handle so callers can cancel a
 *  running animation before starting a new one. `onTick` receives the
 *  interpolated value per frame; `onDone` fires after the final tick. */
export interface AnimateHandle {
  cancel(): void;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function animate<T>(opts: {
  from: T;
  to: T;
  ms: number;
  lerp: (from: T, to: T, k: number) => T;
  onTick: (value: T) => void;
  ease?: (t: number) => number;
}): AnimateHandle {
  const ease = opts.ease ?? easeOutCubic;
  if (opts.ms <= 0) {
    opts.onTick(opts.to);
    return { cancel: () => {} };
  }
  const start = performance.now();
  let raf = 0;
  // `cancelAnimationFrame` only cancels frames not yet dispatched; a frame
  // already handed to the browser's callback queue will still fire. The
  // `cancelled` flag guards `onTick` so a cancelled tween can't write a
  // stale value after `cancel()` — which was the racy ingredient behind
  // scrim positions jumping backward on rapid anchor toggles.
  let cancelled = false;
  const step = (now: number) => {
    if (cancelled) return;
    const t = Math.max(0, Math.min(1, (now - start) / opts.ms));
    const value = opts.lerp(opts.from, opts.to, ease(t));
    opts.onTick(value);
    if (t < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { cancel: () => { cancelled = true; cancelAnimationFrame(raf); } };
}

/** LatLng lerp helper — the common case for map-related animations. */
export function lerpLatLng(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  k: number,
): { lat: number; lng: number } {
  return {
    lat: a.lat + (b.lat - a.lat) * k,
    lng: a.lng + (b.lng - a.lng) * k,
  };
}

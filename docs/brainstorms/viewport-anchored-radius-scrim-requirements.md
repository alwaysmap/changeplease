# Viewport-Anchored Radius Scrim — Requirements

**Status:** Draft
**Date:** 2026-04-18
**Author:** brainstorm w/ Dylan

## Context

When the radius filter is active and the anchor is **"center of map"** (i.e. `anchorToUser === false`), the dark scrim circle is the primary visual affordance telling the user *"I'm searching within N miles of here."* Today that circle is stored as a GeoJSON polygon whose inner ring is centered at `map.getCenter()` *at render time*. Between renders, the polygon's coordinates are geographic, so as the user drags the map, the circle pans along with the tiles and visibly drifts off-viewport. On `moveend`, the debounced render recomputes the circle at the new center, and a 300 ms tween in `src/components/Locator.astro:536-542` slides it from the old position to the new one.

The net feel is: **the circle escapes the viewport during drag, then snaps/glides back after you let go.** That contradicts the whole promise of a "distance from where I'm looking" filter — the user is looking at the viewport center, but the affordance has wandered.

In user-anchor mode (`anchorToUser === true`) this isn't a problem — the circle *should* move geographically with the map, because it's anchored to a fixed user location.

This work also reinforces a deliberate positioning bet: the app is a **live-drag filter**, not a commit-based "search this area" search. The viewport-locked scrim makes the affordance more insistent, which is the right direction *iff* that positioning holds. If the product ever pivots toward a commit-based model, the scrim and moveend-driven filter both get revisited together.

## Goals

- In **center-of-map anchor mode**, the scrim circle stays visually locked to the map viewport's center during every form of map movement — user drag, inertia, pinch/scroll zoom, and programmatic pans (e.g. card expansion, radius changes).
- The radius filter (the list re-sort and pin dim/undim) continues to apply on `moveend`, not live during movement. Filter behavior is unchanged — only the visual anchoring changes.
- User-anchor mode (`anchorToUser === true`) is **untouched**: the circle stays anchored to the user's geolocated pin and moves geographically with the map, with the existing 300 ms tween preserved.

## Non-goals

- Changing **when** the filter applies (no live filtering during drag; no "Search this area" button).
- Reworking the scrim's visual style (color, opacity, edge treatment).
- Changing user-anchor mode behavior.
- Replacing the GeoJSON scrim with a DOM/CSS overlay. An overlay was considered (Approach B below) and rejected for this iteration.

## Explicitly rejected approaches

- **DOM/SVG viewport-fixed overlay for map-center mode.** Hide the GeoJSON scrim in map-center mode and render an absolute-positioned div/SVG centered on the map container, sized by projecting `radiusMeters` at the current zoom + latitude. Rejected for now: it introduces a second rendering path for the same affordance (DOM overlay for map-center, GeoJSON for user-anchor), pointer-events/z-index work, and a pixel-radius recomputation on every zoom. Approach A (below) achieves the same visual result reusing the existing scrim module; if per-frame GeoJSON cost ever shows up, migrating to an overlay is straightforward.
- **"Search this area" commit-based model** (Airbnb/Redfin-style button). Scrim stays committed until the user explicitly taps a button. Rejected as a larger product change than what's wanted — the current "drag to update my search instantly" promise is worth keeping.
- **Keep the current 300 ms tween in map-center mode and just shorten it.** Doesn't fix the core issue — the circle would still visibly lag behind the drag and snap at release. The problem is that the circle's geographic position is stale mid-drag, not that the catch-up animation is too slow.

## Decisions

### Approach A — reproject the GeoJSON scrim on every `move` event

When `anchorToUser === false` and `radius !== 'any'`, subscribe to MapLibre's `move` event and call `setScrimData(map.getCenter())` directly on every frame. Because the scrim is a GeoJSON feature with geographic coordinates, re-centering its inner ring to track `map.getCenter()` at ~60 Hz means the geographic circle is *constantly* being moved to the current viewport center — which is exactly equivalent, visually, to a viewport-fixed overlay.

- Reuse `radiusScrimFeature` from `src/locator/scrim.ts` unchanged. It's already a pure function of `(center, radiusMeters)` and 64 vertices is the current cost.
- Reuse the existing `radius-scrim` GeoJSON source + `radius-scrim-fill` layer. `setData` is the only mutation per frame.
- Attach the `move` subscription inside the existing `map.on('style.load', ...)` handler at `src/components/Locator.astro:474`, immediately after the scrim source/layer is added. Attaching at top-level would race — `setScrimData` early-returns when `map.getSource('radius-scrim')` is undefined, leaving a stale first frame.
- The move handler does **not** reuse the 1 m movement threshold from the `moveend` render guard at `src/components/Locator.astro:892-895`. That guard exists to skip duplicate *filter* renders on zoom-only changes; the scrim reprojection must run on every frame (including zoom-only) so MapLibre's reprojection keeps the pixel radius correct.
- Radius-change mid-drag: `setScrimData` already reads `filters().radius` fresh per call, so a radius change while the map is moving is reflected on the next frame with no special handling required. No new state to coordinate.

### Tween behavior

- In **map-center mode**, skip the 300 ms tween entirely. There's nothing to tween — the circle never "moved" geographically from the user's perspective; each frame *is* the final position.
- In **user-anchor mode**, keep the 300 ms tween as-is. It exists for the case where `referenceCenter()` returns the user location and the scrim needs to glide when, say, the user's geolocation updates or anchor mode toggles.

### Filter apply timing (unchanged)

- The list re-sort, count header, and marker dim/undim continue to run on `moveend`, debounced 200 ms. This is the existing `scheduleRender()` path.
- In map-center mode, the `move`-driven scrim reprojection is **purely visual** — it does not call `render()` or trigger any filter work. The render pipeline's existing dragstart/moveend hooks govern when the filter actually applies.
- **Explicit contract:** during a user drag (and its inertia), *nothing* filter-related updates — no list re-sort, no pin dim/undim, no count-header change. The only visual that updates is the scrim tracking the viewport. This is intentional: the scrim is the live "where I'm about to search" affordance; the list + pins are the committed "where I last searched" state. The 200 ms moveend debounce + `cancelPendingRender()` on `dragstart` (`src/components/Locator.astro:876-884`) already enforce this — the new work reinforces it, it does not soften it. If a future reviewer reads the viewport-locked scrim as implying live filtering, that's a copy/UX problem to address in isolation, not a reason to move filtering out of `moveend`.

### Mode toggle

- When the anchor toggle flips from user → map, call `scrimHandle?.cancel()` first to kill any in-flight user-anchor tween (otherwise the tween will keep writing stale `scrimCurrent` values for up to 300 ms, fighting the new per-`move` writes). Then the scrim's "current" position resets to `map.getCenter()` and starts tracking `move` immediately. **No tween on this transition** (snap).
- When the toggle flips from map → user, the `move` subscription stops updating the scrim; the existing 300 ms tween handles the transition from the current viewport center to the user's location.
- **On the asymmetry:** the two directions are not symmetric and that's intentional. `map → user` is re-binding to a *persistent geographic anchor* (the user's pin) — a glide visually communicates that re-binding, the way a camera dolly communicates a change of subject. `user → map` is re-binding to *the viewport itself* — a glide would fake a movement that isn't happening, because the viewport is not a location in the world; it's where the user is already looking. Different verbs, different visuals.

### Radius-'any' behavior (unchanged)

- When `radius === 'any'`, the scrim source is cleared and the `move` handler does nothing. No change from today.

## Success criteria

- With anchor set to **"center of map"** and a radius (e.g. 5 mi), dragging the map: the dark circle visibly stays centered in the viewport throughout the drag, the inertia, and the settle. At no point does the circle drift off-center or snap back at release.
- After `moveend`, the list re-sorts and the count header updates relative to the new map center, on the same ~200 ms cadence as today.
- With anchor set to **"my location"**, dragging the map: the dark circle stays anchored to the user's pin and pans with the tiles (today's behavior, preserved).
- Pinch-zoom and scroll-zoom: the circle stays at viewport center in map-center mode; its *pixel* radius grows or shrinks correctly as zoom changes (because the underlying GeoJSON is still in miles, MapLibre does the projection).
- Programmatic pans (card expansion, radius-change `frameRadius`): in map-center mode, the circle stays glued to the viewport center throughout the animation.
- Reduced motion: no regression. Today's scrim doesn't depend on `prefers-reduced-motion` and the new path doesn't introduce a `prefers-reduced-motion` branch either. The per-frame reprojection during drag is the affordance staying where the user is looking — it is not decorative motion, so suppressing it would mean reintroducing the drift bug this work exists to fix. The tween removed in map-center mode *is* motion, and removing it is strictly an improvement for reduced-motion users. User-anchor mode retains its existing 300 ms tween unchanged.
- No visible perf regression on the 3-cafe production fixture or the dense fixture on a mid-range phone. Informal check on desktop + one phone is sufficient for this change. **Fallback trigger:** if drag feels janky on any tested device, migrate the map-center path to Approach B (DOM/SVG overlay) before shipping — do not ship a janky drag just because the informal gate was permissive.

## Open questions / flagged for planning

- **Perf ceiling on low-end Android.** 64-vertex polygon rebuild + `GeoJSONSource.setData` at 60 Hz is expected to be fine but has not been measured on a low-end device in this repo. Planning should include a quick DevTools performance capture during a 2–3 s drag; if it regresses, invoke the fallback trigger above (migrate map-center path to Approach B). The fallback is a rendering-mechanism swap, not a feature change.
- **Edge-case audit for the move subscription lifecycle.** Confirm that (a) `scrimHandle?.cancel()` on user→map toggle actually catches an in-flight tween, (b) rapid anchor-toggle bursts don't leave the scrim stuck mid-transition, and (c) radius changes during active drag render correctly on the next frame (relies on `setScrimData` reading `filters().radius` fresh each call).

## In-scope files

- `src/components/Locator.astro` — add the `move` subscription (guarded by anchor mode + radius !== 'any'), branch the tween path in `renderRadiusScrim`, verify anchor-toggle reset behavior.
- `src/locator/scrim.ts` — no change expected. Pure function, already correct.
- `src/locator/animate.ts` — no change; the tween simply isn't invoked in map-center mode.
- Tests: add a **unit test** (not Playwright) that stubs `map.getCenter()` + the `move` event emitter and asserts, when anchor=center-of-map and a simulated pan fires, `setScrimData` is called with the new center and the resulting scrim-inner-ring center stays within ~1 m of `map.getCenter()`. Stub approach fits the existing `src/locator/*.test.ts` structure and avoids the WebGL Playwright parallel-contention issue documented in commit `562faa1`. Existing tests for `radiusScrimFeature` stay valid.

## Handoff

Requirements are captured. Next step is `/ce:plan` to design the concrete wiring (move subscription lifecycle, mode-toggle reset, test strategy) before implementation.

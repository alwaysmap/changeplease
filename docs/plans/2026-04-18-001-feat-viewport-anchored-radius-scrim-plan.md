---
title: "feat: Viewport-anchored radius scrim"
type: feat
status: active
date: 2026-04-18
origin: docs/brainstorms/viewport-anchored-radius-scrim-requirements.md
---

# feat: Viewport-anchored radius scrim

## Overview

Make the dark radius-scrim circle stay visually locked to the map viewport's center during any map movement when the filter anchor is "center of map" (`anchorToUser === false`). Today the scrim is a GeoJSON polygon whose inner ring is centered at `map.getCenter()` *at render time*, so during a drag it pans with the tiles and snaps/glides back after `moveend`. The fix is to re-center the GeoJSON feature on every `move` event in map-center mode, so the geographic circle tracks the current viewport center at ~60 Hz. User-anchor mode (`anchorToUser === true`) is untouched.

Filter behavior (list re-sort, pin dim/undim, count header) is unchanged: still applied on `moveend`, still debounced 200 ms. Only the visual affordance changes.

## Problem Frame

The scrim is the primary "I'm searching within N miles of here" affordance. When it drifts off-viewport during drag, it contradicts the mental model of a viewport-centered filter. The live-drag positioning of the app makes a confident, stable affordance a product priority (see origin: docs/brainstorms/viewport-anchored-radius-scrim-requirements.md).

## Requirements Trace

### Visual affordance
- **R1** — In map-center mode, the scrim stays visually locked to viewport center during drag, inertia, pinch/scroll zoom, and programmatic pans (origin: Goals).
- **R3** — User-anchor mode is untouched: scrim stays anchored to user pin with the existing 300 ms tween (origin: Goals).
- **R6** — Reduced motion: no regression. No new per-frame motion under `prefers-reduced-motion` that wasn't already implied by drag (origin: Success criteria).

### Mode transitions
- **R4** — On user→map toggle: cancel any in-flight scrimHandle tween, snap to `map.getCenter()`, start tracking `move`. On map→user toggle: stop tracking and let the existing tween glide to the user pin (origin: Decisions / Mode toggle).

### Filter / radius behavior
- **R2** — Filter apply timing is unchanged: list re-sort and pin dim/undim run on `moveend` with the existing 200 ms debounce (origin: Goals / Filter apply timing).
- **R5** — Radius-`'any'`: scrim cleared, move handler is a no-op (origin: Decisions / Radius-'any' behavior).

### Test coverage
- **R7** — Test: when anchor=map-center and a simulated pan fires, the scrim's inner-ring center stays within ~1 m of `map.getCenter()` (origin: In-scope files).

## Scope Boundaries

- No change to scrim visual style (color, opacity, edge).
- No change to when filtering applies — still on `moveend`.
- No DOM/SVG overlay (explicitly rejected in origin; kept as fallback if perf regresses).
- No "Search this area" commit-based UX (explicitly rejected in origin).

## Context & Research

### Relevant Code and Patterns

- `src/locator/scrim.ts` — pure `radiusScrimFeature(center, radiusMeters, steps)`. Unchanged by this plan.
- `src/components/Locator.astro`:
  - `setScrimData` at `:507-519` — reads `filters().radius` fresh per call; pushes the GeoJSON feature to the existing `radius-scrim` source.
  - `renderRadiusScrim` at `:521-543` — currently tweens from `scrimCurrent` to `referenceCenter()` over 300 ms via `animate` + `lerpLatLng`. This plan branches the path on `anchorToUser`.
  - `style.load` handler at `:474-495` — adds the `radius-scrim` GeoJSON source + fill layer. Move subscription must be attached here, after the source exists (origin: Decisions / Approach A).
  - `dragstart` handler at `:876-884` — already marks `pendingPanRender = true` and calls `cancelPendingRender()`. Unchanged; the new move handler does not schedule renders.
  - `moveend` handler at `:890-898` — the 1 m threshold guard here applies to filter-render skipping only; must not be copied into the new move handler.
  - `filtersStore.subscribe` at `:731-734` — runs `updateCaption()` + `render()` on any state change. Hook anchor-toggle reactions through this existing subscription.
  - `anchorBtn` click handler at `:1221-1237` — dispatches `toggle-anchor`; the store subscription handles downstream effects.
- `src/locator/map-effects.ts` + `map-effects.test.ts` — established pattern for pure map helpers tested with `fakeMap()` (a plain object with `vi.fn()` method stubs). Mirror this shape for the scrim-tracker module.
- `src/locator/animate.ts` — `animate()` returns `AnimateHandle` with `.cancel()`. No change in this plan.
- `src/locator/filters-state.ts` — `FiltersState { types, radius, anchorToUser }` + store pattern. Read-only for this plan.

### Institutional Learnings

- `docs/solutions/best-practices/maplibre-playwright-webgl-parallel-contention-2026-04-17.md` — Playwright + MapLibre WebGL tests suffer contention when parallelized. The plan deliberately uses a unit test with a stubbed map to avoid this class entirely (origin: Test arch decision).

### External References

Not required. MapLibre `move` event semantics (fires on pan, zoom, rotate, pitch) are well-established and the codebase already subscribes to `move`-family events in `Locator.astro`.

## Key Technical Decisions

- **Extract the scrim-tracker wiring into its own module (`src/locator/scrim-tracker.ts`)**. The repo's established pattern is pure modules in `src/locator/` unit-tested with a fake map (`map-effects.ts` + `.test.ts`). Putting the move-subscription logic in `Locator.astro`'s inline script would make R7 hard to test without Playwright. The tracker exposes `start`/`stop` primitives that the component wires up. No speculative `notifyAnchorChanged` placeholder — add it only when wiring surfaces a concrete need (YAGNI).
- **`setScrimData` stays in `Locator.astro`** — it reads both the live MapLibre `GeoJSONSource` and `filters().radius`. Injecting it into the tracker as a callback is cleaner than pushing the tracker into the filter store.
- **Branch `renderRadiusScrim` on `anchorToUser`**. In map-center mode, skip the tween entirely: set `scrimCurrent = target` and call `setScrimData` directly. In user-anchor mode, keep the existing tween path unchanged.
- **Tracker owns `move` subscription; caller owns `scrimHandle` lifecycle**. On a user→map toggle, the caller calls `scrimHandle?.cancel()` first, then `tracker.start()`. Keeping tween state in `Locator.astro` avoids threading the tween handle through the tracker's interface.
- **No `prefers-reduced-motion` branch**. The per-frame reprojection is the affordance, not decoration (origin: Success criteria / Reduced motion). User-anchor's existing tween is independently cheaper than today's map-center tween that this plan removes — reduced-motion users are strictly better off.

## Open Questions

### Resolved During Planning

- **Where does the move subscription attach?** Inside the existing `map.on('style.load', ...)` block at `src/components/Locator.astro:474-495`, after `map.addSource('radius-scrim', ...)`. Attaching at top-level races against source creation — `setScrimData` early-returns while source is undefined, which would produce a stale first frame (origin).
- **Does the move handler need a movement threshold?** No. The 1 m threshold at `:892-895` gates filter renders on settle; the scrim must repaint every frame (including zoom-only frames) so MapLibre's reprojection keeps the pixel radius correct (origin).
- **Radius change mid-drag?** No special handling. `setScrimData` reads `filters().radius` fresh each call, so the next `move` event naturally reflects the new radius (origin).
- **Test architecture?** Unit test with stubbed map + move emitter, mirroring `map-effects.test.ts`. Avoids the documented Playwright WebGL contention (origin).

### Deferred to Implementation

- **Per-frame `setData` perf on low-end Android** — expected to be fine, not measurable without running the build. If the informal drag-feel check regresses, invoke the origin's fallback trigger: migrate the map-center path to a DOM/SVG overlay (Approach B).

## Implementation Units

- [ ] **Unit 1: Create `scrim-tracker` module + tests**

**Goal:** Isolate the move-event subscription, radius/anchor guards, and mode-toggle lifecycle into a pure, testable module. Feature-bearing unit; implements R1, R4, R5, R7.

**Requirements:** R1, R4, R5, R7

**Dependencies:** None.

**Files:**
- Create: `src/locator/scrim-tracker.ts`
- Test: `src/locator/scrim-tracker.test.ts`

**Approach:**
- Export a factory `createScrimTracker(deps)` that returns `{ start(), stop() }`.
- `deps` injects: the map object (for `map.on('move', ...)` / `map.off` / `map.getCenter()`), a `setScrimData(center)` callback, and a `getState()` that returns `{ anchorToUser, radius }`. The tracker reads state at event time so it always sees the current values; it never holds its own copy.
- `start()` attaches the `move` listener if one is not already attached.
- `stop()` detaches.
- On each `move` event, early-return when `state.anchorToUser === true` OR `state.radius === 'any'`; otherwise call `setScrimData(map.getCenter())`. The tracker does **not** defensively check source presence — it delegates to `setScrimData`, which already early-returns when `map.getSource('radius-scrim')` is undefined (`src/components/Locator.astro:508-509`). Documenting that dependency rather than duplicating the guard.
- Keep the module dependency-free (no MapLibre types beyond what's needed via generics or structural typing) — mirror `map-effects.ts`, which uses structural `any` on the map so the tests can pass a plain object.

**Patterns to follow:**
- `src/locator/map-effects.ts` — structural typing for `map`; tested with a plain object using `vi.fn()` stubs.
- `src/locator/map-effects.test.ts` — `fakeMap()` helper with `vi.fn()` methods; direct assertions on `mock.calls`.

**Test scenarios:**
- Happy path — `start()` attaches a `move` listener on the fake map (assert `map.on` called with `'move'`, captured callback).
- Happy path — fires the captured `move` callback; with `anchorToUser: false` and `radius: 5`, `setScrimData` is called once with the value returned by `map.getCenter()`.
- Happy path (R7, polygon geometry) — wire `setScrimData` in the test to feed its input into `radiusScrimFeature` (imported from `./scrim`). Fire sequential `move` events with different `getCenter()` values and assert the resulting polygon's inner-ring center stays within ~1 m of the last `getCenter()` value. This is the true R7 assertion: not just the tracker's call contract, but the geometric result.
- Edge case — `anchorToUser: true`, radius: 5: the `move` callback does not call `setScrimData`.
- Edge case — `anchorToUser: false`, `radius: 'any'`: the `move` callback does not call `setScrimData`.
- Edge case — state flips mid-session: start with `anchorToUser: false, radius: 5`, fire a `move` (setScrimData called), flip state to `anchorToUser: true`, fire another `move` (setScrimData not called again).
- Edge case — `stop()` detaches; subsequent `move` fires do not call `setScrimData`. Assert `map.off` called with the same `'move'` + callback pair.
- Edge case — double `start()` does not double-attach (assert `map.on` called exactly once).

**Verification:**
- `npx vitest run src/locator/scrim-tracker.test.ts` passes.
- `tsc --noEmit` passes — module has no MapLibre runtime import (matches `map-effects.ts` style).

---

- [ ] **Unit 2: Wire tracker into `Locator.astro` and branch `renderRadiusScrim`**

**Goal:** Consume the tracker from the component; remove the per-frame tween in map-center mode; preserve the tween in user-anchor mode. Feature-bearing unit; implements R1–R6.

**Requirements:** R1, R2, R3, R4, R5, R6

**Dependencies:** Unit 1.

**Files:**
- Modify: `src/components/Locator.astro`

**Approach:**
- Import `createScrimTracker` from `../locator/scrim-tracker`.
- Instantiate the tracker at the same scope as `scrimCurrent` / `scrimHandle` (near `:503`). Pass `map`, `setScrimData`, and a `getState` that reads from `filtersStore`.
- Inside the existing `map.on('style.load', ...)` handler at `:474-495`, after `map.addSource('radius-scrim', ...)` and after `renderRadiusScrim()`, unconditionally evaluate the current state and call `tracker.start()` when `!filters().anchorToUser && filters().radius !== 'any'`. Handles today's default (`anchorToUser: true` → no-op) and any future seeded default without relying on the store firing.
- Extend the existing `filtersStore.subscribe` block at `:731-734` to also drive the tracker — **single-write principle**: the store subscription only manages the tracker lifecycle + cancels in-flight tweens, it does NOT manually write `scrimCurrent` or call `setScrimData`. All scrim data writes live in `renderRadiusScrim`, which the existing `render()` call at the end of the subscription handles.
  - When the new state is `anchorToUser === false` and `radius !== 'any'`: call `scrimHandle?.cancel()`, then `tracker.start()`. (This covers user→map toggle and "radius went from 'any' to a value in map-center mode." `renderRadiusScrim`'s map-center branch then writes `scrimCurrent` + `setScrimData` on the subsequent `render()` call.)
  - Otherwise: call `tracker.stop()`. (This covers map→user toggle — `render()` calls `renderRadiusScrim`'s user-anchor branch which tweens `scrimCurrent` from its current value (last map-center tracked position) to the user pin — and "radius went to 'any'".)
  - Do this **before** the existing `render()` call so the tracker's state is coherent by the time the render runs. Ordering on user→map toggle: `scrimHandle.cancel()` (synchronous) → `tracker.start()` → existing `render()` → `renderRadiusScrim` map-center branch writes `scrimCurrent` + `setScrimData`. Any subsequent programmatic reframe (`fitMapToRadius` / `frameUserAndNearest`) runs after this sequence and its `move` events hit the newly-started tracker correctly.
- Modify `renderRadiusScrim` (`:521-543`) to branch on `filters().anchorToUser`:
  - User-anchor (`true`): unchanged — keep the `animate({ from: scrimCurrent, to: target, ... })` path.
  - Map-center (`false`): skip the tween. Call `scrimHandle?.cancel(); scrimHandle = null;` first (mirrors the existing `radius === 'any'` branch at `:522-528` for tween hygiene — defends against a stale user-anchor tween still ticking if the store subscription hasn't run its cleanup yet). Then set `scrimCurrent = { ...target }` and call `setScrimData(target)` directly. The move subscription handles ongoing tracking; `renderRadiusScrim` only needs to handle the non-move settle point (e.g., programmatic pans whose target matches map center anyway).

**Patterns to follow:**
- `map.on('style.load', ...)` block at `src/components/Locator.astro:474-495` — precedent for attaching a listener after the source is added.
- `filtersStore.subscribe` at `:731-734` — single-subscriber pattern driving multiple side effects.

**Test scenarios:**
- Test expectation: none — integration wiring only. The behavior added by this unit is covered by Unit 1's scrim-tracker tests (move-driven `setScrimData` contract) and validated via the manual verification checks below. The branching in `renderRadiusScrim` is a pass-through glue that doesn't introduce new pure logic worth testing in isolation.

**Verification:**
- Manual check 1 (R1) — `npm run dev`, page loads with a radius selected and anchor set to "center of map". Drag the map vigorously in several directions; the dark circle stays at viewport center throughout drag, inertia, and settle. No drift, no snap-back.
- Manual check 2 (R2) — while dragging, list order and pin dim state do not change; on release (+200 ms debounce), they update relative to the new center.
- Manual check 3 (R3) — toggle to "my location" anchor (if geolocation granted). Drag the map; the circle stays around the user pin and pans with the tiles, with a 300 ms glide on mode changes.
- Manual check 4 (R4) — toggle from user → map while the map is off-center: any in-flight tween cancels, scrim **snaps** immediately to viewport center (no glide), then starts tracking subsequent drags. Toggle map → user: per-frame tracking stops, scrim **glides** over 300 ms to the user pin.
- Manual check 5 (R5) — set radius to "any": scrim clears. Drag the map: no scrim appears. Set radius back to a value: scrim reappears at viewport center.
- Manual check 6 (R1, zoom) — pinch-zoom and scroll-zoom: circle stays at viewport center; pixel radius grows on zoom-in and shrinks on zoom-out, confirming the geographic radius (N miles) is the invariant across zoom levels.
- Manual check 8 (R6, reduced motion) — with OS/browser reduced-motion enabled, repeat checks 1–4. Behavior is identical: no additional transitions or animations introduced or suppressed beyond today's baseline. The scrim still tracks viewport center per-frame in map-center mode (it is the affordance, not decoration); the user-anchor tween is unchanged.
- Manual check 9 (R5, mid-drag radius change) — start dragging the map with a radius active (scrim visible at viewport center). Mid-drag, change the radius selector to "any". Scrim should clear immediately on the next `move` event (not wait for `moveend`). Set radius back to a value: scrim reappears at the current viewport center, still tracking.
- Manual check 10 (R4, rapid toggle race) — with a radius active and the map off-center in user-anchor mode, click the anchor toggle twice in rapid succession (<300 ms apart, mid-tween). Confirm the scrim ends up in a coherent final state — not stuck half-way between the user pin and viewport center. Exercises the `scrimHandle.cancel()` → `tracker.start()` mitigation for the documented tween/tracker race.
- Manual check 7 (perf) — 2–3 s hard drag on a mid-range Android or DevTools-throttled device: no visible jank. If janky, invoke the origin's fallback trigger (migrate to Approach B) before merging.
- `tsc --noEmit` passes.

## System-Wide Impact

- **Interaction graph:** The new `move` listener is additive. Existing `move`-family listeners (`dragstart` at `:876`, `moveend` at `:890`) are untouched. `filtersStore.subscribe` gains one more responsibility (tracker lifecycle) but fires in the same cadence as today.
- **Error propagation:** `setScrimData` already guards for `undefined` source; per-frame calls inherit that safety. No new failure modes introduced.
- **State lifecycle risks:** Race between an in-flight `scrimHandle` tween (from user-anchor mode) and a new `move` burst (after user→map toggle). Mitigated by calling `scrimHandle?.cancel()` in the store-subscription branch before starting the tracker.
- **API surface parity:** None. Internal component behavior only; no exports change.
- **Integration coverage:** The tracker's contract (move → `setScrimData`) is unit-tested in Unit 1. End-to-end rendering correctness is validated by the Unit 2 manual checklist, which covers the scenarios unit tests cannot prove (live MapLibre reprojection at zoom, inertia behavior, mode-toggle transitions).
- **Unchanged invariants:** `radiusScrimFeature` signature and implementation (`src/locator/scrim.ts`). `animate` / `lerpLatLng` signatures (`src/locator/animate.ts`). Filter state shape (`src/locator/filters-state.ts`). All filter-apply timing (`scheduleRender` / `RENDER_DEBOUNCE_MS` / `cancelPendingRender`).

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Per-frame `GeoJSONSource.setData` at 60 Hz regresses low-end device drag feel. | Informal drag-feel check on desktop + one phone during Unit 2 manual verification. Fallback trigger (origin): migrate map-center path to Approach B (DOM/SVG overlay) before shipping. |
| Move subscription attached before `radius-scrim` source exists leaves a stale first frame. | Attach inside the existing `map.on('style.load', ...)` block at `src/components/Locator.astro:474`, after `map.addSource(...)`. Unit 2 approach spells this out. |
| In-flight `scrimHandle` tween writes over per-frame `setScrimData` during user→map toggle. | Unit 2 store-subscription branch calls `scrimHandle?.cancel()` before `tracker.start()`. |
| Move subscription continues to fire for map-center mode when the radius goes to `'any'`, wasting work. | Tracker's in-event guard checks `state.radius === 'any'` and early-returns. Store-subscription branch also calls `tracker.stop()` on radius→'any' to be tidy. |

## Documentation / Operational Notes

- No user-facing copy changes. No runbook or docs updates required.
- Commit message should call out the origin doc: `feat(locator): viewport-anchor scrim in map-center mode (docs/brainstorms/viewport-anchored-radius-scrim-requirements.md)`.

## Sources & References

- **Origin document:** [docs/brainstorms/viewport-anchored-radius-scrim-requirements.md](../brainstorms/viewport-anchored-radius-scrim-requirements.md)
- Related code: `src/components/Locator.astro`, `src/locator/scrim.ts`, `src/locator/map-effects.ts`, `src/locator/animate.ts`, `src/locator/filters-state.ts`
- Institutional learning: `docs/solutions/best-practices/maplibre-playwright-webgl-parallel-contention-2026-04-17.md` (why unit test, not Playwright)

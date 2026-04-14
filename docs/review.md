# Code review — testability, SRP, state, cruft

Broad survey across `src/components/Locator.astro` (the only real monolith),
the `src/lib/*` utilities, services, styles, and tests. Findings ranked by
risk × value. The "fix" tag on each is an estimated scope — pick the ones
you care about and we iterate.

---

## Shape of the code, at a glance

| File | Lines | Role |
|---|---|---|
| `src/components/Locator.astro` | **1861** | Everything map- and list-related. Single IIFE. |
| `src/styles/global.css` | 623 | Site-wide layout + cards. |
| `src/styles/maplibre.css` | 176 | Pins, popup, user dot, geolocate button. |
| `src/lib/filterCafes.ts` + test | 78 + 149 | Pure filter/sort/resolve/featured. ✅ |
| `src/lib/search.ts` + test | 72 + 79 | Levenshtein + ranked search. ✅ |
| `src/lib/categories.ts` | 36 | Category palette + icons. ✅ |
| `src/lib/distance.ts` | 39 | Haversine + formatting. ✅ |
| `src/services/*` | 200 | CSV fetch + fixture loader + types. Clean. |
| `tests/*` | 653 | Playwright (interaction + layout). |

Everything outside `Locator.astro` is in good shape. Locator is where the
problems concentrate.

---

## 1. HIGH — `Locator.astro` is a 1.8k-line single IIFE (fix: ~1 day)

The entire client script lives in one `<script>` with everything in closure
scope. It mixes:

- DOM querying (7 `getElementById` calls at the top)
- Map construction + plugin wiring (MapLibre, GeolocateControl, ResizeObserver)
- Popup state (`activeEntry`, `suppressPanOnNextOpen`)
- Filter state (`activeCats`, `radius`, `anchorToUser`)
- Selection state (`expandedCard`, `pendingReference`)
- Animation state (`scrimCurrent`, `scrimAnim`)
- Init/framing state (`initialFramed`, `userRequestedLocate`, `lastRenderedCenter`)
- Search UI state (`activeHitIndex`, `currentHitSlugs`)
- 20+ functions, some mutually recursive (render → scrollCardToTop →
  render's `lastRenderedCenter`)
- ~40 inline event handlers

**Testability impact:** nothing inside the IIFE is exportable, so Playwright
is the only way to exercise any of it. The pure pieces I already extracted
(`resolveReference`, `filterCafes`, `searchCafes`) show what's possible —
there's a lot more.

**Proposed split** (each a small module, its own file):

```
src/locator/
  state.ts           Reactive store: filters, anchor, expanded, userLocation
                     → pure reducers, exportable, unit-testable
  render-list.ts     Pure: (cafes, state) → ordered list of {cafe, meters}
  scrim.ts           Pure: (center, radiusMeters) → GeoJSON Feature
  scroll.ts          Pure math: (card, scroller, padding) → scrollTop
  url-sync.ts        Pure: readFocusFromUrl(), writeFocusToUrl(slug | null)
  map-effects.ts     Side-effectful: frameAll, frameUserAndNearest,
                     fitMapToRadius, panToCafe — thin wrappers over MapLibre
  card-dom.ts        Side-effectful: expand/collapse DOM mutations
```

`Locator.astro` would shrink to ~300 lines of wiring: grab DOM, create map,
subscribe to state, dispatch events.

**Benefits:**
- Every state transition testable in Vitest (no browser).
- Each side-effect module has 3–5 functions with clear contracts.
- Wiring is obvious at a glance.

---

## 2. HIGH — Filter logic duplicated in `renderImpl` and `filterCafes.ts` (fix: ~30 min)

`renderImpl()` at line 752-ish still computes:
```ts
const visible = cafes
  .filter((c) => activeCats.has(c.category))
  .map((c) => ({ cafe: c, meters: haversineMeters(c, reference) }))
  .filter(({ meters }) => withinRadius(meters));
```

…while `src/lib/filterCafes.ts` has the identical pure function. The
library function was extracted, but `Locator.astro` never switched over.
Same for `withinRadius` (in Locator) vs. the radius check inside `filterCafes`.

**Fix:** replace the inline block with a single `filterCafes(...)` call.
Delete `withinRadius` in Locator. Deletes ~10 lines of duplication and the
two implementations can't drift.

---

## 3. MEDIUM — State variables scattered by topic but wired through closures (fix: ~2 hrs)

Current state (15 top-level `let` declarations in the IIFE):

```
anchorToUser      activeEntry       expandedCard      initialFramed
userLocation      suppressPan...    lastRendered...   userRequestedLocate
activeCats        scrimCurrent      pendingRef...     radius
scrimAnim         renderScheduled   activeHitIndex    currentHitSlugs
```

Every handler mutates 2–5 of these, and `render()` reads many. Hard to
follow "what changes when the user clicks X".

**Proposed:** single state object + tagged reducer actions (no library
needed, plain object + a dispatch function):

```ts
type State = {
  filters: { categories: Set<Category>; radius: Radius; anchorToUser: boolean };
  selection: { slug: string | null };
  userLocation: LatLng | null;
  ...
};
type Action =
  | { type: 'toggle-category'; cat: Category }
  | { type: 'set-radius'; r: Radius }
  | { type: 'toggle-anchor' }
  | { type: 'select-cafe'; slug: string }
  | { type: 'user-location'; loc: LatLng }
  | ...

function reduce(s: State, a: Action): State { ... }  // pure, tested
```

Locator wiring becomes: DOM events → `dispatch(action)` → subscribe runs
`render(state)` + side effects. Same model you'd use in Redux/Zustand but
hand-rolled, <50 lines.

---

## 4. MEDIUM — `renderImpl` does 8 things (fix: ~1 hr, after #1)

```
1. Compute reference center
2. Toggle marker display (category + dim class)
3. Filter visible cafes
4. Sort (featured... no, now just by distance)
5. Re-order DOM (expanded first)
6. Update distance text per card
7. Update count text
8. Toggle empty-filter
9. Update scrim data
10. Remember last-rendered center
11. (Conditionally) scroll expanded card to top
```

Even after #1's decomposition, this function deserves a split:

```ts
// render-list.ts — pure
function listOrder(state, cafes, reference): OrderedCafe[]

// dom-writer.ts — side effects only
function applyListOrder(listEl, ordered)
function applyMarkerStates(entries, ...)
```

---

## 5. MEDIUM — `map.flyTo`/`panTo`/`fitBounds` called from 7 locations (fix: ~1 hr)

Spread across: expandCard, focusOnSlug, zoom button, fitMapToRadius,
frameAllCafes, frameUserAndNearest, ResizeObserver, geolocate-keep-focus
handler.

Each passes its own `duration`/`zoom`/`essential` cocktail. Consistency is
by manual vigilance; tempo changes must be coordinated across 7 spots.

**Fix:** a thin `mapEffects.ts` module:
```ts
mapEffects.focusCafe(cafe)        // zoom 15, 700ms
mapEffects.panToCafe(cafe)        // keep zoom, 600ms
mapEffects.frameAll(cafes)        // fitBounds, max 12
mapEffects.frameRadius(center, miles)
mapEffects.frameUserNearest(user, nearest[])
```

Each is 5 lines. Callers stop choosing durations.

---

## 6. LOW — `scrollCardToTop` has two branches that diverge (fix: ~15 min)

For page scroll vs. internal sidebar scroll. Both compute target scroll
differently; the branch discrimination (`isPageScroll`) is a runtime check.
Could be a pure function:

```ts
function scrollTarget(card: Rect, scroller: Rect, scrollTop: number, pad: number): number
```

Test `scrollTarget` directly without any DOM.

---

## 7. LOW — Scrim animation is 34 lines of custom rAF (fix: ~20 min)

The `animateScrim` loop is hand-rolled easing. Works, but it's easy to
accidentally start two animations (partially guarded). Two tighter options:

(a) Extract to `src/lib/animate.ts` as a generic `animate({from, to, ms, ease, onTick})` — pure outside of rAF. One place to get right, reusable.

(b) Use a CSS transition on a custom property and interpolate via
`registerProperty` — browser handles everything. Cooler but niche support.

(a) is the pragmatic pick.

---

## 8. LOW — `updateCaption` duplicates anchor-resolution logic (fix: 5 min)

```ts
const usingUser = userLocation !== null && anchorToUser;
const anchor = usingUser ? 'you' : 'map center';
```

Basically `resolveReference` without returning coords. A tiny helper:

```ts
function anchorLabel(state): 'you' | 'map center'
```

Tested alongside `resolveReference`.

---

## 9. LOW — CSS cruft (fix: ~30 min)

- **5 `!important` declarations in `maplibre.css`** — most are legitimate
  (MapLibre upstream cascade conflicts), but audit each. The 2 on
  `.maplibregl-ctrl-geolocate-waiting { width: 36px !important }` are
  suspicious — size props usually don't need force.
- **2 `!important` in `global.css`** inside
  `@media (prefers-reduced-motion)` — appropriate (have to beat all
  animation rules).
- **`.sort-toggle` + `.sort-toggle__label` classes still present** but the
  Sort toggle UI was removed earlier; only `.sort-toggle__label` is still
  used for the "Within" label. Either rename to `.control-label` or
  scrub unused rules.
- **`.cafe-card--featured::before` pseudo-element** was removed in favor
  of the star badge; confirm no leftover rule references it.
- **`.locator__meta`** class declared but I don't see a use anymore —
  possible dead rule.
- **Media query boundaries**: mobile → `@media (max-width: 899px)`,
  tablet overlaps `@media (min-width: 640px)`, desktop `@media (min-width: 900px)`.
  The 640/899 overlap region is doing double duty. Document the intent or
  split to `@media (min-width: 640px) and (max-width: 899px)` where it
  matters.

---

## 10. LOW — Playwright tests with `waitForTimeout` (fix: ~20 min)

Six tests use arbitrary `waitForTimeout` (200–1200ms). Most could be
`expect.poll()` or `waitForFunction` on a specific condition — less flaky,
faster on fast runs.

Search for `page.waitForTimeout` in `tests/`:
- `layout.spec.ts` has a couple for post-scroll settling — could assert
  on the rect directly with poll.
- `interaction.spec.ts` has several for animation completion — switch to
  poll with a short timeout.

---

## 11. OK — things NOT to change

- **`src/lib/*`**: clean, pure, well-tested. Don't overbuild.
- **`src/services/sheets.ts`**: inline CSV parser is contained and unit-testable
  via fixtures. Keep.
- **`tests/helpers.ts`**: after the dead-code purge, just 5 functions,
  all used. Leave.
- **`docs/expectations.md`**: the non-negotiable contract. Don't edit
  without feature intent.

---

## Recommended order

1. **Test-first pass:** write unit tests for the pieces you want to extract
   (reducer, scrim feature builder, scroll target). Red.
2. **Extract pure functions into `src/locator/*`** to make tests go green.
   (Items #2, #4, #6, #8.)
3. **Introduce the reducer** (item #3). This is the biggest refactor —
   reduces state surface dramatically.
4. **Consolidate map effects** (#5). Easy win once state is centralized.
5. **Polish CSS and Playwright flake** (#9, #10) last.

Ballpark: one afternoon for items 2/6/8 (quick purges), a day for items
1/3/4 (structural refactor), an hour for 5/7/9/10.

---

## Opportunistic wins as you go

- Replace "magic number" ms durations with named constants: `PAN_MS = 600`,
  `FLYTO_MS = 700`, `SCRIM_MS = 300`, `EXPANDO_MS = 180`.
- `metresPerMile` const and `haversine` import are in several files —
  consolidate imports in `src/lib/distance.ts`.
- Consider a state tag in `docs/expectations.md` against each invariant
  that has a test, so we can see coverage gaps at a glance.

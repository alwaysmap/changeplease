---
title: "refactor: Location types filter + generic copy pivot"
type: refactor
status: active
date: 2026-04-15
origin: docs/brainstorms/location-types-filter-requirements.md
---

# refactor: Location types filter + generic copy pivot

## Overview

Broaden the site from "cafes and coffee shops" to "impact-based locations" and replace the hardcoded 3-category enum with a sheet-driven, extensible location-type system. Rename internal types (`Cafe` → `Location`, `CafeCategory` → `LocationType`), move the per-location page from `/cafe/[slug]` to `/location/[slug]`, and replace the current always-visible category chip row with a tag-input-style multi-select filter that scales cleanly as the type catalog grows. Add a `?types=` URL parameter so filter state is shareable and pre-assignable.

The site is not yet live to end users, so no redirects, feature flags, or backwards-compatibility shims are needed — this is a clean-break refactor landed in one coordinated change.

A/B testing plumbing was originally bundled in the brainstorm and has been explicitly deferred to a separate initiative (see origin: `docs/brainstorms/location-types-filter-requirements.md`).

## Problem Frame

Today, every location must fall into one of three hardcoded categories (`coffeeshop | cafe | other`), and user-facing copy everywhere calls the site an "impact cafes" site. The client wants to publish non-cafe locations (e.g. retail shops that train and employ people in recovery). Both the taxonomy and the copy need to move to a more general framing, and the move needs to be easy to extend without a code change each time the client thinks of a new type.

See origin: `docs/brainstorms/location-types-filter-requirements.md` for the full product rationale.

## Requirements Trace

- **R1.** No user-facing string refers to "cafe" or "coffee shop" as the category of the site itself; those words only appear as values of a specific location's type.
- **R2.** Location types are defined in a dedicated `Types` tab in the Google Sheet, keyed by kebab-case `key`, with admin-managed `label`, `color` (hex), and `icon` (slug).
- **R3.** Icon slugs are bare names (no extension, no path). The repo owns a small curated catalog; the build fails if a `Type` row references an unknown icon slug.
- **R4.** Admin can add a new type by editing the sheet only (new row in `Types`, then select it in `Locations`), with zero code change — provided the chosen icon already exists in the catalog.
- **R5.** URL path `/cafe/[slug]` is replaced by `/location/[slug]`. No redirects (site is pre-launch).
- **R6.** Filter UI is a tag-input pattern: a `+ Filter by type` control that opens a picker; selected types appear as removable pills. Default state is "no filter" (all locations visible).
- **R7.** `?types=coffee-shop,bakery` in the URL pre-assigns the filter on load. Filter changes update the URL via `history.replaceState`. Unknown keys are silently dropped.
- **R8.** Existing `?focus=<slug>` behavior is preserved and composes with `?types=`.
- **R9.** Every file touched by the rename compiles and its tests pass.

## Scope Boundaries

- No brand-level pages (multi-location operators).
- No admin UI — the sheet is the admin surface.
- No raw SVG paste in the sheet; icons are referenced by slug from the repo catalog only.
- No arbitrary per-location icon overrides; icon is determined by type.
- No "all selected = show all" semantics. Empty filter = no filter.
- No 301 redirects or backwards-compatible old URLs. Pre-launch site.

### Deferred to Separate Tasks

- **A/B testing plumbing**: Deferred until a first concrete experiment is defined and cookie/consent posture is decided. Separate brainstorm to be initiated later.
- **Final product name**: User-facing name (currently placeholder "Impact Locations") is a prerequisite before the copy pass in Unit 5 can finalize; listed as a blocking question for the user, not a planning task.

## Context & Research

### Relevant Code and Patterns

- `src/services/types.ts` — current `Cafe` and `CafeCategory` definitions. Source of truth for the rename.
- `src/services/sheets.ts` — CSV-over-gviz fetcher with `REQUIRED_HEADERS` validation pattern; pattern to extend for the `Types` tab.
- `src/services/fixtures.ts` — fixtures loader, `FIXTURE_FILE` env indirection; both `public/fixtures/cafes.json` and `public/fixtures/cafes.dense.json` must be updated.
- `src/lib/filterCafes.ts` — pure filter function; `categories: Set<CafeCategory>` → `types: Set<string>` with empty-set = pass-through semantic change.
- `src/lib/categories.ts` — hardcoded `CATEGORY_STYLES` Record. To be **deleted** and replaced by type-driven lookup data injected from build.
- `src/locator/filters-state.ts` — store + reducer; `initialFilters()` hardcodes the three categories, must be reseeded from runtime data (empty-set default for "no filter").
- `src/locator/url-sync.ts` — existing `parseFocus` / `writeFocusToUrl` pattern to mirror for `parseTypes` / `writeTypesToUrl`.
- `src/components/Locator.astro` + `src/components/MiniMap.astro` — consumers of `CATEGORY_STYLES`; both need the type-driven lookup.
- `src/pages/cafe/[slug].astro` — to be moved to `src/pages/location/[slug].astro`.
- `src/pages/index.astro`, `src/pages/about.astro`, `src/pages/suggest.astro`, `src/layouts/Base.astro` — copy-pass surface.

### Institutional Learnings

- Sheet header renames must land in the same change as `REQUIRED_HEADERS` updates to avoid "build fails mid-deploy" mode (reviewer-flagged; applies here when migrating `Category` → `Type`).

### External References

- Material Icons catalog — existing pin icons (`local_cafe`, `restaurant`, `favorite`) are the starting set for the curated icon catalog. Same 24x24 viewBox + filled-white rendering convention used today.

## Key Technical Decisions

- **Types tab parsed into a separate artifact, not inlined per-location.** The build reads `Types!A:D` once, validates icon slugs against the catalog, emits a `LocationType[]` array alongside the `Location[]` array. Both are passed to the Locator component as Astro props. This keeps the per-location payload small (each location stores only its type `key`, not redundant color/icon/label data).
- **Build fails loudly on unknown icon slug.** Silent fallback to a generic pin would hide admin typos indefinitely. The Types tab is small and admin-maintained; a clear build error is cheaper than debugging "why is my pin a heart icon."
- **Empty-set = pass-through filter semantic.** Simpler mental model than "all selected = show all." Matches the tag-input UX where zero pills means zero filter.
- **Clean-break rename, no redirects.** Pre-launch status removes the usual reason to carry legacy URLs.
- **Icon catalog is a repo-owned `Record<string, {svgPath: string}>`, not a registry with metadata.** The admin picks from a documented slug list (color lives in the sheet, label lives in the sheet); the repo's only contribution is the SVG path. Keeps the catalog boring.
- **Delete `categories.ts` rather than refactor it.** The file's shape (closed `Record<CafeCategory, ...>`) doesn't generalize; the new shape (build-emitted type list + catalog lookup) lives better as an import from the Types data + `location-type-icons.ts`.
- **One coordinated PR.** The rename touches ~15 files and changes both a data contract and a URL surface. Splitting into multiple PRs would mean intermediate states where types say `LocationType` but the sheet still emits `Category`, or vice versa. Given no live users, a single landable unit is strictly simpler.

## Open Questions

### Resolved During Planning

- **Redirect mechanism for old URLs** — resolved: no redirects. Site is pre-launch.
- **Free-form sheet values vs. curated vocabulary** — resolved: separate `Types` tab with data validation on the `Locations` sheet's `Type` column. Repo owns the icon catalog; sheet owns the rest.
- **Filter UI shape** — resolved: tag-input pattern with picker + removable pills, not an always-visible chip row.
- **Empty-filter semantics** — resolved: empty = no filter (pass-through), not empty = show nothing.
- **Icon slug format** — resolved: bare names only (e.g. `coffee`, not `coffee.svg`).

### Deferred to User (blocking before Unit 5)

- **Final product name.** Placeholder "Impact Locations" lands in OG meta, hero, nav, `<title>`. A final name is required before the copy pass.
- **Initial icon catalog contents.** The plan seeds ~10 icons; design input would tighten the list.
- **Whether to rename the Cloudflare Pages project itself** (affects `astro.config.mjs` `site:` URL).

### Deferred to Implementation

- **Picker component styling details** — exact bottom-sheet dimensions, animation timing, desktop dropdown anchoring. The mobile-first layout + tokens already in `src/styles/` will dictate these once the component is drafted.
- **Apps Script `onEdit` trigger coverage for the `Types` tab** — whether the existing deploy hook fires on Types-tab edits or only on Locations-tab edits. If not, admin may need to manually trigger a rebuild after adding a new type. Discover during first end-to-end test with the real sheet.

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

**Data flow:**

```
Google Sheet                      Build time (Node)                 Browser (Locator)
-----------                       -----------------                 -----------------
Types tab          ─── fetch ───►  fetchTypes() ─┐
  key|label|color|icon             validates      ├─► locationTypes: LocationType[]  ─►  used by picker
                                  icon slugs                                               used by pin styling
Locations tab      ─── fetch ───►  fetchCafes() ──┘
  ...|Type|...                     reads 'Type'   ─► locations: Location[]            ─►  used by filter + list
                                   column                                                  used for pin positions

Repo                                                                                   Browser
----                                                                                   -------
location-type-icons.ts           ── ES import ──────────────────────────────────────►  svg path lookup by slug
```

**Filter state + URL round-trip:**

```
URL ?types=a,b ──► parseTypes() ──► Set<string> {a, b} ─┐
                                                         ├─► FiltersState.types
                   user picks/removes pill ─────────────►│
                                                         └─► writeTypesToUrl() ──► URL ?types=a,b
```

Empty `Set` ⇒ omit `?types=` param entirely ⇒ filter pass-through.

## Implementation Units

- [ ] **Unit 1: Icon catalog**

**Goal:** Bundle a small curated catalog of Material-style SVG icons keyed by kebab-case slug. Pure data module; no consumers yet.

**Requirements:** R2, R3

**Dependencies:** None

**Files:**
- Create: `src/lib/location-type-icons.ts`
- Test: `src/lib/location-type-icons.test.ts`

**Approach:**
- Export a `LOCATION_TYPE_ICONS` record: `Record<string, { svgPath: string }>`.
- Seed with ~10 slugs drawn from existing site iconography plus generic "impact business" symbols: `coffee`, `restaurant`, `shop`, `bag`, `bakery`, `heart`, `book`, `leaf`, `sparkle`, `hands`.
- Each `svgPath` is a 24x24 viewBox path string matching the shape used in the existing `CATEGORY_STYLES` (filled white, designed to sit inside the colored pin).
- Export a `hasIcon(slug: string): boolean` helper used by the build validator.

**Patterns to follow:** Existing SVG path strings in `src/lib/categories.ts` show the 24x24 viewBox + filled-white convention.

**Test scenarios:**
- Happy path: `hasIcon('coffee')` returns `true` for every seeded slug.
- Error path: `hasIcon('coffee.svg')` returns `false` (extensions rejected).
- Error path: `hasIcon('unknown-slug')` returns `false`.
- Happy path: every entry in `LOCATION_TYPE_ICONS` has a non-empty `svgPath`.

**Verification:** Test file green. Importing the module from a scratch script returns the expected slug set.

---

- [ ] **Unit 2: Types data model and sheet fetcher**

**Goal:** Add a new `LocationType` interface and a `fetchTypes()` function that reads the `Types` tab from the Google Sheet (or fixtures), validates each row's icon slug against the catalog, and returns a validated `LocationType[]`.

**Requirements:** R2, R3, R4

**Dependencies:** Unit 1 (icon catalog for slug validation)

**Files:**
- Modify: `src/services/types.ts` — add `LocationType` interface.
- Modify: `src/services/sheets.ts` — add `fetchTypes()` alongside `fetchCafes()`; add `TYPES_REQUIRED_HEADERS`.
- Modify: `src/services/fixtures.ts` — add `loadTypesFixture()`.
- Create: `public/fixtures/types.json` — fixture covering the three legacy keys (`coffee-shop`, `cafe`, `other`) plus one extra (`bakery`) so tests can prove additive behavior.
- Test: `src/services/sheets.test.ts` (create if absent; otherwise extend) — cover `fetchTypes()` happy path, missing-header failure, unknown-icon failure.

**Approach:**
- `LocationType` shape: `{ key: string; label: string; color: string; icon: string }`. `key` is kebab-case; `color` is `#RRGGBB`.
- `TYPES_REQUIRED_HEADERS = ['key', 'label', 'color', 'icon']`.
- Support `SHEET_TAB_TYPES` env (default `Types`) for symmetry with existing `SHEET_TAB`.
- Normalize `key` on read: trim, lowercase — but do not auto-kebab. If the admin types a non-kebab key, fail loudly with a clear error pointing to the row.
- Validate each row's `icon` against `hasIcon()` at parse time; throw a `[sheets] Unknown icon slug "foo" in Types row N` error on failure.
- Validate `color` format with a regex (`^#[0-9a-fA-F]{6}$`); throw on bad hex.
- Fixture loading mirrors `loadFixtures()` for parity.

**Patterns to follow:** `fetchCafes()` in `src/services/sheets.ts` — reuse its `parseCsv`, `indexOf`, and `REQUIRED_HEADERS` validation shape exactly. Reuse `parseCsv` (already exported or make it module-internal and factor out).

**Test scenarios:**
- Happy path: well-formed Types fixture parses into the expected `LocationType[]`, with 4 entries.
- Error path: fixture missing the `color` column throws the "Required column header" error.
- Error path: row with `icon: "zebra"` (not in catalog) throws "Unknown icon slug" naming the row.
- Error path: row with malformed hex `color: "red"` throws a format error.
- Edge case: empty rows after the header are skipped silently.
- Edge case: key with uppercase (`Coffee-Shop`) is normalized to lowercase or rejected — pick one and test.

**Verification:** `npm run test` passes the new Types suite. Running `USE_FIXTURES=1 astro build` succeeds and emits a build that references the four type keys.

---

- [ ] **Unit 3: Rename `Cafe` → `Location` and `CafeCategory` → `LocationType`-key; migrate `Category` column to `Type`**

**Goal:** Carry the new taxonomy through every type declaration, test fixture, service, filter function, and state store. Coordinated single commit so the build is green start-to-end.

**Requirements:** R1 (data-model half), R2, R4, R9

**Dependencies:** Units 1, 2

**Files:**
- Modify: `src/services/types.ts` — rename interface `Cafe` → `Location`; remove `CafeCategory` closed union; add `type: string` field to `Location`.
- Modify: `src/services/sheets.ts` — swap `'Category'` → `'Type'` in `REQUIRED_HEADERS`; read `Type` column as a plain string (no enum coercion); rename function/variable names away from `cafes`/`Cafe`.
- Modify: `src/services/fixtures.ts` — generic typing updated to `Location[]`.
- Modify: `public/fixtures/cafes.json`, `public/fixtures/cafes.dense.json` — rename each row's `category` field to `type`, migrate values (`coffeeshop` → `coffee-shop`, `cafe` stays `cafe`, `other` stays `other`). Optionally rename files to `locations.json` / `locations.dense.json`; if so, update `FIXTURE_FILE` default and `package.json` script references.
- Modify: `src/lib/filterCafes.ts` — rename to `src/lib/filterLocations.ts`; function signature changes: `categories: Set<CafeCategory>` → `types: Set<string>`; empty-set means pass-through (return all).
- Modify: `src/lib/filterCafes.test.ts` — rename + update to cover the new empty-set semantics.
- Modify: `src/lib/search.ts`, `src/lib/search.test.ts` — type references updated.
- Modify: `src/locator/filters-state.ts` — `FiltersState.categories: Set<CafeCategory>` → `FiltersState.types: Set<string>`; `initialFilters()` returns `types: new Set<string>()` (empty = no filter).
- Modify: `src/locator/filters-state.test.ts` — cover empty-set default, toggle-on, toggle-off.
- Modify: `src/locator/map-effects.ts`, `src/locator/map-effects.test.ts`, `src/locator/animate.ts`, `src/locator/animate.test.ts`, `src/locator/scrim.ts`, `src/locator/scrim.test.ts` — rename references.
- Modify: `src/services/fixtures.ts` — same fixture-path update if file was renamed.

**Approach:**
- Do a single pass across the codebase: rename `Cafe` → `Location` (type), `cafe` → `location` (instance names), `category` → `type`. Use find-and-replace with review; watch for false positives in user-facing copy (that's Unit 5, leave copy alone here).
- `filterLocations` empty-set semantics: `input.types.size === 0 ? input.locations : input.locations.filter(l => input.types.has(l.type))`. Add an explicit test that empty set returns the full list.
- `initialFilters()` no longer needs access to the runtime type list — empty is the correct default.
- The `category: CafeCategory` → `type: string` change means the `filterLocations` function's generic constraint changes from `{ category: CafeCategory; ... }` to `{ type: string; ... }`.
- Sheet's `Type` column is read as-is (no enum coercion). Unknown types (not present in the Types tab) are still emitted — the filter UI will just not show a pill for them, and they'll render with a fallback pin color (handled in Unit 6).

**Patterns to follow:** Existing test patterns in `filter-cafes.test.ts` and `filters-state.test.ts` show the unit-test shape for pure functions + store.

**Test scenarios:**
- Happy path: `filterLocations({ types: new Set(['coffee-shop']), ... })` returns only coffee-shop locations.
- Happy path: `filterLocations({ types: new Set(), ... })` returns all locations (pass-through).
- Happy path: `filterLocations({ types: new Set(['coffee-shop', 'bakery']), ... })` returns both categories.
- Edge case: location with a `type` not present in the filter set is excluded.
- Edge case: location with a `type` that doesn't appear in the Types tab still renders (not excluded by filter unless explicitly toggled).
- Happy path: `initialFilters().types.size === 0`.
- Happy path: `reduceFilters` with `toggle-type` action adds/removes keys correctly.

**Verification:** `npm run test` green. `npm run typecheck` green. `npm run build:fast` produces a working static site (fixtures path).

---

- [ ] **Unit 4: URL route rename `/cafe/[slug]` → `/location/[slug]`**

**Goal:** Move the per-location page and update all internal link generators to the new path.

**Requirements:** R5, R9

**Dependencies:** Unit 3

**Files:**
- Move: `src/pages/cafe/[slug].astro` → `src/pages/location/[slug].astro` (rename directory + file).
- Modify: `src/pages/location/[slug].astro` — update internal variable names (`cafe` → `location`) and any hardcoded self-references.
- Modify: `src/components/Locator.astro` — any `href="/cafe/..."` becomes `/location/...`.
- Modify: `src/components/MiniMap.astro` — same.
- Modify: `src/pages/index.astro`, `src/pages/suggest.astro`, `src/pages/about.astro` — update any `/cafe/` links.
- Modify: `src/layouts/Base.astro` — update OG meta URLs if they compose paths.
- Modify: `astro.config.mjs` — if any redirects or sitemap path hints reference `/cafe/`, update them.
- Modify: `tests/` Playwright specs — update any navigation/assertions that target `/cafe/`.

**Approach:**
- Grep for `/cafe/` across `src/` and `tests/` and update each hit.
- Sitemap is regenerated from pages so the move is automatic; verify.
- No redirect file — pre-launch, clean break.

**Test scenarios:**
- Integration: Playwright navigates `/location/<a-known-slug>` and sees the location page render.
- Integration: Playwright clicks a card on `/` and the URL becomes `/location/<slug>`, not `/cafe/<slug>`.
- Integration: Direct request to `/cafe/<slug>` 404s (no redirect).

**Verification:** `npm run build` green. `npm run test:e2e` (Playwright) green. Manual spot-check: share-card preview at `/location/<slug>` shows OG tags with the new path.

---

- [ ] **Unit 5: Generic copy pass — retire "cafe" / "coffee shop" as site-level framing**

**Goal:** Rewrite all user-facing copy so the site reads as a map of impact-based locations, not impact cafes. The words "cafe" and "coffee shop" survive only as values of a specific location's type.

**Requirements:** R1

**Dependencies:** Unit 4 (URLs resolved before copy references them)

**Files:**
- Modify: `src/pages/index.astro` — hero, subhead, any section headers, empty-state copy.
- Modify: `src/pages/about.astro` — full rewrite of the mission/context paragraphs.
- Modify: `src/pages/suggest.astro` — form labels and helper text.
- Modify: `src/layouts/Base.astro` — default OG title/description, `<title>` template.
- Modify: `src/pages/location/[slug].astro` — per-page OG title template.
- Modify: `README.md` — project name, tagline, goals section.
- Modify: `astro.config.mjs` — `site:` URL if the Pages project is renamed (see Deferred to User).

**Approach:**
- Final product name must be decided before this unit lands (currently placeholder "Impact Locations"). Implementer should not ship this unit with placeholder text in production-visible positions.
- Copy guideline: "impact-based businesses" or "impact locations" for plural; "a location" for singular; use the specific type ("a coffee shop", "a bakery") only when referring to an individual location's type.
- Do a final grep for `cafe` and `coffee shop` case-insensitively across `src/pages/`, `src/layouts/`, and `README.md` to catch stragglers.

**Test scenarios:**
- Integration: Playwright loads `/`, asserts hero text does not contain "cafe" or "coffee shop" (case-insensitive).
- Integration: Playwright loads `/about`, same assertion.
- Integration: OG meta `<meta property="og:title">` on `/` does not contain the old framing.
- Manual: human review of copy tone and clarity.

**Verification:** Grep of `src/pages/`, `src/layouts/`, and `README.md` for `cafe|coffee shop` returns only (a) type-value references inside documentation of the Types tab, (b) none in user-facing strings.

---

- [ ] **Unit 6: Type-driven pin styling — replace `categories.ts` with runtime lookup**

**Goal:** Pins and legend affordances read color + icon from the Types data emitted at build, not from a hardcoded `CATEGORY_STYLES` map. Every location's pin renders using its `type` key to look up the right color and icon.

**Requirements:** R2, R3, R4

**Dependencies:** Units 1, 2, 3

**Files:**
- Delete: `src/lib/categories.ts`.
- Create: `src/lib/type-styles.ts` — exports `resolveTypeStyle(typeKey: string, types: LocationType[], icons: Record<string, {svgPath: string}>): {color: string, svgPath: string, label: string}` with a documented fallback (neutral grey, generic pin icon) for unknown type keys.
- Test: `src/lib/type-styles.test.ts`.
- Modify: `src/components/Locator.astro` — accepts `types: LocationType[]` as an Astro prop; uses `resolveTypeStyle` per location for pin color + icon.
- Modify: `src/components/MiniMap.astro` — same: accepts `type: LocationType` (the specific location's type) or looks it up from a passed-in types array.
- Modify: `src/pages/index.astro` — fetches types (via `fetchTypes`) and passes them into `<Locator>`.
- Modify: `src/pages/location/[slug].astro` — fetches types and passes the relevant one into `<MiniMap>`.

**Approach:**
- Define a fallback style once: `{ color: '#888888', svgPath: LOCATION_TYPE_ICONS.heart.svgPath, label: 'Other' }` (or similar). Used when a location has a `type` key not present in the Types tab (shouldn't happen if the admin uses data validation, but defensive).
- Build-time note: because `fetchTypes()` validates icon slugs up front, any type in the Types tab is guaranteed to have a valid icon by the time the Locator renders. The fallback is purely for data-drift safety on the `Location.type` → `LocationType.key` join.
- Keep `resolveTypeStyle` pure — no module-level state, no side effects.

**Patterns to follow:** The shape of `CATEGORY_STYLES` in the file being deleted shows the expected `{color, label, icon-path}` trio. New lookup returns the same trio but computed from data.

**Test scenarios:**
- Happy path: known type key returns matching color, SVG path, and label.
- Edge case: unknown type key returns the documented fallback style.
- Edge case: empty types array + any key returns the fallback.
- Happy path: fallback style's SVG path is non-empty and the color is a valid hex.

**Verification:** Unit tests green. Visually, the map at `/` renders pins in the colors declared in the Types tab; `MiniMap` on the location page renders the correct single pin.

---

- [ ] **Unit 7: Tag-input filter UI**

**Goal:** Replace the current always-visible category chips with a tag-input pattern: a `+ Filter by type` control, a picker (bottom sheet on mobile, inline dropdown on desktop), and a row of removable pills for selected types.

**Requirements:** R6

**Dependencies:** Units 2, 3, 6

**Files:**
- Create: `src/locator/type-filter.ts` — pure helpers for picker state (open/closed), pill sort order, "clear all" conditional visibility.
- Create: `src/locator/type-filter.test.ts`.
- Create: `src/components/TypeFilter.astro` — the UI component (picker trigger + pill row + picker overlay).
- Modify: `src/components/Locator.astro` — drops the old chip row markup; mounts `<TypeFilter>` above the list panel; wires its change events into the existing filter store (`dispatch({ type: 'toggle-type', ... })`).
- Modify: `src/locator/filters-state.ts` — rename action `toggle-category` → `toggle-type`; add `clear-types` action.
- Modify: `src/locator/filters-state.test.ts` — cover `clear-types` and renamed action.
- Modify: `src/styles/global.css` — pill and picker styles using existing color tokens.

**Approach:**
- Mobile picker: fixed-position bottom sheet triggered by `+ Filter by type`. Full-width on narrow viewports; taps outside close it.
- Desktop picker: absolutely-positioned dropdown anchored to the trigger button.
- Picker content: one row per type, showing the `color` as a left-dot, `icon` as SVG, `label` as text, `count` as a right-aligned number ("12 locations"). Tap/click toggles the type in the store.
- Pills: rendered next to the trigger button. Each pill has `color` as a left dot, `label` as text, and a `×` button to remove that specific type.
- "Clear all" link: visible only when ≥2 pills are present.
- Keyboard: trigger is a `<button>`; picker is a focus-trap while open; Esc closes; Enter/Space toggles rows; arrow keys move between rows; Tab from the last pill reaches the trigger.
- Zero-results state (selected types but no matching locations): the list panel shows a message + "Clear filters" link. Map pins dim to low opacity. This lives in `Locator.astro`'s existing list rendering, not inside `TypeFilter`.

**Patterns to follow:** Existing chip styling tokens in `src/styles/global.css` give the visual vocabulary. Existing store-dispatch wiring in `Locator.astro` for radius / anchor controls shows the dispatch plumbing shape.

**Test scenarios:**
- Happy path: `type-filter.ts` sort helper returns types by count desc, then label asc.
- Edge case: two types with the same count sort alphabetically by label.
- Happy path: reducer `toggle-type` adds a new key to the set; calling again removes it.
- Happy path: `clear-types` action empties the set.
- Integration (Playwright): tap `+ Filter by type` → picker opens → tap "Coffee shop" → pill appears above trigger, list narrows to coffee shops.
- Integration: tap pill's `×` → pill removed, list restored.
- Integration: with ≥2 pills, "Clear all" appears; tapping it empties all pills.
- Integration: select a type with zero matches in the current view → list shows "No locations match" + Clear link; map pins dim.
- Accessibility: Esc closes the open picker; Tab reaches every pill's `×` and the trigger.

**Verification:** Unit tests green. Playwright integration green. Manual mobile check at 375px width: picker bottom sheet is usable one-handed; pill row wraps rather than horizontally scrolls.

---

- [ ] **Unit 8: URL parameter `?types=` for pre-assignable filter state**

**Goal:** Filter state round-trips through the URL. `?types=coffee-shop,bakery` on load pre-populates the filter. Changing filters updates the URL (no history spam). Composes cleanly with existing `?focus=`.

**Requirements:** R7, R8

**Dependencies:** Units 3, 7

**Files:**
- Modify: `src/locator/url-sync.ts` — add `parseTypes(search: string): string[]`, `writeTypesToUrl(keys: string[]): void`, and `withTypes(href: string, keys: string[]): string`.
- Modify: `src/locator/url-sync.test.ts` (create if absent) — test pure parse/write helpers.
- Modify: `src/components/Locator.astro` — on mount, read `?types=`, filter against the known type keys (drop unknown ones), seed the store; subscribe to store changes to call `writeTypesToUrl` whenever the `types` set changes.

**Approach:**
- Serialization: kebab keys joined by commas. Empty set → remove the param entirely (don't write `?types=`).
- Parse: split on comma, trim, drop empties, lowercase; intersect with the known type keys (from the Types tab emission) so a URL like `?types=coffee-shop,zebra,bakery` drops `zebra` silently.
- URL update uses `history.replaceState` to match the existing `writeFocusToUrl` pattern (filter state is not a navigation event).
- Mount-time sequence: load types → seed filter store from URL → subscribe store-to-URL. This order prevents the initial `history.replaceState` from happening before the URL's value is read.
- `?focus=` handling is untouched. Both params coexist; the Locator subscribes to URL writes for each independently.

**Patterns to follow:** `parseFocus` / `withFocus` / `readFocusFromUrl` / `writeFocusToUrl` in `src/locator/url-sync.ts` are the exact template to mirror.

**Test scenarios:**
- Happy path: `parseTypes('?types=coffee-shop,bakery')` returns `['coffee-shop', 'bakery']`.
- Happy path: `parseTypes('')` returns `[]`.
- Edge case: `parseTypes('?types=')` returns `[]` (no empty-string keys).
- Edge case: `parseTypes('?types= coffee-shop ,bakery ')` trims whitespace.
- Edge case: `parseTypes('?types=coffee-shop,coffee-shop')` dedupes (or accepts dupes; pick one and test).
- Edge case: `parseTypes('?types=COFFEE-SHOP')` lowercases on parse.
- Happy path: `withTypes(href, ['coffee-shop'])` produces `?types=coffee-shop`.
- Happy path: `withTypes(href, [])` produces a URL with no `types` param.
- Integration (Playwright): load `/?types=coffee-shop`; page renders with a `Coffee shop` pill selected and the list narrowed.
- Integration: load `/?types=coffee-shop&focus=<slug>`; filter is applied AND the focused card is expanded.
- Integration: change filter in the UI; URL updates without adding a back-history entry.
- Integration: load `/?types=zebra`; unknown key silently dropped, filter state ends up empty (pass-through), URL stays `/?types=zebra` until the user makes a change (acceptable — URL is input, not state mirror).

**Verification:** Unit tests green. Playwright integration green. Manual: open the page with `?types=coffee-shop` in a fresh browser, confirm the filter pill is present and the list is narrowed. Share the URL to another browser, confirm same state.

- [ ] **Unit 9: Documentation updates — SETUP, MAINTENANCE, README**

**Goal:** Bring project docs fully in sync with the new taxonomy and URL structure so the setup + day-to-day runbook is self-contained and correct after the refactor. This is first-class work, not a side note — the docs are the recovery artifact for anyone rebuilding the sheet + Apps Script wiring from scratch.

**Requirements:** R1, R2, R4 (docs are the admin's entry point to the new taxonomy)

**Dependencies:** Units 1–8 (docs describe the landed state)

**Files:**
- Modify: `README.md` — project name, tagline, goals bullets, stack table row for admin-managed types, `Category` → `Type` mentions, `/cafe/` → `/location/` path, any "cafe" framing.
- Modify: `docs/SETUP.md` — sheet creation section (rename sheet title, add **Types tab** creation step with columns `key`/`label`/`color`/`icon`, remove `Category` dropdown column from Locations sheet, replace with `Type` column backed by data validation reading from `Types!A:A`); Google Form section (replace Category multiple-choice with a free-text Type field OR a multiple-choice synced to current Types); end-to-end smoke-test step at the bottom.
- Modify: `docs/MAINTENANCE.md` — all "adding a cafe" → "adding a location" language; field-list table (Category → Type); closed-location behavior; featuring; troubleshooting table entries; any cafe-shaped mental model (the Apps Script geocoding section mentions "cafe" in a user-facing message — update).
- Modify: `docs/expectations.md` — brief scan for cafe/category references (not loaded into plan yet but likely present).

**Approach:**
- Grep `docs/` for `cafe|coffee|Category` case-insensitive; fix each hit.
- SETUP.md needs a new **"Types tab"** subsection under "1. The Google Sheet" that walks the reader through: (a) create a second tab named `Types`, (b) add header row `key | label | color | icon`, (c) seed four rows for the default types (`coffee-shop`, `cafe`, `bakery`, `other`) with human labels, hex colors, and icon slugs from `src/lib/location-type-icons.ts`, (d) add data validation on the Locations sheet's `Type` column referencing `Types!A2:A`.
- MAINTENANCE.md gets a new section **"Adding a new location type"** describing the two paths: "type needs an icon we already have" (pure sheet edit) vs. "type needs a new icon" (code PR to `src/lib/location-type-icons.ts` first).
- README stack table: add a row or footnote noting that location types are sheet-driven.
- Keep all existing Apps Script / MapTiler / Cloudflare Pages / submission-flow instructions intact — they're orthogonal to this refactor.

**Patterns to follow:** Existing SETUP.md subsection structure (numbered steps, fenced column lists, "gotchas" callouts). Existing MAINTENANCE.md table-of-fields pattern.

**Test scenarios:**
- Manual: grep `docs/*.md README.md` for `Category|coffeeshop|\bcafe\b|\bcafes\b` — only hits should be inside explicit examples of type values (e.g., an example Types-tab row showing `cafe` as a `key`), never as the site's framing.
- Manual: a fresh reader following SETUP.md end-to-end with an empty Google account can stand up a working site. (Informal, not automated.)
- Manual: the **Types tab** subsection in SETUP.md references the same icon slugs that exist in `src/lib/location-type-icons.ts` (verify by cross-reference after Unit 1 lands).

**Verification:** `grep -nriE 'category|coffeeshop|\bcafe\b|coffee shop' docs/ README.md` returns only documented type-value examples, not framing language. Run-through of SETUP.md from a clean slate succeeds (manual smoke test).

---

## System-Wide Impact

- **Interaction graph:** The `filterCafes` → `filterLocations` rename ripples into every consumer: `Locator.astro`, `filters-state.ts`, tests. `categories.ts` deletion ripples into `Locator.astro` and `MiniMap.astro`. The `/cafe/` → `/location/` rename ripples into every page component and any Playwright spec that navigates.
- **Error propagation:** Sheet-side errors (missing Types tab, unknown icon slug, bad hex color) must fail the build loudly — not fall back silently. Client-side, unknown type keys on a location render with a fallback pin color, not a crash.
- **State lifecycle risks:** The `initialFilters()` → empty-set change means any cached filter state (none today, but if added later) needs to encode "no filter" as empty, not as "all keys." URL param parsing must run before the store subscribes to URL writes to avoid clobbering the initial URL state with the empty default.
- **API surface parity:** No external consumers of the Astro-built site APIs exist. The Google Sheet CSV endpoint is an inbound contract; the new `Types` tab must exist before the build can succeed.
- **Integration coverage:** Playwright specs (Unit 4 + Unit 7 + Unit 8) prove the URL rename, the filter UX, and the URL round-trip. Unit tests alone won't catch the mount-order bug in Unit 8.
- **Unchanged invariants:** The existing `?focus=<slug>` URL parameter behavior is unchanged. The featured-location badge, `lastModified` behavior, and distance sort are unchanged. The `Hidden` status rendering a "this location has closed" page is preserved (at the new path).

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Sheet header migration lands before code update (or vice versa), breaking the build for anyone mid-pull. | Unit 3 updates `REQUIRED_HEADERS` and the sheet header renames in the same coordinated change. Pre-launch status means no live users see intermediate state. |
| Unknown icon slug in Types tab silently ships as a wrong-looking pin. | Build-time validator in Unit 2 fails loudly, with row number + slug in the error. |
| Picker UX fails on narrow viewports or long type lists (Design-lens reviewer concern). | Unit 7 specifies 44px touch targets, pill wrapping (not horizontal scroll), bottom sheet on mobile, keyboard nav. Manual 375px check in verification. |
| URL param mount-order bug: store seeds from URL but also subscribes to URL writes on mount, clobbering the initial state with an empty write. | Unit 8 approach explicitly orders: load types → seed from URL → subscribe; test covers this ordering. |
| Product name still a placeholder when Unit 5 lands. | Listed as a user-blocking question above Unit 5. Implementer should not merge Unit 5 with "Impact Locations" in OG meta if a final name isn't agreed. |
| `categories.ts` deletion breaks `MiniMap.astro` if overlooked. | Explicitly listed in Unit 6's Files section (reviewer-flagged earlier). |

## Documentation / Operational Notes

All documentation work lives in Unit 9. Summary of impact:

- `README.md` — project framing, stack table, link paths.
- `docs/SETUP.md` — new Types-tab creation walkthrough, sheet column changes, form-question rewrite.
- `docs/MAINTENANCE.md` — "adding a location" (not cafe) runbook, new "adding a location type" section.
- Apps Script: planning assumes the existing `onEdit` trigger fires on all tabs. If it's bound to the Locations tab only, the admin will need to manually re-save or trigger a rebuild after editing the Types tab. Confirm during end-to-end verification (Unit 9 smoke test) and document the answer in MAINTENANCE.md.

## Sources & References

- **Origin document:** [docs/brainstorms/location-types-filter-requirements.md](../brainstorms/location-types-filter-requirements.md)
- Related code: `src/services/sheets.ts`, `src/lib/categories.ts`, `src/lib/filterCafes.ts`, `src/locator/filters-state.ts`, `src/locator/url-sync.ts`
- Prior plans: `docs/plans/impact-cafes-plan.md`, `docs/plans/scale-ui-plan.md`

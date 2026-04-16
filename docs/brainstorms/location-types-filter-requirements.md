# Location-Type Filter and Generic Copy Pivot — Requirements

**Status:** Draft
**Date:** 2026-04-15
**Author:** brainstorm w/ Dylan

> **Note on scope change:** This brainstorm originally bundled A/B testing plumbing alongside the rename + filter work. On review, those are independent initiatives with different drivers and no shared code path. A/B testing was deferred to a separate brainstorm (to be initiated when there's a concrete first experiment to run and the cookie/consent posture has been decided).

## Context

The client wants to broaden the site's scope beyond coffee shops to any **impact-based business** — including, next, shops selling products. Two implications:

1. The current category model (`coffeeshop | cafe | other` — a hardcoded 3-value enum in `src/services/types.ts`) won't scale. The client wants a filter that can grow as new location types are added.
2. Site copy, URLs, and the README lean heavily on "cafe" / "coffee shop" language. That framing will feel wrong once retail shops appear.

The site is **not yet live to end users** — this is experimentation mode. That removes two constraints the earlier draft carried: no external-link continuity to preserve (301 redirects unnecessary), and no "ship before the first non-cafe location" deadline to enforce (the sequencing concern is internal only).

## Goals

- **Terminology pivot:** site copy, URLs, internal types, and README reflect the broader "impact-based locations" framing. No user-facing string refers to "cafe" or "coffee shop" as the category of the site itself; those words only appear as values of a specific location's type.
- **Configurable, extensible filter:** location types are defined in a dedicated `Types` tab of the Google Sheet. Each type has a stable kebab-case key, a human label, a theme color, and an icon slug drawn from a small curated catalog bundled with the site. Adding a new type is a sheet edit — no code change — provided an existing icon slug suffices.
- **URL rename:** `/cafe/[slug]` moves to `/location/[slug]`. No redirects — the site isn't live, so there are no external links to preserve.
- Preserve the "near-zero maintenance, one `git push` deploys the whole thing" property.
- Provide a clean migration path: the two-table shape (Types + Locations) is the same shape a real database would take later.

## Non-goals

- Brand-level pages (still a v-next item, out of scope).
- An admin UI for managing the Types tab — the sheet IS the admin UI. Admin edits the sheet directly.
- Free-form SVG paste into the sheet. Admin picks an icon slug from a documented list, not raw SVG.
- Arbitrary per-location icon overrides. Icon is determined by the type, not the location.
- A dictated canonical type vocabulary. The set of types is the client's call; the repo only constrains the **icon catalog**.

## Explicitly rejected approaches

- **Keep the hardcoded 3-category enum and tack on flags.** Hits the ceiling the moment a second retail-shop type appears.
- **Per-location tag system (many-to-many).** Over-expressive for the current need; filter UX and admin tidying aren't worth it at this scale. Can evolve to tags later without breaking the URL or filter contract.
- **Fully free-form Type column with no vocabulary.** Earlier iteration of this brainstorm. Rejected because distinct-by-string produces chip-sprawl on admin typos ("Coffeeshop" vs "Coffee shop" become two chips), and because hash-to-icon assignment made pin legibility arbitrary. Icons and colors are visual contracts; they deserve a curated surface.
- **Sheet-only with raw SVG paste.** Fully admin-managed but invites broken pins when a cell has malformed SVG, and long SVG path strings are miserable to edit in a spreadsheet cell.
- **Static repo config as sole source of truth for types.** Viable but forces a code PR for every new type — which the client explicitly wants to avoid. The sheet is the right admin surface for *adding types*; the repo is the right surface for *curating icons*.

## Decisions

### Terminology pivot — full rename

- Product name in user copy: **"Impact Locations"** (placeholder). A final name is a prerequisite for shipping, not a post-ship copy pass — the name lands in OG meta, hero, nav, and the title tag. Treat naming as a blocker before implementation starts.
- Internal TypeScript rename: `CafeCategory` → `LocationType` (a `string` branded type or plain `string`, not a closed union — values come from the sheet). `Cafe` interface → `Location`.
- URL path `/cafe/[slug]` → `/location/[slug]`. No redirect file; the old path simply ceases to exist. The `Hidden` status still renders a "this location has closed" page at the new path — that behavior is preserved, just at `/location/[slug]`.
- Sitemap regenerated under the new path. `astro.config.mjs` `site:` URL may need to change if the Cloudflare Pages project is also renamed — flagged for planning.
- In-scope files (blast-radius audit done; reviewer-flagged additions included): `src/services/types.ts`, `src/services/sheets.ts`, `src/services/fixtures.ts`, `src/lib/filterCafes.ts`, `src/lib/filterCafes.test.ts`, `src/lib/search.ts`, `src/lib/search.test.ts`, `src/lib/categories.ts` (deleted — superseded by the Types tab; see below), `src/locator/*` (including tests), `src/components/Locator.astro`, `src/components/MiniMap.astro`, `src/pages/cafe/[slug].astro` (moved), `src/pages/index.astro`, `src/pages/about.astro`, `src/pages/suggest.astro`, `src/layouts/Base.astro`, `README.md`, `public/fixtures/cafes.json` and `public/fixtures/cafes.dense.json` (both updated to include the new `Type` column in kebab-case).

### Filter taxonomy — Types tab + curated icon catalog

**Google Sheet structure:**

- New `Types` tab with columns: `key` (kebab-case string, e.g. `coffee-shop`, `cafe`, `bakery`, `retail-shop`), `label` (human-readable, e.g. "Coffee shop"), `color` (hex, e.g. `#5d4037`), `icon` (slug from the repo catalog). **Icon slugs are bare names only** — e.g. `coffee`, `restaurant`, `shop`, `heart`. No file extensions, no paths, no prefixes. The admin types `coffee` in the cell, not `coffee.svg` or `icons/coffee`.
- `Types!A:A` (the key column) is the source for a data-validation dropdown on the `Locations` sheet's new `Type` column. Admin picks one type per location from the dropdown.
- `Type` column on the Locations sheet **replaces** the current `Category` column. During migration: add `Type`, backfill it from `Category` (`coffeeshop` → `coffee-shop`, `cafe` → `cafe`, `other` → whatever the admin decides per row), then drop `Category`. `REQUIRED_HEADERS` in `src/services/sheets.ts` updates to list `Type` instead of `Category` in the same PR that lands the code change; sheet header renames and code land together to avoid the "build fails mid-deploy" hazard the reviewer flagged.

**Repo-side icon catalog:**

- `src/lib/location-type-icons.ts` exports a `Record<string, { svgPath: string }>` keyed by slug, with ~10-15 Material-style icons curated for this site's aesthetic (coffee, restaurant, shop, bag, heart, book, paint, scissors, leaf, sparkle, etc.).
- Build-time validation: the build reads the Types tab, joins each row's `icon` slug against the catalog, and **fails the build** if any slug is unknown. Explicit failure is better than silent fallback to a generic pin for what is fundamentally a typo.
- Adding a new icon = one PR adding one entry to `location-type-icons.ts`. Adding a new type with an existing icon = zero code changes.

**Filter UX — tag-input pattern, not a fixed chip row:**

- Default state: no filter applied — all locations visible. The filter area shows a single pill-style control labeled **"+ Filter by type"** above the list panel.
- Tapping it opens a lightweight picker (bottom sheet on mobile, inline dropdown on desktop) listing every type with its color swatch + icon + label + count. User taps to select one or more.
- Selected types appear as **removable pills** next to the "+ Filter" control: `[● Coffee shop ×] [● Bakery ×] [+ Filter]`. Each pill carries the type's theme color as a left dot and has a small `×` to remove just that one. A secondary "Clear all" link appears when ≥2 pills are present.
- Rationale over an always-visible chip row: the tag-input pattern scales flatly across screen widths regardless of how many types exist. Zero selected = zero visual space. Many selected = pills wrap naturally. This is the pattern the client specifically asked to explore, and it holds up better as the type list grows.
- Zero-results state (filter applied but no locations match): list panel shows "No locations match the selected filters. [Clear filters]." Map still shows unfiltered pins but dimmed at low opacity so the cost of the filter is visible.
- **No "all selected = show all" semantics.** Empty pill set means "no filter"; any pills present mean "show only these types." Simpler mental model.
- `initialFilters()` in `src/locator/filters-state.ts` is rewritten to seed `categories` as an **empty** `Set<string>` (meaning "no filter"). Filtering logic treats empty set as pass-through. Corresponding test update in `filters-state.test.ts`.
- Accessibility: picker is keyboard-navigable (arrow keys, Enter to toggle, Esc to close). Each pill is focusable with its `×` reachable via Tab. Minimum 44px touch targets.

**URL parameters — pre-assignable filter state:**

- Add a `?types=` query parameter that pre-populates the filter on page load.
- Shape: comma-separated kebab-case keys. `?types=coffee-shop,bakery` renders the page with those two pills already selected. No param = no filter. Unknown keys silently dropped on parse.
- The existing `?focus=<slug>` behavior in `src/locator/url-sync.ts` is preserved and orthogonal. `?types=coffee-shop&focus=blue-sparrow` is valid.
- On filter change, update the URL via `history.replaceState` (same pattern as `focus` today) so back-button behavior stays clean and shareable links reflect current state.
- Extend `url-sync.ts` with `parseTypes` / `writeTypesToUrl` helpers mirroring the existing `parseFocus` / `writeFocusToUrl`. Unit-test parse behavior (empty, single, multiple, unknown key filtering, whitespace tolerance).

**Pin icons on the map:**

- `CATEGORY_STYLES` in `src/lib/categories.ts` is deleted. `Locator.astro` and `MiniMap.astro` both read the emitted Types data (injected at build) and draw pins by looking up `color` and `icon → svgPath` per location's `type` key.
- Every location's pin uses the color and icon of its type. No fallback needed at render time because build-time validation guarantees every type has a valid icon slug.

## Open questions for planning

- Final product name (blocker for implementation per decision above).
- Whether the Cloudflare Pages project itself is renamed (affects `astro.config.mjs` `site:` URL and any hardcoded references).
- Initial icon catalog: which 10-15 icons to seed. Design input useful.
- Exact color palette review — existing three colors (`#5d4037`, `#c97551`, `#4a7c59`) transfer to `coffee-shop` / `cafe` / `other`; new types inherit admin-picked colors which may need a style-guide pass.
- Apps Script `onEdit` trigger: does it fire on edits to the `Types` tab as well, or only `Locations`? Answer determines whether adding a type auto-deploys or requires a manual rebuild trigger.

## Success criteria

- Someone who has never seen the site lands on `/` and cannot tell that "cafes" was ever the framing.
- Admin adds a new row to the `Types` tab (key, label, color, icon-slug from the documented list), adds a new location referencing that type via the dropdown, triggers a rebuild, and the new type appears as a filter chip with a correctly-colored pin on the map — no code change required.
- Admin typos an unknown icon slug; the build fails with a clear error identifying the row and the bad slug (fail-loud).
- Deselecting all filter chips shows a clear empty-state message, not an empty list.
- Every file listed in the blast-radius audit compiles and its tests pass after the rename.

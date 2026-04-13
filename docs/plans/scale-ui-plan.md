# Scaling the locator UI

Context: today the site has ~dozens of cafes. The `cafes.dense.json` fixture
(50 pins across Denver metro, loadable via `npm run dev:bigdata`) was used to
measure what breaks. Findings below are from headless-Chromium screenshots
and live DOM measurements at five viewport sizes.

## Measured breakage (this is what we're fixing)

Viewports tested: 1440×900, 1024×768, 820×1180, 390×844, 360×780.

| Viewport | Map height | Sidebar height | Doc scroll height | Cards visible (filter halo) |
|---|---|---|---|---|
| 1440×900 | **4938px** | 4940px | 5266px | 41 / 50 |
| 1024×768 | **4938px** | 4940px | 5266px | 41 / 50 |
| 820×1180 (tablet, stacked) | 706px | 2470px | 3540px | 34 / 50 |
| 390×844 (mobile) | 589px | **3478px list** | 4455px | 27 / 50 |
| 360×780 (mobile) | 544px | 3102px list | 4034px | 24 / 50 |

### Desktop (≥900px): the single-viewport contract is broken

The page is supposed to fit exactly one viewport (header + main-locator
+ footer, with map and sidebar sharing the middle). At 50 items this
collapses: both the map and sidebar render ~4940px tall, producing a
~5× viewport scroll. The visual effect is the one the user flagged —
the map becomes a tall vertical strip with pins clustered in its middle.

**Root cause.** `src/styles/global.css:54` declares `main { flex: 1 0 auto }`.
`flex-shrink: 0` forbids main from shrinking below its intrinsic content
height. With a 50-card grid, main grows to fit, the grid row stretches,
and `.locator__map.map-wrap { height: 100% }` follows suit. The
`min-height: 0` chain on `.locator` / `.locator__layout` / `.locator__sidebar`
is correctly written — but shrink:0 one level up overrides it.

### Mobile (<900px): unbounded list scroll

Map is a reasonable ~580px. But the full list of 50 cards renders below
in a ~3400px column, inside page scroll. You scroll past a tall map to
reach a long list with no pagination, no "load more", no search, no jump-
back-to-map control. This is survivable but not good.

### Filter halo is doing a lot of work

The 30% bounds halo means 24–41 of 50 cards are "in view" at any given
default extent. Any scale fix needs to either tighten that or surface
a clear `Showing X of Y` affordance so users understand the list is
extent-filtered, not paginated.

## Proposed fixes, ordered

### P0 — Repair the desktop single-viewport contract (small, high value)

Change `main { flex: 1 0 auto }` → `main { flex: 1 1 auto }` in
`global.css:54`, and verify the `min-height: 0` chain all the way down
(main → locator → locator__layout → locator__sidebar). Re-measure at
1440 and 1024: expect map/sidebar heights to equal viewport minus
header/footer/controls, not 5000px.

Follow-up: check `.locator__controls` doesn't push past 100% either.

Tablet (820): stacked layout there is intended, but we should confirm
the content-heavy pages (about, cafe detail) still grow naturally since
their bodies use `min-height` not `height`. No regression expected;
verify anyway.

### P1 — Mobile: bound the list (medium)

Two reasonable shapes. Pick one after the P0 fix lands and we see how
the desktop flow feels.

- **A. Cap the visible list** to 20 cards with a `Show all N` button.
  Cheap; keeps the current stacked layout. Hover-thrash goes away
  because the card list is short by default.
- **B. Bottom-sheet.** Collapsed: ~80px peek showing "27 cafes in view ▲".
  Expanded: half-screen list, map still tappable above. Feels more like
  Google Maps. One iteration of CSS grid + a drag handle; don't build a
  generic sheet abstraction.

Recommendation: start with A. It's hours, not days. Revisit B only if
the stacked flow still feels bad post-fix.

### P2 — Visible-count header (tiny)

Above the list (both mobile and desktop), render `Showing X of Y`.
Live-region polite so it announces on pan. Clarifies why the list
changes and frames the halo behavior. File: `Locator.astro`, update
from `render()`.

### P3 — Debounce `moveend → render()` (tiny)

Wrap with `requestAnimationFrame` or a 50ms trailing debounce. At 50
it's fine; at 200 it will stutter. Low-risk insurance.

### P4 — Pin clustering at low zoom (medium; defer until needed)

At default zoom, downtown Denver is visually crowded. Options:

- Convert cafes to a clustered GeoJSON source. Tradeoff: loses our
  custom HTML pins (category dots, featured ring) — would need SDF
  icons or a two-layer approach.
- Keep DOM markers, manually group via Supercluster at low zoom,
  swap in a "3 here" badge. More code, preserves our pin design.

Defer until P0–P2 are shipped and we can judge whether pin overlap
is the next real complaint.

### P5 — Reconsider `HALO_FRACTION` (tiny, do with P2)

Current 0.3 means ~30% of off-screen-but-nearby cafes appear in the
list. With dense data this inflates the list to 24–41 items. Drop to
0.1–0.15 once the count header exists so users can see the effect and
we have honest feedback.

## Explicitly out of scope

- Text search, population filters, clustering services, backends.
- Virtualization (not warranted at 50–200; revisit at 500+).
- Replacing MapLibre or the Sheets data source.

## Testing

- Run `npm run dev:bigdata` after each change.
- Desktop: 1440 and 1024. Verify `map height ≈ viewport - chrome`, no
  page scroll inside the locator.
- Mobile: 390 and 360. Verify list either caps at N or collapses into
  sheet, with map and filters reachable without long scroll.
- Re-run the screenshot harness at `/tmp/scale-shots.mjs` as a
  regression check before shipping any P-step.
- Accessibility: count header in a polite live region; sheet (if we
  build one) has a button control, not just drag.

## Rollout

Land **P0 alone, first**. It may be enough that the desktop flow feels
fine and P1/P2 become "nice to have". Decide P1 vs P2 vs P4 based on
evidence from the repaired layout, not speculation.

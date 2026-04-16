# User expectations

Durable contract for how the locator must behave. Every item here has been
stated or shown by the user during design. Tests reference these by ID.

Each expectation has a **How to test** note — the intent is testable as
behavior, not implementation.

---

## E1 — Map resizes only on viewport change (non-negotiable)

The map's rendered dimensions must NOT change in response to any user action
except the browser window being resized.

Specifically, the map size must stay constant when:
- toggling type filters (adding/removing pills via the `+ Filter by type` picker)
- changing the radius select
- clicking a card (expand/collapse)
- clicking a pin
- opening or dismissing the popup

**How to test:** apply each filter/interaction, measure map dimensions before
and after, assert equal. Then resize viewport and assert width changes.

## E2 — Card list area shows a full expanded card plus a peek of the next (non-negotiable)

At any viewport width, when a card is expanded, the user must be able to see
the entire expanded card AND a visible sliver of the card after it so the
list's continuation is obvious. "A peek" = at least 32px of the next card's
top edge visible in the scrollport.

**How to test:** expand a mid-list card. Measure `expanded.bottom`. Assert
the next visible card's `top` ≤ scrollport bottom − 32.

## E3 — Map does not flash on load (no zoom-out vertigo)

The map must not paint its default center/zoom and then animate to the
framed view. Users land on the framed view directly.

**How to test:** server-rendered HTML must already include the loading class
that hides the map. Post-framing the map becomes visible.

## E4 — Distance reference

- If browser location permission is granted → distances measured from user's
  location.
- Otherwise → distances measured from the current map center (updated when
  the map moves).

**How to test:** (unit) `filterLocations` reference argument is used. (visual)
panning the map updates the "from map center" caption.

## E5 — List is sorted by distance from reference

Featured location (single) comes first. Everything else ascending by distance.

**How to test:** (unit) covered by `filterLocations.test.ts`.

## E6 — Featured treatment caps at 1

At most one card gets the gold accent — the most recently-updated featured
approved-or-soon location.

**How to test:** (unit) covered by `selectFeaturedSlugs` tests.

## E7 — One card expanded at a time

Clicking a card expands it and collapses any previously expanded one. Click
same card again to collapse. Escape collapses the expanded card.

**How to test:** click sequences, assert `.is-expanded` count stays ≤ 1.

## E8 — Pin click surfaces the matching card

Clicking a pin expands its card (scrolled to the top of the list area) and
pans the map to that location. If the location's type is filtered out → no card;
popup only. If the location is outside current radius → radius lifts to "Any" so
the card becomes reachable.

**How to test:** click pins in various filter states, assert expected state.

## E9 — Filter bar stays accessible while scrolling the list

Header and filter controls are both sticky at the top of the viewport on
mobile/tablet. User must be able to change filters without scrolling back up.

**How to test:** scroll the page, assert the filter trigger and selected
pills still within the viewport.

## E10 — Popup does not block mouse wheel zoom

When the cursor hovers over a map popup, the mouse wheel continues to zoom
the map. The popup's interactive elements (link, dismiss) still accept
clicks.

**How to test:** hover a popup, dispatch a wheel event, assert map zoom
changed.

## E11 — Popup dismiss control does not obscure content

The popup has a close button that never overlaps the name, address, or other
content.

**How to test:** CSS inspection — close button is positioned outside the
content rect.

---

## Test strategy

- **Pure logic** (filter, sort, featured selection): Vitest (`npm run test:unit`).
  Fast (~150ms), no browser.
- **Browser-visible behavior** (layout, sticky, DOM-side interactions):
  Playwright (`npm run test:visual`). Slow, only run when touching the
  relevant surface.
- Tests that assert pixel-level positions during animations are deleted on
  sight. The invariant matters; the exact pixel doesn't.

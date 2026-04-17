import type { Radius } from '../lib/filterLocations';

/** The two filter-lift actions a search-result click may need to perform
 *  to reveal the target location. Search is filter-blind by design (the
 *  dropdown shows matches against every location), so picking a result is
 *  an explicit "show me THIS one" intent — we lift whatever filter is
 *  hiding the target.
 *
 *  Consumed by the `selectHit` handler in `Locator.astro`; extracted here
 *  so the decision is testable without a DOM. */
export interface FilterLiftPlan {
  /** True when the current radius filter is restricting visibility and
   *  should be reset to 'any'. */
  liftRadius: boolean;
  /** True when the current type filter is non-empty AND excludes the
   *  target's type. The lift clears the type set entirely rather than
   *  adding the target's type — picking a result by name signals a
   *  break from browsing-by-type, not a widening of it. */
  clearTypes: boolean;
}

/** Pure: given the target location's type and the current filter state,
 *  decide which filters must be lifted for the target to become visible.
 *
 *  This function does NOT check whether the target is actually hidden —
 *  the caller is responsible for only invoking it when a lift is needed
 *  (typically: the target's card is currently `display: none`). Calling
 *  it against an already-visible target is harmless but wasteful: it
 *  will return `liftRadius: true` for any non-'any' radius and the
 *  caller's dispatch ends up a no-op at the UI layer. */
export function planFilterLiftForSearchHit(
  targetType: string,
  filters: { radius: Radius; types: Set<string> },
): FilterLiftPlan {
  return {
    liftRadius: filters.radius !== 'any',
    clearTypes: filters.types.size > 0 && !filters.types.has(targetType),
  };
}

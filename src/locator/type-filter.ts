/** Pure helpers for the tag-input type filter UI.
 *
 *  Kept as a separate module (no DOM, no framework) so the picker's
 *  ordering and "clear all" threshold are unit-testable without standing
 *  up the whole Astro component. The UI layer (TypeFilter.astro) composes
 *  these with its own DOM wiring.
 */

import type { LocationType } from '../services/types';

/** Sort a list of `LocationType` by per-type result count (descending), then
 *  alphabetically by `label` (case-insensitive) for stable ties. Types not
 *  present in `counts` sort as if their count were zero.
 *
 *  Why count-desc first: the picker shows the most-useful rows (those that
 *  would actually narrow the list) at the top. Alphabetical tie-break gives
 *  users a predictable place to look when two types have equal counts.
 */
export function sortTypesByCount(
  types: LocationType[],
  counts: Record<string, number>,
): LocationType[] {
  return [...types].sort((a, b) => {
    const ca = counts[a.key] ?? 0;
    const cb = counts[b.key] ?? 0;
    if (cb !== ca) return cb - ca;
    return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
  });
}

/** The "Clear all" link only appears when 2+ pills are selected. A single
 *  pill can already be removed with its own ×; an extra "clear all" link
 *  for one pill is visual noise. */
export function shouldShowClearAll(selectedCount: number): boolean {
  return selectedCount >= 2;
}

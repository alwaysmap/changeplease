import type { Location } from '../services/types';
import { haversineMeters } from './distance';

export type Radius = 1 | 3 | 5 | 'any';
export type LatLng = { lat: number; lng: number };

export interface FilterInput<
  L extends { type: string; types?: string[]; lat: number; lng: number; featured?: boolean },
> {
  locations: L[];
  types: Set<string>;
  radius: Radius;
  reference: LatLng;
}

export interface FilteredLocation<L> {
  location: L;
  meters: number;
}

export const METERS_PER_MILE = 1609.344;

/** Convert a Radius value to meters. 'any' → Infinity (pass-through). */
export function radiusToMeters(radius: Radius): number {
  return radius === 'any' ? Infinity : radius * METERS_PER_MILE;
}

/** Pure: given a card's position relative to a scroll container, the
 *  container's current scroll position, and a top-padding, return the
 *  scrollTop value that puts the card at the padded top of the container.
 *  Used by both the page-scroll and sidebar-scroll paths in the Locator. */
export function scrollTargetTop(input: {
  cardViewportTop: number;
  scrollerViewportTop: number;
  currentScrollTop: number;
  scrollPaddingTop: number;
}): number {
  const relative = input.cardViewportTop - input.scrollerViewportTop + input.currentScrollTop;
  return Math.max(0, relative - input.scrollPaddingTop);
}

/** Pure: label for the anchor control given the current state. Keeps the
 *  caption ("within N mi of X") and toggle-button label consistent without
 *  duplicating the condition. */
export function anchorLabel(state: {
  anchorToUser: boolean;
  userLocation: LatLng | null;
}): 'you' | 'map center' {
  return state.anchorToUser && state.userLocation ? 'you' : 'map center';
}

/** Pure state→reference resolver. The Locator component used to duplicate
 *  this logic in three separate places (list sort, radius scrim, fit-on-
 *  radius), and an anchor-toggle-respecting fix to one didn't reach the
 *  others — a classic shared-state inconsistency bug. Single source here,
 *  used by all call sites, unit-testable without a browser. */
export function resolveReference(state: {
  anchorToUser: boolean;
  userLocation: LatLng | null;
  mapCenter: LatLng;
}): LatLng {
  if (state.anchorToUser && state.userLocation) return state.userLocation;
  return state.mapCenter;
}

/** Pure function: filter by type + radius, sort by ascending distance from
 *  `reference`. Empty types set = pass-through (return all locations).
 *  No DOM, no map — easy to unit-test. */
export function filterLocations<
  L extends { type: string; types?: string[]; lat: number; lng: number; featured?: boolean },
>(
  input: FilterInput<L>,
): FilteredLocation<L>[] {
  const radiusMeters = radiusToMeters(input.radius);
  // Empty types set = no filter (pass-through). Non-empty = keep if primary or any secondary tag matches.
  const typeFiltered = input.types.size === 0
    ? input.locations
    : input.locations.filter((l) => {
        if (input.types.has(l.type)) return true;
        return Array.isArray(l.types) && l.types.some((t) => input.types.has(t));
      });
  return typeFiltered
    .map((l) => ({ location: l, meters: haversineMeters(l, input.reference) }))
    .filter(({ meters }) => meters <= radiusMeters)
    .sort((a, b) => a.meters - b.meters);
}

export interface FeaturedSelectionInput {
  slug: string;
  featured: boolean;
  lastModified: string | null;
  status: 'Approved' | 'Soon' | 'Pending' | 'Hidden';
}

/** Pure function: pick the N most recently-updated featured locations that are
 *  actually live (Approved or Soon). Ties broken by slug for determinism. */
export function selectFeaturedSlugs(locations: FeaturedSelectionInput[], cap: number): Set<string> {
  return new Set(
    locations
      .filter((l) => l.featured && (l.status === 'Approved' || l.status === 'Soon'))
      .sort((a, b) => {
        const ta = a.lastModified ? Date.parse(a.lastModified) : 0;
        const tb = b.lastModified ? Date.parse(b.lastModified) : 0;
        if (tb !== ta) return tb - ta;
        return a.slug.localeCompare(b.slug);
      })
      .slice(0, cap)
      .map((l) => l.slug),
  );
}

// Reuse type to document intent (not used by filterLocations, but by callers).
export type { Location };

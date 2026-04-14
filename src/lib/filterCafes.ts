import type { Cafe, CafeCategory } from '../services/types';
import { haversineMeters } from './distance';

export type Radius = 1 | 3 | 5 | 'any';
export type LatLng = { lat: number; lng: number };

export interface FilterInput<C extends { category: CafeCategory; lat: number; lng: number; featured?: boolean }> {
  cafes: C[];
  categories: Set<CafeCategory>;
  radius: Radius;
  reference: LatLng;
}

export interface FilteredCafe<C> {
  cafe: C;
  meters: number;
}

const METERS_PER_MILE = 1609.344;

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

/** Pure function: filter by category + radius, sort featured-first then by
 *  ascending distance from `reference`. No DOM, no map — easy to unit-test. */
export function filterCafes<C extends { category: CafeCategory; lat: number; lng: number; featured?: boolean }>(
  input: FilterInput<C>,
): FilteredCafe<C>[] {
  const radiusMeters = input.radius === 'any' ? Infinity : input.radius * METERS_PER_MILE;
  // Sort purely by distance. Featured cafes used to float to the top, but
  // that behavior conflicted with the distance-based mental model: a
  // featured cafe 10 mi away shouldn't outrank a non-featured one next
  // door. Featured status is now a purely visual treatment (the gold star
  // badge), not a sort key.
  return input.cafes
    .filter((c) => input.categories.has(c.category))
    .map((c) => ({ cafe: c, meters: haversineMeters(c, input.reference) }))
    .filter(({ meters }) => meters <= radiusMeters)
    .sort((a, b) => a.meters - b.meters);
}

export interface FeaturedSelectionInput {
  slug: string;
  featured: boolean;
  lastModified: string | null;
  status: 'Approved' | 'Soon' | 'Pending' | 'Hidden';
}

/** Pure function: pick the N most recently-updated featured cafes that are
 *  actually live (Approved or Soon). Ties broken by slug for determinism. */
export function selectFeaturedSlugs(cafes: FeaturedSelectionInput[], cap: number): Set<string> {
  return new Set(
    cafes
      .filter((c) => c.featured && (c.status === 'Approved' || c.status === 'Soon'))
      .sort((a, b) => {
        const ta = a.lastModified ? Date.parse(a.lastModified) : 0;
        const tb = b.lastModified ? Date.parse(b.lastModified) : 0;
        if (tb !== ta) return tb - ta;
        return a.slug.localeCompare(b.slug);
      })
      .slice(0, cap)
      .map((c) => c.slug),
  );
}

// Reuse type to document intent (not used by filterCafes, but by callers).
export type { Cafe };

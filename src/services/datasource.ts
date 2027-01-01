// DataSource interface — the swap point for where v1 Locations/Types/Stories
// data comes from. Three adapters land behind this interface during the
// migration:
//
//   - SheetSource   (current; reads Google Sheets via gviz CSV)
//   - FixtureSource (current; reads public/fixtures/*.json for offline dev/CI)
//   - DirectusSource (lands in U6; reads from Directus Cloud REST API)
//
// Astro consumers (`src/pages/*.astro`) import `dataSource` from
// `src/services/index.ts`, which picks the implementation by env. They never
// import a specific adapter directly — that's what makes the swap clean.

import type { Location, LocationType, Story } from './types';

export interface DataSource {
  fetchLocations(tenantId?: string): Promise<Location[]>;
  fetchTypes(tenantId?: string): Promise<LocationType[]>;
  fetchStories(tenantId?: string): Promise<Story[]>;
}

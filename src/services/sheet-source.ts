// SheetSource — DataSource implementation backed by the existing Google Sheets
// gviz CSV reader. Stays the production source until U9 cutover, after which
// DirectusSource takes over and SheetSource is retained only for historical
// fallback / staging diagnostics.

import type { DataSource } from './datasource';
import type { Story } from './types';
import { fetchLocations, fetchTypes } from './sheets';

export const sheetSource: DataSource = {
  fetchLocations,
  fetchTypes,
  // The Sheet has no Stories collection. Stories ship in v1.5 via Directus.
  fetchStories: async (): Promise<Story[]> => [],
};

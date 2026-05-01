// DataSource chooser. Astro consumers (`src/pages/*.astro`) import `dataSource`
// from here and never reach into a specific adapter directly. The choice of
// adapter is build-time only, driven by env:
//
//   DATA_SOURCE=fixture   → FixtureSource (default for dev:fast / verify)
//   DATA_SOURCE=sheet     → SheetSource (production until U9 cutover)
//   DATA_SOURCE=directus  → DirectusSource (lands in U6; production after cutover)
//
//   USE_FIXTURES=1        → FixtureSource (back-compat with current scripts)
//   (default)             → SheetSource
//
// `chooseDataSource()` is exported for direct testing of the env logic.

import type { DataSource } from './datasource';
import { sheetSource } from './sheet-source';
import { fixtureSource } from './fixture-source';

export type DataSourceKey = 'fixture' | 'sheet' | 'directus';

export function chooseDataSource(env: NodeJS.ProcessEnv = process.env): DataSource {
  const explicit = env.DATA_SOURCE as DataSourceKey | undefined;
  if (explicit === 'fixture') return fixtureSource;
  if (explicit === 'sheet') return sheetSource;
  if (explicit === 'directus') {
    throw new Error(
      '[services] DATA_SOURCE=directus is not yet implemented. The DirectusSource ' +
      'adapter lands in U6. Use DATA_SOURCE=sheet or DATA_SOURCE=fixture for now.'
    );
  }
  // Back-compat with the existing build/dev scripts that set USE_FIXTURES=1.
  if (env.USE_FIXTURES) return fixtureSource;
  // Default: read from the live Sheet.
  return sheetSource;
}

export const dataSource: DataSource = chooseDataSource();

// Re-exports so consumers can `import { dataSource, fixtureSource } from '../services'`.
export { sheetSource } from './sheet-source';
export { fixtureSource } from './fixture-source';
export type { DataSource } from './datasource';

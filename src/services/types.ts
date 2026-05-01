// Backward-compat re-exports. The canonical types are derived from Zod schemas
// in `./schemas`. This file exists so existing consumers (`import type { Location }
// from '../services/types'`) keep working unchanged.
//
// Add new shape definitions in `./schemas`, not here.

export type { Location, LocationStatus, LocationType, Story } from './schemas';

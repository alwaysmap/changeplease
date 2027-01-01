// Backward-compat re-exports. The canonical types are derived from Zod schemas
// in `./schemas`. Add new shape definitions in `./schemas`, not here.

export type {
  Campaign,
  Location,
  LocationStatus,
  LocationType,
  ReleaseChannel,
  Story,
  Tenant,
  TenantMode,
} from './schemas';

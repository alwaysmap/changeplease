// Tenant-scoped data portability: lossless JSON export, RFC 4180 CSV export,
// non-destructive dry-run import planner (with read-time upcasting), and
// pre-migration snapshot builder.

import { CampaignSchema, CURRENT_SCHEMA_VERSION } from './schemas';
import { neutralizeCsvFormula } from '../lib/security';
import { upcastLocation, upcastLocationType, upcastTenant } from './migrations/upcast';
import type { Campaign, Location, LocationType, Tenant } from './types';

export interface TenantExportBundle {
  schemaVersion: number;
  exportedAt: string;
  tenant: Tenant;
  types: LocationType[];
  locations: Location[];
  campaigns: Campaign[];
}

export interface TenantImportPlan {
  bundle: TenantExportBundle;
  toCreate: string[];
  toUpdate: string[];
  unchanged: string[];
}

export interface SnapshotRecord {
  schemaVersion: number;
  reason: string;
  createdAt: string;
  createdBy: string;
  payloadJson: string;
}

const CSV_HEADERS = [
  'id',
  'slug',
  'name',
  'status',
  'type',
  'address',
  'city',
  'state',
  'lat',
  'lng',
  'website',
  'mission',
  'populationsServed',
  'hiringModel',
  'featured',
] as const;

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = neutralizeCsvFormula(String(value));
  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Build a lossless JSON export bundle for a single tenant. */
export function exportTenantBundle(
  tenant: Tenant,
  types: LocationType[],
  locations: Location[],
  campaigns: Campaign[] = [],
  now: Date = new Date(),
): TenantExportBundle {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    tenant,
    types,
    locations,
    campaigns,
  };
}

/** Render a tenant's locations as RFC 4180 CSV. */
export function exportLocationsCsv(locations: Location[]): string {
  const rows = [CSV_HEADERS.join(',')];
  for (const loc of locations) {
    const line = [
      loc.id,
      loc.slug,
      loc.name,
      loc.status,
      loc.type,
      loc.address,
      loc.city,
      loc.state,
      loc.lat ?? '',
      loc.lng ?? '',
      loc.website ?? '',
      loc.mission,
      loc.populationsServed.join('; '),
      loc.hiringModel ?? '',
      loc.featured ? 'true' : 'false',
    ].map(csvEscape);
    rows.push(line.join(','));
  }
  return rows.join('\n');
}

/**
 * Parse and validate an exported JSON bundle (upcasting older schema versions)
 * and compute a dry-run diff against existing tenant locations.
 */
function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const recA = a as Record<string, unknown>;
    const recB = b as Record<string, unknown>;
    const keysA = Object.keys(recA);
    const keysB = Object.keys(recB);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => Object.hasOwn(recB, k) && deepEqual(recA[k], recB[k]));
  }
  return false;
}

/** Validate and plan an import from an already-parsed JSON object without re-stringifying. */
export function planTenantImportObject(
  parsed: unknown,
  existingLocations: Location[] = [],
): TenantImportPlan {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid export bundle: expected top-level JSON object.');
  }

  const raw = parsed as Record<string, unknown>;
  const tenant = upcastTenant(raw.tenant);
  const types = Array.isArray(raw.types) ? raw.types.map(upcastLocationType) : [];
  const locations = Array.isArray(raw.locations) ? raw.locations.map(upcastLocation) : [];
  const campaigns = Array.isArray(raw.campaigns)
    ? raw.campaigns.map((c) => CampaignSchema.parse(c))
    : [];

  const existingBySlug = new Map(existingLocations.map((l) => [l.slug, l]));
  const toCreate: string[] = [];
  const toUpdate: string[] = [];
  const unchanged: string[] = [];

  for (const incoming of locations) {
    const prev = existingBySlug.get(incoming.slug);
    if (!prev) {
      toCreate.push(incoming.slug);
    } else if (!deepEqual(upcastLocation(prev), incoming)) {
      toUpdate.push(incoming.slug);
    } else {
      unchanged.push(incoming.slug);
    }
  }

  const bundle: TenantExportBundle = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    tenant,
    types,
    locations,
    campaigns,
  };

  return { bundle, toCreate, toUpdate, unchanged };
}

export function planTenantImport(
  rawJson: string,
  existingLocations: Location[],
): TenantImportPlan {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid JSON export bundle: ${(err as Error).message}`, { cause: err });
  }
  return planTenantImportObject(parsed, existingLocations);
}

/** Build a pre-migration or manual snapshot document for `tenants/{tenantId}/snapshots/{id}`. */
export function createSnapshotRecord(
  bundle: TenantExportBundle,
  reason: string,
  createdBy: string,
  now: Date = new Date(),
): SnapshotRecord {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    reason,
    createdAt: now.toISOString(),
    createdBy,
    payloadJson: JSON.stringify(bundle),
  };
}

export interface AssetManifestEntry {
  tenantSlug: string;
  locationSlug: string;
  url: string;
}

export interface PlatformExportBundle {
  schemaVersion: number;
  exportedAt: string;
  tenants: TenantExportBundle[];
  assets: AssetManifestEntry[];
}

export interface PlatformImportPlan {
  bundle: PlatformExportBundle;
  toCreateTenants: string[];
  toUpdateTenants: string[];
  totalLocations: number;
  assetCount: number;
}

/** Check whether platform-wide writes are frozen for maintenance or cloud migration. */
export function isPlatformReadOnly(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.PLATFORM_READ_ONLY ?? '').trim().toLowerCase();
  return flag === '1' || flag === 'true';
}

export class PlatformReadOnlyError extends Error {
  constructor(
    message = 'Platform is currently in read-only maintenance mode for export/migration.',
  ) {
    super(message);
    this.name = 'PlatformReadOnlyError';
  }
}

/** Guard any mutation handler; throws if the platform is frozen in read-only mode. */
export function assertWritable(env: NodeJS.ProcessEnv = process.env): void {
  if (isPlatformReadOnly(env)) {
    throw new PlatformReadOnlyError();
  }
}

/**
 * Wrap all tenant bundles into a single portable JSON archive plus a
 * deduplicated media asset manifest (for syncing GCS/S3 photos alongside JSON).
 */
export function exportPlatformBundle(
  tenants: TenantExportBundle[],
  now: Date = new Date(),
): PlatformExportBundle {
  const seenAssets = new Set<string>();
  const assets: AssetManifestEntry[] = [];

  for (const t of tenants) {
    for (const loc of t.locations) {
      if (loc.photo?.url) {
        const key = `${t.tenant.slug}:${loc.slug}:${loc.photo.url}`;
        if (!seenAssets.has(key)) {
          seenAssets.add(key);
          assets.push({
            tenantSlug: t.tenant.slug,
            locationSlug: loc.slug,
            url: loc.photo.url,
          });
        }
      }
    }
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    tenants,
    assets,
  };
}

/**
 * Parse and validate a full-platform multi-tenant JSON archive (upcasting every
 * tenant bundle) and compute a dry-run bulk import plan.
 */
export function planPlatformImport(
  rawJson: string,
  existingTenantSlugs: ReadonlySet<string>,
): PlatformImportPlan {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid platform JSON archive: ${(err as Error).message}`, { cause: err });
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as Record<string, unknown>).tenants)) {
    throw new Error('Invalid platform archive: expected object with `tenants` array.');
  }

  const raw = parsed as { exportedAt?: string; tenants: unknown[] };
  const seenSlugs = new Set<string>();
  const validatedTenants: TenantExportBundle[] = [];
  const toCreateTenants: string[] = [];
  const toUpdateTenants: string[] = [];
  let totalLocations = 0;

  for (const rawTenant of raw.tenants) {
    const plan = planTenantImport(JSON.stringify(rawTenant), []);
    const slug = plan.bundle.tenant.slug;
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate tenant slug "${slug}" in platform archive.`);
    }
    seenSlugs.add(slug);
    validatedTenants.push(plan.bundle);
    totalLocations += plan.bundle.locations.length;
    if (existingTenantSlugs.has(slug)) {
      toUpdateTenants.push(slug);
    } else {
      toCreateTenants.push(slug);
    }
  }

  const bundle = exportPlatformBundle(
    validatedTenants,
    typeof raw.exportedAt === 'string' ? new Date(raw.exportedAt) : new Date(),
  );

  return {
    bundle,
    toCreateTenants,
    toUpdateTenants,
    totalLocations,
    assetCount: bundle.assets.length,
  };
}

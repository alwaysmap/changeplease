import { buildLocationPath } from '../lib/html';
import { resolveTypeStyle } from '../lib/type-styles';
import type { AdminStore } from './admin/store';
import type { DataSource } from './datasource';
import type { Location, LocationType, Tenant } from './types';

export const DEFAULT_MAX_COMMUNITY_LOCATIONS = 1500;
export const DEFAULT_MAX_PUBLIC_TENANTS = 50;

export interface CommunityDirectorySummary {
  slug: string;
  displayName: string;
  count: number;
}

export interface CommunityLocation {
  id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  mission: string;
  featured: boolean;
  type: string;
  types: string[];
  typeLabel: string;
  typeColor: string;
  typeSvgPath: string;
  tenantSlug: string;
  tenantName: string;
  detailUrl: string;
  coalitionUrl: string;
}

export interface CommunityMapResult {
  directories: CommunityDirectorySummary[];
  locations: CommunityLocation[];
  totalCount: number;
  truncated: boolean;
}

export interface TenantDirectoryBundle {
  tenant: Tenant;
  locations: Location[];
  types: LocationType[];
}

export interface BuildCommunityMapOptions {
  maxLocations?: number;
  includeExample?: boolean;
}

/**
 * Pure, bounded aggregation of approved, mappable locations across all
 * publicly-listed tenant directories. Never includes unlisted tenants
 * (`listedPublicly: false`) or the fictional `example` sandbox by default.
 */
export function buildCommunityMap(
  entries: TenantDirectoryBundle[],
  options: BuildCommunityMapOptions = {},
): CommunityMapResult {
  const maxLocations = options.maxLocations ?? DEFAULT_MAX_COMMUNITY_LOCATIONS;
  const includeExample = options.includeExample ?? false;

  const directories: CommunityDirectorySummary[] = [];
  const locations: CommunityLocation[] = [];
  let totalCount = 0;

  for (const { tenant, locations: rawLocations, types } of entries) {
    if (!tenant.listedPublicly) continue;
    if (!includeExample && tenant.slug === 'example') continue;

    const mappable = rawLocations.filter(
      (loc): loc is Location & { lat: number; lng: number } =>
        loc.status === 'Approved' && loc.lat !== null && loc.lng !== null,
    );
    if (mappable.length === 0) continue;

    directories.push({
      slug: tenant.slug,
      displayName: tenant.displayName,
      count: mappable.length,
    });

    const coalitionUrl = `/${encodeURIComponent(tenant.slug)}`;
    for (const loc of mappable) {
      totalCount += 1;
      if (locations.length >= maxLocations) continue;
      const style = resolveTypeStyle(loc.type, types);
      const formattedAddress = [loc.address, loc.city, loc.state].filter(Boolean).join(', ');
      locations.push({
        id: `${tenant.slug}:${loc.id}`,
        name: loc.name,
        slug: loc.slug,
        address: formattedAddress,
        city: loc.city,
        state: loc.state,
        lat: loc.lat,
        lng: loc.lng,
        mission: loc.mission,
        featured: Boolean(loc.featured),
        type: loc.type,
        types: loc.types ?? [loc.type],
        typeLabel: style.label,
        typeColor: style.color,
        typeSvgPath: style.svgPath,
        tenantSlug: tenant.slug,
        tenantName: tenant.displayName,
        detailUrl: buildLocationPath(loc.slug, tenant.slug),
        coalitionUrl,
      });
    }
  }

  return {
    directories,
    locations,
    totalCount,
    truncated: totalCount > locations.length,
  };
}

/**
 * Loads all publicly-listed non-example tenant directories from tenant-scoped
 * storage (never a shared collection) and returns a bounded CommunityMapResult.
 */
export async function loadPublicCommunityMap(
  store: AdminStore,
  dataSource: DataSource,
  options: { fixtureMode: boolean; maxTenants?: number; maxLocations?: number },
): Promise<CommunityMapResult> {
  const maxTenants = options.maxTenants ?? DEFAULT_MAX_PUBLIC_TENANTS;
  const publicTenants = (await store.listTenants({ onlyPublic: true }))
    .filter((t) => t.slug !== 'example')
    .slice(0, maxTenants);

  const bundles = await Promise.all(
    publicTenants.map(async (tenant): Promise<TenantDirectoryBundle> => {
      const [locations, types] = options.fixtureMode
        ? await Promise.all([
            store.listLocations(tenant.slug),
            store.listTypes(tenant.slug),
          ])
        : await Promise.all([
            dataSource.fetchLocations(tenant.slug),
            dataSource.fetchTypes(tenant.slug),
          ]);
      return { tenant, locations, types };
    }),
  );

  return buildCommunityMap(bundles, { maxLocations: options.maxLocations });
}

// Pure helpers for Directory Admin upfront action summaries and discovering
// existing public businesses across other publicly listed directories.

import type { Location, Tenant } from '../services/schemas';

export interface PublicDirectoryBusiness {
  id: string;
  sourceTenantId: string;
  sourceTenantName: string;
  name: string;
  slug: string;
  type: string;
  types: string[];
  address: string;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
  website?: string;
  mission: string;
  photo?: { url: string; alt?: string };
}

export interface CollectPublicBusinessesInput {
  currentTenantId: string;
  currentLocations: Location[];
  publicTenants: Tenant[];
  locationsByTenant: Record<string, Location[]>;
}

export function collectPublicDirectoryBusinesses(
  input: CollectPublicBusinessesInput,
): PublicDirectoryBusiness[] {
  const existingSlugs = new Set(
    input.currentLocations.map((l) => l.slug.trim().toLowerCase()).filter(Boolean),
  );
  const existingNames = new Set(
    input.currentLocations.map((l) => l.name.trim().toLowerCase()).filter(Boolean),
  );
  const seenKeys = new Set<string>();
  const results: PublicDirectoryBusiness[] = [];

  for (const tenant of input.publicTenants) {
    if (!tenant.listedPublicly || tenant.slug === input.currentTenantId) continue;
    const locs = input.locationsByTenant[tenant.slug] ?? [];
    for (const loc of locs) {
      if (loc.status !== 'Approved' && loc.status !== 'Soon') continue;
      const slugKey = loc.slug.trim().toLowerCase();
      const nameKey = loc.name.trim().toLowerCase();
      if (existingSlugs.has(slugKey) || existingNames.has(nameKey)) continue;
      const dedupeKey = `${nameKey}|${(loc.city ?? '').trim().toLowerCase()}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const types = loc.types && loc.types.length > 0 ? loc.types : [loc.type];
      results.push({
        id: loc.id,
        sourceTenantId: tenant.slug,
        sourceTenantName: tenant.displayName,
        name: loc.name,
        slug: loc.slug,
        type: loc.type,
        types,
        address: loc.address ?? '',
        city: loc.city ?? '',
        state: loc.state ?? '',
        lat: loc.lat ?? null,
        lng: loc.lng ?? null,
        website: loc.website ?? undefined,
        mission: loc.mission ?? '',
        photo: loc.photo ?? undefined,
      });
    }
  }

  return results.sort((a, b) => a.name.localeCompare(b.name));
}

export function filterPublicDirectoryBusinesses(
  items: PublicDirectoryBusiness[],
  rawQuery: string,
): PublicDirectoryBusiness[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const haystack = [
      item.name,
      item.city,
      item.state,
      item.sourceTenantName,
      item.type,
      ...item.types,
      item.mission,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export interface AdminActionSummary {
  total: number;
  hasActions: boolean;
  headline: string;
  detail: string;
}

export function buildAdminActionSummary(counts: {
  pendingJoinRequests: number;
  pendingDrafts: number;
}): AdminActionSummary {
  const joins = Math.max(0, counts.pendingJoinRequests);
  const drafts = Math.max(0, counts.pendingDrafts);
  const total = joins + drafts;

  if (total === 0) {
    return {
      total: 0,
      hasActions: false,
      headline: 'All caught up',
      detail: 'No pending approvals or join requests right now.',
    };
  }

  const parts: string[] = [];
  if (joins > 0) {
    parts.push(`${joins} business join ${joins === 1 ? 'request' : 'requests'}`);
  }
  if (drafts > 0) {
    parts.push(`${drafts} business ${drafts === 1 ? 'edit' : 'edits'}`);
  }

  return {
    total,
    hasActions: true,
    headline: `${total} ${total === 1 ? 'item needs' : 'items need'} your review`,
    detail: parts.join(' · '),
  };
}

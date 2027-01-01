// Business-owner draft schema, field-by-field diff computation, and approval
// merge logic. Drafts live in `tenants/{tenantId}/locationDrafts/{locationId}`
// so unapproved edits are strictly isolated from public reads.

import { z } from 'zod';
import { generateUniqueSlug } from '../../lib/tenant-slugs';
import { CURRENT_SCHEMA_VERSION, LocationSchema, type Location } from '../schemas';

export const LocationDraftSchema = z
  .looseObject({
    schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
    locationId: z.string().min(1),
    ownerUid: z.string().min(1),
    name: z.string().min(1).optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    lat: z.number().nullable().optional(),
    lng: z.number().nullable().optional(),
    website: z.string().nullable().optional(),
    mission: z.string().optional(),
    populationsServed: z.array(z.string()).optional(),
    hiringModel: z.string().nullable().optional(),
    photo: z.object({ url: z.string() }).nullable().optional(),
    type: z.string().min(1).optional(),
    types: z.array(z.string().min(1)).optional(),
    note: z.string().max(500).optional(),
    submittedAt: z.string().optional(),
  })
  .refine(
    (d) =>
      (d.lat === undefined && d.lng === undefined) ||
      (d.lat === null && d.lng === null) ||
      (typeof d.lat === 'number' && typeof d.lng === 'number'),
    {
      message: 'lat and lng must be provided together',
      path: ['lat'],
    },
  );

export type LocationDraft = z.infer<typeof LocationDraftSchema>;

export interface DraftDiffEntry {
  field: string;
  label: string;
  before: string | null;
  after: string | null;
}

const DIFF_FIELDS: ReadonlyArray<{ key: keyof LocationDraft & keyof Location; label: string }> = [
  { key: 'name', label: 'Business Name' },
  { key: 'type', label: 'Primary Category' },
  { key: 'types', label: 'Categories' },
  { key: 'address', label: 'Street Address' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'website', label: 'Website' },
  { key: 'mission', label: 'Mission' },
  { key: 'hiringModel', label: 'Hiring Model' },
  { key: 'populationsServed', label: 'Populations Served' },
  { key: 'photo', label: 'Business Photo' },
  { key: 'lat', label: 'Latitude' },
  { key: 'lng', label: 'Longitude' },
];

function formatValue(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'object' && 'url' in (val as Record<string, unknown>)) {
    return String((val as { url: unknown }).url);
  }
  return String(val);
}

export function computeDraftDiff(live: Location | null, draft: LocationDraft): DraftDiffEntry[] {
  const entries: DraftDiffEntry[] = [];
  for (const { key, label } of DIFF_FIELDS) {
    const draftVal = draft[key];
    if (draftVal === undefined) continue;
    const before = live ? formatValue(live[key]) : null;
    const after = formatValue(draftVal);
    if (before !== after) {
      entries.push({ field: key, label, before, after });
    }
  }
  return entries;
}

export function applyDraftToLocation(
  live: Location | null,
  draft: LocationDraft,
  existingSlugs: ReadonlySet<string>,
  nowIso: string = new Date().toISOString(),
): Location {
  const name = draft.name ?? live?.name ?? '';
  const city = draft.city ?? live?.city ?? '';
  const slugBase = city ? `${name} ${city}` : name;
  const slug = live ? live.slug : generateUniqueSlug(slugBase, existingSlugs);

  const merged = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: live?.id ?? draft.locationId,
    name,
    slug,
    address: draft.address ?? live?.address ?? '',
    city,
    state: draft.state ?? live?.state ?? '',
    lat: draft.lat !== undefined ? draft.lat : (live?.lat ?? null),
    lng: draft.lng !== undefined ? draft.lng : (live?.lng ?? null),
    website: draft.website !== undefined ? draft.website : (live?.website ?? null),
    mission: draft.mission ?? live?.mission ?? '',
    populationsServed: draft.populationsServed ?? live?.populationsServed ?? [],
    hiringModel: draft.hiringModel !== undefined ? draft.hiringModel : (live?.hiringModel ?? null),
    photo: draft.photo !== undefined ? draft.photo : (live?.photo ?? null),
    type: draft.type ?? draft.types?.[0] ?? live?.type ?? 'coffee-shop',
    types:
      draft.types && draft.types.length > 0
        ? [...new Set([draft.type ?? draft.types[0], ...draft.types])]
        : draft.type
          ? [draft.type]
          : (live?.types ?? [live?.type ?? 'coffee-shop']),
    featured: live?.featured ?? false,
    lastModified: nowIso,
    status: 'Approved' as const,
    ownerUid: live?.ownerUid ?? draft.ownerUid,
    pendingDraft: null,
  };

  return LocationSchema.parse(merged);
}

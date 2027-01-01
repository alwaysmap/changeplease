// Non-destructive read-time schema upcasters.
//
// Every Firestore document carries `schemaVersion`. When reading a document
// written by an older revision, pure upcasters fill safe defaults in memory
// without mutating Firestore or deleting deprecated fields.

import {
  CURRENT_SCHEMA_VERSION,
  LocationSchema,
  LocationTypeSchema,
  StorySchema,
  TenantSchema,
  type Location,
  type LocationType,
  type Story,
  type Tenant,
} from '../schemas';

export { CURRENT_SCHEMA_VERSION };

function ensureObject(raw: unknown, label: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`[upcast] Expected object for ${label}`);
  }
  return { ...(raw as Record<string, unknown>) };
}

function normalizeVersion(doc: Record<string, unknown>): number {
  const v = doc.schemaVersion;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : 0;
}

/** Upcast any legacy or current Location document to CURRENT_SCHEMA_VERSION. */
export function upcastLocation(raw: unknown): Location {
  const doc = ensureObject(raw, 'Location');
  const version = normalizeVersion(doc);

  if (version < 1) {
    doc.schemaVersion = 1;
    if (doc.ownerUid === undefined) doc.ownerUid = null;
    if (doc.pendingDraft === undefined) doc.pendingDraft = null;
    if (doc.lat === undefined && doc.lng === undefined) {
      doc.lat = null;
      doc.lng = null;
    }
    if (doc.address === undefined) doc.address = '';
    if (doc.city === undefined) doc.city = '';
    if (doc.state === undefined) doc.state = '';
    if (doc.website === undefined) doc.website = null;
    if (doc.mission === undefined) doc.mission = '';
    if (doc.populationsServed === undefined) doc.populationsServed = [];
    if (doc.hiringModel === undefined) doc.hiringModel = null;
    if (doc.photo === undefined) doc.photo = null;
    if (doc.type === undefined) doc.type = 'coffee-shop';
    if (doc.featured === undefined) doc.featured = false;
    if (doc.lastModified === undefined) doc.lastModified = null;
    if (doc.status === undefined) doc.status = 'Approved';
  }

  // Additive multi-owner upcast: preserve ownerUid and ensure ownerUids includes it.
  const existingOwnerUids = Array.isArray(doc.ownerUids)
    ? doc.ownerUids.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : [];
  if (typeof doc.ownerUid === 'string' && doc.ownerUid.length > 0 && !existingOwnerUids.includes(doc.ownerUid)) {
    existingOwnerUids.unshift(doc.ownerUid);
  }
  doc.ownerUids = existingOwnerUids;

  // Additive multi-type upcast: preserve primary `type` and ensure `types` includes it first.
  const existingTypes = Array.isArray(doc.types)
    ? doc.types.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];
  if (typeof doc.type === 'string' && doc.type.trim().length > 0) {
    const deduped = [doc.type.trim(), ...existingTypes.filter((t) => t !== doc.type)];
    doc.types = deduped;
  } else if (existingTypes.length > 0) {
    doc.type = existingTypes[0];
    doc.types = [...new Set(existingTypes)];
  }

  return LocationSchema.parse(doc);
}

/** Upcast any legacy or current LocationType document to CURRENT_SCHEMA_VERSION. */
export function upcastLocationType(raw: unknown): LocationType {
  const doc = ensureObject(raw, 'LocationType');
  const version = normalizeVersion(doc);

  if (version < 1) {
    doc.schemaVersion = 1;
  }

  return LocationTypeSchema.parse(doc);
}

/** Upcast any legacy or current Story document to CURRENT_SCHEMA_VERSION. */
export function upcastStory(raw: unknown): Story {
  const doc = ensureObject(raw, 'Story');
  const version = normalizeVersion(doc);

  if (version < 1) {
    doc.schemaVersion = 1;
  }

  return StorySchema.parse(doc);
}

/** Upcast any legacy or current Tenant document to CURRENT_SCHEMA_VERSION. */
export function upcastTenant(raw: unknown): Tenant {
  const doc = ensureObject(raw, 'Tenant');
  const version = normalizeVersion(doc);

  if (version < 1) {
    doc.schemaVersion = 1;
    if (doc.mode === undefined) doc.mode = 'coalition';
    if (doc.releaseChannel === undefined) doc.releaseChannel = 'stable';
    if (doc.createdAt === undefined) doc.createdAt = null;
  }

  return TenantSchema.parse(doc);
}

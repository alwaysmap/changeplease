// Tenant-scoped AdminStore for Regional Admin Dashboard & Business Owner Portal.
//
// Enforces:
//   - Strict tenant scoping via `resolveTenantId(tenantId)` (zero cross-tenant reads/writes)
//   - Platform read-only freeze via `assertWritable(env)`
//   - Read-time upcasting & Zod validation on all inputs/imports
//   - Seeded from local fixtures when running offline (`USE_FIXTURES=1`)

import { sanitizeHttpUrl, sanitizePlainText } from '../../lib/security';
import {
  DEFAULT_TENANT_ID,
  generateUniqueSlug,
  isValidTenantSlug,
  resolveTenantId,
  slugifyName,
} from '../../lib/tenant-slugs';
import {
  assertWritable,
  exportLocationsCsv,
  exportPlatformBundle,
  exportTenantBundle,
  planTenantImport,
  planTenantImportObject,
  type PlatformExportBundle,
  type TenantImportPlan,
} from '../portability';
import {
  CURRENT_SCHEMA_VERSION,
  CampaignSchema,
  LocationSchema,
  LocationTypeSchema,
  TenantSchema,
  type Campaign,
  type Location,
  type LocationStatus,
  type LocationType,
  type Story,
  type Tenant,
} from '../schemas';
import {
  LocationDraftSchema,
  applyDraftToLocation,
  computeDraftDiff,
  type DraftDiffEntry,
  type LocationDraft,
} from './drafts';

export interface PendingDraftView {
  locationId: string;
  live: Location | null;
  draft: LocationDraft;
  diff: DraftDiffEntry[];
}

export interface UpsertLocationInput {
  id?: string;
  name: string;
  slug?: string;
  address?: string;
  city?: string;
  state?: string;
  lat?: number | null;
  lng?: number | null;
  website?: string | null;
  mission?: string;
  populationsServed?: string[];
  hiringModel?: string | null;
  photo?: { url: string } | null;
  type?: string;
  types?: string[];
  featured?: boolean;
  status?: LocationStatus;
  ownerUid?: string | null;
}

export interface SubmitDraftInput {
  locationId: string;
  ownerUid: string;
  name?: string;
  address?: string;
  city?: string;
  state?: string;
  lat?: number | null;
  lng?: number | null;
  website?: string | null;
  mission?: string;
  populationsServed?: string[];
  hiringModel?: string | null;
  photo?: { url: string } | null;
  type?: string;
  types?: string[];
  note?: string;
}

export interface TenantMember {
  id: string;
  email: string;
  displayName: string;
  role: 'tenant_admin' | 'business_owner';
  locationIds: string[];
  createdAt: string;
}

export interface UpsertMemberInput {
  id?: string;
  email: string;
  displayName: string;
  role: 'tenant_admin' | 'business_owner';
  locationIds?: string[];
}

export interface UpsertCampaignInput {
  id?: string;
  locationId: string;
  locationSlug: string;
  name: string;
  code?: string;
  active?: boolean;
}

export interface EnrollmentRequest {
  id: string;
  slug: string;
  displayName: string;
  mode: 'single' | 'coalition';
  contactEmail: string;
  websiteUrl: string | null;
  region: string;
  listedPublicly: boolean;
  note: string;
  createdAt: string;
}

export interface RequestEnrollmentInput {
  slug: string;
  displayName: string;
  mode?: 'single' | 'coalition';
  contactEmail: string;
  websiteUrl?: string | null;
  region?: string;
  listedPublicly?: boolean;
  note?: string;
}

export interface SiteOwner {
  id: string;
  email: string;
  displayName: string;
  addedAt: string;
}

export interface AddSiteOwnerInput {
  email: string;
  displayName?: string;
}

export type JoinRequestStatus = 'pending' | 'approved' | 'rejected';

export interface OrganizationJoinRequest {
  id: string;
  targetTenantId: string;
  targetTenantName: string;
  sourceTenantId: string;
  sourceLocationId: string;
  businessName: string;
  businessCity: string;
  businessState: string;
  businessAddress: string;
  businessWebsite: string | null;
  businessMission: string;
  businessType: string;
  businessLat: number | null;
  businessLng: number | null;
  businessPhoto: { url: string } | null;
  ownerUid: string;
  ownerEmail: string;
  ownerDisplayName: string;
  note: string;
  status: JoinRequestStatus;
  createdAt: string;
  reviewedAt: string | null;
}

export interface RequestOrganizationJoinInput {
  sourceTenantId: string;
  sourceLocationId: string;
  targetTenantId: string;
  ownerUid: string;
  ownerEmail: string;
  ownerDisplayName: string;
  note?: string;
}

export interface AdminStore {
  listSiteOwners(): Promise<SiteOwner[]>;
  addSiteOwner(input: AddSiteOwnerInput): Promise<SiteOwner>;
  removeSiteOwner(id: string): Promise<boolean>;
  listTenants(opts?: { onlyPublic?: boolean }): Promise<Tenant[]>;
  deleteTenant(tenantId: string): Promise<boolean>;
  requestEnrollment(input: RequestEnrollmentInput): Promise<EnrollmentRequest>;
  listEnrollments(): Promise<EnrollmentRequest[]>;
  getEnrollment(id: string): Promise<EnrollmentRequest | null>;
  approveEnrollment(id: string): Promise<Tenant>;
  rejectEnrollment(id: string): Promise<boolean>;
  requestOrganizationJoin(input: RequestOrganizationJoinInput): Promise<OrganizationJoinRequest>;
  listOrganizationJoinRequestsForTenant(
    targetTenantId: string,
    opts?: { status?: JoinRequestStatus },
  ): Promise<OrganizationJoinRequest[]>;
  listOrganizationJoinRequestsByOwner(
    ownerUid: string,
    sourceTenantId?: string,
  ): Promise<OrganizationJoinRequest[]>;
  approveOrganizationJoin(
    targetTenantId: string,
    requestId: string,
  ): Promise<{ request: OrganizationJoinRequest; location: Location }>;
  rejectOrganizationJoin(
    targetTenantId: string,
    requestId: string,
  ): Promise<OrganizationJoinRequest>;
  withdrawOrganizationJoin(requestId: string, ownerUid: string): Promise<boolean>;
  exportPlatform(): Promise<PlatformExportBundle>;
  findTenant(tenantId: string): Promise<Tenant | null>;
  getTenant(tenantId: string): Promise<Tenant>;
  updateTenantSettings(tenantId: string, patch: Partial<Tenant>): Promise<Tenant>;
  listLocations(tenantId: string): Promise<Location[]>;
  upsertLocation(tenantId: string, input: UpsertLocationInput): Promise<Location>;
  deleteLocation(tenantId: string, id: string): Promise<boolean>;
  listTypes(tenantId: string): Promise<LocationType[]>;
  upsertType(tenantId: string, input: LocationType): Promise<LocationType>;
  deleteType(tenantId: string, key: string): Promise<boolean>;
  listDrafts(tenantId: string): Promise<PendingDraftView[]>;
  submitDraft(tenantId: string, input: SubmitDraftInput): Promise<LocationDraft>;
  approveDraft(tenantId: string, locationId: string): Promise<Location>;
  rejectDraft(tenantId: string, locationId: string): Promise<boolean>;
  listMembers(tenantId: string): Promise<TenantMember[]>;
  upsertMember(tenantId: string, input: UpsertMemberInput): Promise<TenantMember>;
  removeMember(tenantId: string, id: string): Promise<boolean>;
  listCampaigns(tenantId: string, locationId?: string): Promise<Campaign[]>;
  findCampaignByCode(tenantId: string, code: string): Promise<Campaign | null>;
  upsertCampaign(tenantId: string, input: UpsertCampaignInput): Promise<Campaign>;
  deleteCampaign(tenantId: string, id: string): Promise<boolean>;
  exportTenant(tenantId: string, format: 'json' | 'csv'): Promise<string>;
  importTenant(
    tenantId: string,
    bundle: unknown,
    opts?: { dryRun?: boolean },
  ): Promise<{ valid: boolean; locationCount: number; plan?: TenantImportPlan; error?: string }>;
}

interface TenantBucket {
  tenant: Tenant;
  locations: Map<string, Location>;
  types: Map<string, LocationType>;
  stories: Map<string, Story>;
  drafts: Map<string, LocationDraft>;
  members: Map<string, TenantMember>;
  campaigns: Map<string, Campaign>;
}

export interface MemoryAdminStoreOptions {
  env?: Record<string, string | undefined>;
  maxPendingEnrollments?: number;
  seed?: {
    tenantId?: string;
    locations?: Location[];
    types?: LocationType[];
    stories?: Story[];
  };
}

function defaultTenantRecord(tenantId: string): Tenant {
  return TenantSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    slug: tenantId,
    displayName: `${tenantId.charAt(0).toUpperCase()}${tenantId.slice(1)} Social Impact Directory`,
    mode: 'coalition',
    defaultCenter: { lat: 39.7392, lng: -104.9903 },
    defaultZoom: 11,
    releaseChannel: 'stable',
    createdAt: new Date().toISOString(),
  });
}

export function createMemoryAdminStore(options: MemoryAdminStoreOptions = {}): AdminStore {
  const buckets = new Map<string, TenantBucket>();
  const enrollments = new Map<string, EnrollmentRequest>();
  const maxPendingEnrollments = options.maxPendingEnrollments ?? 500;
  const siteOwners = new Map<string, SiteOwner>([
    [
      'site-owner-primary',
      {
        id: 'site-owner-primary',
        email: 'owner@socialimpactdirectories.org',
        displayName: 'Primary Site Owner',
        addedAt: new Date().toISOString(),
      },
    ],
  ]);
  const joinRequests = new Map<string, OrganizationJoinRequest>();
  const getEnv = () => options.env ?? process.env;

  function getBucket(rawTenantId: string): TenantBucket | undefined {
    return buckets.get(resolveTenantId(rawTenantId));
  }

  function ensureBucket(rawTenantId: string): TenantBucket {
    const tenantId = resolveTenantId(rawTenantId);
    let bucket = buckets.get(tenantId);
    if (!bucket) {
      bucket = {
        tenant: defaultTenantRecord(tenantId),
        locations: new Map(),
        types: new Map(),
        stories: new Map(),
        drafts: new Map(),
        members: new Map(),
        campaigns: new Map(),
      };
      buckets.set(tenantId, bucket);
    }
    return bucket;
  }

  if (options.seed) {
    const seedBucket = ensureBucket(options.seed.tenantId ?? DEFAULT_TENANT_ID);
    for (const loc of options.seed.locations ?? []) {
      seedBucket.locations.set(loc.id, loc);
    }
    for (const t of options.seed.types ?? []) {
      seedBucket.types.set(t.key, t);
    }
    for (const s of options.seed.stories ?? []) {
      seedBucket.stories.set(s.id, s);
    }
  }

  return {
    async listSiteOwners(): Promise<SiteOwner[]> {
      return [...siteOwners.values()];
    },

    async addSiteOwner(input: AddSiteOwnerInput): Promise<SiteOwner> {
      assertWritable(getEnv());
      const email = input.email.trim().toLowerCase();
      if (!email || !email.includes('@')) {
        throw new Error('A valid Site Owner email is required.');
      }
      for (const existing of siteOwners.values()) {
        if (existing.email === email) return existing;
      }
      const id = `site-owner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const owner: SiteOwner = {
        id,
        email,
        displayName: input.displayName?.trim() || email,
        addedAt: new Date().toISOString(),
      };
      siteOwners.set(id, owner);
      return owner;
    },

    async removeSiteOwner(id: string): Promise<boolean> {
      assertWritable(getEnv());
      if (!siteOwners.has(id)) return false;
      if (siteOwners.size <= 1) {
        throw new Error('Cannot remove the last remaining Site Owner.');
      }
      return siteOwners.delete(id);
    },

    async listTenants(opts?: { onlyPublic?: boolean }): Promise<Tenant[]> {
      const all = [...buckets.values()].map((b) => b.tenant);
      return opts?.onlyPublic ? all.filter((t) => t.listedPublicly) : all;
    },

    async deleteTenant(tenantId: string): Promise<boolean> {
      assertWritable(getEnv());
      const resolved = resolveTenantId(tenantId);
      return buckets.delete(resolved);
    },

    async requestEnrollment(input: RequestEnrollmentInput): Promise<EnrollmentRequest> {
      assertWritable(getEnv());
      if (enrollments.size >= maxPendingEnrollments) {
        throw new Error('Too many pending enrollment requests. Please try again later.');
      }
      const slug = slugifyName(input.slug);
      if (!isValidTenantSlug(slug)) {
        throw new Error('Please choose a valid lowercase web address (e.g., "austin-impact").');
      }
      if (buckets.has(slug)) {
        throw new Error(`Directory slug "${slug}" is already active.`);
      }
      for (const pending of enrollments.values()) {
        if (pending.slug === slug) {
          throw new Error(`An enrollment request for "${slug}" is already pending.`);
        }
      }
      const email = input.contactEmail.trim().toLowerCase();
      if (!email || !email.includes('@')) {
        throw new Error('A valid contact email is required.');
      }
      const displayName = sanitizePlainText(input.displayName, 120);
      if (!displayName) {
        throw new Error('Organization name is required.');
      }
      const websiteUrl =
        input.websiteUrl && input.websiteUrl.trim() ? sanitizeHttpUrl(input.websiteUrl) : null;
      const region = sanitizePlainText(input.region ?? '', 120);
      const id = `enr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const record: EnrollmentRequest = {
        id,
        slug,
        displayName,
        mode: input.mode === 'single' ? 'single' : 'coalition',
        contactEmail: email,
        websiteUrl,
        region,
        listedPublicly: Boolean(input.listedPublicly),
        note: sanitizePlainText(input.note ?? '', 1000),
        createdAt: new Date().toISOString(),
      };
      enrollments.set(id, record);
      return record;
    },

    async listEnrollments(): Promise<EnrollmentRequest[]> {
      return [...enrollments.values()];
    },

    async getEnrollment(id: string): Promise<EnrollmentRequest | null> {
      return enrollments.get(id) ?? null;
    },

    async approveEnrollment(id: string): Promise<Tenant> {
      assertWritable(getEnv());
      const req = enrollments.get(id);
      if (!req) {
        throw new Error(`Enrollment request "${id}" not found.`);
      }
      if (buckets.has(req.slug)) {
        throw new Error(`Directory slug "${req.slug}" is already active.`);
      }
      const bucket = ensureBucket(req.slug);
      bucket.tenant = TenantSchema.parse({
        ...bucket.tenant,
        slug: req.slug,
        displayName: req.displayName,
        mode: req.mode,
        listedPublicly: req.listedPublicly,
        websiteUrl: req.websiteUrl ?? bucket.tenant.websiteUrl,
        aboutText: req.note || bucket.tenant.aboutText,
      });
      const memId = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      bucket.members.set(memId, {
        id: memId,
        email: req.contactEmail,
        displayName: `${req.displayName} Admin`,
        role: 'tenant_admin',
        locationIds: [],
        createdAt: new Date().toISOString(),
      });
      enrollments.delete(id);
      return bucket.tenant;
    },

    async rejectEnrollment(id: string): Promise<boolean> {
      assertWritable(getEnv());
      return enrollments.delete(id);
    },

    async requestOrganizationJoin(
      input: RequestOrganizationJoinInput,
    ): Promise<OrganizationJoinRequest> {
      assertWritable(getEnv());
      const sourceTenantId = resolveTenantId(input.sourceTenantId);
      const targetTenantId = slugifyName(input.targetTenantId);
      if (!isValidTenantSlug(targetTenantId)) {
        throw new Error('Please choose a valid organization slug.');
      }
      if (targetTenantId === sourceTenantId) {
        throw new Error('Your business is already part of this directory.');
      }
      const targetBucket = buckets.get(targetTenantId);
      if (!targetBucket) {
        throw new Error(`Organization "${targetTenantId}" was not found.`);
      }
      if (targetBucket.tenant.mode !== 'coalition') {
        throw new Error(
          `"${targetBucket.tenant.displayName}" is an individual business directory, not a coalition organization.`,
        );
      }
      const sourceBucket = buckets.get(sourceTenantId);
      if (!sourceBucket) {
        throw new Error(`Source directory "${sourceTenantId}" was not found.`);
      }
      const loc = sourceBucket.locations.get(input.sourceLocationId);
      if (!loc) {
        throw new Error(`Business "${input.sourceLocationId}" was not found.`);
      }

      for (const existing of joinRequests.values()) {
        if (
          existing.sourceTenantId === sourceTenantId &&
          existing.sourceLocationId === loc.id &&
          existing.targetTenantId === targetTenantId &&
          (existing.status === 'pending' || existing.status === 'approved')
        ) {
          throw new Error(
            existing.status === 'approved'
              ? `"${loc.name}" is already approved in ${targetBucket.tenant.displayName}.`
              : `"${loc.name}" already has a pending request to join ${targetBucket.tenant.displayName}.`,
          );
        }
      }

      const email = input.ownerEmail.trim().toLowerCase();
      if (!email || !email.includes('@')) {
        throw new Error('A valid owner email is required.');
      }

      const id = `join-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const record: OrganizationJoinRequest = {
        id,
        targetTenantId,
        targetTenantName: targetBucket.tenant.displayName,
        sourceTenantId,
        sourceLocationId: loc.id,
        businessName: loc.name,
        businessCity: loc.city,
        businessState: loc.state,
        businessAddress: loc.address,
        businessWebsite: loc.website,
        businessMission: loc.mission,
        businessType: loc.type,
        businessLat: loc.lat,
        businessLng: loc.lng,
        businessPhoto: loc.photo,
        ownerUid: input.ownerUid,
        ownerEmail: email,
        ownerDisplayName: sanitizePlainText(input.ownerDisplayName, 120) || email,
        note: sanitizePlainText(input.note ?? '', 500),
        status: 'pending',
        createdAt: new Date().toISOString(),
        reviewedAt: null,
      };
      joinRequests.set(id, record);
      return record;
    },

    async listOrganizationJoinRequestsForTenant(
      targetTenantId: string,
      opts?: { status?: JoinRequestStatus },
    ): Promise<OrganizationJoinRequest[]> {
      const resolved = resolveTenantId(targetTenantId);
      const all = [...joinRequests.values()].filter((r) => r.targetTenantId === resolved);
      return opts?.status ? all.filter((r) => r.status === opts.status) : all;
    },

    async listOrganizationJoinRequestsByOwner(
      ownerUid: string,
      sourceTenantId?: string,
    ): Promise<OrganizationJoinRequest[]> {
      const resolvedSource = sourceTenantId ? resolveTenantId(sourceTenantId) : null;
      return [...joinRequests.values()].filter(
        (r) =>
          r.ownerUid === ownerUid &&
          (resolvedSource === null || r.sourceTenantId === resolvedSource),
      );
    },

    async approveOrganizationJoin(
      targetTenantId: string,
      requestId: string,
    ): Promise<{ request: OrganizationJoinRequest; location: Location }> {
      assertWritable(getEnv());
      const resolved = resolveTenantId(targetTenantId);
      const req = joinRequests.get(requestId);
      if (!req || req.targetTenantId !== resolved) {
        throw new Error(`Join request "${requestId}" not found for this organization.`);
      }
      if (req.status !== 'pending') {
        throw new Error(`Join request "${requestId}" has already been ${req.status}.`);
      }
      const targetBucket = ensureBucket(resolved);
      const existingSlugs = new Set([...targetBucket.locations.values()].map((l) => l.slug));
      const slugBase = req.businessCity
        ? `${req.businessName} ${req.businessCity}`
        : req.businessName;
      const slug = generateUniqueSlug(slugBase, existingSlugs);
      const newLocId = `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const location = LocationSchema.parse({
        schemaVersion: CURRENT_SCHEMA_VERSION,
        id: newLocId,
        name: req.businessName,
        slug,
        address: req.businessAddress,
        city: req.businessCity,
        state: req.businessState,
        lat: req.businessLat,
        lng: req.businessLng,
        website: req.businessWebsite,
        mission: req.businessMission,
        populationsServed: [],
        hiringModel: null,
        photo: req.businessPhoto,
        type: req.businessType || 'coffee-shop',
        featured: false,
        lastModified: new Date().toISOString(),
        status: 'Approved',
        ownerUid: req.ownerUid,
        pendingDraft: null,
      });
      targetBucket.locations.set(location.id, location);

      // Ensure the business owner is registered as a member of the target organization.
      let existingMember: TenantMember | undefined;
      for (const m of targetBucket.members.values()) {
        if (m.email === req.ownerEmail) {
          existingMember = m;
          break;
        }
      }
      if (existingMember) {
        if (!existingMember.locationIds.includes(location.id)) {
          existingMember.locationIds = [...existingMember.locationIds, location.id];
        }
      } else {
        const memId = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        targetBucket.members.set(memId, {
          id: memId,
          email: req.ownerEmail,
          displayName: req.ownerDisplayName,
          role: 'business_owner',
          locationIds: [location.id],
          createdAt: new Date().toISOString(),
        });
      }

      const updatedReq: OrganizationJoinRequest = {
        ...req,
        status: 'approved',
        reviewedAt: new Date().toISOString(),
      };
      joinRequests.set(requestId, updatedReq);
      return { request: updatedReq, location };
    },

    async rejectOrganizationJoin(
      targetTenantId: string,
      requestId: string,
    ): Promise<OrganizationJoinRequest> {
      assertWritable(getEnv());
      const resolved = resolveTenantId(targetTenantId);
      const req = joinRequests.get(requestId);
      if (!req || req.targetTenantId !== resolved) {
        throw new Error(`Join request "${requestId}" not found for this organization.`);
      }
      if (req.status !== 'pending') {
        throw new Error(`Join request "${requestId}" has already been ${req.status}.`);
      }
      const updatedReq: OrganizationJoinRequest = {
        ...req,
        status: 'rejected',
        reviewedAt: new Date().toISOString(),
      };
      joinRequests.set(requestId, updatedReq);
      return updatedReq;
    },

    async withdrawOrganizationJoin(requestId: string, ownerUid: string): Promise<boolean> {
      assertWritable(getEnv());
      const req = joinRequests.get(requestId);
      if (!req || req.ownerUid !== ownerUid || req.status !== 'pending') {
        return false;
      }
      return joinRequests.delete(requestId);
    },

    async exportPlatform(): Promise<PlatformExportBundle> {
      const tenantBundles = [...buckets.values()].map((b) =>
        exportTenantBundle(
          b.tenant,
          [...b.types.values()],
          [...b.locations.values()],
          [...b.campaigns.values()],
        ),
      );
      return exportPlatformBundle(tenantBundles);
    },

    async findTenant(tenantId: string): Promise<Tenant | null> {
      return getBucket(tenantId)?.tenant ?? null;
    },

    async getTenant(tenantId: string): Promise<Tenant> {
      return ensureBucket(tenantId).tenant;
    },

    async updateTenantSettings(tenantId: string, patch: Partial<Tenant>): Promise<Tenant> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const merged = TenantSchema.parse({
        ...bucket.tenant,
        ...patch,
        slug: bucket.tenant.slug,
      });
      bucket.tenant = merged;
      return merged;
    },

    async listLocations(tenantId: string): Promise<Location[]> {
      const bucket = getBucket(tenantId);
      return bucket ? [...bucket.locations.values()] : [];
    },

    async upsertLocation(tenantId: string, input: UpsertLocationInput): Promise<Location> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const id = input.id?.trim() || `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = bucket.locations.get(id);
      const existingSlugs = new Set(
        [...bucket.locations.values()].filter((l) => l.id !== id).map((l) => l.slug),
      );
      const cityVal = input.city ?? existing?.city ?? '';
      const slugBase = cityVal ? `${input.name} ${cityVal}` : input.name;
      const slug =
        input.slug ??
        existing?.slug ??
        generateUniqueSlug(slugBase, existingSlugs);

      const lat = input.lat !== undefined ? input.lat : (existing?.lat ?? null);
      const lng = input.lng !== undefined ? input.lng : (existing?.lng ?? null);

      const record = LocationSchema.parse({
        schemaVersion: CURRENT_SCHEMA_VERSION,
        id,
        name: sanitizePlainText(input.name, 200),
        slug,
        address: sanitizePlainText(input.address ?? existing?.address ?? '', 300),
        city: sanitizePlainText(input.city ?? existing?.city ?? '', 100),
        state: sanitizePlainText(input.state ?? existing?.state ?? '', 100),
        lat,
        lng,
        website:
          input.website !== undefined
            ? sanitizeHttpUrl(input.website)
            : (existing?.website ?? null),
        mission: sanitizePlainText(input.mission ?? existing?.mission ?? '', 2000),
        populationsServed: input.populationsServed ?? existing?.populationsServed ?? [],
        hiringModel:
          input.hiringModel !== undefined
            ? (input.hiringModel === null ? null : sanitizePlainText(input.hiringModel, 200))
            : (existing?.hiringModel ?? null),
        photo: input.photo !== undefined ? input.photo : (existing?.photo ?? null),
        type: input.type ?? input.types?.[0] ?? existing?.type ?? 'coffee-shop',
        types:
          input.types && input.types.length > 0
            ? [...new Set([input.type ?? input.types[0], ...input.types])]
            : input.type
              ? [input.type]
              : (existing?.types ?? [existing?.type ?? 'coffee-shop']),
        featured: input.featured ?? existing?.featured ?? false,
        lastModified: new Date().toISOString(),
        status: input.status ?? existing?.status ?? 'Approved',
        ownerUid: input.ownerUid !== undefined ? input.ownerUid : (existing?.ownerUid ?? null),
        pendingDraft: null,
      });

      bucket.locations.set(id, record);
      return record;
    },

    async deleteLocation(tenantId: string, id: string): Promise<boolean> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      bucket.drafts.delete(id);
      return bucket.locations.delete(id);
    },

    async listTypes(tenantId: string): Promise<LocationType[]> {
      const bucket = getBucket(tenantId);
      return bucket ? [...bucket.types.values()] : [];
    },

    async upsertType(tenantId: string, input: LocationType): Promise<LocationType> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const parsed = LocationTypeSchema.parse(input);
      bucket.types.set(parsed.key, parsed);
      return parsed;
    },

    async deleteType(tenantId: string, key: string): Promise<boolean> {
      assertWritable(getEnv());
      return ensureBucket(tenantId).types.delete(key);
    },

    async listDrafts(tenantId: string): Promise<PendingDraftView[]> {
      const bucket = getBucket(tenantId);
      if (!bucket) return [];
      return [...bucket.drafts.values()].map((draft) => {
        const live = bucket.locations.get(draft.locationId) ?? null;
        return {
          locationId: draft.locationId,
          live,
          draft,
          diff: computeDraftDiff(live, draft),
        };
      });
    },

    async submitDraft(tenantId: string, input: SubmitDraftInput): Promise<LocationDraft> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const parsed = LocationDraftSchema.parse({
        ...input,
        name: input.name !== undefined ? sanitizePlainText(input.name, 200) : undefined,
        address: input.address !== undefined ? sanitizePlainText(input.address, 300) : undefined,
        city: input.city !== undefined ? sanitizePlainText(input.city, 100) : undefined,
        state: input.state !== undefined ? sanitizePlainText(input.state, 100) : undefined,
        website: input.website !== undefined ? sanitizeHttpUrl(input.website) : undefined,
        mission: input.mission !== undefined ? sanitizePlainText(input.mission, 2000) : undefined,
        note: input.note !== undefined ? sanitizePlainText(input.note, 500) : undefined,
        submittedAt: new Date().toISOString(),
      });
      bucket.drafts.set(parsed.locationId, parsed);
      return parsed;
    },

    async approveDraft(tenantId: string, locationId: string): Promise<Location> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const draft = bucket.drafts.get(locationId);
      if (!draft) {
        throw new Error(`No pending draft found for location "${locationId}".`);
      }
      const live = bucket.locations.get(locationId) ?? null;
      const existingSlugs = new Set(
        [...bucket.locations.values()].filter((l) => l.id !== locationId).map((l) => l.slug),
      );
      const approved = applyDraftToLocation(live, draft, existingSlugs);
      bucket.locations.set(approved.id, approved);
      bucket.drafts.delete(locationId);
      return approved;
    },

    async rejectDraft(tenantId: string, locationId: string): Promise<boolean> {
      assertWritable(getEnv());
      return ensureBucket(tenantId).drafts.delete(locationId);
    },

    async listMembers(tenantId: string): Promise<TenantMember[]> {
      const bucket = getBucket(tenantId);
      return bucket ? [...bucket.members.values()] : [];
    },

    async upsertMember(tenantId: string, input: UpsertMemberInput): Promise<TenantMember> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const email = input.email.trim().toLowerCase();
      if (!email || !email.includes('@')) {
        throw new Error('A valid member email is required.');
      }
      const displayName = input.displayName.trim();
      if (!displayName) {
        throw new Error('Member displayName is required.');
      }
      const id =
        input.id?.trim() || `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = bucket.members.get(id);
      const record: TenantMember = {
        id,
        email,
        displayName,
        role: input.role,
        locationIds: input.locationIds ?? existing?.locationIds ?? [],
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      bucket.members.set(id, record);
      return record;
    },

    async removeMember(tenantId: string, id: string): Promise<boolean> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const target = bucket.members.get(id);
      if (!target) return false;
      if (target.role === 'tenant_admin') {
        let adminCount = 0;
        for (const m of bucket.members.values()) {
          if (m.role === 'tenant_admin') adminCount += 1;
        }
        if (adminCount <= 1) {
          throw new Error('Cannot remove the last remaining directory admin.');
        }
      }
      return bucket.members.delete(id);
    },

    async listCampaigns(tenantId: string, locationId?: string): Promise<Campaign[]> {
      const bucket = getBucket(tenantId);
      if (!bucket) return [];
      const all = [...bucket.campaigns.values()];
      return locationId ? all.filter((c) => c.locationId === locationId) : all;
    },

    async findCampaignByCode(tenantId: string, code: string): Promise<Campaign | null> {
      const target = code.trim().toLowerCase();
      if (!target) return null;
      const bucket = getBucket(tenantId);
      if (!bucket) return null;
      for (const camp of bucket.campaigns.values()) {
        if (camp.code === target) return camp;
      }
      return null;
    },

    async upsertCampaign(tenantId: string, input: UpsertCampaignInput): Promise<Campaign> {
      assertWritable(getEnv());
      const bucket = ensureBucket(tenantId);
      const id =
        input.id?.trim() || `camp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = bucket.campaigns.get(id);
      const code = slugifyName(input.code?.trim() || input.name);

      for (const other of bucket.campaigns.values()) {
        if (other.id !== id && other.code === code) {
          throw new Error(`Campaign code "${code}" is already in use in this tenant.`);
        }
      }

      const record = CampaignSchema.parse({
        schemaVersion: CURRENT_SCHEMA_VERSION,
        id,
        locationId: input.locationId,
        locationSlug: input.locationSlug,
        name: input.name.trim(),
        code,
        active: input.active ?? existing?.active ?? true,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      });
      bucket.campaigns.set(id, record);
      return record;
    },

    async deleteCampaign(tenantId: string, id: string): Promise<boolean> {
      assertWritable(getEnv());
      return ensureBucket(tenantId).campaigns.delete(id);
    },

    async exportTenant(tenantId: string, format: 'json' | 'csv'): Promise<string> {
      const resolved = resolveTenantId(tenantId);
      const bucket = ensureBucket(resolved);
      const locations = [...bucket.locations.values()];
      if (format === 'csv') {
        return exportLocationsCsv(locations);
      }
      const bundle = exportTenantBundle(
        bucket.tenant,
        [...bucket.types.values()],
        locations,
        [...bucket.campaigns.values()],
      );
      return JSON.stringify(bundle, null, 2);
    },

    async importTenant(
      tenantId: string,
      bundle: unknown,
      opts: { dryRun?: boolean } = {},
    ): Promise<{ valid: boolean; locationCount: number; plan?: TenantImportPlan; error?: string }> {
      const resolved = resolveTenantId(tenantId);
      const existingBucket = getBucket(resolved);
      const existingLocations = existingBucket ? [...existingBucket.locations.values()] : [];
      let plan: TenantImportPlan;
      try {
        plan =
          typeof bundle === 'string'
            ? planTenantImport(bundle, existingLocations)
            : planTenantImportObject(bundle, existingLocations);
      } catch (err) {
        return {
          valid: false,
          locationCount: 0,
          error: (err as Error).message,
        };
      }

      if (opts.dryRun) {
        return {
          valid: true,
          locationCount: plan.bundle.locations.length,
          plan,
        };
      }

      assertWritable(getEnv());
      const bucket = ensureBucket(resolved);
      bucket.tenant = { ...plan.bundle.tenant, slug: resolved };

      const existingIdBySlug = new Map(
        [...bucket.locations.values()].map((l) => [l.slug, l.id]),
      );
      for (const loc of plan.bundle.locations) {
        const prevId = existingIdBySlug.get(loc.slug);
        if (prevId && prevId !== loc.id) {
          bucket.locations.delete(prevId);
        }
        bucket.locations.set(loc.id, loc);
        existingIdBySlug.set(loc.slug, loc.id);
      }
      for (const t of plan.bundle.types) {
        bucket.types.set(t.key, t);
      }
      for (const camp of plan.bundle.campaigns) {
        bucket.campaigns.set(camp.id, camp);
      }
      return {
        valid: true,
        locationCount: plan.bundle.locations.length,
        plan,
      };
    },
  };
}

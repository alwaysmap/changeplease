// Runtime schemas + derived TypeScript types for the data layer (Zod 4).
//
// All schemas are additive-only and use `z.looseObject(...)` so older/newer
// revisions can safely read the same Firestore documents without stripping
// deprecated or forward-compatible fields.

import { z } from 'zod';
import { hasIcon } from '../lib/location-type-icons';

export const CURRENT_SCHEMA_VERSION = 1;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export const LocationStatusSchema = z.preprocess(
  (val) => (typeof val === 'string' ? capitalize(val) : val),
  z.enum(['Approved', 'Soon', 'Hidden', 'Pending']),
);

export const LocationSchema = z
  .looseObject({
    schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
    id: z.string(),
    name: z.string().min(1, 'name is required'),
    slug: z.string().regex(SLUG_RE, 'slug must be lowercase kebab-case'),
    address: z.string(),
    city: z.string(),
    state: z.string(),
    lat: z.number('lat must be a finite number').min(-90).max(90).nullable(),
    lng: z.number('lng must be a finite number').min(-180).max(180).nullable(),
    website: z.string().nullable(),
    mission: z.string(),
    populationsServed: z.array(z.string()),
    hiringModel: z.string().nullable(),
    photo: z.object({ url: z.string() }).nullable(),
    type: z.string(),
    types: z.array(z.string()).optional(),
    featured: z.boolean(),
    lastModified: z.string().nullable(),
    status: LocationStatusSchema,
    ownerUid: z.string().nullable().default(null),
    ownerUids: z.array(z.string()).optional(),
    pendingDraft: z.record(z.string(), z.unknown()).nullable().default(null),
  })
  .refine((doc) => (doc.lat === null) === (doc.lng === null), {
    message: 'lat and lng must either both be finite numbers or both be null',
    path: ['lat'],
  });

export const LocationTypeSchema = z.looseObject({
  schemaVersion: z.number().int().positive().optional(),
  key: z.string().regex(SLUG_RE, 'type key must be lowercase kebab-case'),
  label: z.string().min(1, 'label is required'),
  color: z.string().regex(HEX_COLOR_RE, 'color must be #RRGGBB'),
  icon: z.string().refine(hasIcon, {
    error: (iss) =>
      `unknown icon slug "${String(iss.input)}". Check src/lib/location-type-icons.ts for available slugs.`,
  }),
});

export const StorySchema = z.looseObject({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  id: z.string(),
  title: z.string().min(1),
  body: z.string(),
  photos: z.array(z.object({ url: z.string() })).default([]),
  location: z.string(),
  status: LocationStatusSchema,
  publishedAt: z.string().nullable(),
});

export const TenantModeSchema = z.enum(['single', 'coalition']);
export const ReleaseChannelSchema = z.enum(['stable', 'latest']);

export const TenantSchema = z.looseObject({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  slug: z.string().regex(SLUG_RE, 'tenant slug must be lowercase kebab-case'),
  displayName: z.string().min(1, 'displayName is required'),
  mode: TenantModeSchema.default('coalition'),
  defaultCenter: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  defaultZoom: z.number().min(1).max(20).default(11),
  releaseChannel: ReleaseChannelSchema.default('stable'),
  listedPublicly: z.boolean().default(false),
  aboutText: z.string().default(''),
  websiteUrl: z.string().nullable().default(null),
  heroGraphic: z.object({ url: z.string() }).nullable().default(null),
  themePreset: z.string().nullable().optional(),
  createdAt: z.string().nullable().default(null),
});

// Zero coupons: pure lightweight event/source QR campaign tracking.
export const CampaignSchema = z.looseObject({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  id: z.string(),
  locationId: z.string().min(1),
  locationSlug: z.string().regex(SLUG_RE),
  name: z.string().min(1),
  code: z.string().regex(SLUG_RE),
  active: z.boolean().default(true),
  createdAt: z.string().nullable().default(null),
});

export type Location = z.infer<typeof LocationSchema>;
export type LocationStatus = z.infer<typeof LocationStatusSchema>;
export type LocationType = z.infer<typeof LocationTypeSchema>;
export type Story = z.infer<typeof StorySchema>;
export type Tenant = z.infer<typeof TenantSchema>;
export type TenantMode = z.infer<typeof TenantModeSchema>;
export type ReleaseChannel = z.infer<typeof ReleaseChannelSchema>;
export type Campaign = z.infer<typeof CampaignSchema>;

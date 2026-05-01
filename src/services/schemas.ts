// Runtime schemas + derived TypeScript types for the data layer.
//
// Single source of truth for shape validation across all DataSource adapters
// (SheetSource, FixtureSource, future DirectusSource). When a field is renamed
// or removed, schema parse failures surface as a single clear error rather than
// silently dropping rows.
//
// Status case-normalization: we accept both lowercase ("approved", from
// Directus per origin R4) and capitalized ("Approved", from the current Sheet
// + fixtures) and normalize to capitalized. This matches the existing Astro
// consumer code (filterLocations, [slug].astro) without forcing a per-fixture
// migration in U2; the lowercase Directus enum is handled transparently when
// DirectusSource ships in U6.

import { z } from 'zod';
import { hasIcon } from '../lib/location-type-icons';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Capitalize the first letter, lowercase the rest: "approved" -> "Approved".
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export const LocationStatusSchema = z.preprocess(
  (val) => (typeof val === 'string' ? capitalize(val) : val),
  z.enum(['Approved', 'Soon', 'Hidden', 'Pending']),
);

export const LocationSchema = z.object({
  id: z.string(),
  name: z.string().min(1, 'name is required'),
  slug: z.string().regex(SLUG_RE, 'slug must be lowercase kebab-case'),
  address: z.string(),
  city: z.string(),
  state: z.string(),
  lat: z.number().finite('lat must be a finite number'),
  lng: z.number().finite('lng must be a finite number'),
  website: z.string().nullable(),
  mission: z.string(),
  populationsServed: z.array(z.string()),
  hiringModel: z.string().nullable(),
  photo: z.object({ url: z.string() }).nullable(),
  type: z.string(),
  featured: z.boolean(),
  lastModified: z.string().nullable(),
  status: LocationStatusSchema,
});

export const LocationTypeSchema = z.object({
  key: z.string().regex(SLUG_RE, 'type key must be lowercase kebab-case'),
  label: z.string().min(1, 'label is required'),
  color: z.string().regex(HEX_COLOR_RE, 'color must be #RRGGBB'),
  icon: z.string().refine(hasIcon, (val) => ({
    message: `unknown icon slug "${val}". Check src/lib/location-type-icons.ts for available slugs.`,
  })),
});

// Stories collection: schema-only in v1 (rendering deferred to v1.5).
// Defined here so the DataSource interface can declare fetchStories() and
// future adapters (DirectusSource in U6) can validate against this shape.
export const StorySchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  body: z.string(), // rich text source format (HTML or Markdown — Directus controls)
  photos: z.array(z.object({ url: z.string() })).default([]),
  location: z.string(), // parent Location slug
  status: LocationStatusSchema,
  publishedAt: z.string().nullable(),
});

// Derived TypeScript types — single source of truth.
export type Location = z.infer<typeof LocationSchema>;
export type LocationStatus = z.infer<typeof LocationStatusSchema>;
export type LocationType = z.infer<typeof LocationTypeSchema>;
export type Story = z.infer<typeof StorySchema>;

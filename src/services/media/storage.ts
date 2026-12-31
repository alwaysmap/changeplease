// Pluggable, tenant-scoped MediaStore for business photo uploads.
//
// Enforces:
//   - Strict tenant key prefixing (`tenants/{tenantId}/locations/{locationId}/...`)
//   - MIME allowlist (JPEG/PNG/WebP only — never SVG) + magic-byte sniffing + 5 MB cap
//   - Platform read-only freeze via `assertWritable(env)`
//   - Cross-tenant read & delete isolation

import { randomBytes } from 'node:crypto';
import { validateImageUpload } from '../../lib/security';
import { resolveTenantId } from '../../lib/tenant-slugs';
import { assertWritable } from '../portability';

export interface UploadedMedia {
  key: string;
  url: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
}

export interface StoredMediaObject {
  key: string;
  bytes: Uint8Array;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface MediaStore {
  uploadLocationPhoto(
    tenantId: string,
    locationId: string,
    bytes: Uint8Array,
    declaredMimeType: string,
  ): Promise<UploadedMedia>;
  getObject(tenantId: string, key: string): Promise<StoredMediaObject | null>;
  deleteObject(tenantId: string, key: string): Promise<boolean>;
}

export interface MemoryMediaStoreOptions {
  env?: Record<string, string | undefined>;
}

function tenantPrefix(tenantId: string): string {
  return `tenants/${resolveTenantId(tenantId)}/`;
}

function safeSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) throw new Error('Invalid locationId for media key.');
  return cleaned;
}

export function createMemoryMediaStore(options: MemoryMediaStoreOptions = {}): MediaStore {
  const objects = new Map<string, StoredMediaObject>();
  const getEnv = () => options.env ?? process.env;

  return {
    async uploadLocationPhoto(
      tenantId: string,
      locationId: string,
      bytes: Uint8Array,
      declaredMimeType: string,
    ): Promise<UploadedMedia> {
      assertWritable(getEnv());
      const resolved = resolveTenantId(tenantId);
      const locSeg = safeSegment(locationId);
      const validated = validateImageUpload(bytes, declaredMimeType);
      const token = randomBytes(8).toString('hex');
      const relativePath = `locations/${locSeg}/${token}.${validated.ext}`;
      const key = `tenants/${resolved}/${relativePath}`;

      objects.set(key, {
        key,
        bytes: new Uint8Array(bytes),
        mimeType: validated.mimeType,
      });

      return {
        key,
        url: `/api/${encodeURIComponent(resolved)}/media/${relativePath}`,
        mimeType: validated.mimeType,
        sizeBytes: bytes.byteLength,
      };
    },

    async getObject(tenantId: string, key: string): Promise<StoredMediaObject | null> {
      const prefix = tenantPrefix(tenantId);
      const normalized = key.startsWith(prefix) ? key : `${prefix}${key.replace(/^\/+/, '')}`;
      if (!normalized.startsWith(prefix)) return null;
      return objects.get(normalized) ?? null;
    },

    async deleteObject(tenantId: string, key: string): Promise<boolean> {
      assertWritable(getEnv());
      const prefix = tenantPrefix(tenantId);
      const normalized = key.startsWith(prefix) ? key : `${prefix}${key.replace(/^\/+/, '')}`;
      if (!normalized.startsWith(prefix)) return false;
      return objects.delete(normalized);
    },
  };
}

export const mediaStore: MediaStore = createMemoryMediaStore();

// Pluggable, tenant-scoped MediaStore for business photo uploads.
//
// Enforces:
//   - Strict tenant key prefixing (`tenants/{tenantId}/locations/{locationId}/...`)
//   - MIME allowlist (JPEG/PNG/WebP only — never SVG) + magic-byte sniffing + 5 MB cap
//   - Bounded LRU memory cap (`maxEntries` / `maxTotalBytes`) in the in-memory adapter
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
  maxEntries?: number;
  maxTotalBytes?: number;
}

const DEFAULT_MAX_ENTRIES = 200;
const DEFAULT_MAX_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MB

function tenantPrefix(tenantId: string): string {
  return `tenants/${resolveTenantId(tenantId)}/`;
}

function safeSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) throw new Error('Invalid locationId for media key.');
  return cleaned;
}

/**
 * Pure helper that normalizes a media key under `tenants/<tenantId>/` while
 * strictly rejecting path traversal (`..`, `.`), backslashes, and empty segments.
 */
export function normalizeTenantMediaKey(tenantId: string, rawKey: string): string | null {
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.includes('\\')) return null;
  const prefix = tenantPrefix(tenantId);
  const relative = trimmed.startsWith(prefix)
    ? trimmed.slice(prefix.length)
    : trimmed.replace(/^\/+/, '');
  if (!relative) return null;
  const segments = relative.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    return null;
  }
  return `${prefix}${segments.join('/')}`;
}

export function createMemoryMediaStore(options: MemoryMediaStoreOptions = {}): MediaStore {
  const objects = new Map<string, StoredMediaObject>();
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  let totalBytes = 0;
  const getEnv = () => options.env ?? process.env;

  function evictIfNeeded() {
    while (objects.size > maxEntries || totalBytes > maxTotalBytes) {
      const oldestKey = objects.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = objects.get(oldestKey);
      if (oldest) totalBytes -= oldest.bytes.byteLength;
      objects.delete(oldestKey);
    }
  }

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

      const copy = new Uint8Array(bytes);
      const prev = objects.get(key);
      if (prev) {
        totalBytes -= prev.bytes.byteLength;
        objects.delete(key);
      }
      objects.set(key, {
        key,
        bytes: copy,
        mimeType: validated.mimeType,
      });
      totalBytes += copy.byteLength;
      evictIfNeeded();

      return {
        key,
        url: `/api/${encodeURIComponent(resolved)}/media/${relativePath}`,
        mimeType: validated.mimeType,
        sizeBytes: bytes.byteLength,
      };
    },

    async getObject(tenantId: string, key: string): Promise<StoredMediaObject | null> {
      const normalized = normalizeTenantMediaKey(tenantId, key);
      if (!normalized) return null;
      const found = objects.get(normalized);
      if (!found) return null;
      // Refresh LRU insertion order on read
      objects.delete(normalized);
      objects.set(normalized, found);
      return found;
    },

    async deleteObject(tenantId: string, key: string): Promise<boolean> {
      assertWritable(getEnv());
      const normalized = normalizeTenantMediaKey(tenantId, key);
      if (!normalized) return false;
      const found = objects.get(normalized);
      if (!found) return false;
      totalBytes -= found.bytes.byteLength;
      return objects.delete(normalized);
    },
  };
}

export const mediaStore: MediaStore = createMemoryMediaStore();

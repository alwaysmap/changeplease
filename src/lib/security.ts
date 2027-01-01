// Official user-input validation, sanitization, and request security guards.
//
// Every untrusted input (URLs, redirects, text fields, uploaded images, CSV
// export cells, and state-changing API requests) passes through these helpers
// before reaching persistence or HTML rendering.

import { AuthError } from '../services/auth/rbac';
import { resolveTenantId } from './tenant-slugs';

export const MAX_URL_LENGTH = 2048;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

// Strip ASCII control characters except tab (\t), LF (\n), and CR (\r).
// eslint-disable-next-line no-control-regex
const UNSAFE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex
const ANY_CONTROL_RE = /[\u0000-\u001F\u007F]/;

export const BASE_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), payment=()',
};

/**
 * Validate and normalize an optional user-supplied URL.
 * Strictly allows only `http:` and `https:` schemes, rejecting `javascript:`,
 * `data:`, `vbscript:`, `file:`, protocol-relative `//`, and control chars.
 */
export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_URL_LENGTH) {
    throw new Error(`URL exceeds maximum length of ${MAX_URL_LENGTH} characters.`);
  }
  if (ANY_CONTROL_RE.test(trimmed)) {
    throw new Error('URL must be a valid http or https address without control characters.');
  }
  if (trimmed.startsWith('//')) {
    throw new Error('Protocol-relative URLs are not allowed; use http:// or https://.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL must be a valid http:// or https:// address.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL scheme "${parsed.protocol}"; only http and https are allowed.`);
  }
  return parsed.toString();
}

/**
 * Prevent open redirects on `?next=...` login flows by restricting redirects
 * to normalized same-tenant relative paths.
 */
export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  tenantId: string,
  fallback?: string,
): string {
  const resolved = resolveTenantId(tenantId);
  const safeFallback = fallback ?? `/${resolved}/admin`;
  if (!rawNext) return safeFallback;
  const candidate = rawNext.trim();
  if (
    !candidate.startsWith(`/${resolved}/`) ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    candidate.includes('..') ||
    ANY_CONTROL_RE.test(candidate)
  ) {
    return safeFallback;
  }
  return candidate;
}

/**
 * Strip NUL and unsafe control characters from plain text and enforce a hard
 * maximum length.
 */
export function sanitizePlainText(raw: string, maxLength: number): string {
  const cleaned = raw.replace(UNSAFE_CONTROL_RE, '').trim();
  if (cleaned.length > maxLength) {
    throw new Error(`Input exceeds maximum length of ${maxLength} characters.`);
  }
  return cleaned;
}

export interface ValidatedImage {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
}

function matchesPng(b: Uint8Array): boolean {
  return (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  );
}

function matchesJpeg(b: Uint8Array): boolean {
  return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

function matchesWebp(b: Uint8Array): boolean {
  return (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  );
}

/**
 * Validate an uploaded business photo by checking size limit, MIME allowlist
 * (JPEG/PNG/WebP only — never SVG to prevent stored XSS), and actual file
 * header magic bytes so spoofed HTML/scripts are rejected.
 */
export function validateImageUpload(
  bytes: Uint8Array,
  declaredMimeType: string,
): ValidatedImage {
  if (bytes.byteLength === 0) {
    throw new Error('Uploaded image is empty.');
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds maximum size limit of ${MAX_IMAGE_BYTES} bytes.`);
  }

  const mime = declaredMimeType.trim().toLowerCase();
  if (mime === 'image/png') {
    if (!matchesPng(bytes)) throw new Error('File signature does not match PNG magic bytes.');
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    if (!matchesJpeg(bytes)) throw new Error('File signature does not match JPEG magic bytes.');
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (mime === 'image/webp') {
    if (!matchesWebp(bytes)) throw new Error('File signature does not match WebP magic bytes.');
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  throw new Error(
    `Unsupported image type "${declaredMimeType}". Only JPEG, PNG, and WebP are allowed.`,
  );
}

/**
 * Neutralize CSV/spreadsheet formula injection (DDE / Excel / Sheets) by
 * prefixing leading `=`, `+`, `-`, `@`, tab, or CR characters with `'`.
 */
export function neutralizeCsvFormula(cell: string): string {
  if (/^[=+\-@\t\r]/.test(cell)) {
    return `'${cell}`;
  }
  return cell;
}

/**
 * Defense-in-depth CSRF guard for state-changing API endpoints (POST/PATCH/DELETE).
 * If a browser sends an `Origin` header, it must exactly match the request's origin.
 */
export function assertSameOrigin(request: Request): void {
  const originHeader = request.headers.get('origin');
  if (!originHeader) return;
  const reqUrl = new URL(request.url);
  const allowedOrigins = new Set<string>([reqUrl.origin]);

  const forwardedHost = (
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    ''
  )
    .split(',')[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto = (
      request.headers.get('x-forwarded-proto') ??
      reqUrl.protocol.replace(':', '')
    )
      .split(',')[0]
      ?.trim();
    if (forwardedProto === 'http' || forwardedProto === 'https') {
      allowedOrigins.add(`${forwardedProto}://${forwardedHost}`);
    }
  }

  if (!allowedOrigins.has(originHeader)) {
    throw new AuthError(403, 'Forbidden: cross-origin CSRF request rejected.');
  }
}

const TENANT_MEDIA_PATH_RE = /^\/api\/([a-z0-9-]+)\/media\/([a-zA-Z0-9._/-]+)$/;

/**
 * Validate a photo or hero graphic URL. Allows only safe http(s) URLs or
 * relative tenant media API paths (`/api/<slug>/media/...`) with no path
 * traversal (`..`) or control characters. Rejects `javascript:` and `data:`.
 */
function hasControlOrBackslash(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) return true;
  }
  return false;
}

export function sanitizeMediaUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || hasControlOrBackslash(trimmed)) return null;
  if (trimmed.startsWith('/api/')) {
    if (trimmed.includes('..') || !TENANT_MEDIA_PATH_RE.test(trimmed)) return null;
    return trimmed;
  }
  try {
    return sanitizeHttpUrl(trimmed);
  } catch {
    return null;
  }
}

function safeKeySegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80) || 'item';
}

/**
 * Extract and verify that a media key (or `/api/<tenant>/media/<key>` URL)
 * strictly lives under `locations/<safeLocationId>/` within `tenantId` with
 * no `..` traversal or backslash segments. Returns the normalized key or null.
 */
export function parseOwnedMediaKey(
  tenantId: string,
  locationId: string,
  keyOrUrl: string | null | undefined,
): string | null {
  if (typeof keyOrUrl !== 'string' || !locationId.trim()) return null;
  let key = keyOrUrl.trim();
  if (!key || key.includes('\\') || key.includes('..')) return null;

  const urlPrefix = `/api/${encodeURIComponent(tenantId)}/media/`;
  if (key.startsWith(urlPrefix)) {
    key = key.slice(urlPrefix.length);
  }
  const tenantPrefix = `tenants/${tenantId}/`;
  if (key.startsWith(tenantPrefix)) {
    key = key.slice(tenantPrefix.length);
  }

  const segments = key.split('/');
  if (segments.some((s) => !s || s === '.' || s === '..')) return null;

  const expectedPrefix = `locations/${safeKeySegment(locationId)}/`;
  return key.startsWith(expectedPrefix) ? key : null;
}

export interface RateLimiterOptions {
  /** Sliding/fixed window length in milliseconds. */
  windowMs: number;
  /** Maximum requests allowed per key within windowMs. */
  maxRequests: number;
  /** Bounded maximum number of tracked keys in memory. Default: 5,000. */
  maxKeys?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimiter {
  check(key: string, nowMs?: number): RateLimitResult;
}

/**
 * Bounded in-memory rate limiter for public state-changing endpoints (e.g.
 * `/api/enrollments`) to prevent spam floods without external infrastructure.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const windowMs = Math.max(1000, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const maxKeys = options.maxKeys ?? 5000;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key: string, nowMs: number = Date.now()): RateLimitResult {
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= nowMs) {
        if (existing) buckets.delete(key);
        buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
        while (buckets.size > maxKeys) {
          const oldest = buckets.keys().next().value;
          if (oldest === undefined) break;
          buckets.delete(oldest);
        }
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSec: 0,
        };
      }

      if (existing.count >= maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
        };
      }

      existing.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.count),
        retryAfterSec: 0,
      };
    },
  };
}

/**
 * Resolves the canonical public origin (`https://esemaps.org`, etc.) at request
 * time without hardcoding any domain:
 *   1. Runtime `PUBLIC_SITE_URL` env var (if valid http/https URL)
 *   2. Reverse-proxy headers (`X-Forwarded-Proto` + `X-Forwarded-Host` / `Host`)
 *   3. Incoming `request.url` origin (local dev fallback)
 */
export function resolvePublicOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through to request headers
    }
  }

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host')?.trim();
  if (host) {
    const rawProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    const fallbackProto = (() => {
      try {
        return new URL(request.url).protocol.replace(/:$/, '');
      } catch {
        return 'https';
      }
    })();
    const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : fallbackProto;
    try {
      return new URL(`${proto}://${host}`).origin;
    } catch {
      // fall through to request.url
    }
  }

  try {
    return new URL(request.url).origin;
  } catch {
    return 'http://localhost:4321';
  }
}

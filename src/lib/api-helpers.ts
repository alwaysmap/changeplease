import { z } from 'zod';
import type { UpsertLocationInput } from '../services/admin/store';
import { AuthError } from '../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS } from '../services/auth/session';
import { PlatformReadOnlyError } from '../services/portability';

/** Build a JSON response with standard admin security headers. */
export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...ADMIN_SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

/** Parse a request body strictly as a plain JSON object (rejecting null, arrays, and primitives). */
export async function parseJsonObject(request: Request): Promise<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new Error('Invalid JSON request body.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected a JSON object request body.');
  }
  return parsed as Record<string, unknown>;
}

/** Map known domain/validation errors to clean, safe JSON responses. */
export function errorToResponse(err: unknown, fallback = 'Request failed.'): Response {
  if (err instanceof AuthError) {
    return jsonResponse({ error: err.message }, err.status);
  }
  if (err instanceof PlatformReadOnlyError) {
    return jsonResponse({ error: err.message }, 503);
  }
  if (err instanceof z.ZodError) {
    const summary = err.issues
      .map((iss) => (iss.path.length > 0 ? `${iss.path.join('.')}: ${iss.message}` : iss.message))
      .join('; ');
    return jsonResponse({ error: summary || fallback }, 400);
  }
  return jsonResponse({ error: err instanceof Error ? err.message : fallback }, 400);
}

const VALID_STATUSES = new Set(['Approved', 'Soon', 'Hidden', 'Pending']);

/**
 * Parse a location upsert request body without clobbering omitted optional fields.
 * Omitted fields remain `undefined` so `store.upsertLocation` preserves existing values.
 */
export function parseUpsertLocationBody(body: Record<string, unknown>): UpsertLocationInput {
  const input: UpsertLocationInput = {
    name: String(body.name ?? ''),
  };

  if (typeof body.id === 'string' && body.id.trim()) input.id = body.id.trim();
  if (typeof body.slug === 'string' && body.slug.trim()) input.slug = body.slug.trim();
  if (typeof body.address === 'string') input.address = body.address;
  if (typeof body.city === 'string') input.city = body.city;
  if (typeof body.state === 'string') input.state = body.state;
  if (body.lat === null || typeof body.lat === 'number') input.lat = body.lat;
  if (body.lng === null || typeof body.lng === 'number') input.lng = body.lng;
  if (body.website === null) {
    input.website = null;
  } else if (typeof body.website === 'string') {
    input.website = body.website.trim() || null;
  }
  if (typeof body.mission === 'string') input.mission = body.mission;
  if (Array.isArray(body.types)) {
    const cleaned = [
      ...new Set(
        body.types
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ];
    if (cleaned.length > 0) {
      input.types = cleaned;
      if (!input.type) input.type = cleaned[0];
    }
  }
  if (typeof body.type === 'string' && body.type.trim()) {
    input.type = body.type.trim();
    if (input.types && !input.types.includes(input.type)) {
      input.types = [input.type, ...input.types];
    }
  }
  if (typeof body.status === 'string' && VALID_STATUSES.has(body.status)) {
    input.status = body.status as UpsertLocationInput['status'];
  }

  return input;
}

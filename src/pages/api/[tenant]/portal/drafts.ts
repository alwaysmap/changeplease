import type { APIRoute } from 'astro';
import { assertSameOrigin } from '../../../../lib/security';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import { AuthError, assertTenantRole, canEditLocationDraft } from '../../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../../services/auth/session';
import { PlatformReadOnlyError } from '../../../../services/portability';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...ADMIN_SECURITY_HEADERS },
  });
}

export const POST: APIRoute = async ({ params, request }) => {
  const tenantId = resolveTenantId(params.tenant);
  try {
    assertSameOrigin(request);
    const user = assertTenantRole(await getSessionFromRequest(request), tenantId, 'portal');
    const body = (await request.json()) as Record<string, unknown>;
    const store = await getAdminStore();

    const locationId =
      typeof body.locationId === 'string' && body.locationId.trim()
        ? body.locationId.trim()
        : `loc-sub-${Date.now()}`;

    const existing = (await store.listLocations(tenantId)).find((l) => l.id === locationId);
    if (existing && !canEditLocationDraft(user, tenantId, existing)) {
      throw new AuthError(403, 'You do not have permission to edit this business listing.');
    }

    const cleanedTypes = Array.isArray(body.types)
      ? [
          ...new Set(
            body.types
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        ]
      : undefined;
    const primaryType =
      typeof body.type === 'string' && body.type.trim()
        ? body.type.trim()
        : cleanedTypes && cleanedTypes.length > 0
          ? cleanedTypes[0]
          : undefined;
    const lat =
      body.lat === null
        ? null
        : typeof body.lat === 'number' && Number.isFinite(body.lat)
          ? body.lat
          : undefined;
    const lng =
      body.lng === null
        ? null
        : typeof body.lng === 'number' && Number.isFinite(body.lng)
          ? body.lng
          : undefined;

    const draft = await store.submitDraft(tenantId, {
      locationId,
      ownerUid: user.uid,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : undefined,
      address: typeof body.address === 'string' ? body.address : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      state: typeof body.state === 'string' ? body.state : undefined,
      lat,
      lng,
      website:
        typeof body.website === 'string'
          ? body.website.trim() || null
          : undefined,
      mission: typeof body.mission === 'string' ? body.mission : undefined,
      type: primaryType,
      types: cleanedTypes && cleanedTypes.length > 0 ? cleanedTypes : undefined,
      photo:
        body.photoUrl === null
          ? null
          : typeof body.photoUrl === 'string' && body.photoUrl.trim()
            ? { url: body.photoUrl.trim() }
            : undefined,
      note: typeof body.note === 'string' ? body.note.trim() : undefined,
    });

    return json({ ok: true, draft });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

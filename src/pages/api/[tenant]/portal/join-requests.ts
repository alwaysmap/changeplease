import type { APIRoute } from 'astro';
import { assertSameOrigin } from '../../../../lib/security';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import {
  AuthError,
  assertTenantRole,
  canEditLocationDraft,
} from '../../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../../services/auth/session';
import { PlatformReadOnlyError } from '../../../../services/portability';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...ADMIN_SECURITY_HEADERS },
  });
}

export const GET: APIRoute = async ({ params, request }) => {
  try {
    const tenantId = resolveTenantId(params.tenant);
    const user = assertTenantRole(await getSessionFromRequest(request), tenantId, 'portal');
    const store = await getAdminStore();
    const [requests, publicTenants] = await Promise.all([
      store.listOrganizationJoinRequestsByOwner(user.uid, tenantId),
      store.listTenants({ onlyPublic: true }),
    ]);
    const organizations = publicTenants
      .filter((t) => t.mode === 'coalition' && t.slug !== tenantId)
      .map((t) => ({ slug: t.slug, displayName: t.displayName, aboutText: t.aboutText }));
    return json({ requests, organizations });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    return json({ error: (err as Error).message }, 400);
  }
};

export const POST: APIRoute = async ({ params, request }) => {
  try {
    assertSameOrigin(request);
    const tenantId = resolveTenantId(params.tenant);
    const user = assertTenantRole(await getSessionFromRequest(request), tenantId, 'portal');
    const body = (await request.json()) as {
      locationIds?: unknown;
      targetTenantIds?: unknown;
      note?: unknown;
    };

    const locationIds = Array.isArray(body.locationIds)
      ? [...new Set(body.locationIds.map((v) => String(v).trim()).filter(Boolean))]
      : [];
    const targetTenantIds = Array.isArray(body.targetTenantIds)
      ? [...new Set(body.targetTenantIds.map((v) => String(v).trim().toLowerCase()).filter(Boolean))]
      : [];

    if (locationIds.length === 0) {
      return json({ error: 'Select at least one business to submit.' }, 400);
    }
    if (targetTenantIds.length === 0) {
      return json({ error: 'Select at least one organization to request to join.' }, 400);
    }

    const store = await getAdminStore();
    const locations = await store.listLocations(tenantId);
    const locMap = new Map(locations.map((l) => [l.id, l]));

    for (const locId of locationIds) {
      const loc = locMap.get(locId);
      if (!loc) {
        return json({ error: `Business "${locId}" not found in this directory.` }, 404);
      }
      if (!canEditLocationDraft(user, tenantId, loc)) {
        throw new AuthError(403, `Forbidden: you do not own business "${loc.name}".`);
      }
    }

    const note = typeof body.note === 'string' ? body.note : '';
    const created = [];
    const errors: string[] = [];

    for (const locId of locationIds) {
      for (const targetTenantId of targetTenantIds) {
        try {
          const req = await store.requestOrganizationJoin({
            sourceTenantId: tenantId,
            sourceLocationId: locId,
            targetTenantId,
            ownerUid: user.uid,
            ownerEmail: user.email,
            ownerDisplayName: user.displayName,
            note,
          });
          created.push(req);
        } catch (err) {
          errors.push((err as Error).message);
        }
      }
    }

    if (created.length === 0) {
      return json({ error: errors[0] ?? 'Could not submit join request.', errors }, 400);
    }

    return json({ ok: true, created, errors }, 201);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  try {
    assertSameOrigin(request);
    const tenantId = resolveTenantId(params.tenant);
    const user = assertTenantRole(await getSessionFromRequest(request), tenantId, 'portal');
    const body = (await request.json()) as { id?: unknown };
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return json({ error: 'id is required.' }, 400);
    const store = await getAdminStore();
    const removed = await store.withdrawOrganizationJoin(id, user.uid);
    if (!removed) {
      return json({ error: 'Pending join request not found.' }, 404);
    }
    return json({ ok: true, removed: true });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

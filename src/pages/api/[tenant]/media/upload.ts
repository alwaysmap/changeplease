import type { APIRoute } from 'astro';
import { assertSameOrigin, parseOwnedMediaKey } from '../../../../lib/security';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import { AuthError, assertTenantRole, canEditLocationDraft } from '../../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../../services/auth/session';
import { mediaStore } from '../../../../services/media/storage';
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
    const formData = await request.formData();
    const locationId = String(formData.get('locationId') ?? '').trim() || 'pending';
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return json({ error: 'A photo file is required.' }, 400);
    }

    const store = await getAdminStore();
    const existing = (await store.listLocations(tenantId)).find((l) => l.id === locationId);
    if (existing && !canEditLocationDraft(user, tenantId, existing)) {
      throw new AuthError(403, 'You do not have permission to upload photos for this business.');
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await mediaStore.uploadLocationPhoto(
      tenantId,
      locationId,
      bytes,
      file.type || 'application/octet-stream',
    );
    return json({ ok: true, media: uploaded });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  try {
    const tenantId = resolveTenantId(params.tenant);
    assertSameOrigin(request);
    const user = assertTenantRole(await getSessionFromRequest(request), tenantId, 'portal');
    const body = (await request.json()) as { locationId?: string; key?: string; url?: string };
    const locationId = typeof body.locationId === 'string' ? body.locationId.trim() : '';
    const isAdmin = user.role === 'tenant_admin' || user.role === 'super_admin';

    if (!locationId && !isAdmin) {
      throw new AuthError(403, 'A locationId is required to remove photos.');
    }

    const store = await getAdminStore();
    const existing = locationId
      ? (await store.listLocations(tenantId)).find((l) => l.id === locationId)
      : undefined;
    if (!isAdmin && (!existing || !canEditLocationDraft(user, tenantId, existing))) {
      throw new AuthError(403, 'You do not have permission to remove photos for this business.');
    }

    const rawKeyOrUrl =
      (typeof body.key === 'string' && body.key.trim()) ||
      (typeof body.url === 'string' ? body.url.trim() : '');

    if (rawKeyOrUrl) {
      if (isAdmin && !locationId) {
        await mediaStore.deleteObject(tenantId, rawKeyOrUrl);
      } else {
        const ownedKey = parseOwnedMediaKey(tenantId, locationId, rawKeyOrUrl);
        if (!ownedKey) {
          throw new AuthError(403, 'Media key does not belong to this business.');
        }
        await mediaStore.deleteObject(tenantId, ownedKey);
      }
    }

    // Only directory admins mutate the live listing directly; business owners submit drafts.
    if (existing && isAdmin) {
      await store.upsertLocation(tenantId, {
        id: existing.id,
        name: existing.name,
        photo: null,
      });
    }

    return json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

import type { APIRoute } from 'astro';
import { assertSameOrigin } from '../../../../lib/security';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import { AuthError, assertTenantRole } from '../../../../services/auth/rbac';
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
    const user = await getSessionFromRequest(request);
    assertTenantRole(user, tenantId, 'admin');
    const body = (await request.json()) as Record<string, unknown>;
    const store = await getAdminStore();
    const location = await store.upsertLocation(tenantId, {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
      name: String(body.name ?? ''),
      address: typeof body.address === 'string' ? body.address : '',
      city: typeof body.city === 'string' ? body.city : '',
      state: typeof body.state === 'string' ? body.state : '',
      lat: typeof body.lat === 'number' ? body.lat : null,
      lng: typeof body.lng === 'number' ? body.lng : null,
      website: typeof body.website === 'string' && body.website.trim() ? body.website.trim() : null,
      mission: typeof body.mission === 'string' ? body.mission : '',
      type: typeof body.type === 'string' && body.type.trim() ? body.type.trim() : 'coffee-shop',
      status:
        body.status === 'Approved' ||
        body.status === 'Soon' ||
        body.status === 'Hidden' ||
        body.status === 'Pending'
          ? body.status
          : 'Approved',
    });
    return json({ ok: true, location });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  const tenantId = resolveTenantId(params.tenant);
  try {
    assertSameOrigin(request);
    const user = await getSessionFromRequest(request);
    assertTenantRole(user, tenantId, 'admin');
    const body = (await request.json()) as { id?: string };
    if (!body.id) return json({ error: 'id is required.' }, 400);
    const store = await getAdminStore();
    const removed = await store.deleteLocation(tenantId, body.id);
    return json({ ok: true, removed });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

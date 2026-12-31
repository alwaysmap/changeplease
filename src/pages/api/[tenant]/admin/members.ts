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
    const role = body.role === 'tenant_admin' ? 'tenant_admin' : 'business_owner';
    const locationIds = Array.isArray(body.locationIds)
      ? body.locationIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
    const member = await store.upsertMember(tenantId, {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
      email: String(body.email ?? ''),
      displayName: String(body.displayName ?? ''),
      role,
      locationIds,
    });
    return json({ ok: true, member });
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
    const removed = await store.removeMember(tenantId, body.id);
    return json({ ok: true, removed });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

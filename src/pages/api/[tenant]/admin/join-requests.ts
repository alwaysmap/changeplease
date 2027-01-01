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

export const GET: APIRoute = async ({ params, request }) => {
  try {
    const tenantId = resolveTenantId(params.tenant);
    assertTenantRole(await getSessionFromRequest(request), tenantId, 'admin');
    const store = await getAdminStore();
    const url = new URL(request.url);
    const statusParam = url.searchParams.get('status');
    const status =
      statusParam === 'pending' || statusParam === 'approved' || statusParam === 'rejected'
        ? statusParam
        : undefined;
    const requests = await store.listOrganizationJoinRequestsForTenant(tenantId, { status });
    return json({ requests });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    return json({ error: (err as Error).message }, 400);
  }
};

export const POST: APIRoute = async ({ params, request }) => {
  try {
    assertSameOrigin(request);
    const tenantId = resolveTenantId(params.tenant);
    assertTenantRole(await getSessionFromRequest(request), tenantId, 'admin');
    const body = (await request.json()) as { action?: unknown; id?: unknown };
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return json({ error: 'id is required.' }, 400);
    const store = await getAdminStore();
    if (body.action === 'approve') {
      const result = await store.approveOrganizationJoin(tenantId, id);
      return json({ ok: true, ...result });
    }
    if (body.action === 'reject') {
      const updated = await store.rejectOrganizationJoin(tenantId, id);
      return json({ ok: true, request: updated });
    }
    return json({ error: 'action must be "approve" or "reject".' }, 400);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

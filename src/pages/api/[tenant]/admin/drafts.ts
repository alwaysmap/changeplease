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
    const body = (await request.json()) as { action?: string; locationId?: string };
    const locationId = typeof body.locationId === 'string' ? body.locationId.trim() : '';
    if (!locationId) return json({ error: 'locationId is required.' }, 400);

    const store = await getAdminStore();
    if (body.action === 'approve') {
      const location = await store.approveDraft(tenantId, locationId);
      return json({ ok: true, status: 'approved', location });
    }
    if (body.action === 'reject') {
      const removed = await store.rejectDraft(tenantId, locationId);
      return json({ ok: true, status: 'rejected', removed });
    }
    return json({ error: 'action must be "approve" or "reject".' }, 400);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

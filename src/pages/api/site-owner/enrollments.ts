import type { APIRoute } from 'astro';
import { assertSameOrigin } from '../../../lib/security';
import { getAdminStore } from '../../../services/admin';
import { AuthError, assertSuperAdmin } from '../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../services/auth/session';
import { PlatformReadOnlyError } from '../../../services/portability';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...ADMIN_SECURITY_HEADERS },
  });
}

export const GET: APIRoute = async ({ request }) => {
  try {
    assertSuperAdmin(await getSessionFromRequest(request));
    const store = await getAdminStore();
    return json({ enrollments: await store.listEnrollments() });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    return json({ error: (err as Error).message }, 400);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
    assertSuperAdmin(await getSessionFromRequest(request));
    const body = (await request.json()) as { action?: string; id?: string };
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return json({ error: 'id is required.' }, 400);
    const store = await getAdminStore();
    if (body.action === 'approve') {
      const tenant = await store.approveEnrollment(id);
      return json({ ok: true, tenant });
    }
    if (body.action === 'reject') {
      const removed = await store.rejectEnrollment(id);
      return json({ ok: true, removed });
    }
    return json({ error: 'action must be "approve" or "reject".' }, 400);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

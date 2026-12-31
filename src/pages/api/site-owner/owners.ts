import type { APIRoute } from 'astro';
import { assertSameOrigin, sanitizePlainText } from '../../../lib/security';
import { getAdminStore } from '../../../services/admin';
import { assertSuperAdmin, AuthError } from '../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../services/auth/session';
import { PlatformReadOnlyError } from '../../../services/portability';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...ADMIN_SECURITY_HEADERS },
  });
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const user = await getSessionFromRequest(request);
    assertSuperAdmin(user);
    const store = await getAdminStore();
    return json({ owners: await store.listSiteOwners() });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    return json({ error: err instanceof Error ? err.message : 'Unable to list site owners.' }, 400);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
    const user = await getSessionFromRequest(request);
    assertSuperAdmin(user);
    const body = (await request.json()) as { email?: string; displayName?: string };
    const email = sanitizePlainText(String(body.email ?? ''), 200).toLowerCase();
    if (!email || !email.includes('@')) {
      return json({ error: 'A valid email address is required.' }, 400);
    }
    const displayName = sanitizePlainText(String(body.displayName ?? ''), 120) || email;
    const store = await getAdminStore();
    const owner = await store.addSiteOwner({ email, displayName });
    return json({ owner }, 201);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: err instanceof Error ? err.message : 'Unable to add site owner.' }, 400);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
    const user = await getSessionFromRequest(request);
    assertSuperAdmin(user);
    const body = (await request.json()) as { id?: string };
    const id = sanitizePlainText(String(body.id ?? ''), 120);
    if (!id) return json({ error: 'Site owner id is required.' }, 400);
    const store = await getAdminStore();
    const removed = await store.removeSiteOwner(id);
    if (!removed) return json({ error: 'Site owner not found.' }, 404);
    return json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: err instanceof Error ? err.message : 'Unable to remove site owner.' }, 400);
  }
};

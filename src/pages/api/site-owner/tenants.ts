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
    return json({ tenants: await store.listTenants() });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    return json({ error: (err as Error).message }, 400);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
    assertSuperAdmin(await getSessionFromRequest(request));
    const body = (await request.json()) as Record<string, unknown>;
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) return json({ error: 'slug is required.' }, 400);
    const store = await getAdminStore();
    const tenant = await store.updateTenantSettings(slug, {
      displayName: typeof body.displayName === 'string' ? body.displayName : slug,
      mode: body.mode === 'single' ? 'single' : 'coalition',
      listedPublicly: Boolean(body.listedPublicly),
    });
    return json({ ok: true, tenant });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
    assertSuperAdmin(await getSessionFromRequest(request));
    const body = (await request.json()) as { slug?: string };
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) return json({ error: 'slug is required.' }, 400);
    const store = await getAdminStore();
    const removed = await store.deleteTenant(slug);
    return json({ ok: true, removed });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

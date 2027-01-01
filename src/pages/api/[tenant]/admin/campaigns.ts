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
    const locationId = String(body.locationId ?? '').trim();
    const locations = await store.listLocations(tenantId);
    const loc = locations.find((l) => l.id === locationId);
    if (!loc) return json({ error: 'Selected business location not found.' }, 404);

    const campaign = await store.upsertCampaign(tenantId, {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
      locationId: loc.id,
      locationSlug: loc.slug,
      name: String(body.name ?? ''),
      code: typeof body.code === 'string' ? body.code : undefined,
      active: typeof body.active === 'boolean' ? body.active : true,
    });
    return json({ ok: true, campaign });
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
    const removed = await store.deleteCampaign(tenantId, body.id);
    return json({ ok: true, removed });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

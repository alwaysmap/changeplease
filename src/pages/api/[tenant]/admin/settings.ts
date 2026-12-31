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
    const patch: Record<string, unknown> = {};
    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      patch.displayName = body.displayName.trim();
    }
    if (body.mode === 'single' || body.mode === 'coalition') {
      patch.mode = body.mode;
    }
    if (body.releaseChannel === 'stable' || body.releaseChannel === 'latest') {
      patch.releaseChannel = body.releaseChannel;
    }
    if (typeof body.defaultZoom === 'number' && Number.isFinite(body.defaultZoom)) {
      patch.defaultZoom = body.defaultZoom;
    }
    if (
      typeof body.defaultLat === 'number' &&
      typeof body.defaultLng === 'number' &&
      Number.isFinite(body.defaultLat) &&
      Number.isFinite(body.defaultLng)
    ) {
      patch.defaultCenter = { lat: body.defaultLat, lng: body.defaultLng };
    }
    const tenant = await store.updateTenantSettings(tenantId, patch);
    return json({ ok: true, tenant });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

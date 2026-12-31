import type { APIRoute } from 'astro';
import {
  errorToResponse,
  jsonResponse,
  parseJsonObject,
  parseUpsertLocationBody,
} from '../../../../lib/api-helpers';
import { assertSameOrigin } from '../../../../lib/security';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import { assertTenantRole } from '../../../../services/auth/rbac';
import { getSessionFromRequest } from '../../../../services/auth/session';

export const POST: APIRoute = async ({ params, request }) => {
  try {
    const tenantId = resolveTenantId(params.tenant);
    assertSameOrigin(request);
    const user = await getSessionFromRequest(request);
    assertTenantRole(user, tenantId, 'admin');
    const body = await parseJsonObject(request);
    const store = await getAdminStore();
    const location = await store.upsertLocation(tenantId, parseUpsertLocationBody(body));
    return jsonResponse({ ok: true, location });
  } catch (err) {
    return errorToResponse(err);
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  try {
    const tenantId = resolveTenantId(params.tenant);
    assertSameOrigin(request);
    const user = await getSessionFromRequest(request);
    assertTenantRole(user, tenantId, 'admin');
    const body = await parseJsonObject(request);
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) return jsonResponse({ error: 'id is required.' }, 400);
    const store = await getAdminStore();
    const removed = await store.deleteLocation(tenantId, id);
    return jsonResponse({ ok: true, removed });
  } catch (err) {
    return errorToResponse(err);
  }
};

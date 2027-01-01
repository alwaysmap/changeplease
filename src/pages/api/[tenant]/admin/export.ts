import type { APIRoute } from 'astro';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import { AuthError, assertTenantRole } from '../../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../../services/auth/session';

export const GET: APIRoute = async ({ params, request, url }) => {
  const tenantId = resolveTenantId(params.tenant);
  try {
    const user = await getSessionFromRequest(request);
    assertTenantRole(user, tenantId, 'admin');
    const format = url.searchParams.get('format') === 'csv' ? 'csv' : 'json';
    const store = await getAdminStore();
    const content = await store.exportTenant(tenantId, format);
    if (format === 'csv') {
      return new Response(content, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${tenantId}-locations.csv"`,
          ...ADMIN_SECURITY_HEADERS,
        },
      });
    }
    // Include top-level tenantId alias alongside tenant.slug for convenience
    const parsed = JSON.parse(content) as Record<string, unknown>;
    return new Response(JSON.stringify({ tenantId, ...parsed }, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${tenantId}-export.json"`,
        ...ADMIN_SECURITY_HEADERS,
      },
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 400;
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status,
      headers: { 'Content-Type': 'application/json', ...ADMIN_SECURITY_HEADERS },
    });
  }
};

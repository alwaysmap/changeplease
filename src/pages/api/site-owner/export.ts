import type { APIRoute } from 'astro';
import { getAdminStore } from '../../../services/admin';
import { AuthError, assertSuperAdmin } from '../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../services/auth/session';

export const GET: APIRoute = async ({ request }) => {
  try {
    assertSuperAdmin(await getSessionFromRequest(request));
    const store = await getAdminStore();
    const bundle = await store.exportPlatform();
    return new Response(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="platform-export.json"',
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

import type { APIRoute } from 'astro';
import { assertSameOrigin, BASE_SECURITY_HEADERS } from '../../lib/security';
import { getAdminStore } from '../../services/admin';
import { AuthError } from '../../services/auth/rbac';
import { PlatformReadOnlyError } from '../../services/portability';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...BASE_SECURITY_HEADERS },
  });
}

export const POST: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as Record<string, unknown>;
    const store = await getAdminStore();
    const enrollment = await store.requestEnrollment({
      slug: String(body.slug ?? ''),
      displayName: String(body.displayName ?? ''),
      mode: body.mode === 'single' ? 'single' : 'coalition',
      contactEmail: String(body.contactEmail ?? ''),
      websiteUrl: typeof body.websiteUrl === 'string' ? body.websiteUrl : null,
      region: typeof body.region === 'string' ? body.region : '',
      listedPublicly: Boolean(body.listedPublicly),
      note: typeof body.note === 'string' ? body.note : '',
    });
    return json({ ok: true, enrollment }, 201);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

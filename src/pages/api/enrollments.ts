import type { APIRoute } from 'astro';
import { createHash, randomBytes } from 'node:crypto';
import { assertSameOrigin, BASE_SECURITY_HEADERS, createRateLimiter } from '../../lib/security';
import { getAdminStore } from '../../services/admin';
import { AuthError } from '../../services/auth/rbac';
import { isFixtureAuthMode } from '../../services/auth/session';
import { PlatformReadOnlyError } from '../../services/portability';
import { extractClientIp } from '../../services/tracking/tracker';

const ENROLLMENT_SALT = randomBytes(16).toString('hex');
const enrollmentLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 10,
  maxKeys: 5000,
});

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...BASE_SECURITY_HEADERS, ...extraHeaders },
  });
}

export const POST: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);

    if (!isFixtureAuthMode()) {
      const ipHash = createHash('sha256')
        .update(`${ENROLLMENT_SALT}|${extractClientIp(request.headers)}`)
        .digest('hex');
      const limit = enrollmentLimiter.check(ipHash);
      if (!limit.allowed) {
        return json(
          { error: 'Too many enrollment requests. Please try again later.' },
          429,
          { 'Retry-After': String(limit.retryAfterSec) },
        );
      }
    }

    const body = (await request.json()) as Record<string, unknown>;

    // Invisible honeypot field: real humans never fill this out; bots do.
    if (typeof body.companyFax === 'string' && body.companyFax.trim().length > 0) {
      return json({ error: 'Invalid submission.' }, 400);
    }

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

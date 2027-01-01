import type { APIRoute } from 'astro';
import { assertSameOrigin } from '../../../lib/security';
import { resolveTenantId } from '../../../lib/tenant-slugs';
import { AuthError, resolvePostLoginRedirect, type SessionUser } from '../../../services/auth/rbac';
import {
  ADMIN_SECURITY_HEADERS,
  createFixtureSessionToken,
  createSessionCookieOptions,
  exchangeFirebaseIdTokenForSession,
  formatSetCookieHeader,
  getSessionFromRequest,
  isFixtureAuthMode,
} from '../../../services/auth/session';

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...ADMIN_SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

export const GET: APIRoute = async ({ request }) => {
  const user = await getSessionFromRequest(request);
  return jsonResponse({ user });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    return jsonResponse({ error: 'Forbidden' }, 403);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const isProd = process.env.NODE_ENV === 'production' && !isFixtureAuthMode();
  const cookieOpts = createSessionCookieOptions(isProd);

  if (isFixtureAuthMode()) {
    const demoRole = body.demoRole;
    const provider = body.provider === 'apple' ? 'apple' : 'google';

    let user: SessionUser;
    if (demoRole === 'super_admin') {
      user = {
        uid: 'demo-super-admin',
        email: 'owner@example.org',
        displayName: 'Site Owner',
        provider,
        role: 'super_admin',
        tenantId: null,
      };
    } else if (demoRole === 'tenant_admin') {
      const tenantId = resolveTenantId(typeof body.tenantId === 'string' ? body.tenantId : undefined);
      user = {
        uid: `demo-admin-${tenantId}`,
        email: `admin@${tenantId}.example.org`,
        displayName: 'Organization Admin',
        provider,
        role: 'tenant_admin',
        tenantId,
      };
    } else if (demoRole === 'business_owner') {
      const tenantId = resolveTenantId(typeof body.tenantId === 'string' ? body.tenantId : undefined);
      user = {
        uid: tenantId === 'denver' ? 'demo-owner-1' : `demo-owner-${tenantId}`,
        email: `owner@${tenantId}.example.org`,
        displayName: 'Business Owner',
        provider,
        role: 'business_owner',
        tenantId,
      };
    } else {
      return jsonResponse({ error: 'Unsupported demoRole.' }, 400);
    }

    const requestedNext = typeof body.next === 'string' ? body.next : null;
    const redirectTo = resolvePostLoginRedirect(user, requestedNext);
    const token = createFixtureSessionToken(user);
    return jsonResponse(
      { user, redirectTo },
      200,
      { 'Set-Cookie': formatSetCookieHeader(token, cookieOpts) },
    );
  }

  // Production Firebase Auth ID token exchange path
  const idToken = typeof body.idToken === 'string' ? body.idToken : '';
  if (!idToken) {
    return jsonResponse({ error: 'Missing Firebase idToken.' }, 400);
  }

  try {
    const exchanged = await exchangeFirebaseIdTokenForSession(idToken);
    if (!exchanged) {
      return jsonResponse({ error: 'Invalid Firebase identity token.' }, 401);
    }
    const requestedNext = typeof body.next === 'string' ? body.next : null;
    const redirectTo = resolvePostLoginRedirect(exchanged.user, requestedNext);
    return jsonResponse(
      { user: exchanged.user, redirectTo },
      200,
      { 'Set-Cookie': formatSetCookieHeader(exchanged.sessionCookie, cookieOpts) },
    );
  } catch (err) {
    console.error(
      '[auth] exchangeFirebaseIdTokenForSession failed:',
      err instanceof Error ? err.message : String(err),
    );
    return jsonResponse({ error: 'Unable to verify Firebase identity token.' }, 401);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  try {
    assertSameOrigin(request);
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    return jsonResponse({ error: 'Forbidden' }, 403);
  }
  const isProd = process.env.NODE_ENV === 'production' && !isFixtureAuthMode();
  const cookieOpts = createSessionCookieOptions(isProd);
  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': formatSetCookieHeader('', cookieOpts, true) },
  );
};

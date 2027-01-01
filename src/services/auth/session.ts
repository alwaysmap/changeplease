// SSR session cookie signing, parsing, and verification.
//
// - In production (Firebase Auth configured), `__session` stores a Firebase
//   Admin SDK session cookie verified via `verifySessionCookie(cookie, true)`.
// - In offline/fixture dev & E2E (`USE_FIXTURES=1`), `__session` stores an
//   HMAC-SHA256 signed fixture payload so full auth/RBAC flows run with zero
//   secrets or external network dependencies while still rejecting tampered
//   cookies.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { BASE_SECURITY_HEADERS } from '../../lib/security';
import type { SessionUser } from './rbac';

export const SESSION_COOKIE_NAME = '__session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 5; // 5 days

const SessionUserSchema = z.object({
  uid: z.string().min(1),
  email: z.email(),
  displayName: z.string().min(1),
  provider: z.enum(['google', 'apple']),
  role: z.enum(['super_admin', 'tenant_admin', 'business_owner']),
  tenantId: z.string().min(1).nullable(),
});

export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: '/';
  maxAge: number;
}

export function createSessionCookieOptions(isProd: boolean): SessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export function formatSetCookieHeader(
  value: string,
  opts: SessionCookieOptions,
  clear = false,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${clear ? '' : encodeURIComponent(value)}`,
    `Path=${opts.path}`,
    `Max-Age=${clear ? 0 : opts.maxAge}`,
    'HttpOnly',
    `SameSite=${opts.sameSite === 'lax' ? 'Lax' : opts.sameSite}`,
  ];
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function defaultFixtureSecret(): string {
  return process.env.SESSION_DEV_SECRET || 'changeplease-local-fixture-session-secret';
}

export function isFixtureAuthMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.USE_FIXTURES === '1' || env.AUTH_MODE === 'fixture';
}

export function createFixtureSessionToken(
  user: SessionUser,
  secret: string = defaultFixtureSecret(),
): string {
  const parsed = SessionUserSchema.parse(user);
  const payload = Buffer.from(JSON.stringify(parsed), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `fixture.${payload}.${sig}`;
}

export function verifyFixtureSessionToken(
  token: string,
  secret: string = defaultFixtureSecret(),
): SessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'fixture') return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const parsed = SessionUserSchema.safeParse(decoded);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export interface GetSessionOptions {
  fixtureMode?: boolean;
  secret?: string;
  verifyFirebaseSessionCookie?: (cookie: string) => Promise<SessionUser | null>;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
}

export function getFirebaseWebConfig(
  env: Record<string, string | undefined> = process.env,
): FirebaseWebConfig | null {
  const apiKey = (env.PUBLIC_FIREBASE_API_KEY || env.FIREBASE_WEB_API_KEY || '').trim();
  const projectId = (
    env.PUBLIC_FIREBASE_PROJECT_ID ||
    env.FIREBASE_PROJECT_ID ||
    env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  if (!apiKey || !projectId) return null;
  const authDomain = (
    env.PUBLIC_FIREBASE_AUTH_DOMAIN ||
    env.FIREBASE_AUTH_DOMAIN ||
    `${projectId}.firebaseapp.com`
  ).trim();
  return { apiKey, authDomain, projectId };
}

function parseSiteOwnerEmails(env: Record<string, string | undefined>): Set<string> {
  const raw = env.SITE_OWNER_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function sessionUserFromFirebaseClaims(
  claims: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
): SessionUser | null {
  const uid = typeof claims.uid === 'string' ? claims.uid : '';
  const email = typeof claims.email === 'string' ? claims.email : '';
  if (!uid || !email) return null;
  const displayName =
    typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim() : email;
  const firebaseMeta = claims.firebase as { sign_in_provider?: string } | undefined;
  const provider: 'google' | 'apple' =
    firebaseMeta?.sign_in_provider === 'apple.com' ? 'apple' : 'google';
  const rawRole = claims.role;
  const siteOwnerEmails = parseSiteOwnerEmails(env);
  const isAllowlistedOwner =
    claims.email_verified === true && siteOwnerEmails.has(email.trim().toLowerCase());
  const role: SessionUser['role'] =
    rawRole === 'super_admin' || isAllowlistedOwner
      ? 'super_admin'
      : rawRole === 'tenant_admin' || rawRole === 'business_owner'
        ? rawRole
        : 'business_owner';
  const tenantId =
    role === 'super_admin'
      ? null
      : typeof claims.tenantId === 'string' && claims.tenantId.trim()
        ? claims.tenantId.trim()
        : null;
  const parsed = SessionUserSchema.safeParse({ uid, email, displayName, provider, role, tenantId });
  return parsed.success ? parsed.data : null;
}

export function hasFirebaseAdminEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    env.K_SERVICE ||
      env.GOOGLE_CLOUD_PROJECT ||
      env.GCLOUD_PROJECT ||
      env.FIREBASE_PROJECT_ID ||
      env.GOOGLE_APPLICATION_CREDENTIALS ||
      env.FIREBASE_AUTH_EMULATOR_HOST,
  );
}

async function getFirebaseAdminAuth() {
  const { getApps, initializeApp } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  const app = getApps()[0] ?? initializeApp();
  return getAuth(app);
}

export async function exchangeFirebaseIdTokenForSession(
  idToken: string,
): Promise<{ user: SessionUser; sessionCookie: string } | null> {
  const auth = await getFirebaseAdminAuth();
  const decoded = await auth.verifyIdToken(idToken);
  const user = sessionUserFromFirebaseClaims(decoded as unknown as Record<string, unknown>);
  if (!user) return null;
  const sessionCookie = await auth.createSessionCookie(idToken, {
    expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
  });
  return { user, sessionCookie };
}

export async function getSessionFromRequest(
  request: Request,
  options: GetSessionOptions = {},
): Promise<SessionUser | null> {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) return null;

  const fixtureMode = options.fixtureMode ?? isFixtureAuthMode();
  if (fixtureMode) {
    return verifyFixtureSessionToken(raw, options.secret ?? defaultFixtureSecret());
  }

  if (options.verifyFirebaseSessionCookie) {
    return options.verifyFirebaseSessionCookie(raw);
  }

  if (!hasFirebaseAdminEnv()) {
    return null;
  }

  try {
    const auth = await getFirebaseAdminAuth();
    const decoded = await auth.verifySessionCookie(raw, true);
    return sessionUserFromFirebaseClaims(decoded as unknown as Record<string, unknown>);
  } catch {
    return null;
  }
}

export const ADMIN_SECURITY_HEADERS: Record<string, string> = {
  ...BASE_SECURITY_HEADERS,
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store',
};

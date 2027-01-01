import { describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE_NAME,
  createFixtureSessionToken,
  createSessionCookieOptions,
  exchangeFirebaseIdTokenForSession,
  formatSetCookieHeader,
  getFirebaseWebConfig,
  getSessionFromRequest,
  isFixtureAuthMode,
  parseCookieHeader,
  resolveFirebaseAdminProjectId,
  sessionUserFromFirebaseClaims,
  verifyFixtureSessionToken,
} from './session';
import type { SessionUser } from './rbac';

const sampleUser: SessionUser = {
  uid: 'uid-admin-1',
  email: 'admin@denver.org',
  displayName: 'Denver Admin',
  provider: 'google',
  role: 'tenant_admin',
  tenantId: 'denver',
};

describe('Session cookie serialization and verification', () => {
  it('signs and verifies a fixture session token round-trip', () => {
    const token = createFixtureSessionToken(sampleUser, 'test-secret');
    const verified = verifyFixtureSessionToken(token, 'test-secret');
    expect(verified).toEqual(sampleUser);
  });

  it('rejects tampered tokens or wrong secrets', () => {
    const token = createFixtureSessionToken(sampleUser, 'test-secret');
    expect(verifyFixtureSessionToken(token, 'wrong-secret')).toBeNull();
    expect(verifyFixtureSessionToken(`${token}tampered`, 'test-secret')).toBeNull();
    expect(verifyFixtureSessionToken('not-a-valid-token', 'test-secret')).toBeNull();
  });

  it('parses Cookie headers cleanly', () => {
    const cookies = parseCookieHeader(`foo=bar; ${SESSION_COOKIE_NAME}=abc.def; theme=light`);
    expect(cookies[SESSION_COOKIE_NAME]).toBe('abc.def');
    expect(cookies.foo).toBe('bar');
    expect(parseCookieHeader(null)).toEqual({});
  });

  it('builds hardened HttpOnly session cookie options', () => {
    const prodOpts = createSessionCookieOptions(true);
    expect(prodOpts.httpOnly).toBe(true);
    expect(prodOpts.sameSite).toBe('lax');
    expect(prodOpts.secure).toBe(true);
    expect(prodOpts.path).toBe('/');
    expect(prodOpts.maxAge).toBeGreaterThan(0);

    const devOpts = createSessionCookieOptions(false);
    expect(devOpts.secure).toBe(false);
  });

  it('reads and verifies a session from an incoming Request in fixture mode', async () => {
    const token = createFixtureSessionToken(sampleUser, 'dev-secret');
    const req = new Request('http://localhost:4321/denver/admin', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}` },
    });
    const user = await getSessionFromRequest(req, { fixtureMode: true, secret: 'dev-secret' });
    expect(user).toEqual(sampleUser);

    const anonReq = new Request('http://localhost:4321/denver/admin');
    expect(
      await getSessionFromRequest(anonReq, { fixtureMode: true, secret: 'dev-secret' }),
    ).toBeNull();
  });

  it('formats Set-Cookie headers for both setting and clearing sessions', () => {
    const prodOpts = createSessionCookieOptions(true);
    const setHeader = formatSetCookieHeader('tok.1', prodOpts);
    expect(setHeader).toContain(`${SESSION_COOKIE_NAME}=tok.1`);
    expect(setHeader).toContain('HttpOnly');
    expect(setHeader).toContain('Secure');
    expect(setHeader).toContain('SameSite=Lax');

    const clearHeader = formatSetCookieHeader('', createSessionCookieOptions(false), true);
    expect(clearHeader).toContain('Max-Age=0');
    expect(clearHeader).not.toContain('Secure');
  });

  it('detects fixture auth mode from env and delegates to Firebase verifier in prod mode', async () => {
    expect(isFixtureAuthMode({ USE_FIXTURES: '1' })).toBe(true);
    expect(isFixtureAuthMode({ AUTH_MODE: 'fixture' })).toBe(true);
    expect(isFixtureAuthMode({})).toBe(false);

    const req = new Request('http://localhost:4321/denver/admin', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=firebase-cookie-value` },
    });
    const verified = await getSessionFromRequest(req, {
      fixtureMode: false,
      verifyFirebaseSessionCookie: async (cookie) =>
        cookie === 'firebase-cookie-value' ? sampleUser : null,
    });
    expect(verified).toEqual(sampleUser);

    expect(await getSessionFromRequest(req, { fixtureMode: false })).toBeNull();
  });

  it('wires Firebase Web OAuth signInWithPopup on /login and sets a safe default DATA_SOURCE in Dockerfile', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const loginSource = readFileSync(resolve(process.cwd(), 'src/pages/login.astro'), 'utf8');
    const dockerfile = readFileSync(resolve(process.cwd(), 'Dockerfile'), 'utf8');

    expect(loginSource).toContain('signInWithPopup');
    expect(loginSource).toContain('GoogleAuthProvider');
    expect(loginSource).toContain('/api/auth/session');
    expect(dockerfile).toContain('DATA_SOURCE=fixture');
  });

  it('resolves Firebase Web config from environment variables with default authDomain', () => {
    expect(getFirebaseWebConfig({})).toBeNull();
    expect(
      getFirebaseWebConfig({
        PUBLIC_FIREBASE_API_KEY: 'AIza-demo',
        PUBLIC_FIREBASE_PROJECT_ID: 'employment-social-enterprises',
      }),
    ).toEqual({
      apiKey: 'AIza-demo',
      authDomain: 'employment-social-enterprises.firebaseapp.com',
      projectId: 'employment-social-enterprises',
    });
  });

  it('maps decoded Firebase ID token claims to SessionUser safely', () => {
    expect(sessionUserFromFirebaseClaims({})).toBeNull();
    expect(
      sessionUserFromFirebaseClaims({
        uid: 'u1',
        email: 'owner@example.org',
        name: 'Site Owner',
        role: 'super_admin',
        firebase: { sign_in_provider: 'google.com' },
      }),
    ).toEqual({
      uid: 'u1',
      email: 'owner@example.org',
      displayName: 'Site Owner',
      provider: 'google',
      role: 'super_admin',
      tenantId: null,
    });
    expect(
      sessionUserFromFirebaseClaims({
        uid: 'u2',
        email: 'biz@example.org',
        tenantId: 'denver',
        firebase: { sign_in_provider: 'apple.com' },
      }),
    ).toEqual({
      uid: 'u2',
      email: 'biz@example.org',
      displayName: 'biz@example.org',
      provider: 'apple',
      role: 'business_owner',
      tenantId: 'denver',
    });
  });

  it('guards Firebase Admin lookup when no GCP or Firebase runtime env is configured', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const src = readFileSync(resolve(process.cwd(), 'src/services/auth/session.ts'), 'utf8');
    expect(src).toContain('hasFirebaseAdminEnv');
    expect(src).toContain('K_SERVICE');
  });

  it('promotes verified emails listed in SITE_OWNER_EMAILS to super_admin', () => {
    const env = { SITE_OWNER_EMAILS: '  Dylan@AlwaysMap.com , co-owner@example.org ' };

    expect(
      sessionUserFromFirebaseClaims(
        {
          uid: 'u-dylan',
          email: 'dylan@alwaysmap.com',
          email_verified: true,
          name: 'Dylan',
          firebase: { sign_in_provider: 'google.com' },
        },
        env,
      ),
    ).toEqual({
      uid: 'u-dylan',
      email: 'dylan@alwaysmap.com',
      displayName: 'Dylan',
      provider: 'google',
      role: 'super_admin',
      tenantId: null,
    });

    // Unverified emails must NOT be promoted via SITE_OWNER_EMAILS.
    expect(
      sessionUserFromFirebaseClaims(
        {
          uid: 'u-unverified',
          email: 'dylan@alwaysmap.com',
          email_verified: false,
          firebase: { sign_in_provider: 'google.com' },
        },
        env,
      )?.role,
    ).toBe('business_owner');

    // Non-listed emails remain business_owner.
    expect(
      sessionUserFromFirebaseClaims(
        {
          uid: 'u-other',
          email: 'other@example.org',
          email_verified: true,
          firebase: { sign_in_provider: 'google.com' },
        },
        env,
      )?.role,
    ).toBe('business_owner');
  });

  it('resolves Firebase Admin projectId from PUBLIC_FIREBASE_PROJECT_ID on Cloud Run', () => {
    expect(resolveFirebaseAdminProjectId({})).toBeUndefined();
    expect(
      resolveFirebaseAdminProjectId({ PUBLIC_FIREBASE_PROJECT_ID: 'employment-social-enterprises' }),
    ).toBe('employment-social-enterprises');
    expect(resolveFirebaseAdminProjectId({ GOOGLE_CLOUD_PROJECT: 'gcp-proj' })).toBe('gcp-proj');
  });

  it('falls back to verified idtoken cookie when createSessionCookie lacks IAM permissions', async () => {
    const fakeAuth = {
      verifyIdToken: async (tok: string) =>
        tok === 'valid-google-jwt'
          ? {
              uid: 'u-dylan',
              email: 'dylan@alwaysmap.com',
              email_verified: true,
              name: 'Dylan',
              firebase: { sign_in_provider: 'google.com' },
            }
          : Promise.reject(new Error('bad token')),
      createSessionCookie: async () => {
        throw new Error('PERMISSION_DENIED: missing roles/firebaseauth.admin');
      },
      verifySessionCookie: async () => {
        throw new Error('should not call verifySessionCookie for idtoken. cookies');
      },
    };

    const env = { SITE_OWNER_EMAILS: 'dylan@alwaysmap.com' };
    const exchanged = await exchangeFirebaseIdTokenForSession('valid-google-jwt', {
      auth: fakeAuth,
      env,
    });
    expect(exchanged).toEqual({
      user: {
        uid: 'u-dylan',
        email: 'dylan@alwaysmap.com',
        displayName: 'Dylan',
        provider: 'google',
        role: 'super_admin',
        tenantId: null,
      },
      sessionCookie: 'idtoken.valid-google-jwt',
    });

    const req = new Request('https://ese-web-e3uh7g42jq-uc.a.run.app/site-owner', {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(exchanged!.sessionCookie)}`,
      },
    });
    const sessionUser = await getSessionFromRequest(req, {
      fixtureMode: false,
      auth: fakeAuth,
      env,
    });
    expect(sessionUser?.role).toBe('super_admin');
    expect(sessionUser?.email).toBe('dylan@alwaysmap.com');
  });
});

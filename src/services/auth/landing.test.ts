import { describe, expect, it } from 'vitest';
import {
  getDefaultLandingPath,
  resolvePostLoginRedirect,
  type SessionUser,
} from './rbac';

const siteOwner: SessionUser = {
  uid: 'uid-owner',
  email: 'owner@platform.org',
  displayName: 'Site Owner',
  provider: 'google',
  role: 'super_admin',
  tenantId: null,
};

const denverAdmin: SessionUser = {
  uid: 'uid-admin',
  email: 'admin@denver.org',
  displayName: 'Denver Org Admin',
  provider: 'google',
  role: 'tenant_admin',
  tenantId: 'denver',
};

const denverBizOwner: SessionUser = {
  uid: 'uid-biz',
  email: 'biz@denver.org',
  displayName: 'Dirt Coffee Owner',
  provider: 'apple',
  role: 'business_owner',
  tenantId: 'denver',
};

describe('Role-based default landing path after sign-in', () => {
  it('routes each role to its most logical default home page', () => {
    expect(getDefaultLandingPath(siteOwner)).toBe('/site-owner');
    expect(getDefaultLandingPath(denverAdmin)).toBe('/denver/admin');
    expect(getDefaultLandingPath(denverBizOwner)).toBe('/denver/portal');
  });

  it('honors an authorized requested next path and falls back cleanly when unauthorized', () => {
    expect(resolvePostLoginRedirect(denverAdmin, '/denver/portal')).toBe('/denver/portal');
    expect(resolvePostLoginRedirect(denverBizOwner, '/denver/admin')).toBe('/denver/portal');
    expect(resolvePostLoginRedirect(denverBizOwner, '/boulder/portal')).toBe('/denver/portal');
    expect(resolvePostLoginRedirect(denverAdmin, 'https://evil.com')).toBe('/denver/admin');
    expect(resolvePostLoginRedirect(siteOwner, null)).toBe('/site-owner');
  });
});

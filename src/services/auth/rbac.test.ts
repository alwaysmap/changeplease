import { describe, expect, it } from 'vitest';
import {
  AuthError,
  assertTenantRole,
  canAccessAdmin,
  canAccessPortal,
  canEditLocationDraft,
  type SessionUser,
} from './rbac';

const superAdmin: SessionUser = {
  uid: 'uid-super',
  email: 'steward@example.org',
  displayName: 'Platform Steward',
  provider: 'google',
  role: 'super_admin',
  tenantId: null,
};

const denverAdmin: SessionUser = {
  uid: 'uid-denver-admin',
  email: 'admin@denver.org',
  displayName: 'Denver Admin',
  provider: 'google',
  role: 'tenant_admin',
  tenantId: 'denver',
};

const boulderAdmin: SessionUser = {
  uid: 'uid-boulder-admin',
  email: 'admin@boulder.org',
  displayName: 'Boulder Admin',
  provider: 'google',
  role: 'tenant_admin',
  tenantId: 'boulder',
};

const denverOwner: SessionUser = {
  uid: 'uid-owner-1',
  email: 'owner@dirtcoffee.org',
  displayName: 'Dirt Coffee Owner',
  provider: 'apple',
  role: 'business_owner',
  tenantId: 'denver',
};

describe('RBAC tenant isolation and role checks', () => {
  it('allows super_admin to access admin and portal for any tenant', () => {
    expect(canAccessAdmin(superAdmin, 'denver')).toBe(true);
    expect(canAccessAdmin(superAdmin, 'boulder')).toBe(true);
    expect(canAccessPortal(superAdmin, 'denver')).toBe(true);
  });

  it('scopes tenant_admin strictly to their own tenant', () => {
    expect(canAccessAdmin(denverAdmin, 'denver')).toBe(true);
    expect(canAccessPortal(denverAdmin, 'denver')).toBe(true);
    expect(canAccessAdmin(denverAdmin, 'boulder')).toBe(false);
    expect(canAccessPortal(denverAdmin, 'boulder')).toBe(false);
    expect(canAccessAdmin(boulderAdmin, 'denver')).toBe(false);
  });

  it('allows business_owner to access only their own tenant portal, never admin', () => {
    expect(canAccessAdmin(denverOwner, 'denver')).toBe(false);
    expect(canAccessPortal(denverOwner, 'denver')).toBe(true);
    expect(canAccessPortal(denverOwner, 'boulder')).toBe(false);
  });

  it('rejects null/unauthenticated users everywhere', () => {
    expect(canAccessAdmin(null, 'denver')).toBe(false);
    expect(canAccessPortal(null, 'denver')).toBe(false);
    expect(canEditLocationDraft(null, 'denver', { ownerUid: null })).toBe(false);
  });

  it('restricts business_owner draft edits to their own or unclaimed listings in their tenant', () => {
    expect(canEditLocationDraft(denverOwner, 'denver', { ownerUid: 'uid-owner-1' })).toBe(true);
    expect(canEditLocationDraft(denverOwner, 'denver', { ownerUid: null })).toBe(true);
    expect(canEditLocationDraft(denverOwner, 'denver', { ownerUid: 'uid-other-owner' })).toBe(false);
    expect(canEditLocationDraft(denverOwner, 'boulder', { ownerUid: 'uid-owner-1' })).toBe(false);
    expect(canEditLocationDraft(denverAdmin, 'denver', { ownerUid: 'uid-other-owner' })).toBe(true);
  });

  it('assertTenantRole throws 401 when unauthenticated and 403 on cross-tenant or insufficient role', () => {
    expect(() => assertTenantRole(null, 'denver', 'admin')).toThrow(AuthError);
    try {
      assertTenantRole(null, 'denver', 'admin');
    } catch (err) {
      expect((err as AuthError).status).toBe(401);
    }

    try {
      assertTenantRole(denverOwner, 'denver', 'admin');
    } catch (err) {
      expect((err as AuthError).status).toBe(403);
    }

    try {
      assertTenantRole(boulderAdmin, 'denver', 'admin');
    } catch (err) {
      expect((err as AuthError).status).toBe(403);
    }

    expect(assertTenantRole(denverAdmin, 'denver', 'admin')).toEqual(denverAdmin);
    expect(assertTenantRole(denverOwner, 'denver', 'portal')).toEqual(denverOwner);
  });
});

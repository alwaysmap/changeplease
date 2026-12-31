// Multi-tenant Role-Based Access Control (RBAC) guards.
//
// Mirrors `firestore.rules` custom claims:
//   - super_admin: platform-wide access across tenants
//   - tenant_admin: full admin access scoped strictly to `user.tenantId`
//   - business_owner: portal access scoped strictly to `user.tenantId` and
//     their own (or unclaimed) listings

import { resolveTenantId } from '../../lib/tenant-slugs';

export type UserRole = 'super_admin' | 'tenant_admin' | 'business_owner';
export type AuthProvider = 'google' | 'apple';

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  provider: AuthProvider;
  role: UserRole;
  tenantId: string | null;
}

export class AuthError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

export function canAccessAdmin(user: SessionUser | null, tenantId: string): boolean {
  if (!user) return false;
  const resolved = resolveTenantId(tenantId);
  if (user.role === 'super_admin') return true;
  return user.role === 'tenant_admin' && user.tenantId === resolved;
}

export function canAccessPortal(user: SessionUser | null, tenantId: string): boolean {
  if (!user) return false;
  const resolved = resolveTenantId(tenantId);
  if (canAccessAdmin(user, resolved)) return true;
  return user.role === 'business_owner' && user.tenantId === resolved;
}

export function canEditLocationDraft(
  user: SessionUser | null,
  tenantId: string,
  location: { ownerUid: string | null },
): boolean {
  if (!user) return false;
  const resolved = resolveTenantId(tenantId);
  if (canAccessAdmin(user, resolved)) return true;
  if (user.role !== 'business_owner' || user.tenantId !== resolved) return false;
  return location.ownerUid === null || location.ownerUid === user.uid;
}

export function assertTenantRole(
  user: SessionUser | null,
  tenantId: string,
  required: 'admin' | 'portal',
): SessionUser {
  if (!user) {
    throw new AuthError(401, 'Authentication required.');
  }
  const allowed =
    required === 'admin'
      ? canAccessAdmin(user, tenantId)
      : canAccessPortal(user, tenantId);
  if (!allowed) {
    throw new AuthError(403, `Forbidden: insufficient permissions for tenant "${tenantId}".`);
  }
  return user;
}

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

export interface OwnableLocation {
  ownerUid: string | null;
  ownerUids?: readonly string[];
}

export function isLocationOwnedBy(location: OwnableLocation, uid: string): boolean {
  if (!uid) return false;
  if (location.ownerUid === uid) return true;
  return Array.isArray(location.ownerUids) && location.ownerUids.includes(uid);
}

export function findOwnedLocations<T extends OwnableLocation>(
  locations: readonly T[],
  uid: string,
): T[] {
  return locations.filter((loc) => isLocationOwnedBy(loc, uid));
}

export function canEditLocationDraft(
  user: SessionUser | null,
  tenantId: string,
  location: OwnableLocation,
): boolean {
  if (!user) return false;
  const resolved = resolveTenantId(tenantId);
  if (canAccessAdmin(user, resolved)) return true;
  if (user.role !== 'business_owner' || user.tenantId !== resolved) return false;
  const hasAnyOwner =
    location.ownerUid !== null ||
    (Array.isArray(location.ownerUids) && location.ownerUids.length > 0);
  return !hasAnyOwner || isLocationOwnedBy(location, user.uid);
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

export function assertSuperAdmin(user: SessionUser | null): SessionUser {
  if (!user) {
    throw new AuthError(401, 'Authentication required.');
  }
  if (user.role !== 'super_admin') {
    throw new AuthError(403, 'Forbidden: Site Owner access is required.');
  }
  return user;
}

/**
 * Return the most logical home page for a signed-in user based on their role:
 *   - Site Owner (`super_admin`) -> `/site-owner`
 *   - Organization Admin (`tenant_admin`) -> `/<tenantId>/admin`
 *   - Business Owner (`business_owner`) -> `/<tenantId>/portal`
 */
export function getDefaultLandingPath(user: SessionUser): string {
  if (user.role === 'super_admin') return '/site-owner';
  const tenantId = resolveTenantId(user.tenantId ?? undefined);
  if (user.role === 'tenant_admin') return `/${tenantId}/admin`;
  return `/${tenantId}/portal`;
}

/**
 * Resolve where to send a user right after sign-in: honor `requestedNext` only
 * when it is a safe relative path that the user's role is actually authorized
 * to view; otherwise fall back to `getDefaultLandingPath(user)`.
 */
export function resolvePostLoginRedirect(
  user: SessionUser,
  requestedNext: string | null | undefined,
): string {
  const fallback = getDefaultLandingPath(user);
  if (!requestedNext) return fallback;
  const trimmed = requestedNext.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('..')
  ) {
    return fallback;
  }

  const adminMatch = /^\/([a-z0-9-]+)\/admin(?:\/|$|\?)/.exec(trimmed);
  if (adminMatch) {
    return canAccessAdmin(user, adminMatch[1]) ? trimmed : fallback;
  }

  const portalMatch = /^\/([a-z0-9-]+)\/portal(?:\/|$|\?)/.exec(trimmed);
  if (portalMatch) {
    return canAccessPortal(user, portalMatch[1]) ? trimmed : fallback;
  }

  if (trimmed.startsWith('/site-owner')) {
    return user.role === 'super_admin' ? trimmed : fallback;
  }

  return fallback;
}

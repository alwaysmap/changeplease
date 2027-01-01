// Pure resolver for the persistent signed-in Role & Mode Banner rendered in
// Base.astro so users on mobile can always tell at a glance:
//   1. Which role they are signed in as (Site Owner, Org Admin, Business Owner)
//   2. Whether they are looking at the Public Website vs an Admin / Portal console
//   3. One-tap links to switch between their workspace and the public site.

import type { SessionUser } from '../services/auth/rbac';

export type RoleBannerTone = 'site-owner' | 'admin' | 'owner';

export interface RoleBannerAction {
  label: string;
  href: string;
}

export interface RoleBannerModel {
  tone: RoleBannerTone;
  roleLabel: string;
  email: string;
  isViewingPublic: boolean;
  viewContextLabel: string;
  primaryAction: RoleBannerAction;
  secondaryAction: RoleBannerAction | null;
}

export function resolveRoleBanner(
  user: SessionUser,
  pathname: string,
  tenantSlug?: string,
): RoleBannerModel {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const inSiteOwner = cleanPath === '/site-owner' || cleanPath.startsWith('/site-owner/');
  const inAdmin = /^\/[^/]+\/admin(\/|$)/.test(cleanPath);
  const inPortal = /^\/[^/]+\/portal(\/|$)/.test(cleanPath);
  const isViewingPublic = !inSiteOwner && !inAdmin && !inPortal;

  const viewContextLabel = inSiteOwner
    ? 'Site Owner Console'
    : inAdmin
      ? 'Org Admin Dashboard'
      : inPortal
        ? 'Business Owner Portal'
        : 'Viewing Public Site';

  if (user.role === 'super_admin') {
    const primaryAction: RoleBannerAction = inSiteOwner
      ? { label: 'View Public Site', href: '/' }
      : { label: 'Site Owner Console', href: '/site-owner' };

    let secondaryAction: RoleBannerAction | null = null;
    if (tenantSlug) {
      if (inAdmin) {
        secondaryAction = { label: `View /${tenantSlug}`, href: `/${encodeURIComponent(tenantSlug)}` };
      } else if (inPortal) {
        secondaryAction = { label: `Admin /${tenantSlug}`, href: `/${encodeURIComponent(tenantSlug)}/admin` };
      } else {
        secondaryAction = { label: `Manage /${tenantSlug}`, href: `/${encodeURIComponent(tenantSlug)}/admin` };
      }
    }

    return {
      tone: 'site-owner',
      roleLabel: 'Site Owner',
      email: user.email,
      isViewingPublic,
      viewContextLabel,
      primaryAction,
      secondaryAction,
    };
  }

  if (user.role === 'tenant_admin') {
    const ownTenant = user.tenantId || tenantSlug || 'denver';
    const encoded = encodeURIComponent(ownTenant);
    const primaryAction: RoleBannerAction = inAdmin
      ? { label: 'View Public Map', href: `/${encoded}` }
      : { label: 'Org Admin', href: `/${encoded}/admin` };
    const secondaryAction: RoleBannerAction = inPortal
      ? { label: 'Org Admin', href: `/${encoded}/admin` }
      : { label: 'Owner Portal', href: `/${encoded}/portal` };

    return {
      tone: 'admin',
      roleLabel: `Org Admin · /${ownTenant}`,
      email: user.email,
      isViewingPublic,
      viewContextLabel,
      primaryAction,
      secondaryAction,
    };
  }

  const ownTenant = user.tenantId || tenantSlug || 'denver';
  const encoded = encodeURIComponent(ownTenant);
  const primaryAction: RoleBannerAction = inPortal
    ? { label: 'View Public Map', href: `/${encoded}` }
    : { label: 'My Business Portal', href: `/${encoded}/portal` };

  return {
    tone: 'owner',
    roleLabel: 'Business Owner',
    email: user.email,
    isViewingPublic,
    viewContextLabel,
    primaryAction,
    secondaryAction: null,
  };
}

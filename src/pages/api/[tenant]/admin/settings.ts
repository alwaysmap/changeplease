import type { APIRoute } from 'astro';
import {
  assertSameOrigin,
  sanitizeHttpUrl,
  sanitizeMediaUrl,
  sanitizePlainText,
} from '../../../../lib/security';
import { isValidThemeChoice } from '../../../../lib/theme';
import { resolveTenantId } from '../../../../lib/tenant-slugs';
import { getAdminStore } from '../../../../services/admin';
import { AuthError, assertTenantRole } from '../../../../services/auth/rbac';
import { ADMIN_SECURITY_HEADERS, getSessionFromRequest } from '../../../../services/auth/session';
import { PlatformReadOnlyError } from '../../../../services/portability';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...ADMIN_SECURITY_HEADERS },
  });
}

export const POST: APIRoute = async ({ params, request }) => {
  const tenantId = resolveTenantId(params.tenant);
  try {
    assertSameOrigin(request);
    const user = await getSessionFromRequest(request);
    assertTenantRole(user, tenantId, 'admin');
    const body = (await request.json()) as Record<string, unknown>;
    const store = await getAdminStore();
    const patch: Record<string, unknown> = {};
    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      patch.displayName = sanitizePlainText(body.displayName, 120);
    }
    if (body.mode === 'single' || body.mode === 'coalition') {
      patch.mode = body.mode;
    }
    if (body.releaseChannel === 'stable' || body.releaseChannel === 'latest') {
      patch.releaseChannel = body.releaseChannel;
    }
    if (typeof body.listedPublicly === 'boolean') {
      patch.listedPublicly = body.listedPublicly;
    }
    if (typeof body.aboutText === 'string') {
      patch.aboutText = sanitizePlainText(body.aboutText, 4000);
    }
    if (body.websiteUrl === null || typeof body.websiteUrl === 'string') {
      patch.websiteUrl = sanitizeHttpUrl(body.websiteUrl);
    }
    if (body.heroGraphicUrl === null) {
      patch.heroGraphic = null;
    } else if (typeof body.heroGraphicUrl === 'string' && body.heroGraphicUrl.trim()) {
      const safeHero = sanitizeMediaUrl(body.heroGraphicUrl);
      if (!safeHero) {
        return json({ error: 'Invalid hero graphic URL.' }, 400);
      }
      patch.heroGraphic = { url: safeHero };
    }
    if (body.themePreset === null || body.themePreset === '') {
      patch.themePreset = null;
    } else if (typeof body.themePreset === 'string') {
      const cleanTheme = body.themePreset.trim().toLowerCase();
      if (!isValidThemeChoice(cleanTheme)) {
        return json({ error: 'Invalid theme preset or hex color.' }, 400);
      }
      patch.themePreset = cleanTheme;
    }
    if (typeof body.defaultZoom === 'number' && Number.isFinite(body.defaultZoom)) {
      patch.defaultZoom = body.defaultZoom;
    }
    if (
      typeof body.defaultLat === 'number' &&
      typeof body.defaultLng === 'number' &&
      Number.isFinite(body.defaultLat) &&
      Number.isFinite(body.defaultLng)
    ) {
      patch.defaultCenter = { lat: body.defaultLat, lng: body.defaultLng };
    }
    const tenant = await store.updateTenantSettings(tenantId, patch);
    return json({ ok: true, tenant });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status);
    if (err instanceof PlatformReadOnlyError) return json({ error: err.message }, 503);
    return json({ error: (err as Error).message }, 400);
  }
};

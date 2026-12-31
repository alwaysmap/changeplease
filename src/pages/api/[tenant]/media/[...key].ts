import type { APIRoute } from 'astro';
import { BASE_SECURITY_HEADERS } from '../../../../lib/security';
import { isValidTenantSlug } from '../../../../lib/tenant-slugs';
import { mediaStore } from '../../../../services/media/storage';

export const GET: APIRoute = async ({ params }) => {
  const tenantId = params.tenant ?? '';
  const key = params.key ?? '';
  if (!isValidTenantSlug(tenantId) || !key) {
    return new Response('Not found', { status: 404 });
  }

  const obj = await mediaStore.getObject(tenantId, key);
  if (!obj) {
    return new Response('Not found', { status: 404 });
  }

  return new Response(new Uint8Array(obj.bytes), {
    status: 200,
    headers: {
      'Content-Type': obj.mimeType,
      'Cache-Control': 'public, max-age=3600',
      ...BASE_SECURITY_HEADERS,
    },
  });
};

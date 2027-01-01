// Local SVG/PNG QR code generator (zero external APIs) and iframe Embed Builder
// helpers for both tenant-wide (/<tenant>/embed) and single-business
// (/<tenant>/<businessSlug>/embed) maps.

import QRCode from 'qrcode';
import { escapeHtml } from './html';
import { resolveTenantId } from './tenant-slugs';

export function buildCampaignUrl(
  origin: string,
  tenantId: string,
  locationSlug: string,
  campaignCode?: string,
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const resolved = resolveTenantId(tenantId);
  const base = `${cleanOrigin}/${encodeURIComponent(resolved)}/location/${encodeURIComponent(locationSlug)}`;
  const code = campaignCode?.trim();
  return code ? `${base}?c=${encodeURIComponent(code)}` : base;
}

/**
 * Formats the coalition header displayed at the top of every QR code.
 * Supports an optional custom header override, defaulting to
 * "Part of the <Coalition Name>".
 */
export function formatQrCoalitionLabel(
  coalitionName: string,
  customHeader?: string | null,
): string {
  const custom = customHeader?.trim();
  if (custom) return custom;
  const name = coalitionName.trim();
  return name ? `Part of the ${name}` : 'Part of our community directory';
}

export async function generateQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}

export async function generateQrPngDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    margin: 2,
    width: 512,
    errorCorrectionLevel: 'M',
  });
}

export interface EmbedSnippetOptions {
  origin: string;
  tenantId: string;
  businessSlug?: string;
  sizing: 'fixed' | 'responsive';
  widthPx?: number;
  heightPx?: number;
  types?: string[];
  compact?: boolean;
}

export function buildEmbedUrl(options: EmbedSnippetOptions): string {
  const cleanOrigin = options.origin.replace(/\/+$/, '');
  const resolved = resolveTenantId(options.tenantId);
  const slug = options.businessSlug?.trim();
  const path = slug
    ? `/${encodeURIComponent(resolved)}/${encodeURIComponent(slug)}/embed`
    : `/${encodeURIComponent(resolved)}/embed`;

  const params = new URLSearchParams();
  if (!slug && options.types && options.types.length > 0) {
    params.set('types', options.types.join(','));
  }
  if (options.compact) {
    params.set('compact', '1');
  }
  const qs = params.toString();
  return qs ? `${cleanOrigin}${path}?${qs}` : `${cleanOrigin}${path}`;
}

export function buildEmbedSnippet(options: EmbedSnippetOptions): string {
  const src = buildEmbedUrl(options);
  const widthAttr = options.sizing === 'responsive' ? '100%' : String(options.widthPx ?? 640);
  const heightAttr = String(options.heightPx ?? 480);
  const title = options.businessSlug
    ? `Social impact business map — ${options.businessSlug}`
    : `Social impact directory map — ${options.tenantId}`;

  return `<iframe src="${escapeHtml(src)}" title="${escapeHtml(title)}" width="${escapeHtml(widthAttr)}" height="${escapeHtml(heightAttr)}" style="border:0;border-radius:12px;" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
}

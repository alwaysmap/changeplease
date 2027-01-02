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

/**
 * Builds the in-store "Share & Promote This Business" QR URL (`?share=1`),
 * preserving an optional campaign tracking code (`?c=<code>`).
 */
export function buildBusinessShareUrl(
  origin: string,
  tenantId: string,
  locationSlug: string,
  campaignCode?: string,
): string {
  const base = buildCampaignUrl(origin, tenantId, locationSlug, campaignCode);
  return base.includes('?') ? `${base}&share=1` : `${base}?share=1`;
}

/**
 * Builds the "Discover More Businesses Like This" coalition map QR URL,
 * optionally attributing the originating business (`from`) and campaign (`c`).
 */
export function buildCoalitionDiscoveryUrl(
  origin: string,
  tenantId: string,
  fromLocationSlug?: string,
  campaignCode?: string,
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const resolved = resolveTenantId(tenantId);
  const params = new URLSearchParams();
  const from = fromLocationSlug?.trim();
  const code = campaignCode?.trim();
  if (from) params.set('from', from);
  if (code) params.set('c', code);
  const qs = params.toString();
  const base = `${cleanOrigin}/${encodeURIComponent(resolved)}`;
  return qs ? `${base}?${qs}` : base;
}

export interface SocialShareLinks {
  shareText: string;
  facebook: string;
  linkedin: string;
  bluesky: string;
  x: string;
  email: string;
}

export const DEFAULT_OG_IMAGE_URL =
  'https://placehold.co/1200x630/fcf3ec/1c1c1c/png?text=ESE+Maps%0AEmployment+Social+Enterprise+Directories';

/**
 * Resolve an Open Graph image URL to an absolute HTTP(S) raster image URL
 * compatible with LinkedIn and social link previews (PNG/JPEG/GIF).
 * Converts `placehold.co` URLs to explicit `/png` and falls back to
 * `DEFAULT_OG_IMAGE_URL` for empty, unsafe, SVG, or WebP images.
 */
export function resolveOgImageUrl(ogImage: string | null | undefined, siteUrl: string): string {
  const trimmed = ogImage?.trim() ?? '';
  if (!trimmed || trimmed.startsWith('//')) return DEFAULT_OG_IMAGE_URL;

  let parsed: URL;
  try {
    parsed = trimmed.startsWith('/') ? new URL(trimmed, siteUrl) : new URL(trimmed);
  } catch {
    return DEFAULT_OG_IMAGE_URL;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return DEFAULT_OG_IMAGE_URL;
  }

  if (parsed.hostname.toLowerCase() === 'placehold.co') {
    const path = parsed.pathname;
    if (!path || path === '/') return DEFAULT_OG_IMAGE_URL;
    if (/\.(svg|webp)$/i.test(path)) {
      parsed.pathname = path.replace(/\.(svg|webp)$/i, '.png');
    } else if (/\/(svg|webp)$/i.test(path)) {
      parsed.pathname = path.replace(/\/(svg|webp)$/i, '/png');
    } else if (!/(?:\/|\.)(png|jpe?g|gif)$/i.test(path)) {
      parsed.pathname = `${path.replace(/\/+$/, '')}/png`;
    }
    return parsed.toString();
  }

  if (/\.(svg|webp)$/i.test(parsed.pathname)) {
    return DEFAULT_OG_IMAGE_URL;
  }

  return parsed.toString();
}

/**
 * Pure, zero-SDK social share URLs for promoting a business online.
 */
export function buildSocialShareLinks(opts: {
  businessName: string;
  coalitionName?: string;
  url: string;
}): SocialShareLinks {
  const biz = opts.businessName.trim();
  const coalition = opts.coalitionName?.trim();
  const shareText = coalition
    ? `Check out ${biz} — part of the ${coalition}! Support local mission-driven businesses:`
    : `Check out ${biz}! Support local mission-driven businesses:`;
  const encodedUrl = encodeURIComponent(opts.url);
  const encodedText = encodeURIComponent(shareText);
  const encodedCombo = encodeURIComponent(`${shareText} ${opts.url}`);
  const encodedSubject = encodeURIComponent(`Check out ${biz}`);

  return {
    shareText,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    linkedin: `https://www.linkedin.com/feed/?shareActive=true&text=${encodedCombo}`,
    bluesky: `https://bsky.app/intent/compose?text=${encodedCombo}`,
    x: `https://x.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    email: `mailto:?subject=${encodedSubject}&body=${encodedCombo}`,
  };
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
    ? `Social-impact business map — ${options.businessSlug}`
    : `Social-impact directory map — ${options.tenantId}`;

  return `<iframe src="${escapeHtml(src)}" title="${escapeHtml(title)}" width="${escapeHtml(widthAttr)}" height="${escapeHtml(heightAttr)}" style="border:0;border-radius:12px;" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
}

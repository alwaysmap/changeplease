import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getAdminStore } from '../services/admin';
import {
  DEFAULT_OG_IMAGE_URL,
  buildBusinessShareUrl,
  buildCampaignUrl,
  buildCoalitionDiscoveryUrl,
  buildEmbedSnippet,
  buildSocialShareLinks,
  formatQrCoalitionLabel,
  generateQrPngDataUrl,
  generateQrSvg,
  resolveOgImageUrl,
} from './qr';

describe('Local QR generator, campaign URLs, and embed snippet builder', () => {
  it('formats the QR coalition header with default placeholder or custom override', () => {
    expect(formatQrCoalitionLabel('Denver Social Impact Coalition')).toBe(
      'Part of the Denver Social Impact Coalition',
    );
    expect(
      formatQrCoalitionLabel('Denver Social Impact Coalition', 'Proud Member · Denver Local'),
    ).toBe('Proud Member · Denver Local');
    expect(formatQrCoalitionLabel('   ')).toBe('Part of our community directory');
  });

  it('builds dual QR URLs (in-store business share + coalition discovery) and zero-SDK social links', () => {
    expect(
      buildBusinessShareUrl('https://example.org', 'denver', 'dirt-coffee', 'counter'),
    ).toBe('https://example.org/denver/location/dirt-coffee?c=counter&share=1');
    expect(buildBusinessShareUrl('https://example.org/', 'denver', 'dirt-coffee')).toBe(
      'https://example.org/denver/location/dirt-coffee?share=1',
    );

    expect(
      buildCoalitionDiscoveryUrl('https://example.org/', 'denver', 'dirt-coffee', 'counter'),
    ).toBe('https://example.org/denver?from=dirt-coffee&c=counter');
    expect(buildCoalitionDiscoveryUrl('https://example.org', 'denver')).toBe(
      'https://example.org/denver',
    );

    const links = buildSocialShareLinks({
      businessName: 'Dirt Coffee',
      coalitionName: 'Denver Social Impact Coalition',
      url: 'https://example.org/denver/location/dirt-coffee',
    });
    expect(links.shareText).toContain('Dirt Coffee');
    expect(links.shareText).toContain('Denver Social Impact Coalition');
    expect(links.facebook).toContain('facebook.com/sharer/sharer.php?u=');
    expect(links.linkedin).toBe(
      `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(
        `${links.shareText} https://example.org/denver/location/dirt-coffee`,
      )}`,
    );
    expect(links.linkedin).not.toContain('share-offsite');
    expect(links.bluesky).toContain('bsky.app/intent/compose?text=');
    expect(links.x).toContain('x.com/intent/tweet?');
    expect(links.email).toContain('mailto:?subject=');

    const soloLinks = buildSocialShareLinks({
      businessName: 'Solo Cafe',
      url: 'https://example.org/solo/location/solo-cafe',
    });
    expect(soloLinks.shareText).toBe('Check out Solo Cafe! Support local mission-driven businesses:');
  });

  it('resolves og:image URLs to absolute HTTP(S) raster images (PNG/JPEG/GIF) for LinkedIn and social unfurling', () => {
    const siteUrl = 'https://esemaps.org';

    // Empty / nullish -> default PNG
    expect(resolveOgImageUrl(null, siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl(undefined, siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl('', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl('   ', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);

    // Unsafe / invalid URLs -> default PNG
    expect(resolveOgImageUrl('//evil.example/a.png', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl('javascript:alert(1)', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl('data:image/png;base64,AAA', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl('http://[invalid', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);

    // Relative tenant media paths -> absolute URLs
    expect(resolveOgImageUrl('/api/denver/media/locations/loc-1/a1b2c3.png', siteUrl)).toBe(
      'https://esemaps.org/api/denver/media/locations/loc-1/a1b2c3.png',
    );
    expect(resolveOgImageUrl('/api/denver/media/locations/loc-1/a1b2c3.jpg', siteUrl)).toBe(
      'https://esemaps.org/api/denver/media/locations/loc-1/a1b2c3.jpg',
    );

    // Formats unsupported by LinkedIn Open Graph -> default PNG
    expect(resolveOgImageUrl('/api/denver/media/locations/loc-1/a1b2c3.webp', siteUrl)).toBe(
      DEFAULT_OG_IMAGE_URL,
    );
    expect(resolveOgImageUrl('/favicon.svg', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(resolveOgImageUrl('https://cdn.example.org/hero.svg', siteUrl)).toBe(
      DEFAULT_OG_IMAGE_URL,
    );
    expect(resolveOgImageUrl('https://cdn.example.org/photo.WEBP', siteUrl)).toBe(
      DEFAULT_OG_IMAGE_URL,
    );

    // placehold.co normalization -> explicit PNG
    expect(
      resolveOgImageUrl('https://placehold.co/800x500/5d4037/ffffff?text=Harbor+%26+Hearth', siteUrl),
    ).toBe('https://placehold.co/800x500/5d4037/ffffff/png?text=Harbor+%26+Hearth');
    expect(
      resolveOgImageUrl('https://placehold.co/800x500/5d4037/ffffff/svg?text=Test', siteUrl),
    ).toBe('https://placehold.co/800x500/5d4037/ffffff/png?text=Test');
    expect(
      resolveOgImageUrl('https://placehold.co/800x500/5d4037/ffffff/webp?text=Test', siteUrl),
    ).toBe('https://placehold.co/800x500/5d4037/ffffff/png?text=Test');
    expect(resolveOgImageUrl('https://placehold.co/800x500.webp?text=Test', siteUrl)).toBe(
      'https://placehold.co/800x500.png?text=Test',
    );
    expect(resolveOgImageUrl('https://placehold.co/800x500.svg?text=Test', siteUrl)).toBe(
      'https://placehold.co/800x500.png?text=Test',
    );
    expect(resolveOgImageUrl('https://placehold.co/', siteUrl)).toBe(DEFAULT_OG_IMAGE_URL);
    expect(
      resolveOgImageUrl('https://placehold.co/1200x630/5d4037/ffffff/png?text=Harbor', siteUrl),
    ).toBe('https://placehold.co/1200x630/5d4037/ffffff/png?text=Harbor');

    // External HTTPS raster/CDN URL -> preserved unchanged
    expect(
      resolveOgImageUrl('https://images.unsplash.com/photo-12345?auto=format&fit=crop&w=1200', siteUrl),
    ).toBe('https://images.unsplash.com/photo-12345?auto=format&fit=crop&w=1200');
  });

  it('seeds /example and dense fixture locations with explicit 1200x630 PNG placehold.co URLs', async () => {
    const placeholdPngRe = /^https:\/\/placehold\.co\/1200x630\/[0-9a-f]+\/[0-9a-f]+\/png\?text=/i;
    const exampleLocs = await (await getAdminStore()).listLocations('example');
    expect(exampleLocs.length).toBeGreaterThanOrEqual(15);
    for (const loc of exampleLocs) {
      expect(loc.photo?.url, `${loc.name} should use 1200x630 PNG placehold.co URL`).toMatch(
        placeholdPngRe,
      );
    }

    const denseRaw = readFileSync(
      resolve(process.cwd(), 'public/fixtures/locations.dense.json'),
      'utf8',
    );
    const denseLocations = JSON.parse(denseRaw) as Array<{
      name: string;
      photo?: { url?: string } | null;
    }>;
    let checkedDenseCount = 0;
    for (const loc of denseLocations) {
      const url = loc.photo?.url;
      if (url && url.includes('placehold.co')) {
        checkedDenseCount += 1;
        expect(url, `${loc.name} dense fixture should use 1200x630 PNG placehold.co URL`).toMatch(
          placeholdPngRe,
        );
      }
    }
    expect(checkedDenseCount).toBeGreaterThan(0);
  });

  it('builds clean campaign landing URLs with optional campaign code', () => {
    expect(
      buildCampaignUrl('https://example.org', 'denver', 'dirt-coffee-bar-littleton', 'farmers-market'),
    ).toBe('https://example.org/denver/location/dirt-coffee-bar-littleton?c=farmers-market');

    expect(
      buildCampaignUrl('https://example.org/', 'denver', 'dirt-coffee-bar-littleton'),
    ).toBe('https://example.org/denver/location/dirt-coffee-bar-littleton');
  });

  it('generates valid local SVG and PNG QR codes without external network calls', async () => {
    const url = 'https://example.org/denver/location/dirt-coffee?c=counter';
    const svg = await generateQrSvg(url);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');

    const png = await generateQrPngDataUrl(url);
    expect(png.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('builds iframe embed snippets for both tenant-wide and single-business scopes', () => {
    const tenantSnippet = buildEmbedSnippet({
      origin: 'https://example.org',
      tenantId: 'denver',
      sizing: 'responsive',
      heightPx: 480,
      types: ['coffee-shop', 'bakery'],
      compact: true,
    });
    expect(tenantSnippet).toContain('src="https://example.org/denver/embed?types=coffee-shop%2Cbakery&amp;compact=1"');
    expect(tenantSnippet).toContain('width="100%"');
    expect(tenantSnippet).toContain('height="480"');

    const singleSnippet = buildEmbedSnippet({
      origin: 'https://example.org',
      tenantId: 'denver',
      businessSlug: 'dirt-coffee-bar-littleton',
      sizing: 'fixed',
      widthPx: 600,
      heightPx: 400,
    });
    expect(singleSnippet).toContain('src="https://example.org/denver/dirt-coffee-bar-littleton/embed"');
    expect(singleSnippet).toContain('width="600"');
    expect(singleSnippet).toContain('height="400"');
  });
});

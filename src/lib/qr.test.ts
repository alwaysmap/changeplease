import { describe, expect, it } from 'vitest';
import {
  buildBusinessShareUrl,
  buildCampaignUrl,
  buildCoalitionDiscoveryUrl,
  buildEmbedSnippet,
  buildSocialShareLinks,
  formatQrCoalitionLabel,
  generateQrPngDataUrl,
  generateQrSvg,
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
    expect(links.linkedin).toContain('linkedin.com/sharing/share-offsite/?url=');
    expect(links.bluesky).toContain('bsky.app/intent/compose?text=');
    expect(links.x).toContain('x.com/intent/tweet?');
    expect(links.email).toContain('mailto:?subject=');

    const soloLinks = buildSocialShareLinks({
      businessName: 'Solo Cafe',
      url: 'https://example.org/solo/location/solo-cafe',
    });
    expect(soloLinks.shareText).toBe('Check out Solo Cafe! Support local mission-driven businesses:');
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

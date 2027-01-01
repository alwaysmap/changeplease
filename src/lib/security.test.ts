import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGE_BYTES,
  assertSameOrigin,
  createRateLimiter,
  neutralizeCsvFormula,
  resolvePublicOrigin,
  sanitizeHttpUrl,
  sanitizePlainText,
  sanitizeRedirectPath,
  validateImageUpload,
} from './security';

describe('Official user-input security checks', () => {
  describe('sanitizeHttpUrl (anti-XSS / anti-SSRF scheme allowlist)', () => {
    it('accepts valid http and https URLs', () => {
      expect(sanitizeHttpUrl('https://dirtcoffee.org/about?x=1')).toBe(
        'https://dirtcoffee.org/about?x=1',
      );
      expect(sanitizeHttpUrl('http://example.org')).toBe('http://example.org/');
      expect(sanitizeHttpUrl('   ')).toBeNull();
      expect(sanitizeHttpUrl(null)).toBeNull();
    });

    it('rejects javascript:, data:, vbscript:, file:, and protocol-relative URLs', () => {
      for (const bad of [
        'javascript:alert(1)',
        'JaVaScRiPt:alert(document.cookie)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox(1)',
        'file:///etc/passwd',
        '//evil.com/phish',
        'https://example.org/\u0000evil',
      ]) {
        expect(() => sanitizeHttpUrl(bad)).toThrow(/http/i);
      }
    });
  });

  describe('sanitizeRedirectPath (open-redirect prevention)', () => {
    it('allows only same-tenant relative paths', () => {
      expect(sanitizeRedirectPath('/denver/admin', 'denver')).toBe('/denver/admin');
      expect(sanitizeRedirectPath('/denver/portal?tab=drafts', 'denver')).toBe(
        '/denver/portal?tab=drafts',
      );
    });

    it('neutralizes external, protocol-relative, backslash, and cross-tenant redirects', () => {
      const fallback = '/denver/admin';
      for (const malicious of [
        'https://evil.com',
        '//evil.com/denver/admin',
        '/\\evil.com',
        '/denver/../boulder/admin',
        '/boulder/admin',
        'javascript:alert(1)',
        '',
      ]) {
        expect(sanitizeRedirectPath(malicious, 'denver', fallback)).toBe(fallback);
      }
    });
  });

  describe('sanitizePlainText (control-char stripping and length bounds)', () => {
    it('strips NUL and unsafe control characters while keeping normal text and newlines', () => {
      expect(sanitizePlainText('  Hello\u0000World\u0007\nLine 2  ', 100)).toBe(
        'HelloWorld\nLine 2',
      );
    });

    it('rejects input exceeding max length', () => {
      expect(() => sanitizePlainText('a'.repeat(51), 50)).toThrow(/maximum length/i);
    });
  });

  describe('validateImageUpload (MIME allowlist + magic-byte sniffing + size cap)', () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const validWebp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const htmlSpoof = new TextEncoder().encode('<svg onload=alert(1)></svg>');

    it('accepts genuine PNG, JPEG, and WebP images within size limits', () => {
      expect(validateImageUpload(validPng, 'image/png')).toEqual({
        mimeType: 'image/png',
        ext: 'png',
      });
      expect(validateImageUpload(validJpeg, 'image/jpeg')).toEqual({
        mimeType: 'image/jpeg',
        ext: 'jpg',
      });
      expect(validateImageUpload(validWebp, 'image/webp')).toEqual({
        mimeType: 'image/webp',
        ext: 'webp',
      });
    });

    it('rejects SVG, HTML spoofed as PNG, and oversized files', () => {
      expect(() => validateImageUpload(htmlSpoof, 'image/svg+xml')).toThrow(/unsupported/i);
      expect(() => validateImageUpload(htmlSpoof, 'image/png')).toThrow(/signature|magic/i);
      const tooBig = new Uint8Array(MAX_IMAGE_BYTES + 1);
      tooBig.set(validPng, 0);
      expect(() => validateImageUpload(tooBig, 'image/png')).toThrow(/size|limit/i);
    });
  });

  describe('neutralizeCsvFormula (CSV/spreadsheet formula injection)', () => {
    it('prefixes formula-triggering leading characters with a single quote', () => {
      expect(neutralizeCsvFormula('=CMD|" /C calc"!A0')).toBe("'=CMD|\" /C calc\"!A0");
      expect(neutralizeCsvFormula('+1234')).toBe("'+1234");
      expect(neutralizeCsvFormula('-1+1')).toBe("'-1+1");
      expect(neutralizeCsvFormula('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
      expect(neutralizeCsvFormula('Normal Coffee Shop')).toBe('Normal Coffee Shop');
    });
  });

  describe('assertSameOrigin (CSRF defense-in-depth)', () => {
    it('allows same-origin POST/DELETE requests and requests without Origin header', () => {
      const sameOriginReq = new Request('https://app.example.org/api/denver/admin/locations', {
        method: 'POST',
        headers: { origin: 'https://app.example.org' },
      });
      expect(() => assertSameOrigin(sameOriginReq)).not.toThrow();

      const nonBrowserReq = new Request('https://app.example.org/api/denver/admin/locations', {
        method: 'POST',
      });
      expect(() => assertSameOrigin(nonBrowserReq)).not.toThrow();
    });

    it('rejects cross-origin state-changing requests with 403', () => {
      const evilReq = new Request('https://app.example.org/api/denver/admin/locations', {
        method: 'POST',
        headers: { origin: 'https://evil.example.com' },
      });
      expect(() => assertSameOrigin(evilReq)).toThrow(/cross-origin|csrf/i);
    });
    it('allows same-origin requests behind HTTPS reverse proxies (Cloud Run / Preview)', () => {
      const proxiedReq = new Request('http://localhost:4321/api/auth/session', {
        method: 'POST',
        headers: {
          origin: 'https://preview.example.run.app',
          'x-forwarded-host': 'preview.example.run.app',
          'x-forwarded-proto': 'https',
        },
      });
      expect(() => assertSameOrigin(proxiedReq)).not.toThrow();

      const spoofedProxiedReq = new Request('http://localhost:4321/api/auth/session', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example.com',
          'x-forwarded-host': 'preview.example.run.app',
          'x-forwarded-proto': 'https',
        },
      });
      expect(() => assertSameOrigin(spoofedProxiedReq)).toThrow(/CSRF|cross-origin/i);
    });
  });

  describe('Rate limiting & enrollment spam protection', () => {
    it('enforces bounded per-key rate limits and resets cleanly after windowMs', () => {
      const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2, maxKeys: 2 });
      expect(limiter.check('ip-a', 1_000)).toEqual({ allowed: true, remaining: 1, retryAfterSec: 0 });
      expect(limiter.check('ip-a', 2_000)).toEqual({ allowed: true, remaining: 0, retryAfterSec: 0 });
      const blocked = limiter.check('ip-a', 3_000);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSec).toBe(8);

      // Resets cleanly after window expires
      expect(limiter.check('ip-a', 12_000)).toEqual({
        allowed: true,
        remaining: 1,
        retryAfterSec: 0,
      });

      // Bounded key eviction does not throw when maxKeys is exceeded
      expect(limiter.check('ip-b', 12_000).allowed).toBe(true);
      expect(limiter.check('ip-c', 12_000).allowed).toBe(true);
    });

    it('enforces honeypot + 429 rate limit on /api/enrollments', async () => {
      const { readFileSync } = await import('node:fs');
      const { resolve } = await import('node:path');
      const enrollApi = readFileSync(
        resolve(process.cwd(), 'src/pages/api/enrollments.ts'),
        'utf8',
      );
      expect(enrollApi).toContain('companyFax');
      expect(enrollApi).toContain('429');
    });

    it('resolves public site origin dynamically without legacy pages.dev fallbacks', async () => {
      const { readFileSync } = await import('node:fs');
      const { resolve } = await import('node:path');
      const baseSrc = readFileSync(resolve(process.cwd(), 'src/layouts/Base.astro'), 'utf8');
      expect(baseSrc).not.toContain('pages.dev');
      expect(baseSrc).toContain('resolvePublicOrigin');

      // 1. Runtime PUBLIC_SITE_URL wins over incoming headers
      const req = new Request('http://localhost:8080/denver', {
        headers: {
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'ese-web.run.app',
        },
      });
      expect(resolvePublicOrigin(req, { PUBLIC_SITE_URL: 'https://esemaps.org/' })).toBe(
        'https://esemaps.org',
      );

      // 2. Reverse-proxy headers win when PUBLIC_SITE_URL is unset
      expect(resolvePublicOrigin(req, {})).toBe('https://ese-web.run.app');

      // 3. Falls back cleanly to incoming request origin in local dev
      const localReq = new Request('http://localhost:4321/denver');
      expect(resolvePublicOrigin(localReq, {})).toBe('http://localhost:4321');
    });
  });
});

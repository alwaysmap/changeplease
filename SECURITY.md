# Security Policy & Official Security Checks

This repository enforces a **mechanically verified security baseline** across every user input, API endpoint, Firestore rule, and build artifact.

## 1. User-Input Validation Invariants (`src/lib/security.ts`)
Every untrusted value entering the platform MUST pass through the central security validators before persistence or rendering:

| Threat | Control | Enforced In |
| --- | --- | --- |
| **Stored / Reflected XSS (`javascript:`, `data:`, HTML injection)** | Strict `http:`/`https:` scheme allowlist (`sanitizeHttpUrl`) + Astro HTML escaping on all rendered fields | `src/lib/security.ts`, `src/services/admin/store.ts`, `tests/security.spec.ts` |
| **Open Redirects (`?next=https://evil.com`, `//evil.com`, `..`)** | Same-tenant normalized path allowlist (`sanitizeRedirectPath`) | `src/pages/[tenant]/login.astro`, `tests/security.spec.ts` |
| **Control-Char / Oversized Input DoS** | NUL & unsafe ASCII control-char stripping + hard length caps (`sanitizePlainText`) | `src/lib/security.ts`, `src/services/admin/store.ts` |
| **Malicious File Uploads / Stored SVG XSS** | MIME allowlist (`image/jpeg`, `image/png`, `image/webp` — never SVG) + **magic-byte header verification** + 5 MB max size (`validateImageUpload`) | `src/lib/security.ts`, `src/lib/security.test.ts` |
| **CSV / Spreadsheet Formula Injection (`=CMD\|...`)** | Leading `=`, `+`, `-`, `@`, `\t`, `\r` cells prefixed with `'` (`neutralizeCsvFormula`) | `src/services/portability.ts` |
| **Cross-Site Request Forgery (CSRF)** | `SameSite=Lax; HttpOnly` session cookies + `Origin` verification (`assertSameOrigin`) on all state-changing `POST`/`DELETE` APIs | `src/pages/api/**`, `tests/security.spec.ts` |
| **Clickjacking & MIME Sniffing** | `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cache-Control: no-store` on all auth/admin/portal/API routes (`frame-ancestors *` ONLY on `/embed`) | `src/services/auth/session.ts`, `src/pages/[tenant]/embed.astro` |
| **Cross-Tenant Data Leakage** | Strict `tenants/{tenantId}/...` path scoping, RBAC claim verification (`assertTenantRole`), and emulator-tested `firestore.rules` | `src/services/auth/rbac.ts`, `firestore.rules`, `tests/firestore-rules.test.ts` |

## 2. Running the Official Security Checks Locally & in CI
```bash
# Fast unit + RBAC + session + Firestore Security Rules emulator suite
pnpm ci:security

# End-to-end browser security regression suite (XSS, CSRF, open redirects, headers, cross-tenant)
pnpm exec playwright test tests/security.spec.ts

# Production dependency vulnerability audit
pnpm audit --prod --audit-level=high
```

All security unit tests, Firestore Security Rules suites, and `tests/security.spec.ts` run automatically on every `git push` (`.githooks/pre-push`) and in GitHub Actions (`.github/workflows/ci.yml`).

## 3. Secrets Handling
- **Zero secrets in git** — production secrets live in Google Cloud Secret Manager; human credentials live in 1Password (`.env.op.example`).
- Local development and CI run 100% offline with zero secrets (`USE_FIXTURES=1`).

## 4. Reporting a Vulnerability
Please open a private GitHub Security Advisory on `alwaysmap/changeplease` rather than a public issue so we can patch and release cleanly.

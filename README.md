# Social Impact Directories (`alwaysmap/ese-web`)

**Live site:** [ese-web-e3uh7g42jq-uc.a.run.app](https://ese-web-e3uh7g42jq-uc.a.run.app)

A free/near-free, multi-tenant community map and promotional platform for **employment social enterprises (ESEs)**, regional coalitions, and mission-driven businesses.

## What It Does
- **Multi-tenant interactive maps:** Support both regional **Coalitions / Collectives** (parent of many businesses) and **Individual Businesses** under isolated `/<tenant>` directories with opt-in public discovery.
- **Embeddable website maps:** Drop a coalition map (`/<tenant>/embed`) or single-business map (`/<tenant>/<slug>/embed`) into any existing website with fixed or responsive sizing.
- **Dual printable QR flyers & virtuous promotion loop:** Every business gets two counter-ready QR codes (printable together or separately as PDF):
  - **Share This Business QR** → opens the business page with a 1-tap native mobile share sheet & zero-SDK social share links (with rich SSR Open Graph previews).
  - **Coalition Discovery QR** → opens the coalition map so in-store visitors discover other mission-driven businesses nearby.
- **Cookie-free, anti-gaming scan metrics:** Tracks scans per campaign, business, and coalition with zero cookies, zero stored PII, bot/prefetch filtering, and 1-hour salted SHA-256 deduplication.
- **Multi-owner governance & data portability:** Multiple Site Owners, Coalition Admins, and Business Owners (no single point of failure), draft approval workflow, read-only freeze (`PLATFORM_READ_ONLY=1`), and 1-click full JSON + media manifest backups.

## Architecture & Docs
- **[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)** — System architecture diagram, multi-tenant data model, and Architecture Decision Log (ADRs).
- **[`docs/OPERATIONS.md`](./docs/OPERATIONS.md)** — Complete initial GCP/Terraform/Firebase setup vs. ongoing day-2 maintenance manual.
- **[`docs/HANDOFF.md`](./docs/HANDOFF.md)** — 1-page non-technical Site Owner handoff runbook.
- **[`SECURITY.md`](./SECURITY.md)** — Input validation, CSRF, rate limiting, and Firestore rules security posture.
- **[`AGENTS.md`](./AGENTS.md)** — Repository guardrails (strict Red → Green TDD, `pnpm` + `mise`, no timing-based tests).

## Tech Stack

| Layer | Choice |
| :--- | :--- |
| Web / SSR | Astro 7 (`output: 'server'`, `@astrojs/node`), Node 22, vanilla TypeScript |
| Hosting | Google Cloud Run v2 (scale-to-zero `min_instance_count = 0`, `cpu_idle = true`) |
| Auth | Firebase Authentication (Google & Apple OAuth) + `HttpOnly` `__session` cookies |
| Database & Media | Cloud Firestore (`tenants/{tenantId}/...`) + Google Cloud Storage |
| Maps & QR | MapLibre GL JS + OpenFreeMap (free, zero API key) + local `qrcode` SVG/PNG |
| IaC & CI/CD | Terraform (`infra/`, GCS remote state) + GitHub Actions (keyless WIF) |

## Zero-Secret Local Development

```bash
mise install
pnpm install
pnpm dev:fast        # Offline dev with auto-seeded example, denver & portland-arts tenants
pnpm dev:empty       # Completely empty first-run experience (EMPTY_SEED=1)
pnpm dev:emulators   # Lightweight Firebase Auth + Firestore emulators with seeded personas
```

## Testing & Quality Gates

```bash
pnpm ci:tdd-and-lint # Fail-fast Red -> Green TDD history check, ESLint (jsx-a11y), Astro check
pnpm test:coverage   # Vitest unit suite with coverage thresholds
pnpm ci:security     # Input validation, RBAC, session, and Firestore Security Rules tests
pnpm test:visual     # Playwright mobile + desktop visual & E2E suite (Chromium & WebKit)
```

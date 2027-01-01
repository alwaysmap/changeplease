# Architecture & Design Decisions

This document describes the current system architecture of **Social Impact Directories (`alwaysmap/ese-web`)** and records the key architectural decisions that shaped it. It is intentionally high-level: read this to reason about **how the pieces fit together and why**, without reading every file in `src/`.

For operational bootstrap and day-2 maintenance, see [`docs/OPERATIONS.md`](./OPERATIONS.md) and [`docs/HANDOFF.md`](./HANDOFF.md).

---

## 1. System Architecture

```mermaid
flowchart TB
  subgraph Clients["Clients (Mobile & Desktop)"]
    Visitor["Public Visitor / QR Scanner\n(Map, Business Page, 1-Tap Share)"]
    Embed["Partner Website\n(Embedded Map via /embed)"]
    Owner["Business Owner\n(/&lt;tenant&gt;/portal)"]
    Admin["Coalition Admin\n(/&lt;tenant&gt;/admin)"]
    SiteOwner["Site Owners (2+)\n(/site-owner)"]
  end

  subgraph GCP["Google Cloud Platform (employment-social-enterprises)"]
    CR["Cloud Run v2 (ese-web)\nAstro 7 SSR · Node 22\nmin_instances=0 · cpu_idle=true"]
    Auth["Firebase Authentication\n(Google & Apple OAuth)"]
    FS["Cloud Firestore (Native)\ntenants/{tenantId}/..."]
    GCS["Cloud Storage Media Bucket\n(Tenant-scoped photos)"]
    SM["Secret Manager\n(Session / optional secrets)"]
    AR["Artifact Registry\n(Keep latest 5 images)"]
  end

  subgraph External["Zero-Key Map Tiles"]
    OFM["OpenFreeMap Vector Tiles\n(MapLibre GL JS)"]
  end

  subgraph Delivery["CI/CD & IaC"]
    GHA["GitHub Actions\nci.yml (8 gates) → release.yml (tags v*)"]
    WIF["Workload Identity Federation\n(Keyless OIDC → Deployer SA)"]
    TF["Terraform (infra/)\nRemote State in Versioned GCS"]
  end

  Visitor --> CR
  Embed --> CR
  Owner --> CR
  Admin --> CR
  SiteOwner --> CR

  Visitor -. "Vector tiles" .-> OFM
  Embed -. "Vector tiles" .-> OFM

  CR <--> |"ID Token → HttpOnly __session"| Auth
  CR <--> |"Tenant-scoped reads/writes"| FS
  CR <--> |"Validated photo upload/serve"| GCS
  CR --> SM

  GHA --> |"Keyless OIDC"| WIF
  WIF --> |"Build & push image"| AR
  WIF --> |"Deploy --to-latest & prune old revisions"| CR
  TF -. "Provisions & configures" .-> GCP
```

### Request & Data Flow Summary
- **Public rendering:** Every route is server-rendered HTML via Astro 7 (`output: 'server'`, `@astrojs/node`), shipping minimal or zero JS on content pages (`/`, `/help`, `/about`, `/flyer`) and targeted vanilla TypeScript modules on interactive pages (MapLibre locator and admin forms).
- **Virtuous QR promotion loop:** Every business location generates **two** printable counter QR codes (with coalition header + direct URL):
  1. **Business Share QR** (`/<tenant>/location/<slug>?c=<code>&share=1`) → lands on the business page with a 1-tap native Web Share API / zero-SDK social share panel and SSR Open Graph tags.
  2. **Coalition Discovery QR** (`/<tenant>?from=<slug>&c=<code>`) → lands on the coalition map so in-store visitors discover other mission-driven businesses in the same coalition.
  - Both QR codes record cookie-free, bot-filtered, 1-hour deduplicated scan metrics rolled up to the originating business and coalition.
- **Multi-tenant data boundary:** All tenant data lives strictly under `tenants/{tenantId}/...` in Firestore (and `tenants/{tenantId}/locations/{locationId}/...` in GCS). There are no shared business collections.

```mermaid
flowchart LR
  Root["tenants/{tenantId}"] --> Meta["Tenant Settings\n(displayName, mode, listedPublicly, aboutText)"]
  Root --> Locs["locations/{locationId}\n(schemaVersion, slug, ownerUids[], coords, photo)"]
  Root --> Types["types/{typeKey}\n(label, color, icon)"]
  Root --> Drafts["drafts/{locationId}\n(pending owner edits for admin approval)"]
  Root --> Members["members/{uid}\n(tenant_admin | business_owner)"]
  Root --> Camps["campaigns/{campaignId}\n(code, locationId, dailyScans)"]
```

---

## 2. Architecture Decision Log (ADRs)

### ADR-01: Astro 7 SSR on Cloud Run (Scale-to-Zero) over Static Hosting or Custom Backends
- **Context:** The original app was a static Cloudflare Pages site backed by a Google Sheet. Supporting multi-tenant coalitions, role-based dashboards, photo uploads, QR scan tracking, and instant edits without rebuild delays required a server runtime, while keeping idle hosting cost at \$0.
- **Decision:** Run Astro 7 in `output: 'server'` mode on **Node 22 + Google Cloud Run v2**, provisioned via Terraform with `min_instance_count = 0`, `cpu_idle = true`, 100% `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST`, Artifact Registry cleanup policies (keep latest 5), and automatic post-deploy revision pruning in `.github/workflows/release.yml`. Choose Node 22 over Bun for boring, mainstream maintainability.
- **Consequences:** Near-zero idle cost, zero stale-revision billing traps, and a standard single-container deployment any developer can run with Docker or `pnpm dev:fast`.

### ADR-02: Server-Rendered HTML + Vanilla TypeScript Instead of Astro Islands / React
- **Context:** Mobile shoppers scanning QR codes in storefronts need instant loads; future open-source maintainers should not have to debug a secondary UI framework.
- **Decision:** Do not install React/Vue/Svelte or use Astro Islands (`client:*`). Keep pages server-rendered HTML with small Vite-bundled `<script>` modules backed by pure TypeScript state modules (`src/lib/`, `src/locator/`, `src/services/`).
- **Consequences:** Only 7 runtime dependencies, minimal mobile JS payload, and fast deterministic unit testing in Vitest. Islands remain an easy opt-in later if a genuinely complex client widget is ever needed.

### ADR-03: Strict Multi-Tenancy Supporting Both Coalitions & Individual Businesses
- **Context:** A tenant may be either a regional **Coalition / Collective** (parent of many businesses) or a single **Individual Business**. Coalitions should control whether they appear publicly.
- **Decision:** Scope all routes and data under `/<tenant>` and `tenants/{tenantId}/...` with `mode: 'coalition' | 'single'` and `listedPublicly: false` by default. Root `/` is a platform landing page showing **only** the fictional `Riverbend Community Network` (`/example`) sample map and clearly labeled Example QR flyer, with no raw `/slug` labels exposed in user-facing copy.
- **Consequences:** Zero default-tenant leakage, honest cross-tenant isolation (verified in dev and CI with two unrelated tenants `denver` and `portland-arts`), and plain-English onboarding on `/enroll` and `/help`.

### ADR-04: Tightly Focused Promotional Tool — Not a Social Network or Heavy CMS
- **Context:** Loose regional coalitions rarely share a common business system, and building a full social network or CMS creates moderation burden and feature bloat.
- **Decision:** Focus strictly on discovery, promotion, and measurable impact: interactive maps, embeddable website maps (`/<tenant>/embed` and `/<tenant>/<slug>/embed`), dual counter QR flyers (Business Share + Coalition Discovery), and 1-tap sharing out to existing social platforms via native Web Share API + zero-SDK links. Explicitly exclude coupons, user feeds/comments, third-party analytics SDKs, and WhatsApp group QR flows.
- **Consequences:** Small, maintainable surface area that directly drives the in-store → online share → coalition discovery loop.

### ADR-05: Cookie-Free, Anti-Gaming QR Scan Metrics
- **Context:** Coalitions and funders need trustworthy visit and event metrics per business without cookie banners, third-party trackers, or PII storage, and without counts being inflated by bots or repeated refreshes.
- **Decision:** Isolate tracking behind the pluggable `CampaignTracker` interface (`src/services/tracking/tracker.ts`). Filter automated crawlers, social link-preview bots (Slack, LinkedIn, Facebook, WhatsApp, etc.), and browser prefetches via `isAutomatedScanRequest`. Deduplicate repeat scans using an ephemeral process-salted `SHA-256(salt + tenant + campaign + IP + User-Agent)` over a bounded 1-hour rolling window (`maxDedupEntries = 10,000`). Both Business Share QR and Coalition Discovery QR scans roll up to the originating business and coalition.
- **Consequences:** Zero cookies, zero raw IP persistence, bounded SSR memory, and realistic scan counts.

### ADR-06: Multi-Owner, Zero-SPOF Governance
- **Context:** Community organizations experience volunteer turnover; locking administration to a single person creates a single point of failure.
- **Decision:** Support multiple **Site Owners** (`/site-owner`, `/api/site-owner/owners`), multiple **Coalition Admins** per tenant, and multiple **Business Owners** (`ownerUids: string[]`) per location. Enforce server-side lockout guards preventing removal of the last Site Owner or last Coalition Admin. Route every signed-in user directly to their most logical workspace (`/site-owner`, `/<tenant>/admin`, or `/<tenant>/portal`).
- **Consequences:** Safe operator handoff and resilient day-to-day administration without lockout risk.

### ADR-07: Additive-Only Schema Evolution & Full-Platform Portability
- **Context:** Organizations must own their data and be able to back up or leave the platform cleanly even if the host shuts down.
- **Decision:** Stamp records with `schemaVersion` and normalize old documents at read time via `src/services/migrations/upcast.ts` (never deleting deprecated fields). Support `PLATFORM_READ_ONLY=1` maintenance freeze (returning HTTP `503` on writes) plus 1-click JSON export/import (`src/services/portability.ts`) including a deduplicated `assetManifest` of GCS photo URLs.
- **Consequences:** Non-destructive upgrades across versions and zero vendor lock-in.

### ADR-08: Defense-in-Depth Security Without CAPTCHAs
- **Context:** Public enrollment forms, photo uploads, and multi-tenant APIs are common targets for spam, XSS, CSRF, and cross-tenant abuse.
- **Decision:** Centralize input validation (`src/lib/security.ts` — HTTP/HTTPS URL allowlist, CSV formula neutralization, magic-byte + size image validation, `parseOwnedMediaKey` for photo deletes), enforce reverse-proxy-aware `assertSameOrigin` CSRF checks on mutations, protect `/api/enrollments` with an invisible `companyFax` honeypot + bounded per-IP rate limiter (`createRateLimiter`), and test Firestore Security Rules against the Firebase Emulator in CI.
- **Consequences:** Strong abuse resistance without degrading UX with CAPTCHAs.

### ADR-09: Mechanically Enforced Red → Green TDD & Deterministic Mobile CI
- **Context:** Mobile touch/map regressions and flaky browser tests erode trust and slow down development.
- **Decision:** Enforce Red → Green TDD mechanically via `.githooks/commit-msg`, `.githooks/pre-push`, and `scripts/check-tdd-history.mjs`. Prohibit timing-based test waits (`waitForTimeout`, `sleep`, `setTimeout`). Stub external OpenFreeMap styles/tiles in `tests/fixtures.ts` for all non-basemap E2E specs (while keeping `tests/basemap.spec.ts` on real tiles) and run WebKit jobs with `--workers=1` in CI.
- **Consequences:** Fast, deterministic 5-browser CI (`chromium-mobile-small`, `chromium-mobile`, `chromium-desktop`, `webkit-mobile`, `webkit-desktop`) that catches regressions before anything reaches `main` or Cloud Run.

### ADR-10: Zero-Secret Local Onboarding & Keyless Production Ops
- **Context:** Any open-source contributor should be able to run tests locally in minutes, and production deploys should never rely on long-lived service-account JSON keys.
- **Decision:** Pin Node/pnpm/Terraform in `mise.toml`. Provide zero-secret offline dev (`pnpm dev:fast`, `pnpm dev:empty`, `pnpm dev:emulators` with auto-seeded personas). Store Terraform state in a versioned GCS bucket (`infra/main.tf`), authenticate GitHub Actions via keyless Workload Identity Federation (`infra/wif.tf`), and document human break-glass credentials for 1Password (`.env.op.example`).
- **Consequences:** Zero secrets in git, smooth contributor onboarding, and repeatable handoff.

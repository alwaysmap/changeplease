---
title: "feat: Multi-tenant Firebase/Cloud Run platform — strict isolation, business portal, embeddable map, and pluggable QR/campaign tracking"
type: feat
status: proposed
date: 2026-12-30
supersedes: docs/plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md
---

# feat: Multi-Tenant Firebase / Cloud Run Platform

## Summary

This plan supersedes the Directus Cloud ($30/mo) + Google Sheets migration plan and pivots **Social Impact Businesses (SIB)** to a **near-free, multi-tenant Google Cloud / Firebase platform** operated centrally so non-technical regional organizations and small businesses have zero setup or upgrade friction.

### Core Goals
1. **Free or near-free operation** at regional scale on Google Cloud Run + Cloud Firestore + Firebase Auth (preserving the existing Astro 5 + MapLibre GL JS + OpenFreeMap $0 tile UI).
2. **Strict tenant separation from day one** — every piece of data is isolated under `tenants/{tenantId}/...`, enforced in both application code and Cloud Firestore Security Rules.
3. **Zero-effort automatic upgrades** — central git tags (`vX.Y.Z`) publish Cloud Run revisions with release-channel tags (`stable` for automatic patches, `latest` for automatic minor/major updates); regional admins choose their channel via a simple dropdown.
4. **Non-destructive, version-tolerant data migrations** — `schemaVersion` on every document, additive-only schema evolution, Zod read-time upcasting with safe defaults, and automatic pre-migration JSON snapshots.
5. **Guaranteed data safety & portability** — one-click JSON + CSV Export and Import/Restore per tenant so any organization can preserve or move its directory if the service ever shuts down.
6. **Social logins for admins & businesses** — Firebase Auth with Google and Apple Sign-In for regional admins (`tenant_admin`) and small business owners (`business_owner`, with admin approval before publishing).
7. **Embeddable map** — `/<tenant>/embed` (shows all businesses in the tenant) and `/<tenant>/<businessSlug>/embed` (shows a single business on the map), paired with an `<iframe>` embed builder supporting custom width/height or responsive sizing and compact in-embed pin cards.
8. **Pluggable, zero-dependency QR & campaign tracking** — businesses and admins can generate print-ready counter flyers, downloadable PNG/SVG QR codes, rich SSR Open Graph social previews, and lightweight event/campaign links behind a swappable `CampaignTracker` interface that rolls up traffic to each business (no coupons).
9. **Hermetic `pnpm` + `mise` toolchain & strict TDD gates** — reproducible tooling via `mise.toml` (compatible with Nix/mise), ultra-slim GitHub Actions that only call `pnpm` scripts, lightweight Auth+Firestore-only local emulator, enforced linting, strict Vitest coverage thresholds, unconditional multi-phone Playwright E2E tests, and mechanical Red→Green TDD hooks.

---

## Architecture Overview

```mermaid
flowchart TD
    Visitor["Visitor / Embedded Site"] --> Router["Cloud Run Edge / Tenant Router"]
    Admin["Regional Admin / Business Owner (Google & Apple Sign-In)"] --> Router

    Router -->|"channel: stable"| RevStable["Cloud Run Revision (stable tag)"]
    Router -->|"channel: latest"| RevLatest["Cloud Run Revision (latest tag)"]

    RevStable --> AstroSSR["Astro 5 SSR (@astrojs/node) + MapLibre + OpenFreeMap"]
    RevLatest --> AstroSSR

    AstroSSR --> Auth["Firebase Auth (Google + Apple + Custom Claims)"]
    AstroSSR --> DS["DataSource Interface (FirestoreDataSource / FixtureSource)"]
    AstroSSR --> Tracker["CampaignTracker Interface (Firestore / Noop / Pluggable)"]

    DS --> FS["Cloud Firestore (tenants/{tenantId}/...)"]
    Tracker --> FS
```

### Why This Stack Fits
- **Cost**: Cloud Run scales to zero when idle; Firestore and Firebase Auth have generous free tiers; OpenFreeMap tiles are $0. A low-traffic multi-region deployment stays free or a few dollars per month.
- **No Google Sheets / no external CMS**: Non-technical admins and businesses work directly inside the web app.
- **Instant social previews**: Astro SSR renders per-location Open Graph / Twitter Card tags dynamically from Firestore, so newly approved businesses immediately share cleanly on social media without waiting for a static rebuild.
- **Offline dev preserved**: `pnpm dev:fast` continues using `FixtureSource` (`public/fixtures/*.json`) with zero cloud credentials required.

---

## Data Model & Strict Tenant Separation

Every Firestore document lives beneath `tenants/{tenantId}` — no shared top-level collections for business data.

### Tenant Shapes (One Unified Model)
A tenant can be **either**:
- **Single-business tenant (`mode: "single"`)** — an individual business using the platform on its own (still has its own `tenantId` and a singular business record underneath it, so it can grow or export with the exact same schema).
- **Organization / coalition tenant (`mode: "coalition"`)** — a regional organization or loose coalition of businesses (`tenantId` is the organization's readable slug, with multiple businesses underneath).

### Trustworthy, Tenant-Unique Slugs
When someone scans a QR code or clicks a shared link, the URL should look recognizable and trustworthy (e.g., `/denver-impact/location/purple-door-coffee` or `/denver-impact/location/purple-door-coffee?c=farmers-market-4x9p`):
- Every business `slug` is **unique within its tenant** (enforced via a `slugs/{slug}` uniqueness index doc inside `tenants/{tenantId}` in a Firestore transaction).
- Slugs are generated from the business name in readable `kebab-case`. If a collision occurs within the tenant (or when generating short event/campaign codes), a short readable suffix (4 lowercase unambiguous alphanumeric chars, e.g. `-7k2m`, excluding `0/o/1/l`) is appended automatically.

```text
tenants/{tenantId}
  ├── (doc fields)
  │     slug, displayName, mode ("single" | "coalition"),
  │     defaultCenter { lat, lng }, defaultZoom,
  │     releaseChannel ("stable" | "latest"), schemaVersion, createdAt
  │
  ├── slugs/{businessSlug}              // uniqueness lock within tenant -> { locationId }
  │
  ├── locations/{locationId}
  │     schemaVersion, name, slug (unique within tenant), address, city, state,
  │     lat, lng, website, mission, populationsServed[], hiringModel,
  │     photo { url }, type, featured,
  │     status ("Approved" | "Soon" | "Hidden" | "Pending"),
  │     ownerUid (nullable), pendingDraft (nullable object for owner edits),
  │     lastModified, createdAt
  │
  ├── types/{typeKey}
  │     schemaVersion, key, label, color, icon, sortOrder
  │
  ├── campaigns/{campaignId}
  │     schemaVersion, locationId, locationSlug, name,
  │     code (readable slug + optional short random suffix, unique within tenant),
  │     active, createdAt
  │
  ├── campaignStats/{campaignId}        // rolled-up counters (isolated for pluggability)
  │     locationId, totalScans, outboundClicks, lastScanAt
  │     └── daily/{YYYY-MM-DD}
  │           scans, outboundClicks
  │
  └── snapshots/{snapshotId}            // pre-migration & manual safety snapshots
        schemaVersion, reason, createdAt, createdBy, payloadJson (or Storage ref)
```

### Security Rules Enforcement (Defense in Depth)
- **Public read**: Only `tenants/{tenantId}` metadata, `types/*`, `campaigns/*` (active only), and `locations/*` where `status in ["Approved", "Soon"]`. Pending/hidden locations and `pendingDraft` fields are never exposed publicly.
- **Role & tenant claims**: Firebase Auth custom claims carry `{ role: "super_admin" | "tenant_admin" | "business_owner", tenantId: "<slug>", ownedLocationIds: [...] }`.
- **Cross-tenant denial**: Every Firestore rule explicitly checks `request.auth.token.tenantId == tenantId` (or `role == "super_admin"`).
- **Business owner boundaries**: A `business_owner` can read/write only their own location's `pendingDraft` and create/manage `campaigns` scoped to their `locationId`; they cannot self-approve (`status` transitions to `Approved` require `tenant_admin`).
- **Firestore rules authoring**: When implementing Phase 1, delegate `firestore.rules` authoring to the `firestore-rules-author` specialist subagent and verify with the lightweight Firebase Emulator.

---

## Non-Destructive Data Migrations

To guarantee upgrades never break existing tenant data:

1. **Per-document `schemaVersion`**: Every document written to Firestore includes `schemaVersion: number` (starting at `1`).
2. **Additive-only schema evolution**:
   - New fields must be optional or have explicit defaults in `src/services/schemas.ts`.
   - Deprecated fields are never deleted on read or write (retained via `.passthrough()` or preserved in Firestore merge writes so rollbacks to an older revision remain safe).
3. **Read-time upcasting**:
   - `src/services/migrations/upcast.ts` runs before Zod validation: if `doc.schemaVersion < CURRENT_SCHEMA_VERSION`, pure upcaster functions (`v1 -> v2 -> ...`) transform the in-memory object without mutating Firestore.
4. **Automatic pre-migration JSON snapshot**:
   - If a future version ever requires a write-migration (e.g., backfilling an index field), the migration runner first exports a full JSON snapshot of `tenants/{tenantId}` into `snapshots/{snapshotId}`, runs idempotently, and logs completion.
5. **One-click Export & Import/Restore**:
   - Admin dashboard provides **Export JSON** (full lossless bundle: tenant config, types, locations, campaigns, schema version), **Export CSV** (spreadsheet-friendly locations list), and **Import / Restore JSON** (validates via Zod upcaster, previews diff, and writes non-destructively with dry-run support).

---

## Zero-Effort Upgrades & Release Channels

```text
Git Tag Push (v1.2.4)
  ├── Slim CI Gate passes (calls pnpm ci:* scripts in fail-fast order)
  ├── Builds container image: ghcr.io/alwaysmap/changeplease:v1.2.4
  ├── Deploys new Cloud Run revision with tag `v1-2-4`
  ├── Moves `latest` tag -> new revision (every minor/major/patch)
  └── Moves `stable` tag -> new revision (only on patch or promoted release)
```

- **How tenants upgrade**:
  - Tenants do nothing for patch releases — their `stable` channel receives fixes automatically as soon as you tag a release.
  - Regional admins who want new features early can switch their org's **Release Channel** dropdown (`stable` vs `latest`) in Admin Settings.
  - Because schema changes are additive + read-time upcasted, `stable` and `latest` revisions can safely read the same Firestore database concurrently during rollouts.
- **Self-hosting escape hatch**:
  - Because the app is a standard container + Firestore + JSON export, any org that ever wants to leave can click **Export JSON**, spin up their own Firebase/Cloud Run project, and click **Import JSON**.

---

## Pluggable QR, Event & Campaign Tracking

Campaign tracking is strictly isolated behind a small interface in `src/services/tracking/` so the initial zero-dependency implementation can be swapped later for an open-source analytics library or external service without changing UI or core data code.

```ts
export interface CampaignTracker {
  recordScan(tenantId: string, campaignId: string, locationId: string): Promise<void>;
  recordOutboundClick(tenantId: string, locationId: string, kind: 'directions' | 'website', campaignId?: string): Promise<void>;
  getBusinessSummary(tenantId: string, locationId: string): Promise<BusinessTrafficSummary>;
}
```

### v1 Built-In Adapter (`FirestoreCampaignTracker`)
- **Zero third-party dependencies, zero cookies, zero PII** — uses Firestore atomic `FieldValue.increment(1)` on `campaignStats/{campaignId}` and `daily/{YYYY-MM-DD}`.
- **Clean landing URLs**: `/<tenant>/location/<slug>?c=<campaignCode>` (or short redirect `/<tenant>/go/<campaignCode>`).
- **Business rollup**: All campaigns/events for a location roll up into a single per-business dashboard card (total scans, outbound clicks, and per-event breakdown such as *"Counter Sign"* vs *"Farmers Market"*).
- **Pluggable**: Controlled by `CAMPAIGN_TRACKER=firestore | noop | <future-adapter>`.

### Printable QR & Social Share Kit
- **Downloadable QR**: Client/server-generated crisp **SVG** and **PNG** QR codes pointing to any campaign URL (zero external QR API calls).
- **Print-ready counter flyer**: Dedicated `/<tenant>/location/<slug>/flyer?c=<campaignCode>` route styled with `@media print` (letter / half-page / table-tent layout featuring business name, mission blurb, QR code, and *"Discover more local social impact businesses"* footer).
- **Social sharing**: SSR Open Graph + Twitter Card meta tags (`og:title`, `og:description`, `og:image`, `og:url`) + one-click Web Share / copy-link buttons.

---

## Embeddable Map (`/<tenant>/embed` & `/<tenant>/<businessSlug>/embed`)

Two embed routes so either an organization or an individual business can drop a map into their existing website:
- **`/<tenant>/embed`** — renders **all** approved businesses belonging to that tenant.
- **`/<tenant>/<businessSlug>/embed`** — renders a **single business** pinned and centered on the map.

### Embed Capabilities
- Lightweight chrome-free map view (no site header/footer).
- **Supported query parameters**:
  - `types=coffee,bakery` — pre-filter to specific types (on tenant-wide embeds)
  - `center=lat,lng&zoom=12` — optional custom initial viewport
  - `compact=1` — tighter controls for small embeds
- **In-embed interaction**: Clicking a map pin opens a **compact detail card** inside the embed (business name, mission snippet, type badge, and a *"View full page →"* link opening `/<tenant>/location/<slug>` in a new tab).
- **Copy-paste Embed Builder** (in Admin & Business Portal):
  - Choose scope: **All tenant businesses** (`/<tenant>/embed`) or **Single business** (`/<tenant>/<businessSlug>/embed`).
  - Choose sizing: **Fixed size** (`width` × `height` in px) or **Responsive** (100% width with configurable aspect ratio or min-height).
  - Live preview + one-click copy of the generated `<iframe>` HTML snippet.
  - Proper `Content-Security-Policy: frame-ancestors *` header only on embed routes (while keeping admin/auth pages `frame-ancestors 'none'`).

---

## Toolchain (`pnpm` + `mise` / Nix), Lightweight Emulator & Strict Red→Green TDD Gates

Protecting the mobile UI (multi-phone layout, touch-drag, search/filter, and scrim behavior), code quality, and tenant data isolation is a hard requirement. Nothing can be pushed or released without passing linting, strict coverage thresholds, full unit + E2E tests, and verifiable Red→Green TDD discipline.

### 1. Reproducible Toolchain (`mise.toml` + `pnpm`)
- **Package manager**: Migrate from `npm` to **`pnpm`** (`packageManager` pinned in `package.json`, `pnpm-lock.yaml` committed, `package-lock.json` removed).
- **`mise.toml` (with Nix/mise compatibility)**: Single source of truth pinning `node`, `pnpm`, and a minimal headless `java` (Temurin JRE 21 for the Firestore emulator — no full JDK/Android SDK). Contributors using `mise` or Nix devshells get the exact same environment automatically (`mise install && pnpm install`).
- **Lightweight Firebase Emulator**:
  - Only the **`auth` and `firestore`** emulators are configured in `firebase.json` (never Storage/Hosting/Functions/PubSub/UI bloat).
  - Downloads only the small Firestore + Auth emulator JARs (~100 MB) and starts in ~2–3 seconds via `pnpm test:rules` (`firebase emulators:exec --only auth,firestore ...`), shutting down cleanly when tests finish.
  - Day-to-day UI/map dev (`pnpm dev:fast`) still runs offline on JSON fixtures without even starting the emulator.

### 2. Linting & Strict Code Coverage Baseline
- **Linting (`pnpm lint`)**: ESLint (with `@typescript-eslint` + `eslint-plugin-astro`) with zero-warning tolerance (`--max-warnings=0`).
- **Strict Code Coverage (`pnpm test:coverage`)**: Vitest with `@vitest/coverage-v8` enforcing hard minimum thresholds (**≥ 85% statements, branches, functions, and lines** on `src/lib/`, `src/locator/`, and `src/services/`), failing the run if coverage regresses.

### 3. Mechanical Red→Green TDD Enforcement (`.githooks/commit-msg` + `.githooks/pre-commit`)
To guarantee that every feature or bugfix starts with a genuinely failing test before any implementation code is written (preventing an AI agent or contributor from writing tests after the fact or gaming assertions):
- **Red commit (`test(red): <summary>`)**:
  - `.githooks/pre-commit` enforces that **only test files** (`*.test.ts`, `tests/*.spec.ts`) are staged — no production files under `src/` may be modified in a Red commit.
  - Runs `pnpm lint` and `pnpm check` on the staged test files so tests fail for behavioral reasons, not syntax/type errors.
  - Runs the touched test file(s) and **requires a non-zero exit code** — the commit is rejected if the new test already passes.
- **Green commit (`feat:`, `fix:`, `refactor:`, etc.)**:
  - `.githooks/pre-commit` runs `pnpm lint`, `pnpm check`, and `pnpm test:coverage` — all tests must pass and meet coverage thresholds.

### 4. `.githooks/pre-push` (unconditional full regression + TDD history gate)
Calls the exact same `pnpm` scripts that CI runs:
- `pnpm ci:tdd-and-lint` — `scripts/check-tdd-history.mjs` (verifies every `feat:`/`fix:` commit touching `src/` is preceded by a `test(red):` commit) + `pnpm lint` + `pnpm check`.
- `pnpm ci:unit-and-rules` — `pnpm test:coverage` + `pnpm test:rules` (lightweight `auth,firestore` emulator security-rules suite).
- `pnpm ci:e2e-and-a11y` — `pnpm verify` (`pa11y-ci` WCAG audit) + **unconditional** multi-phone + desktop Playwright E2E suite (`workers: 2`):
  - `chromium-mobile-small` (`375×667` — compact phone / iPhone SE class)
  - `chromium-mobile` (`390×844` — modern Android / iPhone class)
  - `webkit-mobile` (`390×844` — Mobile Safari / iOS touch & viewport behavior)
  - `chromium-desktop` (`1440×900`)
  - `webkit-desktop` (`1440×900`)

### 5. Ultra-Slim, Fail-Fast GitHub Actions CI
GitHub Actions YAML stays minimal — **no business logic in YAML**, just `jdx/mise-action` + `pnpm install --frozen-lockfile` + calling the existing `pnpm` scripts in **strict fail-fast order**:
1. **Job 1 — `tdd-and-lint` (~5s, runs first):** `pnpm ci:tdd-and-lint` — aborts immediately if TDD history, linting, or types fail.
2. **Job 2 — `unit-and-rules` (`needs: tdd-and-lint`):** `pnpm ci:unit-and-rules` (`--bail=1` in CI).
3. **Job 3 — `e2e-and-a11y` (`needs: unit-and-rules`, `strategy.fail-fast: true`):** `pnpm ci:e2e-and-a11y` (`--max-failures=1` in CI so the very first UI regression aborts immediately).
4. **Job 4 — `release` (tags `vX.Y.Z` only, `needs: [tdd-and-lint, unit-and-rules, e2e-and-a11y]`):** builds container and updates Cloud Run `stable`/`latest` revisions.

---

## Infrastructure as Code (Terraform), Secrets (1Password), Handoff & Open-Source DX

Everything repeatable is shifted left into code, hooks, and `mise`/`pnpm` scripts so there is virtually zero manual console setup or tribal knowledge needed:

- **Minimal Terraform (`infra/`) for one-command GCP setup**:
  - A tiny, self-contained Terraform config in `infra/` (tool pinned in `mise.toml`) provisions the entire Google Cloud project in one command (`mise run infra:apply`): enables required APIs, creates the Firestore database, creates **Google Cloud Secret Manager** secrets + least-privilege Cloud Run IAM bindings, and configures the Cloud Run service (scale-to-zero).
  - Zero clicking around in the GCP Console; any developer can inspect or reproduce the exact production footprint from git.
- **1Password + Google Cloud Secret Manager (zero secrets in git)**:
  - Runtime secrets live in Google Cloud Secret Manager (bound to Cloud Run by Terraform); human-owned break-glass/billing/OAuth credentials are vaulted in a shared **1Password** vault, mapped via `.env.op.example` (`op://` references) when needed.
- **Zero-secret, near-zero-setup open-source onboarding**:
  - Any outside developer can clone the repo and run `mise install && pnpm install && pnpm dev:fast` (plus `pnpm test:coverage`, `pnpm test:rules`, and `pnpm test:visual`) **without any 1Password access, API keys, or cloud account**.
  - `pnpm doctor` checks local setup (toolchain, hooks, Playwright browsers, emulator JRE) and prints exact fix commands if anything is missing.
  - `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/` (bug report + feature request), `.github/pull_request_template.md`, and `AGENTS.md` make filing a bug or shipping a Red→Green TDD fix effortless for both humans and AI agents.
- **Near-zero-effort non-technical steward handoff (`docs/HANDOFF.md`)**:
  - A 1-page checklist to hand off full administration to a non-technical owner: (1) share the 1Password vault, (2) add their Google account to Firebase/GCP billing, and (3) grant `super_admin` in the web Admin UI.

---

## Phased Implementation Plan

### Phase 1 — `pnpm` + `mise` Toolchain, Hardened TDD/Lint/Coverage Gates, Multi-Tenant Core & Data Safety
- **Scope**:
  - **First (before any app refactoring)**: migrate to `pnpm` + `mise.toml`, add ESLint (`pnpm lint`), Vitest coverage thresholds (`@vitest/coverage-v8`), `.githooks/pre-commit` + `.githooks/commit-msg` (enforcing `test(red):` → Green TDD), `scripts/check-tdd-history.mjs`, unconditional `.githooks/pre-push`, expanded `playwright.config.ts` (`chromium-mobile-small` + `webkit-mobile`), slim fail-fast `.github/workflows/ci.yml`, `CONTRIBUTING.md`, `AGENTS.md`, `.env.op.example`, and GitHub issue/PR templates.
  - Switch Astro to SSR (`@astrojs/node` adapter) while keeping `USE_FIXTURES=1` offline dev/test workflow intact (updating `playwright.config.ts` `webServer` to serve the built SSR server against `locations.dense.json`).
  - Add tenant routing (`/<tenant>/...`, with default-tenant redirect for root `/` so existing single-region URLs stay ergonomic) and tenant-unique slug generator/validator (`slugs/{businessSlug}`).
  - Add `schemaVersion` + read-time upcaster (`src/services/migrations/upcast.ts`) and widen `LocationSchema` (`lat`/`lng` nullable for drafts, `ownerUid`, `pendingDraft`).
  - Implement `FirestoreDataSource` behind the existing `DataSource` interface (`src/services/datasource.ts`).
  - Author strict `firestore.rules` (via `firestore-rules-author`) + lightweight `auth,firestore` emulator security-rule tests proving zero cross-tenant access (`pnpm test:rules`).
  - Implement tenant-scoped Export (JSON + CSV), Import/Restore (with Zod validation + dry-run), and pre-migration snapshot utility.
- **Verification**: Full fail-fast gate (`pnpm ci:tdd-and-lint` + `pnpm ci:unit-and-rules` + `pnpm ci:e2e-and-a11y`).

### Phase 2 — Firebase Auth (Google + Apple), Admin Dashboard & Business Portal
- **Scope**:
  - Integrate Firebase Auth (Google + Apple Sign-In) with session cookies for SSR routes and custom claims (`super_admin`, `tenant_admin`, `business_owner`).
  - Build **Regional Admin Dashboard** (`/<tenant>/admin`):
    - Approve/reject pending submissions & business-owner edits (diff view of `pendingDraft`).
    - CRUD for Locations (with interactive map pin drag/confirm + optional MapTiler geocode) and `Types`.
    - One-click Export JSON/CSV & Import/Restore UI.
    - Org settings (display name, `mode: single | coalition`, default map center/zoom, release channel selector).
  - Build **Business Owner Portal** (`/<tenant>/portal`):
    - Sign in with Google/Apple to claim or submit a listing.
    - Edit business details (saved to `pendingDraft` for admin approval).
    - View rolled-up traffic stats and access QR/flyer/social/embed tools.
- **Verification**: Auth/RBAC unit & emulator tests, Playwright flows for admin approval and business-owner draft submission across mobile & desktop.

### Phase 3 — Pluggable QR/Campaign Tracking, Printable Flyer & Embeddable Map
- **Scope**:
  - Implement `CampaignTracker` interface + `FirestoreCampaignTracker` + `NoopCampaignTracker`.
  - Build campaign management UI (create named event/store QR codes, rolled-up business traffic dashboard).
  - Build local SVG/PNG QR generator + `@media print` counter flyer page (`/flyer`).
  - Verify SSR Open Graph / Twitter Card tags on `/<tenant>/location/<slug>`.
  - Build `/<tenant>/embed` (all tenant businesses) and `/<tenant>/<businessSlug>/embed` (single business) with compact pin cards, query params, CSP headers, and the Embed Builder UI.
- **Verification**: Unit tests for `CampaignTracker` rollups, Playwright tests for both embed routes (sizing & pin-card interaction), flyer print view, and OG meta tags across mobile & desktop.

### Phase 4 — Terraform (`infra/`), Cloud Run Packaging, Release Channels & Handoff
- **Scope**:
  - Add minimal `infra/` Terraform config (pinned in `mise.toml`) to enable APIs, create Firestore, create Google Cloud Secret Manager secrets + least-privilege Cloud Run IAM bindings, and configure Cloud Run in one command (`mise run infra:apply`).
  - Add production `Dockerfile` + Cloud Run service config.
  - Add slim tag-triggered release workflow (`vX.Y.Z` → fail-fast CI gate → container build → Cloud Run revision tags `stable` / `latest`).
  - Wire tenant release-channel routing.
  - Add `docs/HANDOFF.md` (1-page non-technical steward handoff checklist) and operator runbook (provisioning a single-business or coalition tenant, promoting `latest` → `stable`, restoring a tenant from JSON export).
- **Verification**: Full staging deploy, cross-tenant smoke test, export → wipe → restore drill, full CI gate.

---

## Non-Goals (Explicitly Deferred)
- Paid placements, subscriptions, or billing infrastructure inside the app.
- Coupons, discount codes, or POS integrations (pure lightweight landing campaign tracking only; swap `CampaignTracker` later if needed).
- User reviews, ratings, or consumer accounts (consumers browse anonymously without logging in).
- Third-party analytics SDKs (Google Analytics, Meta Pixel, etc.).

---
title: "feat: SIB production-ready v1 — Directus Cloud migration"
type: feat
status: active
date: 2026-04-30
origin: docs/brainstorms/sib-production-ready-v1-requirements.md
---

# feat: SIB production-ready v1 — Directus Cloud migration

## Summary

Land the SIB migration in 10 implementation units across 5 phases (Foundation → Provisioning → Integration → Editor enablement → Pre-launch + cutover), shipping each as an independent PR. Architecture: Directus Cloud General tier as the canonical CMS ($30/mo, no self-hosted ops), Cloudflare Workers as the logic tier (geocoding, future Rebrandly + analytics handlers — TypeScript in `workers/*.ts`, version-controlled and tested), Astro static site stays on Cloudflare Pages. Pin-confirm uses Directus's native Map field; geocoding stays as a Worker so transformation logic lives in the codebase, not in a Directus Flow's Run Script step. Astro 5→6 upgrade ships as the last post-cutover unit so the cutover migrates against the version currently in production.

---

## Problem Frame

The v1 scope was settled in `docs/brainstorms/sib-production-ready-v1-requirements.md` (see origin). This plan focuses on HOW the implementation lands. Two pieces of plan-time context that the brainstorm couldn't carry:

- The current `npm run build` script has `USE_FIXTURES=1 FIXTURE_FILE=locations.dense.json` baked in, so production CF Pages builds today actually use fixture data, not the live Sheet — the README's "production reads live data" wording is aspirational, not actual. The cutover unit fixes this.
- The repo has no AGENTS.md or CLAUDE.md and no existing DataSource adapter pattern, no Zod, no Directus, no Cloudflare Workers project. v1 is the first introduction of all of these.

---

## Requirements

All 26 requirements from the origin brainstorm doc are in scope (see origin: `docs/brainstorms/sib-production-ready-v1-requirements.md`). Implementation units below cite origin R-IDs (R1–R26) directly.

**Origin actors:** A1 (Editor — non-technical, x2), A2 (Visitor), A3 (Engineer / operator)
**Origin flows:** F1 (Editor adds a new SIB), F2 (Editor edits & reverts via revisions), F3 (Engineer runs pre-launch verification)
**Origin acceptance examples:** AE1 (R10, R12 — pin override + re-geocode), AE2/3/4 (R4 status migration), AE5 (R21, R22 — pre-launch gates)

---

## Scope Boundaries

### Deferred for later

*(Carried verbatim from origin — work that ships in v1.5 or v2.)*

- Stories rendering on per-location pages (gated on editorial pipeline + employee-consent workflow)
- Distribution analytics: Rebrandly QR short links, UTM grammar implementation, Umami self-hosted, Rebrandly QR endpoint pre-launch spike
- Suggest-an-edit form re-enable
- Two-stage publish gate
- Written ops manuals (full set beyond editor cookbook)
- Per-placement Rebrandly link variants
- Custom Directus dashboard widgets, custom display interfaces beyond the built-in Map field
- Multi-city expansion (v2 next step)

### Outside this product's identity

*(Carried verbatim from origin.)*

- Brand-level pages, native mobile apps, embeddable map widgets
- Real-time data (hours, wait times)
- Visitor accounts, login, favorites, reviews
- Approval thank-you emails to suggesters
- Association-future entities (Organization, Member, Event, Resource — deliberately not locked out by schema choices but not built)

### Deferred to Follow-Up Work

- HSDS schema adoption — not planned
- Bulk import from external sources — not planned
- Cloudflare Workers Builds migration — Pages stays for v1; revisit at v2
- Astro 6 Live Content Collections — stay on build-time collections only
- Custom Directus extensions — Directus Cloud doesn't support them anyway; logic lives in Cloudflare Workers
- **Map drag → text-select fallback fix** ([#8](https://github.com/alwaysmap/changeplease/issues/8)) — `.map-wrap` in `src/styles/global.css` is missing `user-select: none` on the mouse side (touch is already protected via `touch-action: none !important`). Two-line CSS fix; lands as a focused PR after v1 cutover. Out of v1 critical path; surfaced during U1 push when the Playwright webkit-desktop flake prompted closer inspection.
- **Playwright webkit-desktop flake mitigation** — residual flakiness under WebGL load that gets past existing `workers: 2 + timeout: 8000ms` mitigation. Options: bump expect timeout to 6-8s for webkit-only, add `test.retries(1)` for that project, or drop webkit-desktop from the local pre-push hook and keep it in CI only. Decide post-v1 once we have data on how often it surfaces.

---

## Context & Research

### Relevant Code and Patterns

- `src/services/sheets.ts` — current data adapter; becomes `SheetSource` behind the new interface. Exports `fetchLocations()`, `fetchTypes()`, `parseCsv()`, `parseTypesFromCsv()`. Header-by-name parsing; status filter at line 72 (`Approved | Hidden | Soon`); slug uniqueness via `ensureUniqueSlugs()` at line 117.
- `src/services/fixtures.ts` — current fixture-mode adapter; becomes `FixtureSource` behind the new interface. `USE_FIXTURES=1` short-circuit pattern preserved.
- `src/services/types.ts` — `LocationStatus`, `Location`, `LocationType` interfaces. Schemas in U2 derive their TypeScript types from Zod; this file becomes a re-export.
- `src/pages/index.astro` and `src/pages/location/[slug].astro` — build-time consumers. `getStaticPaths` in `[slug].astro` already filters Approved + Hidden; preserve.
- `scripts/apps-script.gs` — current geocoder + deploy-hook trigger. Decommissioned at cutover (U9).
- `scripts/setup-cloudflare.mjs` — env var wiring; rename `sheet-on-approve` deploy hook to `directus-on-publish` at cutover, with explicit ordering (disable Apps Script triggers FIRST).
- `scripts/doctor.mjs` — health-check CLI; replace Sheet checks with Directus reachability + token checks.
- `tests/*.spec.ts` (Playwright) and `src/**/*.test.ts` (Vitest) — preserve workers=2 + 8s timeout per `docs/solutions/best-practices/maplibre-playwright-webgl-parallel-contention-2026-04-17.md`.
- `docs/expectations.md` — E1–E11 behavioral contract; R25 verification gate.
- `public/fixtures/{locations.json,locations.dense.json,types.json}` — kept verbatim per R14 (real-vs-test data separation).

### Institutional Learnings

- `docs/solutions/best-practices/maplibre-playwright-webgl-parallel-contention-2026-04-17.md` — Playwright workers=2, timeout=8000ms, `npx serve dist -l <port>` (no `-s` flag), Vitest for pure logic, Playwright for browser behavior.
- No prior solutions exist on Cloudflare Workers, Directus Cloud, R2, Wrangler, age encryption, or Astro Content Collections in this repo. v1 is the first such body of work; capture learnings via `/ce-compound` opportunistically (not on a forced cadence).

### External References

**Pinned for the plan:**
- Directus Cloud docs: https://directus.io/docs (General tier, schema modeling, Flows, 2FA)
- Directus Cloud Astro tutorial: https://directus.io/docs/tutorials/getting-started/fetch-data-from-directus-with-astro
- Astro 6.0 release notes: https://astro.build/blog/astro-6/ (for the post-cutover U10)
- Astro v5→v6 upgrade guide: https://docs.astro.build/en/guides/upgrade-to/v6/
- Cloudflare Workers + Wrangler docs: https://developers.cloudflare.com/workers/
- Cloudflare Pages deploy hooks: https://developers.cloudflare.com/pages/configuration/deploy-hooks/
- Cloudflare R2 (off-vendor backup target): https://developers.cloudflare.com/r2/
- MapTiler Cloud terms (geocoding ToS): https://www.maptiler.com/terms/cloud/
- `age` v1.3.1 (off-vendor export encryption): https://github.com/FiloSottile/age

**Verify-before-launch register (carried into Dependencies):**
- Directus MSCL Innovation Grant requires both `<$5M revenue` AND `<50 employees` for free tier eligibility — confirm SIB's hosting org meets both before relying on Cloud free / General tier
- MapTiler Free tier is non-commercial only — confirm SIB classification; if commercial, budget Flex (~$25/mo)

---

## Key Technical Decisions

- **Directus Cloud General tier ($30/mo for 2 editors + 1 admin), not self-hosted.** Removes 4-6 implementation units of self-hosted ops (Postgres provisioning, GHA Fly workflows, backup pipeline, restore drill, Fly machine sizing). Tradeoff: data lives in Directus's infra. Mitigated by quarterly off-vendor export to R2 as recoverable archive.
- **Cloudflare Workers as the logic tier; transformation code lives in `workers/*.ts` in this repo.** Avoids the "Apps Script reborn" anti-pattern of putting logic in a CMS admin UI. Workers code is type-checked by `npm run verify`, unit-tested with Vitest, deployed via Wrangler + GitHub Actions, and reviewed via PR like any other code.
- **Geocoding stays in v1, but as a Cloudflare Worker handler, not a Directus Flow Run Script step.** Directus Flow has one Webhook operation pointing at the Worker; the Worker calls MapTiler, parses the response, runs low-precision detection, and PATCHes Directus via REST. Editors can override coordinates by dragging the pin in Directus's native Map field; the override sets a `geocode_locked` flag. Address change clears the lock and re-fires the geocode Worker.
- **Pin-confirm uses Directus's native Map field interface.** No custom extension needed (Directus Cloud doesn't support them anyway). Map field renders MapLibre tiles, supports drag-to-place.
- **Astro 5.18 stays through cutover; Astro 5→6 upgrade is the last unit, after U9 cutover succeeds.** Production migrates against the version currently working; the framework upgrade is isolated from the migration risk.
- **Minimum-records gate in `DirectusSource.fetchLocations()`.** Build throws when the fetched count drops below a threshold or any "must-exist" slug is missing, preventing a silent empty-build replacing the prior good deploy.
- **Per-PR CI build against a staging Directus Cloud project.** Catches DirectusSource shape regressions before merge. Production and staging are two separate Directus Cloud projects under the same account. CI is **advisory** (see next bullet) since branch protection isn't available on this private-repo Free-tier setup.
- **Conditional pre-push git hooks gate the full suite when UI paths are touched.** Branch protection is unavailable on this private repo (GitHub Free org tier — would require GitHub Team at ~$4/user/mo). To honor the "no shipping anything that fails any quality/build/test step" goal, the pre-push hook runs `npm run verify` + Vitest unconditionally, AND runs Playwright when changed paths match `src/components/`, `src/pages/`, `tests/`, or CSS files. Fast pushes stay fast for Worker-only / schema-only / docs changes; UI changes get the full gate locally before push.
- **Husky for hook tooling, with explicit `npm ci`-survivable install.**
- **Big-bang cutover with non-rollback acknowledged**, per origin's Key Decisions. Mitigations: low-traffic cutover window, 24h engineer monitoring, forward-fix posture. Cutover sequence pins ordering: **disable Apps Script triggers FIRST**, then rename the CF Pages deploy hook from `sheet-on-approve` to `directus-on-publish`, then DNS/env swap.
- **3 real businesses migrate via manual entry in the Directus admin** (no script). Sheet snapshot at cutover is checked into the repo at `data/migration-source-2026-XX-XX.csv` for permanent off-Sheet record.
- **47-row test dataset stays in `public/fixtures/`** per R14; `npm run dev:fast` and `npm run verify` continue using fixtures. Directus Cloud contains only the 3 real businesses at v1 launch.
- **Schema modeling — preserve the four-state status taxonomy** with lowercase enum values (`approved`, `soon`, `hidden`, `pending`) per origin R4. Directus's native unique-field constraint replaces `ensureUniqueSlugs()`.
- **DataSource adapter pattern.** Three adapters land behind a single interface: `SheetSource` (current, kept until cutover for staging fallback), `FixtureSource` (fixtures stay primary for `dev:fast` and `verify`), `DirectusSource` (production source). The interface lets U6's CI build run against staging Directus without DNS changes.
- **Existing CSS and behaviors are first-class preservation requirements (R24, R25, R26), not nice-to-haves.** v1 ships zero new public-facing CSS.

---

## Open Questions

### Resolved During Planning

- **Hosting:** Directus Cloud General tier — see Key Technical Decisions
- **Logic tier:** Cloudflare Workers — see Key Technical Decisions
- **Geocoding:** Worker handler in repo, not Directus Flow Run Script — see Key Technical Decisions
- **Astro version:** stay on 5.18 through cutover; upgrade to 6.x as the last unit — see Key Technical Decisions
- **CI gate:** per-PR staging-build + branch protection on main — see Key Technical Decisions
- **Migration shape:** manual entry (no script) + CSV snapshot — see Key Technical Decisions
- **Postgres / Fly machine sizing / backup runner / restore drill:** N/A under Directus Cloud

### Deferred to Implementation

- [Affects U4][Operational] Specific Directus Cloud project naming and admin subdomain configuration
- [Affects U4][Technical] Specific Directus role/policy structure (which fields are hidden, which status transitions are role-gated, MFA enrollment workflow)
- [Affects U5][Technical] Worker-to-Directus authentication shape (signed webhook headers, shared secret in Workers env, or Directus static token)
- [Affects U5][Technical] Whether the deploy-hook debounce lives in a Worker or stays as a Directus Flow Sleep+Condition (latter is simpler if no other transformation needed)
- [Affects U6][Technical] Minimum-records threshold tuning (start with `count >= 1`, refine post-launch based on real data)
- [Affects U7][Technical] Specific build-status-indicator field (e.g., `last_deploy_triggered_at` updated by Worker, OR a Directus Flow that reads a published-build-stamp file from CF Pages)
- [Affects U8][Operational] Quarterly off-vendor export workflow (Directus Cloud export → age encrypt → upload to R2)
- [Affects U9][Operational] DNS provider workflow for the cutover swap, including TTL reduction beforehand

### Deferred to Open Questions (from doc-review walkthrough)

- [Advisory] Apps Script delete-vs-disable at cutover — current plan disables; consider moving to `scripts/archive/` with tombstone for cleaner non-rollback posture
- [Advisory] /ce-compound discipline — demoted from "after each phase" to "opportunistic"
- [Advisory] R22 editor-validation gate measures first-time-success-with-cookbook, not durable workflow memorability — accept as known limitation OR strengthen with a 1-week-later second pass
- [Advisory] U6 Filter Hook for cross-field validation should explicitly name the Run Script + throw mechanism (Directus Cloud Flows support this; not custom-extension)
- [Advisory] Risk register conflates verification gates with probabilistic risks — split if maintainability matters at this stage
- [Verify] `@astrojs/check` Astro 6 compatibility version pin — surface during U10 (post-cutover Astro upgrade)
- [Verify] age recipient rotation procedure for quarterly off-vendor exports when a keyholder leaves
- [Advisory] Directus Flow YAML merge strategy if multiple engineers ever edit Flows concurrently (not a v1 concern with one engineer)

---

## Architecture (visual)

```
Editors  →  admin.<host> (Directus Cloud General tier, $30/mo)
              │
              ├── Locations collection      (3 real records at launch; manually entered)
              ├── Types collection
              ├── Stories collection         (schema only in v1; rendering v1.5)
              │
              ├─→ Flow: webhook on items.update of locations
              │     →  workers.<host>/api/geocode (Cloudflare Worker)
              │
              └─→ Flow: webhook on status=approved transition
                    →  workers.<host>/api/deploy-hook (Cloudflare Worker)

Workers   →  workers/*.ts (TypeScript in repo; deployed via Wrangler + GHA)
              │
              ├── geocode handler — calls MapTiler, parses response, low-precision check, PATCHes Directus
              ├── deploy-hook handler — debounces (60s), POSTs to CF Pages deploy hook URL
              └── (v1.5: rebrandly handler, umami beacon proxy, etc.)

Files     →  Directus Cloud built-in asset storage (v1 — no separate R2 surface for runtime)
              R2 used for off-vendor quarterly export only (~$0.30/mo)

Build     →  CF Pages runs Astro build:
                read admin.<host>/items/* (DIRECTUS_BUILD_TOKEN, production-scope only — not preview)
                validate against Zod schemas (R1)
                fail loudly on schema mismatch
                fail loudly on minimum-records gate (count < threshold OR must-exist slugs missing)
                CF Pages serves last-good deploy on build failure (platform default)

Public    →  visitor.example.com → CF Pages CDN (static HTML + JS + R2 image refs)
              no runtime hops to Directus or Workers from visitor browsers

CI        →  GitHub Actions:
              - PR: npm run verify + Vitest + Playwright + DATA_SOURCE=directus_staging build
              - main: deploy Workers via Wrangler
              - branch protection requires Playwright + staging-build CI green before merge
```

---

## Implementation Units

The 10 units land as 10 independent PRs. Phases 1–4 are codebase + infra changes; Phase 5 is execution gates + cutover. Phase 6 is the post-cutover Astro upgrade.

### Phase 1: Foundation

- U1. **Pre-push git hooks: conditional full-suite gate**

**Goal:** Block any push that would fail `npm run verify` or `npm test` (Vitest). When changed paths touch UI surfaces, also run Playwright. Husky for tooling. Hook installs cleanly on `npm ci`. This compensates for branch protection being unavailable on this private-repo Free-tier setup.

**Requirements:** None directly from origin (operational discipline supporting all preservation Rs)

**Dependencies:** None

**Files:**
- Create: `.husky/pre-push`
- Modify: `package.json` (add `husky` dev dep, `prepare` script, `npm test` script if missing)
- Test: Manual verification (the hook itself isn't behavior-bearing)

**Approach:**
- Pre-push runs `npm run verify` + Vitest unconditionally.
- Detect changed paths (`git diff --name-only @{push}..HEAD` against the upstream tracking branch). If any changed file matches `src/components/**`, `src/pages/**`, `tests/**`, or any `.css` file, also run the Playwright suite.
- Pin `husky` to a specific version (not a range). Verify `npm ci` triggers the `prepare` script and produces an executable `.husky/pre-push` (document the manual `npx husky install` fallback in `docs/MAINTENANCE.md` for environments that skip lifecycle scripts).
- Document `--no-verify` escape hatch as one short note in `.husky/pre-push` itself, not as a standalone doc.

**Test scenarios:**
- Test expectation: none — operational verification only.

**Verification:**
- A push that breaks `npm run verify` fails the hook
- A push that breaks Vitest fails the hook
- A push that touches `src/pages/` and breaks Playwright fails the hook
- A push that touches only `workers/` or `docs/` skips Playwright (pre-push completes fast)
- A normal push completes
- A fresh clone + `npm ci` produces a working hook

---

- U2. **Add Zod schemas + boundary validation**

**Goal:** Introduce Zod and define schemas for `Location`, `LocationType`, and `Story` (Story is schema-only in v1; rendering deferred to v1.5). Add validation at the existing `sheets.ts` parse boundary so future shape regressions surface as one clear build error.

**Requirements:** R1, R6 (status taxonomy preserved in schema), R14 (real-vs-test data — schema must accept fixture shape unchanged)

**Dependencies:** U1

**Files:**
- Create: `src/services/schemas.ts` — exports `LocationSchema`, `LocationTypeSchema`, `StorySchema`, derived TypeScript types
- Modify: `src/services/types.ts` — re-export Zod-derived types for backward compatibility with existing imports
- Modify: `src/services/sheets.ts` — pipe parsed rows through `LocationSchema.parse()` at the boundary; replace ad-hoc validation with schema errors
- Modify: `package.json` — add `zod` (pin to a version compatible with Astro 5.18's bundled zod; revisit at U10 Astro upgrade)
- Test: Create `src/services/schemas.test.ts`

**Approach:**
- `import { z } from "zod"` everywhere — schemas live in non-Astro code (parsers, adapters), so use the direct dep, not Astro's `astro:content` re-export.
- Mirror the four-state status taxonomy: `z.enum(['approved', 'soon', 'hidden', 'pending'])` (lowercase per origin R4).
- Schemas accept the existing fixture shape unchanged — verified by parsing `public/fixtures/locations.dense.json` in a unit test.

**Test scenarios:**
- Happy path: `LocationSchema.parse()` accepts a valid Location row from `public/fixtures/locations.json`
- Happy path: parses each of the 50 rows in `locations.dense.json` without error
- Edge case: rejects a row missing `slug` with a clear error mentioning the field name
- Edge case: rejects a row with `lat = NaN` or `lat = "abc"` with a clear error
- Edge case: rejects an unknown `status` value (non-lowercase or unrecognized)
- Edge case: rejects an invalid hex color in `LocationTypeSchema`
- Integration: `sheets.ts:fetchLocations()` against the live test gviz CSV produces the same array shape as the pre-Zod implementation

**Verification:**
- All schema tests pass
- `npm run verify` continues to exit 0
- A deliberately broken fixture causes the build to fail with a single Zod error message

---

- U3. **DataSource interface + adapter wrap**

**Goal:** Promote the implicit data-fetch contract to an explicit `DataSource` interface. Wrap `sheets.ts` as `SheetSource` and `fixtures.ts` as `FixtureSource` behind the interface. Update Astro consumers to use the configured DataSource.

**Requirements:** R2

**Dependencies:** U2

**Files:**
- Create: `src/services/datasource.ts` — exports `DataSource` interface (`fetchLocations()`, `fetchTypes()`, `fetchStories()`)
- Create: `src/services/sheet-source.ts` — wraps `sheets.ts` exports as a `DataSource` impl
- Create: `src/services/fixture-source.ts` — wraps `fixtures.ts` as a `DataSource` impl
- Create: `src/services/index.ts` — exports a single `dataSource: DataSource` chosen by env (`DATA_SOURCE=directus|sheet|fixture`; backwards-compat: `USE_FIXTURES=1` → fixture)
- Modify: `src/pages/index.astro` and `src/pages/location/[slug].astro` — `import { dataSource }` instead of `import from '../services/sheets'`
- Test: Create `src/services/datasource.test.ts`

**Approach:**
- `DirectusSource` is an empty stub here; filled in U6.
- `SheetSource.fetchStories()` returns an empty array (Sheet has no Stories collection).
- `FixtureSource.fetchStories()` reads `public/fixtures/stories.json` if present, else returns an empty array.

**Test scenarios:**
- Happy path: `SheetSource.fetchLocations()` and `FixtureSource.fetchLocations()` both return arrays of `Location[]` with identical shape
- Happy path: chooser resolves to `FixtureSource` when `USE_FIXTURES=1` or `DATA_SOURCE=fixture`; to `SheetSource` otherwise (until U6 adds `directus`)
- Integration: `npm run dev:fast` still serves the fixture map; `npm run dev` against the live Sheet still serves the live map

**Verification:**
- `npm run verify` exits 0
- `git diff src/styles/` and `git diff src/components/*.astro` are empty (R24 preservation)
- Existing Playwright suite passes

---

### Phase 2: Provisioning

- U4. **Provision Directus Cloud (production + staging) + schema + roles + MFA**

**Goal:** Two Directus Cloud projects under one account: `sib-prod` and `sib-staging`. Schema modeled in both: Locations, Types, Stories collections with the four-state status taxonomy. Two editor accounts + one admin in prod; the admin alone (or fewer accounts) in staging. MFA enabled on admin (TOTP). Schema versioned via `directus/snapshot.yml`.

**Requirements:** R3, R4, R5, R6, R7, R15, R16, R19

**Dependencies:** None at the codebase level

**Files:**
- Create: `directus/snapshot.yml` — schema export from `directus schema snapshot` against `sib-prod`
- Create: `directus/roles-and-policies.md` — human-readable description of role/policy structure
- Create: `docs/operations/directus-setup.md` — one-time provisioning runbook (Cloud project creation, admin domain, DNS, schema apply)
- Modify: `.env.example` — add `DIRECTUS_URL`, `DIRECTUS_BUILD_TOKEN`, `DIRECTUS_STAGING_URL`, `DIRECTUS_STAGING_BUILD_TOKEN`

**Approach:**
- **Locations collection fields** (mirroring `src/services/types.ts:Location`):
  - `id` (auto-uuid), `name` (string, required), `slug` (string, unique, required)
  - `address`, `city`, `state` (strings)
  - `lat` / `lng` (float; required for `approved`/`soon` status, enforced by a Filter Hook with Run Script throw; nullable for `pending`/`hidden`)
  - `geocoded_address` (string), `geocode_locked` (boolean, default false), `last_geocoded_address` (string, nullable — used by the geocode Worker for recursion break)
  - `website` (URL, nullable), `mission` (text), `populations_served` (CSV string field, validated to array via Zod at build time)
  - `hiring_model` (string, nullable), `photo` (single file relation, nullable)
  - `type` (M2O to Types collection, required)
  - `featured` (boolean, default false)
  - `last_modified` (datetime, auto-update)
  - `last_deploy_triggered_at` (datetime, nullable — set by the deploy-hook Worker; renamed from `last_published_at` so semantics match what the Worker can actually observe)
  - `status` (enum: `approved`, `soon`, `hidden`, `pending`, default `pending`)
- **Types collection** (mirroring `LocationType`): `key` (slug, unique), `label`, `color` (hex), `icon` (string — must match `src/lib/location-type-icons.ts` keys; validation enforced at Astro build time)
- **Stories collection** (per origin R15): `id`, `title`, `body` (rich-text WYSIWYG via Directus Cloud's bundled editor), `photos` (M2M to Directus Cloud Files), `location` (M2O, required), `status` (enum), `published_at` (datetime, nullable)
- **Roles + policies:** three users — `admin@`, `editor1@`, `editor2@`. One administrator role with full permissions + MFA required. One editor role with: read all Locations/Types/Stories; create/update Locations and Stories; status transitions among pending/approved/soon/hidden allowed; hard-delete blocked; read-only on Types.
- **MFA:** TOTP enabled on administrator account; both editors enroll two TOTP devices each (compensates for Directus's lack of recovery codes).
- **CORS:** set `CORS_ORIGIN=https://<public-host>,https://admin.<host>` explicitly (not `*`).
- **Build token (R7):** static token with read access on a "public-published" policy that filters status to `approved`, `soon`, `hidden` and excludes internal-only fields. Production token stored in CF Pages Production env; staging token stored in CF Pages Preview env. **Production-only scope** prevents preview-branch builds from leaking the production token.
- **Status migration mapping** (table preserved from origin R4):

| Source status | Directus status | Visual treatment | Re-geocode behavior |
|---|---|---|---|
| Approved | `approved` | Normal pin on map; full per-location page | On address change (R12) |
| Soon | `soon` | "Opening soon" pin variant; per-location page reachable | On address change (R12) |
| Hidden | `hidden` | Not on map; per-location URL preserved with closed-banner | Skipped |
| Pending | `pending` | Excluded from public artifact entirely | Skipped |

**Test scenarios:**
- Happy path: an admin user creates a new Location via the admin UI; required fields enforce; status defaults to `pending`
- Happy path: editor1 logs in with TOTP and creates a Location; cannot delete it (role-gated)
- Happy path: editor1 changes status from `pending` to `approved`; allowed
- Edge case (covers AE2): a Location with status `soon` renders with the soon-variant pin treatment in the build artifact
- Edge case (covers AE3): a Location whose status changes to `hidden` keeps its per-location URL with closed-banner
- Edge case (covers AE4): a Location with status `pending` is excluded from the public artifact entirely
- Edge case: a Location with status `approved` and missing `lat` is rejected at save time (Filter Hook validation throws)
- Edge case: a Type with `color="#ZZZ"` is rejected at save
- Failure path: the build token can read `approved`/`soon`/`hidden` records but NOT `pending` (verified via `curl` with the token)

**Verification:**
- All three users can log in with TOTP
- `directus/snapshot.yml` is committed and can recreate the schema on the staging project via `directus schema apply`
- Manual UI walk-through completes (precursor to U8 editor-validation gate)

---

### Phase 3: Workers logic tier + Directus integration

- U5. **Cloudflare Workers project: geocode handler + deploy-hook debouncer**

**Goal:** Set up Wrangler + a `workers/` directory + a GitHub Actions workflow for Worker deploys + the first two Workers: geocode and deploy-hook. All transformation logic lives in `workers/*.ts`, version-controlled and unit-tested.

**Requirements:** R10, R11 (the Worker emits `last_geocoded_address` for recursion break — replaces the geocode-cache.json from origin R11; cache JSON is dropped), R12 (re-geocode on address change is Worker logic, not Directus Flow recursion)

**Dependencies:** U4

**Files:**
- Create: `workers/wrangler.toml` — Wrangler config (Worker names, routes, env vars)
- Create: `workers/geocode.ts` — TypeScript Worker handling Directus webhook → MapTiler call → low-precision check → PATCH back
- Create: `workers/deploy-hook.ts` — TypeScript Worker handling Directus webhook → 60s debounce → POST to CF Pages deploy hook URL → PATCH `last_deploy_triggered_at`
- Create: `workers/lib/directus-client.ts` — small helper for token-authenticated Directus REST calls
- Create: `workers/lib/maptiler.ts` — MapTiler geocoding API wrapper + low-precision heuristic (ports the logic from `scripts/apps-script.gs:229-239`)
- Create: `workers/geocode.test.ts` — Vitest unit tests with mocked MapTiler responses
- Create: `workers/deploy-hook.test.ts` — Vitest unit tests with mocked Directus + CF Pages
- Create: `.github/workflows/deploy-workers.yml` — GHA workflow on push to main, paths `workers/**`; runs `wrangler deploy`
- Create: `docs/operations/workers.md` — runbook (one-time Wrangler setup, env var management, deploy workflow, rollback)
- Modify: `directus/snapshot.yml` — add Flow definitions: webhook on items.update of locations → POST to `${WORKERS_BASE}/api/geocode`; webhook on items.update where status is approved/soon/hidden → POST to `${WORKERS_BASE}/api/deploy-hook`

**Approach:**
- **Geocode Worker logic:**
  - Verifies signed webhook from Directus (shared-secret HMAC header).
  - Reads incoming Location payload; if `lat` is null AND `address` is non-null AND (`last_geocoded_address` is null OR `last_geocoded_address != address`):
    - Calls `https://api.maptiler.com/geocoding/{address}.json?key=${MAPTILER_KEY}&limit=1`.
    - Parses `[lng, lat]` from `features[0].geometry.coordinates`.
    - Builds `geocoded_address` from `features[0].place_name`.
    - Flags `low_precision` if input had a street number but result didn't.
    - PATCHes Directus: `lat`, `lng`, `geocoded_address`, `last_geocoded_address = address`, `geocode_locked = false`.
  - If editor has dragged the pin (`geocode_locked = true`) and address didn't change: no-op (idempotent re-fire safe).
- **Deploy-hook Worker logic:**
  - Verifies signed webhook.
  - Filters: only proceed if status is `approved`/`soon`/`hidden`.
  - Debounces 60s using a Workers Durable Object or Workers KV TTL (TBD at impl time — picks whichever is simpler in 2026's Workers API).
  - POSTs to `${CLOUDFLARE_DEPLOY_HOOK_URL}`.
  - PATCHes the saved Location's `last_deploy_triggered_at = now()` (semantically accurate: the deploy was *triggered*, not necessarily *succeeded* — documented in editor cookbook).
- **Secret management:** `WORKERS_BASE`, `DIRECTUS_URL`, `DIRECTUS_PATCH_TOKEN`, `MAPTILER_KEY`, `CLOUDFLARE_DEPLOY_HOOK_URL`, `WEBHOOK_SHARED_SECRET` all set via `wrangler secret put` (production) and as GH Actions secrets (build time). MapTiler key is restricted at the MapTiler dashboard to the Worker's egress domain so a leak from somewhere doesn't allow reuse from arbitrary origins.

**Test scenarios:**
- Happy path: geocode Worker receives a Location with address "123 Main St, Denver" and no lat/lng. Returns 200; PATCH dispatched with parsed lat/lng; `last_geocoded_address` set
- Happy path: editor drags pin (`geocode_locked = true`); subsequent webhook fires with unchanged address; Worker no-ops
- Happy path (covers AE1): editor changes address; `last_geocoded_address != address` triggers re-geocode; pin updates; editor must re-confirm via Map field
- Edge case: MapTiler returns 0 results; Worker logs error; PATCH leaves `lat`/`lng` null
- Edge case: low-precision geocode (street # missing in result) prepends `⚠️ LOW PRECISION:` to `geocoded_address`
- Failure path: invalid HMAC signature → Worker returns 401, no PATCH dispatched
- Failure path: Directus PATCH returns 5xx → Worker logs + retries once
- Happy path (deploy-hook): editor approves a Location; Worker debounces 60s; POSTs to CF deploy hook; PATCHes `last_deploy_triggered_at`
- Happy path (deploy-hook): 5 saves in 30s produce 1 deploy (debounce holds)
- Edge case (deploy-hook): a `pending` save short-circuits before the debounce; no deploy fires

**Verification:**
- Both Workers deploy successfully via Wrangler
- A test edit in staging Directus triggers the geocode Worker visibly in Workers logs and PATCHes the row
- A status change to `approved` triggers the deploy-hook Worker, which fires the CF Pages deploy hook within 90s
- HMAC signature verification rejects unsigned requests

---

- U6. **DirectusSource adapter + minimum-records gate + per-PR staging-build CI + branch protection**

**Goal:** Implement the `DataSource` interface against Directus's REST API. Add a build-time minimum-records gate to prevent silent empty-build replacing the prior good deploy. Add a GitHub Actions job that builds against the staging Directus Cloud project on every PR. Configure free branch protection on `main` requiring Playwright + staging-build CI to pass before merge.

**Requirements:** R2, R3, R7, R15

**Dependencies:** U3, U4, U5

**Files:**
- Create: `src/services/directus-source.ts` — the new adapter, with minimum-records gate
- Modify: `src/services/index.ts` — `DATA_SOURCE=directus` resolves to `DirectusSource`
- Create: `src/services/directus-source.test.ts` — Vitest with mocked Directus REST responses (msw or similar)
- Create: `.github/workflows/ci.yml` — GHA workflow on PR + push to main: runs `npm run verify`, Vitest, Playwright, and `DATA_SOURCE=directus_staging npm run build` against the staging Directus Cloud project. **Advisory only** — branch protection is unavailable on this private repo, so CI failures don't block merges. The conditional pre-push hook (U1) is the gating mechanism.
- Modify: `scripts/doctor.mjs` — add Directus reachability + token + minimum-records sanity checks
- Create: `docs/operations/ci-policy.md` — describes the CI checks (advisory) + how the pre-push hook (U1) gates UI changes locally + when to consider upgrading to GitHub Team for branch protection

**Approach:**
- **Adapter logic:** raw `fetch` against `${DIRECTUS_URL}/items/locations?fields=<allowlist>&filter[status][_in]=approved,soon,hidden&limit=-1`. Field allowlist explicit (only public-safe fields). Pending records excluded by both the build token's role permission AND the query filter (defense in depth).
- **Minimum-records gate:** after fetching, throw if `locations.length < THRESHOLD` (env-configurable, default 1) OR if a hand-curated `MUST_EXIST_SLUGS` env list contains any slug not in the result. The build fails loudly; CF Pages preserves the prior good deploy.
- **Per-PR CI:** `.github/workflows/ci.yml` runs on every PR. Three jobs: `verify` (npm run verify), `playwright` (full e2e suite), `staging-build` (`DATA_SOURCE=directus_staging npm run build` against the staging Cloud project). **Advisory** — failures don't block merges (branch protection unavailable on this private-repo Free-tier). The U1 conditional pre-push hook is the gating mechanism for changes that touch UI paths; CI is a redundant catch-it-upstream signal.

**Test scenarios:**
- Happy path: `DirectusSource.fetchLocations()` against a mocked REST response with 3 approved records returns 3 typed `Location[]`
- Happy path: `fetchTypes()` returns `LocationType[]` with hex colors and known icon slugs
- Edge case: a record with status `pending` does NOT appear in the result
- Edge case: a record with an unknown icon slug causes a schema-validation error and fails the build with the offending row's slug in the message
- Failure path: `locations.length` < threshold → adapter throws "minimum records gate failed: got 0, expected at least 1"
- Failure path: a slug in `MUST_EXIST_SLUGS` env is not in the result → adapter throws with the missing slug in the message
- Failure path: build token has insufficient permission → adapter throws with a 403-flavored actionable error
- Failure path: `DIRECTUS_URL` unreachable → adapter throws within 10s timeout
- Integration: `DATA_SOURCE=directus_staging npm run build` against staging Directus Cloud produces a valid build artifact

**Verification:**
- All Vitest cases pass
- Per-PR CI green: `verify` + Vitest + Playwright + staging-build
- A deliberately empty staging Directus project causes the staging-build CI to fail loudly (proves the gate works in CI; CI failure is advisory, but visible in the PR)
- Conditional pre-push hook (U1) blocks a UI-touching push that breaks Playwright

---

### Phase 4: Editor enablement

- U7. **Build-status indicator + revisions config + editor cookbook**

**Goal:** Editors can tell at a glance whether their last save reached production (via the `last_deploy_triggered_at` field updated by the deploy-hook Worker). Revisions configured for editor-permission revert. One-page cookbook lives at `docs/operations/editor-cookbook.md`.

**Requirements:** R17, R18, R19

**Dependencies:** U4, U5

**Files:**
- Modify: `directus/snapshot.yml` — add `last_deploy_triggered_at` field display + Map field config on Locations admin form
- Create: `docs/operations/editor-cookbook.md` — one-page cookbook with screenshots after schema is final
- Verify revisions retention is unlimited or ≥ 90 days on Locations, Types, Stories

**Approach:**
- **Build-status indicator (R17):** the deploy-hook Worker (U5) PATCHes `last_deploy_triggered_at`. Admin Form displays it as "Deploy triggered: 2m ago." Naming is honest: the field reflects "we asked CF to rebuild," not "the public site is updated." Editor cookbook (U7) explains the distinction and what to do if the site doesn't update within 2 minutes.
- **Revisions (R19):** verify retention is at least 90 days on Locations, Types, Stories collections. Verify revert action is available to editor accounts (not just admin) in the Directus Cloud UI. Document in editor cookbook.
- **Editor cookbook (R18):** one page in Markdown for non-technical editors. Sections: how to log in, how to add a Location (F1), how to edit + revert (F2), how to confirm a pin via the Map field, how to interpret the deploy-status indicator, what to do if the site doesn't update, who to contact.

**Test scenarios:**
- Happy path: editor saves an `approved` Location. Within 90s, `last_deploy_triggered_at` updates and admin shows "Deploy triggered: just now" or similar
- Happy path: editor changes a Location's mission, saves a typo, opens Revisions, restores the prior revision, saves. Site rebuilds with prior content
- Edge case: editor saves a `pending` Location. `last_deploy_triggered_at` does NOT update (the deploy-hook Worker short-circuits)
- Integration: cookbook walkthrough completes end-to-end on staging without engineer help (formally validated in U8 R22 gate)

**Verification:**
- `last_deploy_triggered_at` populates correctly for each status transition that fires the deploy hook
- Cookbook reviewed by at least one of the two editors; feedback incorporated before U8

---

### Phase 5: Pre-launch + cutover

- U8. **Pre-launch gates: R21 (off-vendor export drill) + R22 (editor-validation)**

**Goal:** Execute both gates and document outcomes. R21 — verify the quarterly off-vendor export decrypts and re-imports cleanly to a test Directus Cloud project. R22 — both editors complete F1 + F2 on staging Directus without engineer help in under 15 minutes each.

**Requirements:** R20, R21, R22 (covers AE5)

**Dependencies:** U6, U7

**Files:**
- Create: `docs/operations/off-vendor-export.md` — quarterly export workflow (Directus Cloud export → age encrypt → upload to R2)
- Create: `docs/operations/restore-drill-2026-XX-XX.md` — drill execution log: timestamps, steps, surprises, elapsed time, pass/fail
- Create: `docs/operations/editor-validation-2026-XX-XX.md` — validation log: editor name, completion time per flow, blockers, resolutions, pass/fail per editor
- Test expectation: none — this unit IS the test

**Log content specification (must contain at minimum):**
- **Restore drill log:** date/time start + end, participants, elapsed time, any step that required improvisation and how it was resolved, pass/fail verdict.
- **Editor validation log:** each editor's name, time to complete F1, time to complete F2, any engineer intervention and its nature ("clarifying conversation pointing at cookbook" vs "step-by-step walk-through" — the latter counts as fail), pass/fail verdict per editor.

**Approach:**
- **R21 off-vendor export drill** (lighter than self-host's restore drill since Directus Cloud handles its own backups; this drill validates the off-vendor recovery path):
  1. Engineer (A3) + second age-keyholder participate together.
  2. Trigger a Directus Cloud export (Cloud's built-in export tool produces a downloadable archive).
  3. Encrypt with `age -r <pubkey>`.
  4. Upload to R2: `aws s3 cp ... s3://${R2_BACKUP_BUCKET}/`.
  5. Provision a test Directus Cloud project (`sib-recovery-drill`).
  6. Decrypt with the age private key on a developer laptop; clear shell history after.
  7. Import the archive into the test project via Directus Cloud's import tool.
  8. Log in; verify a representative Location's data round-trips correctly.
  9. Tear down the test project.
- **R22 editor-validation:**
  1. Both editors log into staging Directus Cloud (`sib-staging`).
  2. Each editor runs F1 (add a new Location end-to-end: form fill, save, geocode Worker fires, pin appears, drag to confirm, status → `approved`, save, verify on staging public site).
  3. Each editor runs F2 (edit an existing Location, save a deliberate typo, open Revisions, restore prior version, verify on staging).
  4. Each completion < 15 min without engineer help (per the log content spec).

**Test scenarios (this unit IS test scenarios):**
- AE5 pass: both gates complete successfully → cutover may proceed.
- AE5 fail (R21): export/import round-trip fails → block cutover; investigate; re-run.
- AE5 fail (R22): either editor cannot complete F1 or F2 in 15 min OR needs engineer help (per the log spec) → block cutover; iterate on cookbook (U7) or admin UX; re-run.

**Verification:**
- Both logs committed to `docs/operations/` with the minimum content spec satisfied
- Cutover proceeds only after both logs document success

---

- U9. **Cutover: snapshot Sheet, manual entry of 3 businesses, switch CF Pages env, DNS swap, disable Apps Script**

**Goal:** Production cutover. Snapshot the current Sheet to a CSV checked into the repo. Manually enter the 3 real businesses in production Directus Cloud. Update CF Pages env vars. Trigger a deploy. Verify. Disable Apps Script triggers FIRST, then rename the deploy hook. Set Sheet to read-only.

**Requirements:** R13, R14, R23

**Dependencies:** U8 (both gates passed)

**Files:**
- Create: `data/migration-source-2026-XX-XX.csv` — CSV snapshot of the Sheet at cutover time, checked into the repo as permanent off-Sheet record
- Modify: `package.json` — change `npm run build` from `USE_FIXTURES=1 FIXTURE_FILE=locations.dense.json astro build` to `astro build` (production CF env will set `DATA_SOURCE=directus`)
- Modify: `scripts/setup-cloudflare.mjs` — rename deploy hook from `sheet-on-approve` to `directus-on-publish`; add `DATA_SOURCE`, `DIRECTUS_URL`, `DIRECTUS_BUILD_TOKEN`, `MUST_EXIST_SLUGS` env vars; remove `SHEET_ID` from active set (keep in `.env.example` with deprecation note for 30 days)
- Modify: `scripts/doctor.mjs` — Directus checks become primary; Sheet checks become advisory
- Modify: `scripts/apps-script.gs` — top-of-file tombstone comment documenting the disable date; the file itself gets moved at this step OR archived in a follow-up post-cutover housekeeping PR (engineer's discretion based on cutover time pressure)
- Modify: `README.md` — update goals + stack table + "Running locally" to reflect Directus Cloud
- Create: `docs/operations/cutover-2026-XX-XX.md` — cutover runbook + execution log

**Approach (cutover sequence — order is load-bearing):**

1. **Pre-cutover (T-1 day):** snapshot the Sheet to CSV; commit at `data/migration-source-2026-XX-XX.csv`. Verify CSV is faithful (no encoding loss, no truncated multi-line fields).
2. **Pre-cutover (T-0):** manually enter the 3 real businesses in production Directus Cloud admin. Cross-check field-by-field against the CSV. For each: name, address, type, populations served, hiring model, mission, photo upload. Drag pin on Map field to confirm storefront. Status → `approved`. Save.
3. **Cutover step 1 — Disable Apps Script triggers FIRST.** In the Sheet's Apps Script editor, disable the `onEdit` and `onFormSubmit` triggers. Wait ~60s for any in-flight POSTs to the old deploy-hook URL to drain.
4. **Cutover step 2 — Run updated `setup-cloudflare.mjs`.** Renames the deploy hook (DELETE old + CREATE new). Sets new env vars. Old hook URL is now dead — but Apps Script no longer fires (step 1), so no silent-loss window.
5. **Cutover step 3 — Trigger one production build.** Either via the new deploy hook URL or a no-op commit to main. Verify via CF Pages dashboard that the build fetches from production Directus Cloud, validates the 3 records pass the minimum-records gate, emits HTML for each.
6. **Cutover step 4 — Smoke tests.** `curl https://<host>/`, `curl https://<host>/location/<slug>` for each of the 3 slugs. Run the existing Playwright suite against production. Verify all E1–E11 expectations from `docs/expectations.md` pass.
7. **Cutover step 5 — DNS swap (if needed).** If admin subdomain or any DNS change is part of cutover, update now. Lower TTL beforehand.
8. **Cutover step 6 — Sheet to read-only.** Restrict Sheet's share permissions; add a header comment "Read-only post-cutover 2026-XX-XX. Source of truth is Directus Cloud."
9. **24h monitoring window.** Engineer monitors for editor reports, build failures, smoke-test regressions. Forward-fix posture: any issue is fixed forward, not rolled back.

**Test scenarios:**
- Happy path: post-cutover, the 3 real Locations render at their expected URLs with correct pins, mission text, types
- Happy path: existing per-location URLs (`/location/<slug>`) for the 3 real businesses remain stable (R26)
- Happy path: an editor saves a change in production Directus; CF Pages rebuilds within 90s; change is live
- Edge case: a build attempts to fetch but the minimum-records gate fails (e.g., one of the 3 must-exist slugs missing) → build fails; CF Pages preserves prior good deploy
- Failure path: a smoke test reveals a regression; engineer forward-fixes (e.g., re-runs geocode Worker, fixes a field, redeploys)
- Integration: 24h post-cutover, no editor reports a regression; revisions accessible; deploy-status indicator updates correctly

**Verification:**
- Production site renders the 3 real Locations from Directus Cloud
- All E1–E11 expectations pass; `npm run verify` exits 0; all Playwright projects green against production
- Apps Script triggers disabled
- Deploy hook renamed; old URL is dead (curl returns 404)
- Sheet is read-only
- README updated
- `data/migration-source-*.csv` committed
- Cutover log committed
- 24h monitoring window completes without regressions

---

### Phase 6: Post-cutover

- U10. **Astro 5.18 → 6.x upgrade**

**Goal:** With production stable on Directus Cloud + Astro 5.18, upgrade to Astro 6.x as a focused, isolated change. Risk is contained: cutover already succeeded against the working version; if U10 surfaces a regression, revert is one PR.

**Requirements:** R24, R25, R26 (preservation requirements must hold across the upgrade)

**Dependencies:** U9 (cutover stable for at least 1 week before starting)

**Files:**
- Modify: `package.json` — bump `astro` to 6.x; bump `@astrojs/check` to the matching Astro-6-compatible version (verify via `npm view` at upgrade time)
- Modify: `package-lock.json`
- Modify: `astro.config.mjs` — apply v6 config-shape changes per the upgrade guide
- Modify: `tsconfig.json` if needed
- Test: existing Playwright suite is the regression gate; existing Vitest suite covers unit-level

**Approach:**
- Read the Astro v5→v6 upgrade guide. Apply each codemod / config shift in a single PR.
- Confirm `getStaticPaths` semantics unchanged for static output.
- Do NOT enable Live Content Collections (`live: true`) — v1 stays build-time only.
- Pre-upgrade: capture a baseline of full-page screenshots and bundle-size metrics on the production-equivalent build.
- Post-upgrade: compare via Playwright's screenshot-diff for at least the homepage and one location detail page (visual regression).
- Pin `astro` to the specific minor version chosen.

**Test scenarios:**
- Happy path: `npm run verify` exits 0 against fixtures
- Happy path: full Playwright suite passes against post-upgrade `dist/` served via `npx serve dist -l 4322`
- Happy path: production build against Directus Cloud passes the minimum-records gate
- Edge case: visual regression diff on homepage and location detail page is empty (R24/R25 preservation)
- Integration: production deploy of post-upgrade build serves identical UX to pre-upgrade (no map flash, no layout shifts, no Lighthouse regressions)

**Verification:**
- All E1–E11 expectations pass
- Visual regression diffs empty
- `git diff src/styles/` empty
- Bundle size delta within ±5% of pre-upgrade

---

## Acceptance Examples

- AE1. **Covers R10, R12.** Given an editor approves a new Location with address "123 Main St, Denver" and the geocode Worker returns coordinates that place the pin two doors down from the actual storefront, when the editor drags the pin to the correct rooftop and saves, then `geocode_locked` is set and the manual coordinates persist. When the editor later changes only the hours field, the geocode Worker no-ops (`address` unchanged from `last_geocoded_address`). When the editor changes the address itself, `last_geocoded_address != address` triggers re-geocode; the editor must re-confirm the new pin before save can complete.

- AE2. **Covers R4 (`soon` status).** Given a Location with status `soon`, when the build runs, then the per-location page is reachable at `/location/<slug>`, the map pin uses the "opening soon" visual variant, and the Location is included in the public artifact.

- AE3. **Covers R4 (`hidden` status).** Given a Location whose status was previously `approved` and is changed to `hidden`, when the next build deploys, then the map no longer shows the pin, the per-location URL still resolves to a page with a closed-banner indicator (preserving any externally shared link), and re-geocoding does not fire on subsequent edits.

- AE4. **Covers R4 (`pending` status).** Given a Location with status `pending`, when the build runs, then the Location is excluded from the public artifact entirely; no map pin, no per-location URL.

- AE5. **Covers R21, R22.** Given the pre-launch checklist runs before cutover, when the off-vendor export drill (R21) completes end-to-end and both editors pass the editor-validation gate (R22), then DNS cutover may proceed. When either gate fails, cutover is blocked until the failure is addressed.

---

## Success Criteria

- **Editors can independently maintain the site.** Either editor can add a new Location, edit an existing one, and revert a bad save via Directus revisions, without engineer help, end-to-end, in a single session.
- **The site survives schema-shape errors AND empty-data accidents.** Schema validation catches type/shape errors at build time; the minimum-records gate catches empty-result accidents; CF Pages serves the last successful deployment on build failure.
- **The site survives Directus Cloud unavailability.** Directus Cloud handles its own SLA + backups. The quarterly off-vendor export to R2 (validated in R21 drill) provides the disaster-recovery floor.
- **The published site is unchanged in shape.** Existing visitors see the same per-location URLs, the same CSS, the same map behaviors enumerated in `docs/expectations.md`. No regressions in `npm run verify`.
- **Total monthly cost stays under $35** at v1 scale (~$30 Directus Cloud + R2 + MapTiler). Well within the ~$100/month envelope.
- **The handoff is clean.** `ce-work` can implement each unit as an independent PR without re-deciding architecture.

---

## System-Wide Impact

- **Interaction graph:** existing Astro page set (`index`, `location/[slug]`, `about`, `suggest`) keeps the same routes; only the data-fetch boundary swaps. MapLibre + MiniMap unchanged. Apps Script removed entirely. New external surfaces: Directus Cloud (admin), Cloudflare Workers (geocode + deploy-hook handlers), R2 (off-vendor export only).
- **Error propagation:** Directus errors → Astro build failures → CF Pages serves last good deploy. Worker errors → Workers logs; do not affect public site (Workers handle async transformations, not visitor-path requests). Geocode Worker errors → editor sees unsaved geocoded fields; Directus save itself completes.
- **State lifecycle risks:** the manual entry of 3 real businesses (U9) is the highest-risk single operation. Mitigation: pre-cutover CSV snapshot + cross-check + post-cutover smoke test of all 3 slugs.
- **API surface parity:** existing per-location URLs preserved. The legacy `/data/locations.json` artifact path was already removed in the brainstorm review (R3 dropped); confirm no external consumers remain before cutover.
- **Integration coverage:** existing Playwright suite covers E1–E11 against rendered HTML — primary regression gate. New Vitest in U2/U3/U6 covers schema and adapter shape parity. New Vitest in U5 covers Worker logic (mocked MapTiler + Directus). Per-PR CI job (U6) covers DirectusSource against staging Directus shape.
- **Unchanged invariants (R24–R26):** all CSS in `src/styles/` and inline `<style>` blocks unchanged; all E1–E11 behaviors hold; `npm run verify`, `npm run dev:fast`, `npm run build:fast` continue to work against fixtures; per-location URLs stable.

---

## Risks & Dependencies

### Verify-before-launch (gating — must resolve before cutover)

| Item | Resolution |
|------|------------|
| Directus MSCL Innovation Grant tier | Confirm SIB's hosting org meets `<$5M revenue` AND `<50 employees`. Document in `docs/operations/license-attestation.md`. If not met, accept Cloud General-tier paid pricing or relevant alternative. |
| MapTiler commercial classification | Determine if SIB is "commercial" under MapTiler ToS. If commercial, budget Flex (~$25/mo). If non-commercial, free tier holds. |
| MapTiler key restrictions | Restrict the geocoding key at the MapTiler dashboard to the Worker's egress domain so a leaked key from logs cannot be replayed from arbitrary origins. |
| R21 off-vendor export drill (U8) | Pass before U9 cutover. Logs document elapsed time + improvisation. |
| R22 editor-validation gate (U8) | Both editors pass per the log spec. Logs document blockers + resolutions. |

### Operational risks (mitigated, watch-list)

| Risk | Mitigation |
|------|------------|
| Astro 5→6 upgrade may surface latent breakage | Sequenced as last unit (U10) post-cutover; production migrates against working Astro 5.18 first. Pre-upgrade visual baseline + post-upgrade screenshot diff on homepage + location detail. Revert is one PR. |
| Editor MFA without recovery codes | Two TOTP devices per editor enrolled at launch. Documented in editor cookbook (U7). Admin can disable MFA for an editor in an emergency. |
| Cutover non-rollback after first Directus edit | Origin-accepted risk. Mitigated by low-traffic cutover window + 24h monitoring + forward-fix posture. CSV snapshot + checked-in source preserves the pre-cutover Sheet permanently regardless of Sheet retention. |
| Production CF Pages build script has fixture mode baked in | U9 fixes by removing `USE_FIXTURES=1` from `npm run build` and updating CF Pages env. |
| Directus Cloud free-tier eligibility could change | Re-attest annually; budget General tier paid pricing as the steady-state cost. |
| Workers Wrangler deploy token leak | Token scoped to `wrangler deploy` only; stored in GH Actions secrets; rotated on staff departure. |
| age recipient rotation when keyholder leaves | Quarterly export workflow includes a "if keyholder leaves, generate new keypair, re-encrypt last 3 months of exports, retire old key" runbook. |
| MapTiler key visible in Directus Cloud Flow webhook URL? | The Flow only fires the webhook to the Worker; the Worker calls MapTiler with the key. The key is not in the Directus Flow definition or its Activity log. Confirmed safer than Run Script approach. |
| Branch protection unavailable on private-repo Free tier | Compensated by U1 conditional pre-push hook running Playwright when UI paths are touched. CI runs in GHA but is advisory (failures don't block merge). If the team grows or stricter gating is needed, upgrade to GitHub Team (~$4/user/mo) and revisit. |

---

## Documentation / Operational Notes

New runbook docs land in `docs/operations/` (created in this plan):
- `directus-setup.md` (U4) — one-time Directus Cloud provisioning
- `workers.md` (U5) — Wrangler setup, env vars, deploy workflow, rollback
- `ci-policy.md` (U6) — describes advisory CI + when to consider GitHub Team upgrade for branch protection
- `editor-cookbook.md` (U7) — R18-required editor onboarding
- `off-vendor-export.md` (U8) — quarterly off-vendor export workflow
- `restore-drill-<date>.md` (U8) — drill execution log
- `editor-validation-<date>.md` (U8) — gate execution log
- `cutover-<date>.md` (U9) — cutover runbook + log
- `license-attestation.md` (verify-before-launch) — Directus + MapTiler tier confirmation

`README.md` updates at U9 cutover. `docs/SETUP.md` and `docs/MAINTENANCE.md` updated at U9 to reference new runbooks; Sheet/Apps-Script flows marked as historical.

`/ce-compound` opportunistically as patterns crystallize (not on a forced cadence — institutional learnings come from real surprises, not phase transitions).

---

## Phased Delivery

### Phase 1: Foundation (U1–U3)

Pre-push hooks; Zod schemas; DataSource interface + adapters. Each unit is a separate PR; nothing changes the production data path. **Ship-early signal honest:** these are foundational refactors that don't affect users.

### Phase 2: Provisioning (U4)

Directus Cloud projects (production + staging) provisioned. Schema modeled. Roles + MFA + rate limiting configured. **Ship-early signal:** infra-side; no production effect until U9.

### Phase 3: Workers + Integration (U5–U6)

Workers logic tier ships (geocode + deploy-hook). DirectusSource adapter + minimum-records gate + per-PR CI build against staging Directus + branch protection on main. End of Phase 3, a developer can run `DATA_SOURCE=directus npm run build` against staging and produce a working static site.

### Phase 4: Editor enablement (U7)

Build-status indicator; revisions config; editor cookbook. Editors can begin shadow-practicing on staging.

### Phase 5: Pre-launch + cutover (U8–U9)

R21 + R22 gates; on success, U9 flips DNS / env / Apps Script.

### Phase 6: Post-cutover (U10)

Astro 5.18 → 6.x upgrade. After v1 has been stable on Directus Cloud for at least 1 week.

---

## Sources & References

- **Origin document:** [docs/brainstorms/sib-production-ready-v1-requirements.md](../brainstorms/sib-production-ready-v1-requirements.md)
- **Tracking issue:** https://github.com/alwaysmap/changeplease/issues/7
- **Branch:** `worktree-atomic-weaving-treehouse`
- **Related code:** `src/services/sheets.ts`, `src/services/types.ts`, `src/services/fixtures.ts`, `src/pages/index.astro`, `src/pages/location/[slug].astro`, `scripts/apps-script.gs`, `scripts/setup-cloudflare.mjs`, `scripts/doctor.mjs`, `docs/expectations.md`
- **Related learnings:** [docs/solutions/best-practices/maplibre-playwright-webgl-parallel-contention-2026-04-17.md](../solutions/best-practices/maplibre-playwright-webgl-parallel-contention-2026-04-17.md)
- **External:**
  - Directus Cloud: https://directus.io/docs
  - Directus Astro tutorial: https://directus.io/docs/tutorials/getting-started/fetch-data-from-directus-with-astro
  - Astro 5→6 upgrade: https://docs.astro.build/en/guides/upgrade-to/v6/
  - Cloudflare Workers + Wrangler: https://developers.cloudflare.com/workers/
  - Cloudflare Pages deploy hooks: https://developers.cloudflare.com/pages/configuration/deploy-hooks/
  - R2: https://developers.cloudflare.com/r2/
  - `age`: https://github.com/FiloSottile/age
  - MapTiler ToS: https://www.maptiler.com/terms/cloud/

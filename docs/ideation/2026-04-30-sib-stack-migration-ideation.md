---
date: 2026-04-30
topic: sib-stack-migration
focus: technical stack and tradeoffs for maintainability by non-technical staff
mode: repo-grounded
---

# Ideation: SIB Stack Migration off Google Sheets

> **Outcome / chain**: This ideation pass produced the brainstorm at [`docs/brainstorms/sib-production-ready-v1-requirements.md`](../brainstorms/sib-production-ready-v1-requirements.md), which produced the implementation plan at [`docs/plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md`](../plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md). Several leading options surveyed below (notably "Directus self-hosted on Fly.io") were superseded by plan-time pivots — Directus Cloud General tier replaced self-hosting; a Cloudflare Workers logic tier replaced Directus Flow Run Script for transformation logic. The current architectural state lives in the plan, not here. This doc is preserved as historical exploration.

## Grounding Context

### Project shape
Astro static site at `changeplease-6hw.pages.dev` mapping social impact businesses (~50–500 records, Denver pilot). Current backend is a Google Sheet (Locations + Types tabs) with Apps Script automation that geocodes addresses on `Status=Approved` and fires a Cloudflare Pages deploy hook on edit. MapLibre GL JS + OpenFreeMap tiles + MapTiler geocoding. Hosted free on Cloudflare Pages.

### Constraints carried into critique
- ~$100/month total budget (today only Cloudflare/MapTiler in use, both within free tiers)
- Static-first hosting on Cloudflare; Fly.io tolerable for a small server
- Two non-technical maintainers
- Two content types: structured Locations + rich-text Stories with photos (new)
- Geocoding-on-save must work without paying for a CMS scripting tier — this killed Airtable
- Open-source / privacy-friendly user analytics tied to Rebrandly QR campaigns
- **CSS is carefully optimized — preserve as-is unless absolutely necessary**
- TS front/backend migration acceptable but ideally avoided
- Astro + MapLibre + MapTiler + Cloudflare Pages stays

### Code surfaces a stack swap touches
- `src/services/sheets.ts` — fetch + parse + validate (the swap point)
- `src/services/types.ts` — Location/LocationType interfaces (already declares the contract)
- `src/pages/index.astro` and `src/pages/location/[slug].astro` (build-time data consumers)
- `scripts/apps-script.gs` — geocode + deploy hook (retires entirely under the new stack)
- Fixture mode (`USE_FIXTURES=1`) — decouples dev/CI from secrets, becomes another adapter

### Pain points motivating the migration
- Sheet hiccup can take the site down (no schema validation, approval, or undo)
- Header-by-name parsing means a column rename = build break
- Defensive `ensureUniqueSlugs()` because Sheets can't enforce uniqueness pre-build
- Low-precision geocoding requires manual right-click in Google Maps to fix
- Suggest-an-edit form exists at `src/pages/suggest.astro` but is hidden — submission flow incomplete
- New content type (per-location Stories, rich text + photos) has no home today

## Ranked Ideas

The seven survivors below compose into one coherent migration. **Survivor 2 is foundational** — do it first regardless of CMS choice. Survivors 1, 3, 4, 5 plug into it. Survivors 6, 7, 8 are orthogonal and can ship independently.

### 1. Replace Sheet with Directus self-hosted on Fly.io as canonical Location store
**Description:** Single Fly.io machine runs Directus. `src/services/sheets.ts` becomes `src/services/directus.ts` returning the same `Location[]` shape. Cloudflare deploy hook fires on Directus webhook. Editors get an auto-generated admin form per collection with role-permissioned fields, server-side validation, revisions, and the Map field type for pin-confirm. ~$5–10/mo infra; pay an extra ~$3/mo to keep the machine warm so form POSTs don't cold-start.
**Warrant:** `direct:` Briefing + README — "An accidental sheet hiccup can take the site down — no schema validation, no approval step, no undo." `external:` Directus self-host on Fly.io is officially documented; admin UI is best-in-class for non-technical editors among self-hosted options; rich-text + structured + media in one place. **Critically: Directus Flows (its automation engine) are included in self-host with no paid tier.** This was the blocker that killed Airtable.
**Rationale:** Schema-enforced, role-permissioned, versioned (built-in revisions), exposes stable internal field IDs (renaming "Business Name" → "Org Name" in the UI doesn't break the build). Closest table-view UX to Sheets among real CMSes for the data-entry editor.
**Downsides:** Operational responsibility for one Fly machine (suspend/restart, upgrade discipline, backup). Editors learn a new admin UI. Sanity free tier is the SaaS alternative at zero ops cost (covers 20 seats / 10K docs / 200K req/mo) with vendor lock-in and a less spreadsheet-like Studio.
**Confidence:** 80%
**Complexity:** Medium (1–2 days for adapter; schema porting + initial seed; Fly.io setup once)
**CSS impact:** None — adapter swap only.
**Status:** Explored

### 2. Schema-validated data boundary: Zod + DataSource interface + canonical `locations.json` artifact
**Description:** Promote `Location`, `LocationType`, `Story` to Zod schemas. Define a `DataSource` interface (`fetchLocations()`, `fetchTypes()`, `fetchStories()`). Ship `GoogleSheetSource` (current), `FixtureSource`, future `DirectusSource` adapters. The build emits a canonical, schema-validated `/data/locations.json` artifact at deploy time — same artifact the build itself reads, the JS map widget can consume, and a future partner widget could syndicate.
**Warrant:** `direct:` `src/services/types.ts` already declares the Location/LocationType interfaces; `src/services/sheets.ts:fetchLocations()` does ad-hoc validation. `reasoned:` Sheet brittleness is an argument for *optionality*, not for picking the next CMS now. An interface preserves optionality cheaply.
**Rationale:** Three benefits compound into one move: (a) "field renamed" surfaces as one clear build error instead of silent blanks; (b) CMS evaluation becomes one-day spikes; (c) if the live source is down at deploy time, fall back to the previous good artifact and ship stale-but-correct rather than offline. Foundation for survivors 1, 3, 4, 5.
**Downsides:** Upfront refactor before any CMS swap pays off. ~1 day of work.
**Confidence:** 95%
**Complexity:** Low–Medium
**CSS impact:** None.
**Status:** Unexplored (foundational; needs its own scope before CMS swap)

### 3. Build-time geocoding with JSON cache + pin-drag override
**Description:** Three layers used together. (1) Directus Flow on `items.update` calls MapTiler when `lat` is blank, PATCHes back. (2) Editor confirms via the native Map field type — drag-to-override, with a `geocode_locked` flag that prevents the Flow from re-overwriting. (3) Build-time script reads addresses, hashes them, geocodes only what's not in `data/geocode-cache.json` (committed). If Directus is down at deploy time, the build falls back to the cache.
**Warrant:** `direct:` `docs/MAINTENANCE.md` documents a manual right-click-in-Google-Maps loop on the critical path. `external:` OpenStreetMap iD, Google My Business, Mapbox Studio all use map-pick-with-autocomplete because blind geocoding silently misplaces dense urban storefronts.
**Rationale:** Removes Apps Script entirely. Cache is recoverable + reproducible. Pin-on-rooftop beats geocode-on-centroid for dense Denver blocks. Geocoder becomes advisory, editor confirmation is canonical, cache is the resilience layer.
**Downsides:** Editors must develop the habit of pin-confirming. Map field styling lives in Directus admin (not public site).
**Confidence:** 85%
**Complexity:** Low–Medium
**CSS impact:** None on public site.
**Status:** Explored

### 4. Stories as a unified Directus collection (revised — was: split between Directus + Keystatic)
**Description:** A `Stories` collection in Directus with `title`, `body` (rich-text WYSIWYG, TinyMCE-based), `photos` (M2M to Directus Files stored on R2 via S3 driver), `location` (M2O back to Locations), `published_at`, `status`. Editor experience: open a Location → "Stories" tab → "Add Item" → fill rich text + drag photos → save. New Astro component renders a story stack below the location detail page; CSS is additive (does not modify existing styles).
**Warrant:** `direct:` Briefing names this content type — "per-location 'stories' — short rich-text + 1+ photos." `external:` Directus has native O2M relations + rich-text field + S3-compatible file storage; R2 keeps photo storage at ~$0.015/GB/mo regardless of story count.
**Rationale:** For a two-non-technical-editor team writing simple stories, unified Directus beats split-CMS. PR review of prose costs daily friction without paying off; Directus revisions provide adequate version history and one-click restore. Single mental model, single admin login.
**Downsides:** Lose Git/PR-based authorship and attribution for stories. Mitigation: if the team grows or stories become editorially-sensitive, the split-CMS path (Astro Content Collection backed by MDX, edited via Keystatic) remains accessible because Stories live behind the same `DataSource` interface.
**Confidence:** 75%
**Complexity:** Medium
**CSS impact:** New CSS scoped to a new component on the location detail page; existing styles untouched.
**Status:** Explored (tradeoff resolved toward unified during conversation)

### 5. PR-as-suggest-an-edit (Directus Flow webhook → Directus LocationSuggestions)
**Description:** Re-enable the hidden `/suggest` form. Form POSTs to a Directus Flow's public webhook URL. The Flow verifies a Cloudflare Turnstile token (HTTP Request action), then creates a row in a `LocationSuggestions` collection (separate from Locations) with `status: pending`. Maintainers triage in Directus; approve fires another Flow that promotes to Locations and triggers geocoding.
**Warrant:** `direct:` README — "/suggest route is temporarily hidden in the UI while the form flow is rebuilt — route still exists in `src/pages/suggest.astro`." Submission flow is incomplete; the form already exists.
**Rationale:** Re-enables a half-built feature. Public write access without exposing CMS credentials. Junk and spam stay in their own collection — canonical Locations table stays clean. Schema models `status: pending|approved` from day one — sets up future community contributions without rework.
**Downsides:** Some non-technical staff may find a separate "Suggestions" collection an extra step. Solvable via a Directus dashboard widget that surfaces pending count.
**Confidence:** 80%
**Complexity:** Low
**CSS impact:** None — `suggest.astro` already exists.
**Status:** Unexplored (will be defined precisely during brainstorm)

### 6. UTM-grammar QR analytics with Umami self-hosted on the same Fly machine as Directus
**Description:** Fix one URL grammar — `?utm_source=qr&utm_medium=<placement>&utm_campaign=<slug>&utm_content=<location-slug>` — and use a Directus Flow (on `status: Approved`) to call Rebrandly's API and store `rebrandly_short_url` + `rebrandly_id` per Location. Rebrandly's own QR endpoint serves the QR PNG (no custom Directus extension needed if that capability exists in their API; verify in pre-launch spike). Umami runs on the same Fly machine and the same Postgres instance as Directus — one ~$5–15/mo bill total. Privacy-friendly, no cookie banner.
**Warrant:** `direct:` Briefing — "open-source user tracking to measure success of the site based on QR code (Rebrandly)." `external:` Cloudflare Web Analytics (confirmed 2025) does not parse UTM params and cannot attribute QR campaigns; Umami parses UTM natively and has a campaign dashboard.
**Rationale:** Every future campaign (sticker run, flyer, conference card) is *measurable by construction* with zero engineering. Cross-campaign comparison is free. Co-locating Umami with Directus consolidates infra to one bill and one ops surface. Independent of CMS choice — works the same if you ever change CMS.
**Downsides:** Adds one analytics snippet to the site layout. If Fly is down, neither admin nor analytics works (public site keeps serving). Rebrandly free tier limits (500 links/mo, 5K clicks/mo) require an alert at 80%.
**Confidence:** 90%
**Complexity:** Low
**CSS impact:** None — single snippet tag.
**Status:** Explored

### 7. Two-stage publish + daily Postgres backup to R2
**Description:** Two pieces. (a) `Status=Approved` in Directus fires a Flow that POSTs to the Cloudflare Pages deploy hook for a *preview* build; promotion to production requires a second status change (`Published`) or an explicit "Promote" button (custom action) calling CF Pages's API. (b) A Directus Flow on cron schedule runs `pg_dump | gpg --encrypt | aws s3 cp` to R2 nightly, with 30-daily / 12-monthly / 5-yearly retention. Fly volume snapshots provide hourly recovery within Fly itself.
**Warrant:** `direct:` Briefing + README — "no content versioning, no approval step, no undo." `reasoned:` "Near-zero maintenance" only holds when failures are bounded — without preview gates and recovery snapshots, "low maintenance" collapses to "low attention until a Friday-evening firefight."
**Rationale:** Bounds the blast radius of editor mistakes — the dominant failure mode for non-technical maintenance. Recovery becomes "click revert on the bad commit" or "restore from yesterday's dump," not "remember what the field said." Preview deploys are free on CF Pages.
**Downsides:** Adds a publish step to the editor flow (some friction, but four-eyes review is the cheapest insurance for two-editor teams). Slight cron Flow complexity.
**Confidence:** 80%
**Complexity:** Low–Medium
**CSS impact:** None.
**Status:** Explored

### 8. Operational discipline: ops manuals for external integrations and disaster recovery
**Description:** Two ops documents written before launch and exercised at least once. (a) `docs/operations/rebrandly.md` covers API key location/rotation, Flow definitions for create + slug-change-handling, weekly verification sweep, failure runbook, free-tier quota alerting. (b) `docs/operations/postgres-backup-restore.md` covers backup cadence and encryption, the full restore procedure from both Fly snapshot and R2 dump, RTO/RPO targets, and a quarterly restore drill. Two pre-launch spikes: (1) confirm Rebrandly's QR endpoint actually returns a usable PNG so we can avoid a custom Directus extension entirely; (2) run an end-to-end restore drill before go-live, not after.
**Warrant:** `reasoned:` The deeper risk in this stack isn't the architecture — it's the operational discipline around external integrations and disaster recovery. The architecture's failure modes are well-understood and bounded; the *human* failure modes (rotated key not propagated, untested restore procedure, "we'll write that down later") are the ones that actually take sites down or destroy data.
**Rationale:** Treats ops as a first-class deliverable rather than a side effect. The Rebrandly integration was identified as the single riskiest software surface (the only place that might need custom Directus extension code); the Postgres restore path is the single highest-stakes failure mode (losing editorial work, not just one feature). Both deserve explicit runbooks rather than tribal knowledge.
**Downsides:** Documentation work feels low-leverage until it isn't. Quarterly drill cadence has to be defended against schedule pressure.
**Confidence:** 90%
**Complexity:** Low (writing) + Medium (the actual restore drill, first time)
**CSS impact:** None.
**Status:** Explored

## Cross-cutting structure

The seven technical survivors plus #8 ops discipline compose into:

```
Editors  →  Directus admin (Fly.io, ~$5–15/mo, kept warm)
              │
              ├── Locations collection      (Survivor 1)
              ├── Types collection
              ├── Stories collection         (Survivor 4, unified)
              ├── LocationSuggestions       (Survivor 5)
              │
              ├─→ Flow: geocode-on-save     (Survivor 3, replaces Apps Script)
              ├─→ Flow: rebrandly-on-publish (Survivor 6)
              ├─→ Flow: pg-dump-to-r2       (Survivor 7, nightly cron)
              └─→ Flow: deploy-hook-fire    (Survivor 7, two-stage)

Files    →  Cloudflare R2 via Directus S3 driver (~$0.30/mo)
                  served as direct R2 URLs in the static build
                  (not via Fly proxy)

Suggest  →  /suggest form → Directus Flow webhook URL (Turnstile inside Flow)

Build    →  CF Pages runs Astro build:
              fetch admin.sib.org/items/locations (token-gated, read-only)
              validate against Zod (Survivor 2)
              emit /data/locations.json artifact
              fallback to last-good cache if Directus down

Tracking →  Umami (same Fly machine, ~$0 extra)
              UTM params from Rebrandly QR redirects
```

**No standalone Cloudflare Workers.** All "middleware" lives as Directus Flows. The only Cloudflare-specific glue is CF Pages itself (static hosting + build) plus its deploy hook URL plus Turnstile (called *from* a Flow).

**Total cost envelope:** ~$15/mo. Fly small machine + small Postgres ~$5–15, R2 ~$0.30, Cloudflare Pages free, MapTiler existing, Rebrandly existing.

**Recommended sequencing:**
1. Survivor 2 (foundational refactor; Zod + DataSource interface) — ~1 day
2. Survivor 3, layer 3 (build-time geocode cache while Sheet still primary) — half day
3. Survivor 1 (Directus on Fly + DirectusSource adapter + initial schema + seed migration) — 2–3 days
4. Survivor 7 (publish gate + nightly backup) — 1 day
5. Survivor 4 (Stories collection + render component) — 2 days
6. Survivor 5 (re-enable /suggest with Flow webhook) — half day
7. Survivor 6 (UTM grammar + Rebrandly Flow + Umami) — 1 day
8. Survivor 8 (ops manuals + restore drill) — 1 day, run drill before flipping DNS

## Rejection Summary (selected)

| # | Idea | Reason Rejected |
|---|---|---|
| 2.1 | Edge revalidation, kill deploy hook | Contradicts static-first; risks template/CSS rework |
| 2.4 | Stories as public Google Docs | Fragile (Doc URLs change), no schema, no review — wrong for public business directory |
| 2.6 | Apps Script writes HTML to R2 | Forces porting Astro templates; touches CSS |
| 2.7 | Auto-pin from Street View AI | Expensive + complex; better solved by pin-drag in Survivor 3 |
| 2.8 | Sheet → JSON via Apps Script | Only useful if keeping Sheet; superseded by CMS swap |
| 3.2 | Worker-served HTML equivalent | Contradicts user's static-first preference |
| 3.6 | Site-IS-the-admin | Forces public UI rework; **violates CSS preservation constraint** |
| 5.7 | HL7 FHIR resource decomposition | Over-engineered for ~500 records; heavyweight schema |
| 5.8 | Wine AOC certification model | Out of scope for stack decision (it's an editorial discipline) |
| 6.3 | Instant-publish via runtime fetch | Contradicts static-first; risks CSS rework |
| 1.3 / 1.7 / 5.2 | Standalone publish discipline | Folded into Survivor 7 |
| 1.5 / 4.5 | Image components | Folded into Survivor 4 |
| 1.6 | Suggest → GitHub Issue (Issue-only variant) | Folded into Survivor 5 (Directus-collection variant cleaner once everything else is in Directus) |
| 4.6 | UTM grammar (standalone) | Merged into Survivor 6 |
| 1.8, 5.6, 6.5, 6.6, 6.7, 6.8 | CMS evaluation criteria | Folded into Survivor 1's evaluation rationale (stable IDs, `city` field for multi-city future-proofing, `extra` escape valve, 60-second full export, bulk import) |
| Original Survivor 4 split-CMS (Keystatic + Git for Stories) | Replaced during conversation by unified Directus | Two non-tech editors don't benefit from PR-review of prose; Directus revisions adequate; single mental model wins |
| Custom Directus extensions for Rebrandly + QR + Promote | Replaced by Flows + Rebrandly's own QR endpoint | Eliminates the riskiest software surface (custom-extension dev-loop) if pre-launch spike confirms Rebrandly's QR API |

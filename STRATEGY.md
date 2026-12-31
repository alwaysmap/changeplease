---
name: Social Impact Businesses
last_updated: 2026-12-30
---

# Social Impact Businesses Strategy

## Target problem

Social impact businesses are small (≤5-location) for-profits and non-profits — coffee shops, restaurants, bookstores — that anchor their work on structured programs like worker training and apprenticeships for people in recovery, reentry, and other underserved communities. They are scattered across the city and not indexed anywhere. A consumer who wants to spend intentionally can find *a* coffee shop on Google, but cannot find or filter for the social-impact ones near them.

## Our approach

We win by being the **curated, zero-friction catalog** that any regional organization can run for free or near-free. Every listing is human-vetted by regional admins, while small businesses can sign in with their own Google or Apple account to keep their profile fresh and generate promotional QR/social tools. The catalog stays a clearing house and jumping-off point: short stories of *who* and *what* a visitor is supporting, embeddable on partner websites, with full data portability so no organization is ever locked in.

## Who it's for

**Primary:** The on-the-ground consumer with a near-term spending decision — a coffee on the way to work, lunch out, a Saturday-afternoon bookstore stop, or scanning a QR code at a local event. They are hiring the catalog to answer *"which social impact businesses are near me, and what kind of impact does each one have?"* so they can spend with intention.

**Secondary:**
- **Regional community organizations** curating a local map with zero technical setup, strict data isolation, and one-click data export.
- **Participating small businesses** promoting their mission via printable in-store/event QR codes, social link previews, and lightweight traffic rollups.
- **Event / offsite organizers** sourcing mission-driven vendors.

## Key metrics

These are the questions the catalog must answer over time. Specific triggers, calculations, and instrumentation live in the implementation plans.

- **Verified listings live.** How many vetted businesses are live on each regional map?
- **Catalog visit signal.** How many people are landing on per-location pages?
- **Campaign & QR scan signal.** How much traffic does each business generate from in-store signage and event QR codes (rolled up per business via pluggable first-party tracking)?
- **Spending-intent signal.** How often does a visit to a location page produce an outbound action — Directions or a click through to the business's own site?
- **Partner embed adoption.** How many local websites embed the regional map?

## Tracks

### Multi-tenant platform & data safety (Phase 1 + Phase 4)

A centrally operated, near-free **Google Cloud Run + Cloud Firestore + Firebase Auth** platform with strict per-tenant isolation (`tenants/{tenantId}/...` + Firestore Security Rules), additive/read-time-upcasted schema migrations, one-click JSON/CSV Export & Import/Restore, and automatic release-channel upgrades (`stable` / `latest`).

_Why it serves the approach:_ regional organizations get zero-ops hosting and automatic bug fixes while keeping complete ownership and portability of their business list.

### Curation & business portal (Phase 2)

Built-in web workflows replacing Google Sheets / third-party CMS tools. Regional admins approve and manage listings; small businesses sign in via **Google or Apple** to claim/update their listing (gated by admin approval) and access their promotional tools.

_Why it serves the approach:_ lowers friction for both curators and businesses while keeping the human-vetted curation bar intact.

### Consumer surface & embeddable map (Phase 1 + Phase 3)

The public Astro + MapLibre + OpenFreeMap experience: interactive map, type filters, SSR per-location pages with instant Open Graph social previews, and a copy-paste **`<iframe>` embeddable map** (`/<tenant>/embed` for all businesses in a tenant, or `/<tenant>/<business>/embed` for a single business) with configurable sizing for partner websites.

_Why it serves the approach:_ meets consumers wherever they already browse local community sites without friction.

### Promotional QR & pluggable campaign tracking (Phase 3)

Per-business promotional toolkit: print-ready counter/event flyers, downloadable PNG/SVG QR codes, rich social sharing, and lightweight first-party event/campaign tracking behind a swappable `CampaignTracker` interface that rolls up traffic to each business.

_Why it serves the approach:_ turns every participating business and local event into a measurable entry point and gives small businesses tangible promotional value.

## Milestones

- **Phase 1 — Hardened pnpm/mise TDD gates, multi-tenant core & data safety.** `mise.toml` + `pnpm` toolchain, Astro SSR, strict Firestore tenant isolation + security rules, versioned Zod schemas with read-time upcasting, and JSON/CSV export/import.
- **Phase 2 — Auth, admin & business portal.** Google/Apple Sign-In, regional admin dashboard, and business-owner claim/edit approval workflow.
- **Phase 3 — Embeddable map & promo kit.** `/<tenant>/embed` + `/<tenant>/<business>/embed` + embed builder, printable QR flyers, SSR social previews, and pluggable `CampaignTracker` with business traffic rollups.
- **Phase 4 — Release channels & deploy pipeline.** Cloud Run packaging, slim tag-triggered release automation (`stable` / `latest` channels), and restore drills.

Detailed architecture and unit breakdown live in [docs/plans/2026-12-30-001-feat-multi-tenant-firebase-platform-plan.md](docs/plans/2026-12-30-001-feat-multi-tenant-firebase-platform-plan.md).

## Not working on

- No paid placements or sponsored listings, because they would compromise the curation bet.
- No reviews, ratings, or consumer accounts — visitors browse anonymously.
- No duplication of hours, menus, or deep mission content, because those already live on each business's own site.
- No coupons, discounts, or POS integrations — pure lightweight landing campaign tracking only, kept pluggable for future tools.
- No third-party ad/analytics trackers (no GA, no cookies, no PII).

## Marketing

**One-liner:** A curated, embeddable catalog of small businesses whose mission is to employ and uplift people in recovery, reentry, and underserved communities — with built-in QR/social promotion and zero-ops setup for regional organizers.

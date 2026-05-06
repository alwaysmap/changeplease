---
name: Social Impact Businesses
last_updated: 2026-05-05
---

# Social Impact Businesses Strategy

## Target problem

Social impact businesses are small (≤5-location) for-profits and non-profits — coffee shops, restaurants, bookstores — that anchor their work on structured programs like worker training and apprenticeships for people in recovery, reentry, and other underserved communities. They are scattered across the city and not indexed anywhere. A consumer who wants to spend intentionally can find *a* coffee shop on Google, but cannot find or filter for the social-impact ones near them.

## Our approach

We win by being the **curated** catalog. Every listing is human-vetted (today by an admin, eventually by regional coordinators), so visitors trust that what they see is real social-impact work. The catalog stays a clearing house and jumping-off point: short stories of *who* and *what* a visitor is supporting. It does not duplicate hours, menus, or deep mission content that already lives on each business's own site.

## Who it's for

**Primary:** The on-the-ground consumer with a near-term spending decision — a coffee on the way to work, lunch out, a Saturday-afternoon bookstore stop. They are hiring the catalog to answer *"which social impact businesses are near me, and what kind of impact does each one have?"* so they can spend with intention.

**Secondary:** The offsite or event organizer sourcing vendors for a 40-person lunch, team swag, or company catering. Same catalog, planned-and-compared use rather than walk-up.

## Key metrics

Each metric is tagged with the milestone in which it becomes observable.

- **Verified listings live (v1).** The count of approved rows in the catalog. A flat line tells us the curation pipeline has stalled.
  - *Trigger:* A row transitions to `approved` status in Directus.
  - *Calculation:* count of rows where status equals `approved`. Snapshot end of week.

- **Location-page sessions (v1).** Unique sessions on per-location pages via Cloudflare's cookieless analytics. Indicates whether the catalog is being viewed at all.
  - *Trigger:* A session lands on `/location/<slug>`.
  - *Calculation:* unique sessions per location, summed and reported monthly.

- **Outbound intent rate (v1.5).** A visitor on a location page clicks Directions or the business's homepage. The most reliable proxy that a visit is converting toward real-world spending.
  - *Trigger:* A Rebrandly click on a Directions or homepage outbound link.
  - *Calculation:* unique location-page sessions with at least one outbound click, divided by total unique location-page sessions. Reported monthly.

- **In-store scan count (v1.5).** A consumer scans the unique-per-business QR signage at Business X. Raw scan count per business is the leading signal that the in-store referral surface is alive.
  - *Trigger:* A Rebrandly click on an in-store QR short link.
  - *Calculation:* total scans per business per month, rolled up.

- **Peer-share scan count (v1.5).** A visitor shows the catalog to someone beside them, and that person scans the page's QR. Raw scan count is the leading signal that peer-to-peer sharing happens.
  - *Trigger:* A Rebrandly click on a peer-share short link (URL carries `src=peer`).
  - *Calculation:* total peer-share scans per month.

*Aspirational (deferred to a later bet; both require session continuity through the catalog):* peer-share scan-to-action conversion rate, and in-store scan-to-cross-visit rate.

## Tracks

Each track is tagged with the milestone in which it activates.

### Curation pipeline (v1 + v1.5)

This track owns the path from a candidate business to a published, vetted listing. In v1 the path runs through editor-direct entry in Directus; the public `/suggest` form re-opens in v1.5, gated by Cloudflare Turnstile and feeding a separate `LocationSuggestions` collection. The qualification rubric for what counts as a social impact business is a v1 deliverable, owned by David.

_Why it serves the approach:_ this is where the curation bar lives, and the curation bar is the killer feature of the catalog.

### Consumer surface (v1 + v1.5)

This track owns the public site. v1 includes the Sheet → Directus Cloud migration, the cafe → business URL rename, and the Phase A polish already scoped in the implementation plan (sort dropdown, viewport-filter toggle, city grouping). v1.5 adds the public stories rendering on per-location pages, gated by an employee-consent workflow.

_Why it serves the approach:_ the curation only matters if the consumer can find the catalog and use it without friction.

### Partnership outreach (v1, parallel with the build)

This track owns the relationships that make a curated catalog real. Andy leverages the Denver coffee-shop circle and the LinkedIn map post that started the project; David leans on the recovery-friendly-workplace network. The v1 target is three confirmed real businesses for cutover and a warm pipeline for v1.5 expansion.

_Why it serves the approach:_ a curated catalog with zero listings teaches funders nothing. Partnership outreach is what makes the curation bar visible at launch.

### Referral loop (v1.5)

This track owns the network mechanic in two flavors. The first is peer-to-peer phone-to-phone QR scans, where a viewer shares their current page with someone beside them. The second is business-printed signage with a unique-per-business QR that turns each participating business into a tracked entry point. v1.5 lands the canonical UTM grammar (`utm_source=qr&utm_medium=<placement>&utm_campaign=<slug>&utm_content=<location-slug>`), Rebrandly short links per business, and Umami for campaign attribution.

_Why it serves the approach:_ this turns every participating business into an entry point and creates the cross-business compounding that no generic directory has.

## Milestones

We ship in timeboxed Shape Up bets: fixed appetite, variable scope. Scope is cut to fit the timebox; the date does not slip.

- **v1 — Production-ready data backbone.** Roughly five-week bet from 2026-05-05 targeting a mid-June 2026 public launch. The first three weeks are the build bet (feature-complete staging by 2026-05-26); the remaining two weeks cover partnership-outreach completion, the off-vendor restore drill, the editor-validation gate (both editors complete an end-to-end add in under 15 minutes without engineer help), and DNS cutover. Scope: Sheet → Directus Cloud cutover, Stories schema in place (rendering deferred), editor self-service for adds and reverts, and three confirmed real listings on the live site.
- **v1.5 — Distribution and Stories public.** Next bet, scoped after v1 lives. Rebrandly QR per business, UTM grammar, Umami analytics, public stories rendering with consent workflow, and the `/suggest` form re-enabled.
- **v2 — Multi-city.** A `city` discriminator on every record, per-city subdomain or path, and per-city editor permissions.

## Not working on

- No paid placements or sponsored listings, because they would compromise the curation bet.
- No reviews or ratings, because that is a different product solving a different problem.
- No duplication of hours, menus, or deep mission content, because those already live on each business's own site.
- No public suggestion form in v1; that ships in v1.5 once the editor self-service flow has lived a few weeks.
- No fundraising in 2026; the project runs on volunteer time and a roughly $40/month cost envelope (Directus Cloud General tier plus Cloudflare R2).

## Marketing

**One-liner:** A curated catalog of small businesses whose mission is to employ and uplift people in recovery, reentry, and underserved communities — so consumers can spend with intention and see who their dollars support.

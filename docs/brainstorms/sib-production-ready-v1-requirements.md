---
date: 2026-04-30
topic: sib-production-ready-v1
---

# SIB Production-Ready v1: Directus Migration

## Summary

Migrate the SIB site's data backend from Google Sheets to **Directus Cloud General tier** behind a schema-validated DataSource interface, with a **Cloudflare Workers logic tier** (TypeScript in `workers/*.ts`) for transformations like geocoding and deploy-hook debouncing; add a Stories collection in the schema (rendering deferred to v1.5); replace the Apps Script geocoder with a Worker plus editor pin-confirm via Directus's native Map field; ship a quarterly off-vendor age-encrypted export to R2 as the disaster-recovery floor (Directus Cloud handles its own primary backups). v1 stays scoped to the current map-of-SIBs product, deferring distribution work (Rebrandly QR + Umami analytics) and Stories rendering to a follow-up v1.5 milestone, with multi-city expansion as the explicit v2 next step.

> **Architecture-level note.** This requirements doc was originally written against a self-hosted Fly Directus + manual Postgres backup architecture. During plan-time `ce-doc-review` on the implementation plan, that was replaced with Directus Cloud General tier + Cloudflare Workers + quarterly off-vendor export. The requirement IDs below (R1–R26) and their behavioral intent remain valid; specific Fly / self-hosted-Postgres references inside individual requirements are superseded. The current architectural state lives in [`docs/plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md`](../plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md).

---

## Problem Frame

The current SIB site uses a Google Sheet as its CMS, with ~50 records (3 real businesses plus a 47-row test dataset for variety/coverage). The pipeline has accumulated debt that v1 is intended to clear:

- **No record-level undo.** Once an editor saves, the prior value is gone unless they remember what it was. Cloudflare Pages serves the prior good build on build failure, so a typo doesn't take the site offline (per `docs/MAINTENANCE.md:239`) — but a *valid-but-wrong* edit goes live with no rollback.
- **No editor self-service for schema changes.** The header-by-name CSV parser in `src/services/sheets.ts` breaks on column rename; only an engineer can update the parser to match. A non-technical editor cannot add a new Location field on their own.
- **Manual right-click geocoding loop.** Apps Script geocodes addresses when an editor flips status to Approved, but geocoder precision degrades for dense urban storefronts. `docs/MAINTENANCE.md` documents the manual-fix workflow: editor opens Google Maps, right-clicks the actual storefront, copies coordinates, pastes into the sheet. This is on the regular path, not the exception path.
- **No home for rich content.** A new content type — "Stories," short rich-text + photo narratives highlighting employees served by each SIB — cannot live in a flat sheet schema. Storage, attachment handling, and editorial review are all absent today.
- **Suggest-an-edit debt.** The `/suggest` form exists at `src/pages/suggest.astro` but is hidden in the UI because the submission flow is incomplete. The README still lists it as a goal; the live site doesn't have it.
- **Airtable was evaluated and rejected** because Airtable's update-triggered scripting requires a paid tier outside the small operating budget.

The two maintainers are non-technical staff already comfortable with WordPress-admin patterns and one Google Sheet. They need a CMS that is structured, safe, recoverable, and self-serviceable for routine schema changes, on a budget that supports ~$100/month total. The site's CSS is carefully optimized and must not be touched without strong justification. The site may evolve into an Association of SIBs platform; v1 must not foreclose that future, with multi-city expansion as the next concrete step after v1 ships.

---

## Actors

- A1. **Editor** — non-technical maintainer at WordPress-admin level. Two of them. Adds and updates Locations, drafts Stories in the admin (rendering deferred to v1.5), confirms geocoded pins.
- A2. **Visitor** — public user landing on the site. Browses the map and opens per-location pages.
- A3. **Engineer / operator** — performs the migration, owns the Directus Cloud + Cloudflare Workers infrastructure, runs the pre-launch off-vendor export drill, executes cutover, holds (jointly with another named role) the `age` private key for off-vendor backup decryption.

---

## Key Flows

- F1. **Editor adds a new SIB**
  - **Trigger:** A1 receives a new SIB to publish.
  - **Actors:** A1
  - **Steps:** Log in to the admin → New Location → fill name, address, type, populations served, hiring model, mission, photo → save as Draft → geocoding Flow runs and pin appears → drag pin to confirm exact storefront if needed → flip status to Approved → save → publish webhook fires → preview build deploys → live (admin shows last-published timestamp).
  - **Outcome:** New Location is live and geocoded.
  - **Covered by:** R3, R5, R10, R12, R17

- F2. **Editor edits an existing Location and reverts a bad save** *(replaces the deferred Stories-rendering flow)*
  - **Trigger:** A1 needs to fix a published Location's hours, address, or mission.
  - **Actors:** A1
  - **Steps:** Open Location in admin → edit fields → save → preview deploy → live. If the save was wrong: open Revisions tab → restore prior version → save → next deploy carries the revert.
  - **Outcome:** Either the edit is live, or the prior version is restored without engineer help.
  - **Covered by:** R5, R17, R19

- F3. **Engineer runs the pre-launch restore drill**
  - **Trigger:** Before DNS cutover, A3 must validate the backup chain.
  - **Actors:** A3 (plus the second `age` keyholder)
  - **Steps:** Trigger a Directus Cloud export → encrypt with `age` → upload to R2. Then provision a fresh Directus Cloud project → fetch the encrypted export from R2 → decrypt with the `age` private key on a developer laptop → re-import via Cloud's import tool → log in → verify a representative Location's data round-trips correctly. Tear down the recovery project.
  - **Outcome:** Restore completes end-to-end; A3 documents elapsed time and any improvisation.
  - **Covered by:** R9, R20, R21

---

## Requirements

**Data boundary**
- R1. Define Zod (or equivalent) schemas for Location, LocationType, and Story. The schemas are the single source of truth for both TypeScript types used in render code and for runtime validation at the data boundary. Field renames or removals surface as a single, clear build error rather than as silent blanks across many records.
- R2. Promote the data-fetch contract in the codebase to an explicit `DataSource` interface with at minimum `fetchLocations()` and `fetchTypes()`; `fetchStories()` is added when the Stories adapter is written. Existing Sheet-backed and fixture-backed code paths become adapters behind the interface; a new Directus adapter joins them. The build calls the adapter; on Directus failure, the build fails loudly. (Cloudflare Pages serves the prior successful deployment on build failure; no separate fallback artifact is needed.)

**Backend CMS**
- R3. ~~A Directus instance runs self-hosted on Fly.io with an attached Postgres database and persistent volume.~~ **(Superseded by plan)** Directus Cloud General tier hosts the production and staging projects; Cloud handles uptime, primary backups, and Postgres entirely. The latency budget below is no longer an editor-facing concern at v1 scale (Cloud is always-on). Carried-forward intent: editor first-request latency must remain reasonable (≤ 5s); the R21 export-drill procedure (now an off-vendor export drill, not a restore drill) is the disaster-recovery floor.
- R4. The Directus schema mirrors today's data shape: a Locations collection covering the existing Sheet field set, a Types collection covering the existing taxonomy, and a new Stories collection. No Organization, Member, or Event entity is introduced in v1. The status migration mapping below preserves the four states from `src/services/sheets.ts:72`:

  | Source status | Directus status | Visual treatment | Re-geocode behavior |
  |---|---|---|---|
  | Approved | `approved` | Normal pin on map; full per-location page | On address change (R12) |
  | Soon | `soon` | "Opening soon" pin variant; per-location page reachable | On address change (R12) |
  | Hidden | `hidden` | Not on map; per-location URL preserved with closed-banner | Skipped |
  | Pending | `pending` | Excluded from public artifact entirely | Skipped |

  Status transitions are role-gated (editor accounts can move records between Pending → Approved → Soon → Hidden; only the administrator can hard-delete).
- R5. Editor authentication uses Directus's built-in username/password. Two editor accounts plus one administrator account are provisioned at cutover. The admin is reachable on a separate subdomain so DNS for the public site can be controlled independently of the admin host, simplifying cutover and rollback.

**Security baseline**
- R6. MFA (TOTP, natively supported in Directus) is required for the administrator account and recommended for editor accounts at first login. Rate limiting on the Directus login endpoint is in place via Fly ingress configuration or Cloudflare Access in front of the admin subdomain — chosen at planning time.
- R7. The read-only build token is stored only in Cloudflare Pages environment variables and is bound to a Directus role with read access scoped to non-Pending records and a published-fields allowlist. Token rotation is triggered on staff departure or suspected exposure.
- R8. The R2 access model uses signed URLs for upload via Directus and either Cloudflare-Access-gated public-read or signed URLs for delivery — chosen at planning time and documented before launch (not at deploy time).
- R9. The `age` private key used to encrypt off-vendor backups (R20) has at least two named-by-role holders. Both holders participate in the pre-launch off-vendor export drill (R21). A documented escrow procedure covers the case where one holder leaves. *(Plan-time pivot: `age` replaced GPG — smaller keys, AEAD, simpler escrow.)*

**Geocoding**
- R10. A Directus Flow geocodes addresses on Location create or update when latitude/longitude are not yet set, calls the existing MapTiler key, and writes the resulting coordinates back to the row. Editors override the geocoded coordinates by dragging a pin on the Map field within the Location admin form; the override sets a `geocode_locked` flag that prevents the Flow from overwriting it on subsequent unrelated edits.
- R11. A build-time export of resolved address-to-coordinate mappings is committed to the repo as a recoverable record of geocoded coordinates, providing a backup independent of the Directus database.
- R12. When an editor changes a Location's address, the `geocode_locked` flag is automatically cleared, the Map field re-fires the geocode Flow, and the editor must re-confirm the new pin position before save can complete.
- R13. The Apps Script geocoder is decommissioned at cutover.

**Real vs test data**
- R14. Test data and real data are kept in distinct surfaces. v1 keeps the existing 47-row variety/coverage test dataset in committed `public/fixtures/`; Directus contains only real businesses (3 at v1 launch). Editors preview real-data changes against the test-fixture site via `npm run dev:fast` before promoting to Directus. The migration's "no data loss" claim applies to the 3 real businesses only.

**Stories (v1: schema only; rendering deferred to v1.5)**
- R15. The Stories collection in Directus supports a title, rich-text body via the Directus WYSIWYG, photo attachments (M2M to Directus Files), a parent-Location reference, a publish status, and a publication timestamp. Editors may begin drafting stories in the admin during v1.
- R16. Photos for Stories are stored on Cloudflare R2 via Directus's S3-compatible storage driver. The R2 access model is set per R8.

*(Public rendering of Stories on per-location pages is part of a v1.5 "Stories launch" milestone, gated on editorial pipeline and employee-consent workflow being in place. See Scope Boundaries.)*

**Editor enablement**
- R17. Each Location row exposes a build-status indicator visible in the Directus admin (last-published timestamp updated by webhook callback, or equivalent). Editors can tell at a glance whether their last save reached production.
- R18. A one-page editor cookbook is shipped before cutover (not deferred to a later ops-manuals milestone). It covers F1 (add Location), F2 (edit and revert via revisions), and the pin-confirm habit.
- R19. Revisions are enabled on Locations, Types, and Stories collections, with retention of at least 90 days. The revert action is available to editor accounts (not just the administrator) in the Directus UI.

**Operational baseline and cutover**
- R20. ~~A nightly job on the Fly machine performs `pg_dump`...~~ **(Superseded by plan)** Directus Cloud handles primary backups + uptime SLA. As a disaster-recovery floor, a quarterly off-vendor export of the Directus Cloud project is encrypted with `age` (replaces GPG per plan-time decision) using the public key from R9 and uploaded to Cloudflare R2. Retention is 30 daily / 12 monthly / 5 yearly. The 30-daily cadence is satisfied by Cloud's built-in backups; the off-vendor copies are the cross-vendor recovery layer.
- R21. **(Pre-launch off-vendor export drill, conditional)** Before DNS cutover, an engineer (with the second `age`-keyholder participating) triggers a Directus Cloud export, encrypts with `age`, uploads to R2, then provisions a fresh Directus Cloud project, decrypts the export on a developer laptop, re-imports via Cloud's import tool, and verifies a representative Location's data round-trips correctly. The drill must complete end-to-end and the engineer documents elapsed time plus any improvisation needed.
- R22. **(Pre-launch editor-validation gate, conditional)** Before DNS cutover, both editors complete F1 (add a Location end-to-end) on staging without engineer help, in under 15 minutes each. Cutover is blocked if either editor cannot complete the flow.
- R23. At cutover: the public site DNS resolves to the build that reads from Directus; the Apps Script geocoder is disabled; the Google Sheet is set to read-only and retained as a historical reference for at least 30 days post-cutover.

**Preservation**
- R24. All current public-facing CSS files in `src/styles/` and inside existing components are unchanged at cutover. Verifiable via git diff.
- R25. All durable user-facing behaviors enumerated in `docs/expectations.md` continue to pass after cutover, verified by the existing test suites.
- R26. Existing build entrypoints (`npm run verify`, `npm run build`, `npm run dev:fast`) continue to work — `verify` and `dev:fast` against committed fixtures, `build` against the live Directus source. Per-location URLs (`/location/<slug>`) for currently-published Locations remain stable through cutover.

---

## Acceptance Examples

- AE1. **Covers R10, R12.** Given an editor approves a new Location with address "123 Main St, Denver" and the geocoder returns coordinates that place the pin two doors down from the actual storefront, when the editor drags the pin to the correct rooftop and saves, then `geocode_locked` is set and the manual coordinates persist. When the editor later changes only the hours field, the geocoder does not refire. When the editor changes the address itself, `geocode_locked` clears, the Map field re-fires the geocoder, and save cannot complete until the editor re-confirms the new pin.

- AE2. **Covers R4 (Soon status).** Given a Location with status `soon`, when the build runs, then the per-location page is reachable at `/location/<slug>`, the map pin uses the "opening soon" visual variant, and the Location is included in the public artifact.

- AE3. **Covers R4 (Hidden status).** Given a Location whose status was previously `approved` and is changed to `hidden`, when the next build deploys, then the map no longer shows the pin, the per-location URL still resolves to a page with a closed-banner indicator (preserving any externally shared link), and re-geocoding does not fire on subsequent edits.

- AE4. **Covers R4 (Pending status).** Given a Location with status `pending`, when the build runs, then the Location is excluded from the public artifact entirely; no map pin, no per-location URL.

- AE5. **Covers R21, R22.** Given the pre-launch checklist runs before cutover, when the restore drill (R21) completes end-to-end and both editors pass the editor-validation gate (R22), then DNS cutover may proceed. When either gate fails, cutover is blocked until the failure is addressed.

---

## Architecture (visual)

> Plan-time pivot replaced self-hosted Fly Directus with Directus Cloud + a Cloudflare Workers logic tier. The current diagram lives in the implementation plan (`Architecture (visual)` section); the version below is preserved for historical context but is **superseded**. See [`docs/plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md`](../plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md#architecture-visual) for the current shape.

```
[SUPERSEDED — original brainstorm-time architecture; see plan for current]

Editors  →  admin.<host>  ──→  Directus on Fly.io (~$5–15/mo, latency-budget config)
                                  │
                                  ├── Locations collection      (3 real records at launch)
                                  ├── Types collection
                                  ├── Stories collection         (schema only in v1)
                                  │
                                  ├─→ Flow: geocode-on-save     (replaces Apps Script)
                                  └─→ Webhook: CF Pages deploy hook

Backups  →  Nightly Fly job (sidecar cron / scheduled machine — chosen at planning)
                pg_dump | gpg --encrypt | upload to R2
                30 daily / 12 monthly / 5 yearly retention
```

---

## Success Criteria

- **Editors can independently maintain the site.** Either editor can add a new Location, edit an existing one, and revert a bad save via Directus revisions, without engineer help, end-to-end, in a single session.
- **The site survives schema-shape errors and Fly outages.** Schema validation catches type/shape errors at build time; Cloudflare Pages serves the last successful deployment on build failure. Semantic editor errors (e.g., a wrong address typed) remain editor responsibility, mitigated by revisions and the address-change re-geocode behavior (R12).
- **The site survives vendor outages.** Directus Cloud handles its own SLA; the off-vendor age-encrypted export to R2 (validated in R21) is the disaster-recovery floor for vendor-level loss.
- **The published site is unchanged in shape.** Existing visitors see the same per-location URLs, the same CSS, and the same map behaviors enumerated in `docs/expectations.md`. No regressions in `npm run verify`.
- **Total monthly cost stays under $40** at v1 scale (~$30 Directus Cloud + R2 + MapTiler tile usage unchanged from today) — well within the ~$100/month envelope, leaving headroom for the v1.5 distribution milestone.
- **The handoff to planning is clean.** `ce-plan` should be able to consume this document and produce a sequenced implementation plan without needing to invent product behavior, scope boundaries, or success criteria.

---

## Scope Boundaries

**Deferred to v1.5 (concrete follow-up milestones, dependencies named):**
- **Stories rendering on public pages.** Schema lands in v1 (R15) so editors can begin drafting; rendering ships in a v1.5 "Stories launch" milestone gated on editorial pipeline and employee-consent workflow being in place.
- **Distribution analytics: Rebrandly QR links + Umami + UTM grammar implementation.** v1 ships with Cloudflare Web Analytics for basic visitor counts; v1.5 adds Rebrandly short links per Location, the canonical UTM grammar (`utm_source=qr&utm_medium=<placement>&utm_campaign=<slug>&utm_content=<location-slug>`), Umami (hosting decided at v1.5 time — likely Umami Cloud given the v1 pivot away from self-hosted Fly), and the Rebrandly QR endpoint pre-launch spike.
- **Suggest-an-edit form re-enable.** Form already exists at `src/pages/suggest.astro` (hidden); v1.5 wires it to a Directus Flow webhook with Cloudflare Turnstile.
- **Two-stage publish gate.** Directus revisions (R19) cover record-level undo at v1 scale; the staging-then-promote gate ships when scale or editorial review needs warrant it.
- **Written ops manuals (full set).** R18 ships an editor cookbook in v1; full operations manuals (Rebrandly key rotation, Postgres restore detailed runbook, Directus upgrade discipline) land after v1 has lived a few weeks so real failure modes inform content.
- **Per-placement Rebrandly link variants** (sticker / flyer / card splits).
- **Custom Directus dashboard widgets and custom display interfaces** beyond the built-in Map field.

**v2 next step (named, not aspirational):**
- **Multi-city expansion.** A `city` discriminator on every record, per-city subdomain or path routing, and per-city editor permissions. v1 does not include the field, but the relational CMS and clean schema boundary make adding it a low-cost migration when v2 begins.

**Association-future (deferred but not locked out):**
- Organization as a distinct entity, separate from Location.
- Member entity, membership tiers, dues, member-only content, member directory pages.
- Event handling, Resource library, association branding and governance.
- Member-facing authentication and "edit your own listing" workflow.

**Permanently out of scope (already README non-goals):**
- Brand-level pages for multi-location operators, native mobile apps, embeddable map widgets.
- Real-time data (hours, wait times, live availability).
- Visitor accounts, login, favorites, or reviews. *(Member-facing auth in the Association-future bucket is a different surface — operators editing their own listing data, not visitors rating listings.)*
- Approval thank-you emails to suggesters.

**Not planned:**
- HSDS schema adoption.
- Bulk import from external sources (Denver Open Data, B Corp directory, Colorado Secretary of State).
- Sheet decommissioning beyond read-only archival.

---

## Key Decisions

- **Premise re-anchoring.** The original framing of "an accidental sheet hiccup can take the public site down" was contradicted by `docs/MAINTENANCE.md` (the existing pipeline already serves the prior good build on build failure). The migration is justified instead by: no record-level undo, no editor self-service for column changes, the manual right-click geocoding loop, no home for rich content, and the future Association trajectory.
- ~~**Directus self-hosted on Fly.io, not Sanity SaaS or Pocketbase.**~~ **(Superseded by plan)** Plan-time pivot to **Directus Cloud General tier (~$30/mo)** removed 4–6 implementation units of self-host ops surface. Logic that would have lived in Directus Flow Run Script steps moves to a **Cloudflare Workers logic tier** (TypeScript in `workers/*.ts`, version-controlled and tested), avoiding the Apps-Script-reborn anti-pattern. Tradeoffs: data lives in Directus's infra (mitigated by quarterly off-vendor `age`-encrypted export to R2). The relational CMS argument for the Association-future trajectory still holds.
- **Stories split: schema in v1, public render in v1.5.** Editors can begin drafting in the admin from day one; the public Stories section ships when editorial process and employee-consent workflow exist. Avoids shipping a dead public surface or content that hasn't passed consent review.
- **Distribution analytics deferred to v1.5.** Rebrandly + Umami solve a different problem (campaign measurement) from production-readiness (editor brittleness + data resilience). Bundling them into v1 added the riskiest software surface in the bundle (the Rebrandly QR endpoint + custom-extension fallback risk) for a goal v1 does not need to deliver.
- **Cutover style: big-bang with non-rollback acknowledged.** Once the first editor saves to Directus post-cutover, a clean rollback to the Sheet is data-lossy. Mitigation: cutover at a low-traffic time, 24-hour engineer monitoring, forward-fix posture for any cutover-day issues. Documented as accepted risk, not deferred to planning.
- **Real vs test data: fixtures-only for test, Directus is real-only.** The 47-row variety dataset stays in `public/fixtures/`; Directus contains the 3 real businesses at launch. `npm run dev:fast` and `npm run verify` continue using fixtures.
- **v1 schema mirrors today's data shape with explicit status migration.** No `city` field, no Organization/Location split, no Member entity. The four-state status taxonomy from `src/services/sheets.ts:72` (Approved/Soon/Hidden/Pending) is preserved with the visual and re-geocode mapping in R4.
- **Flow-based middleware over custom Directus extensions wherever possible.** Geocoding and deploy-hook firing run as Directus Flows (configured via the admin UI, no custom code surface). The nightly backup is a Fly job, **not** a Flow, because Flows cannot run shell commands like `pg_dump`.
- **Latency budget over always-warm.** R3 names the user-facing constraint (≤ 5-second editor first-request after up to 4 hours idle) rather than a specific Fly config, so ce-plan can pick the cheapest config that meets the budget.
- **Editor auth: Directus default username/password, MFA on the administrator account.** Member-facing authentication is a future, separate decision that ships with the Association v2+ work, not v1.
- **Existing CSS and behaviors are first-class preservation requirements (R24, R25, R26), not nice-to-haves.** v1 ships zero new public CSS; the only new CSS surface (Stories rendering component) is part of the v1.5 milestone.

---

## Dependencies / Assumptions

- MapTiler API key is available; current usage stays within free tier through v1 (verified during pre-launch). License compatibility for storing geocode results under the new architecture (Fly-hosted server-side calls + Postgres storage + public artifact emission) verified before launch.
- A Cloudflare R2 bucket can be provisioned on the existing Cloudflare account; Cloudflare Pages remains free at v1 scale.
- A Directus Cloud account on the General tier (~$30/month for 2 editor seats + 1 admin); a Cloudflare account with Workers Free tier (or Paid at +$5/mo if usage exceeds the free limits — unlikely at v1 scale).
- An `age` public/private keypair is generated (replaces GPG per plan-time pivot); the private key has two named-by-role holders, both stored in a shared credentials manager.
- The current `docs/expectations.md` test suite is enforceable from CI (verify during R25 implementation).

---

## Outstanding Questions

### Resolve before planning

- *(none — both pre-launch gates (R21 restore drill, R22 editor-validation) are scoped as in-v1 work; the Rebrandly QR endpoint spike moves to v1.5 with the rest of the distribution work)*

### Deferred to planning

- ~~[Affects R3][Technical] Specific Fly machine size, Postgres add-on choice...~~ **Resolved by plan-time pivot:** Directus Cloud General tier replaces self-host entirely; no Fly machine sizing or Postgres add-on choice remains.
- [Affects R4, R5, R6][Technical] Specific Directus role and permission structure for the two editor accounts vs the administrator account — which fields are hidden, which are read-only post-publish, which status transitions are role-gated, and the MFA enrollment workflow.
- [Affects R8, R16][Technical] R2 bucket layout and the chosen access policy (signed URLs for upload + signed URLs for delivery, or signed URLs for upload + Cloudflare-Access-gated public-read for delivery).
- [Affects R9, R20][Operational] Specific encryption tooling (GPG vs age vs alternative), the keypair generation procedure, and the named-by-role escrow workflow for the private key.
- [Affects R20][Technical] Specific backup-runner mechanism (sidecar cron in the Directus container, separate Fly scheduled machine, or external scheduler hitting a Fly endpoint).
- [Affects R23][Operational] DNS provider workflow for the cutover swap, including TTL reduction beforehand.
- [Affects R6][Operational] Rate limiting implementation (Fly ingress vs Cloudflare Access in front of admin subdomain).

### Resolve before v1.5

- [Affects v1.5 Stories rendering] Editorial pipeline and employee-consent workflow for the per-location Stories section.
- [Affects v1.5 distribution] Rebrandly's QR endpoint URL shape, image format options, and rate limits — resolve during the spike at the start of the v1.5 distribution work.

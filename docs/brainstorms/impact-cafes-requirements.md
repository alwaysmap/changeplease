# Coffee + Impact Cafes — Requirements

> **⚠️ Superseded (2026-04-30).** This document is the pre-pivot Airtable-era requirements doc. It has been superseded by:
> - [`docs/brainstorms/sib-production-ready-v1-requirements.md`](sib-production-ready-v1-requirements.md) (Directus Cloud + Cloudflare Workers architecture)
> - [`STRATEGY.md`](../../STRATEGY.md) (durable product strategy with v1/v1.5/v2 phasing)
>
> The product was renamed from "Impact Cafes" to "Social Impact Businesses" (broader scope: bookstores, restaurants, etc., not cafes only). The CMS choice was changed from Airtable to Directus Cloud. Read this doc only for historical context; do not action its requirements.

**Status:** Superseded (was: Approved)
**Date:** 2026-04-12
**Author:** brainstorm w/ Andy

## Context

A non-profit (the Change Please / DIRT Coffee Bar / Convict Coffee Company circle in Denver) wants a low-maintenance "app" highlighting cafes and coffee shops with a social-impact mission — shops that train and employ people in recovery or reentering the workforce.

Today they have a Google My Map with branded pins. That's fine for display but doesn't support: structured admin, public submissions with moderation, custom impact metadata, or rich per-location social share cards.

The trigger: a LinkedIn post from Andy Magel asking which Denver coffee shops are "awesome coffee + impact cafes," and David Shapiro (CU Anschutz) wanting to help direct people in recovery toward shops that provide job training. The site needs to be the obvious answer to "what's the list?" — and shareable enough that one cafe page in someone's iMessage actually previews properly.

## Goals

- Public map of impact cafes, branded
- Per-location pages with real OG share previews (LinkedIn, iMessage, Slack, etc.)
- Admin can manage locations
- Public can suggest locations → admin approves
- Impact-specific metadata beyond a Google Business listing (training partner, populations served, hiring model)
- Coffee shop owners can submit edits to their own listing
- **Near-zero maintenance** — no monthly babysitting, no framework-upgrade breakage
- Free or near-free hosting
- Avoid Google geocode-retention ToS issues (store lat/lng from a provider whose ToS allows it)
- **Mobile-first.** The primary use case is someone walking around with a phone trying to find a nearby impact cafe. Layout, tap targets, and map controls must work flawlessly at ~360px wide before any larger-viewport enhancements are considered.
- **Map aesthetic:** warm pastel "Google Maps Lite" backdrop (matching the look of the existing Google My Map), not a stark locator-map style. Site chrome stays neutral so each cafe's brand color is the focal point on the map.

## Non-goals (v1)

- User accounts, favoriting, reviews
- Native mobile app
- Reviews / ratings
- Analytics beyond Cloudflare's built-in cookieless metrics
- A custom CMS UI — Airtable *is* the CMS
- Brand-level pages (multi-location grouping) — `brand` field exists but no dedicated UI yet

## Explicitly rejected approaches

- **WordPress + map plugin** — opposite of low-maintenance (core/plugin/PHP updates monthly; plugin-compat breakage). Killed even though the user mentioned it.
- **React / Next.js / SvelteKit-as-app** — dependency-tree churn risk over a multi-year horizon.
- **Pure runtime SPA reading Airtable in the browser** — can't produce real OG cards for per-location shares (crawlers don't execute JS), and would expose API quota to the public internet.

## Personas and key flows

### Consumer (mostly mobile)
- Land on `/`, optionally allow geolocation, default to Denver.
- See clustered pins + a list panel (below map on mobile, beside it on desktop).
- Filter by `populations_served` (Recovery, Reentry, Disability employment, Youth, Veterans).
- Tap pin → bottom-sheet preview → cafe page.
- Cafe page: photo, mission, training partner, **Directions** (deep-links to Apple/Google Maps), **Call**, **Website**, **Share**.
- Footer CTA on every page: *"Know a cafe we're missing? Suggest one →"*.

### Administrator (the non-profit operator)
- All work happens inside Airtable. No custom admin UI.
- Email digest from Airtable when submissions arrive.
- Open Pending view → review row → set Status to `Approved` → automation geocodes + triggers Cloudflare deploy → live in ~30s.
- Closed cafe → set Status to `Hidden` (not delete) so the URL keeps resolving with a "this cafe has closed" notice instead of 404.
- Optional `featured` checkbox surfaces a "Cafe of the Month" rail on `/`.

### Coffee shop owner (often *not* the admin)
- 3a. Already listed and wants to edit: footer link on `/cafe/[slug]` opens a pre-filled Airtable form. Lands in moderation queue.
- 3b. Wants to add their cafe: same `/suggest` flow as the public, with an "I'm the owner" checkbox.
- No accounts, no logins, no password resets — admin is the trust gate.

## Data model (Airtable, single base)

Locations table:
- `Name` (text)
- `Slug` (formula from Name — used in URLs)
- `Address`, `City`, `State` (text)
- `Lat`, `Lng` (number — auto-filled by automation on approval)
- `Website` (URL)
- `Mission Summary` (long text, ~2 sentences)
- `Training Partner` (text)
- `Populations Served` (multi-select)
- `Hiring Model` (single-select)
- `Photo` (attachment)
- `Pin Color` (text, hex — preserves the branded-pin aesthetic of the current My Map)
- `Brand` (text — for multi-location operators like DIRT, Prodigy)
- `Featured` (checkbox)
- `Status` (single-select: Pending, Approved, Hidden)
- `Submitted By Email` (email)
- `Notes` (long text — admin-only)

Pending Submissions view = Locations filtered to `Status = Pending`.

## Stack decision

| Layer | Choice |
|---|---|
| Admin / CMS | Airtable (free tier) |
| Public submission | Airtable form |
| Site generator | Astro (static, with per-location pages) |
| Map | MapLibre GL JS + MapTiler Cloud |
| Geocoding | MapTiler Geocoding (ToS allows storing lat/lng) |
| Hosting | Cloudflare Pages (free) |
| Rebuild trigger | Airtable automation → Cloudflare deploy hook |

### Why this stack

- Airtable is the least-brittle no-code CMS option once we use field IDs in code (renames stop being breaking changes).
- Astro has a calm dependency tree and famously stable upgrades. Ships static HTML with real `<head>` OG tags — the LinkedIn-share flow that started this project.
- Cloudflare Pages: free, no cold starts, doesn't take the site down when a build fails (last good build keeps serving).
- MapLibre + MapTiler avoids the Google geocode-retention ToS trap that the alwaysmap/mapshop project navigates.

### Maintenance contract

- **Daily/weekly:** nothing.
- **Per submission:** admin clicks Approve in Airtable. Geocode + rebuild are automated.
- **Yearly:** `npm update` in the Astro repo. ~15 min.
- **Worst-case failure:** a build breaks; the site stays live on the last good build until the issue is fixed. **Edits don't appear, but the site does not go down.**

## Open product questions (not blocking v1)

- Should approved submitters get an automated thank-you email? (Probably yes — one Airtable automation.)
- Brand-level pages for DIRT / Prodigy / Convict — defer until there are 3+ multi-location brands.
- Embeddable `/embed` widget for the non-profit to drop into their existing site — cheap to add, defer until requested.

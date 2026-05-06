# Coffee + Impact Cafes — Implementation Plan

> **⚠️ Superseded (2026-04-30).** This is the pre-pivot Airtable-era plan. It has been superseded by [`docs/plans/2026-04-30-001-feat-sib-production-ready-v1-plan.md`](2026-04-30-001-feat-sib-production-ready-v1-plan.md) (Directus Cloud + Cloudflare Workers). The Airtable choice was rejected during the 2026-04-30 ideation pass because Airtable's update-triggered scripting requires a paid tier outside the budget. Read this doc for historical context only; do not action its steps.

**Status:** Superseded (was: Approved)
**Date:** 2026-04-12
**Requirements:** `docs/brainstorms/impact-cafes-requirements.md`

## Context

Build a static Astro site that reads cafe data from Airtable at build time, renders a MapLibre map with branded pins, and generates per-location pages with proper OG share tags. Hosted on Cloudflare Pages. See the requirements doc for the why.

## Architecture at a glance

```
Airtable (admin + CMS + form)
  │
  ├── (on Status → Approved) ─→ MapTiler Geocoding ─→ Lat/Lng written back to row
  │
  └── (on Status → Approved) ─→ Cloudflare Pages deploy hook
                                       │
                                       ↓
                              GitHub repo build
                                       │
                                       ↓
                       Astro fetches Airtable → static HTML in dist/
                                       │
                                       ↓
                           Cloudflare Pages serves dist/
```

## Repo layout

```
.
├── README.md                 # Public-facing intro + goals
├── OPS.md                    # Maintainer setup + backup/restore
├── docs/
│   ├── brainstorms/impact-cafes-requirements.md
│   └── plans/impact-cafes-plan.md
├── astro.config.mjs
├── package.json
├── tsconfig.json
├── .env.example
├── .gitignore
├── public/
│   └── fixtures/cafes.json   # Sample data so the build runs without Airtable creds
└── src/
    ├── services/
    │   ├── airtable.ts       # Fetch Approved/Hidden cafes from Airtable
    │   ├── geocode.ts        # MapTiler geocoding (callable from Airtable automation OR locally)
    │   └── fixtures.ts       # Loader that swaps to fixture data when AIRTABLE_API_KEY is unset
    ├── layouts/
    │   └── Base.astro        # HTML shell with OG tag slots
    ├── components/
    │   └── Map.astro         # MapLibre map, takes cafes prop
    ├── pages/
    │   ├── index.astro       # Map + list view
    │   ├── suggest.astro     # Embeds Airtable submission form
    │   └── cafe/[slug].astro # Per-location page (getStaticPaths)
    └── styles/
        └── global.css
```

## Service layer

### `src/services/airtable.ts`
- One function: `fetchCafes(): Promise<Cafe[]>`.
- Uses `fetch` + Airtable REST API with `returnFieldsByFieldId=true` so admin renames don't break the build.
- Reads `AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID`, `AIRTABLE_TABLE_ID` from env.
- Filters server-side to `Status IN ('Approved', 'Hidden')`.
- Maps Airtable response to a typed `Cafe` shape.

### `src/services/geocode.ts`
- One function: `geocode(address: string): Promise<{lat: number, lng: number}>`.
- Calls MapTiler Geocoding API.
- Used by the Airtable automation (deployed as a Cloudflare Worker — separate from the Pages site) OR runnable locally as a one-off script.

### `src/services/fixtures.ts`
- If `AIRTABLE_API_KEY` is unset (e.g., a contributor cloned the repo), `fetchCafes` returns `public/fixtures/cafes.json`.
- Lets `npm run build` succeed without secrets so newcomers can poke around.

## Pages

### `src/pages/index.astro`
- Server: `const cafes = await fetchCafes()`.
- Filters to `Status === 'Approved'` for the map.
- Renders `<Map cafes={cafes}>` and a sidebar list.
- OG tags: site-level title/desc/image.

### `src/pages/cafe/[slug].astro`
- `getStaticPaths` returns one entry per cafe.
- Renders cafe details + per-page OG tags using the cafe's photo as `og:image`.
- Hidden cafes render with a "this cafe has closed" banner instead of 404, so old shared links keep working.

### `src/pages/suggest.astro`
- Embeds the Airtable share form via `<iframe>`.
- Adds a "I'm the owner" hint pointing to the same form with a query-param prefill.

## Field-ID convention

Airtable fields are referenced by ID in code via a single map at the top of `airtable.ts`:

```ts
const FIELDS = {
  name:       'fldXXXXXXXXXXXXX1',
  slug:       'fldXXXXXXXXXXXXX2',
  // ... etc
} as const;
```

After the base is created, OPS.md walks through pulling field IDs from the Airtable schema API and pasting them in. **This single convention is what makes admin-side schema renames safe.**

## Build + deploy

- Local: `npm install`, `npm run dev`, `npm run build`.
- CI/CD: Cloudflare Pages connects to the GitHub repo. Every push to `main` rebuilds. Deploy hook URL pasted into Airtable triggers a rebuild on cafe approval.

## Verification

- `npm run build` succeeds with no env vars (uses fixtures).
- `npm run build` with real Airtable credentials produces one HTML file per Approved cafe in `dist/cafe/`.
- Each `dist/cafe/*.html` contains `<meta property="og:title">`, `og:description`, `og:image` in `<head>`.
- Paste a deployed `/cafe/[slug]` URL into LinkedIn's Post Inspector — preview renders.
- Submit a test row via `/suggest`, flip to Approved in Airtable, confirm the site rebuilds within ~30s and the new pin appears.
- Run Lighthouse on `/` — target 95+ perf, 100 a11y for v1.
- Confirm geocode lat/lng is stored in Airtable and not re-fetched on every build.

## Out of scope for this scaffold

These are documented in the requirements doc as v1+:
- Edit-this-listing flow (second Airtable form pre-filled by record ID).
- Approved-submitter thank-you email automation.
- Embeddable `/embed` widget.
- Brand-level pages.
- Cloudflare Web Analytics wiring.

Each is a small additive change — none require revisiting the architecture.

## Scale path: Phase A → Phase B (cluster cutover)

Current implementation is **Phase A**: one HTML `Marker` per cafe, beautiful per-cafe pins (logo or initial inside a brand-colored teardrop). Caps out usefully around **30–50 visible cafes** before pins start piling up. Plenty for the Denver pilot.

**Phase A polish (the cheap stuff that extends the runway to ~80 cafes):**
- Sort dropdown on the list (A–Z, by city, recently added, featured first).
- Viewport-filter toggle: "Only show cafes on the map" — `map.on('moveend')` filters the list.
- City grouping in the list when > 20 approved cafes exist.

**Phase B trigger:** when there are 30+ approved cafes *or* the map starts visibly piling pins in any single zoom-level-12 view, switch to MapLibre's native clustering. This requires:
- Replacing the per-cafe `new Marker({element})` with a single GeoJSON source (`cluster: true`).
- Replacing the HTML pins with a symbol layer using `map.addImage` to register a per-brand-color SVG icon.
- Adding cluster-count rendering and click-to-zoom-into-cluster behavior.
- Per-cafe logos *inside* pins become harder (symbol layers can't render arbitrary HTML); we'd fall back to colored teardrops + popup-shows-logo.

Estimated effort: half a day. **No data model changes; no URL changes; no deploy-flow changes.** This note exists so we don't reinvent the assessment when the cliff approaches.

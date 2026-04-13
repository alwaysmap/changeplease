# Impact Cafes

A static site that displays a map of **cafes and coffee shops with a social-impact mission** — places that train and employ people in recovery, reentry, and other under-served communities. Initial pilot covers the Denver area.

## Goals

- Map view of impact cafes with each shop's own brand color/icon as a pin.
- Per-cafe page at a stable URL, with a real social-share preview (OG tags rendered into HTML at build time).
- Cafe metadata beyond what a Google Business listing provides: training partner, populations served, hiring model.
- Public submission form. New cafes enter as `Pending` and require admin approval before appearing.
- Cafe owners can submit edits to their own listing through the same form (no account required).
- Admin manages all data inside Airtable. No custom admin UI.
- Near-zero maintenance: no server to patch, no framework with a churning dependency tree, no monthly upgrade ritual.
- Free or near-free hosting at the project's expected scale.
- Geocoded coordinates stored once and reused (license-clean via MapTiler).

## Non-goals

- User accounts, login, favorites, or reviews.
- Native mobile apps.
- Real-time data (hours, wait times, etc.) — link out to the cafe's own site or Google for that.
- Brand-level pages for multi-location operators. The `Brand` field exists; UI for it is deferred.
- Analytics beyond Cloudflare's built-in cookieless metrics.
- An embeddable map widget. Easy to add later if requested.
- Approval thank-you emails. Easy to add later if requested.

## Stack

| Layer | Choice |
|---|---|
| CMS / admin | Airtable |
| Public submission | Airtable form |
| Site generator | Astro (static) |
| Map tiles | MapLibre GL JS + OpenFreeMap (free, no API key) |
| Geocoding | MapTiler (license permits storing results) |
| Hosting | Cloudflare Pages |
| Rebuild trigger | Airtable webhook → Cloudflare deploy hook |

## Running locally

Two modes. Pick based on whether you want real data or speed.

**Against the live Google Sheet** (needs `.env` with `SHEET_ID`):
```bash
npm install
npm run dev
```

**Against committed JSON fixtures** (fast, offline, no secrets):
```bash
npm run dev:fast
```

Both serve on http://localhost:4321. `build` and `build:fast` follow the same pattern. Production deploys on Cloudflare always use the live sheet; `:fast` is local-only.

For setup of the data backend, see [SETUP.md](./docs/SETUP.md). For ongoing operations, see [MAINTENANCE.md](./docs/MAINTENANCE.md).

## Quality pass before pushing

Single command:
```bash
npm run verify
```
Runs type-check, a fixture-backed build, and WCAG a11y on the built HTML. No network calls, no secrets needed. Takes ~30 seconds.

Also useful:
- `npm run doctor` — infra health check (sheet sharing, MapTiler key, Cloudflare project, deploy hook, PUBLIC_SITE_URL drift). Needs `.env` populated.
- `npm run build` — same as verify's build step but against the live Google Sheet. Catches "renamed a header" type bugs that fixtures miss.

## Repo layout

```
README.md              goals + non-goals (this file)
docs/SETUP.md          one-time stand-up: Sheet, MapTiler, Cloudflare, Apps Script
docs/MAINTENANCE.md    day-to-day: watching the pipeline, failures, admin workflow
docs/brainstorms/      the WHAT and WHY
docs/plans/            the HOW
src/                   the Astro site
scripts/               Apps Script source, setup & doctor CLIs
public/fixtures/       sample data so the site builds without secrets
```

## License

MIT.

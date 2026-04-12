# Impact Cafés

A static site that displays a map of **cafés and coffee shops with a social-impact mission** — places that train and employ people in recovery, reentry, and other under-served communities. Initial pilot covers the Denver area.

## Goals

- Map view of impact cafés with each shop's own brand color/icon as a pin.
- Per-café page at a stable URL, with a real social-share preview (OG tags rendered into HTML at build time).
- Café metadata beyond what a Google Business listing provides: training partner, populations served, hiring model.
- Public submission form. New cafés enter as `Pending` and require admin approval before appearing.
- Café owners can submit edits to their own listing through the same form (no account required).
- Admin manages all data inside Airtable. No custom admin UI.
- Near-zero maintenance: no server to patch, no framework with a churning dependency tree, no monthly upgrade ritual.
- Free or near-free hosting at the project's expected scale.
- Geocoded coordinates stored once and reused (license-clean via MapTiler).

## Non-goals

- User accounts, login, favorites, or reviews.
- Native mobile apps.
- Real-time data (hours, wait times, etc.) — link out to the café's own site or Google for that.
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

```bash
npm install
npm run dev
```

The site runs on http://localhost:4321 using sample data from `public/fixtures/cafes.json`. No environment variables required for development — the Airtable client falls back to fixtures when credentials are missing.

To wire up real data, see [SETUP.md](./SETUP.md). For ongoing operations (geocoding new entries, backups, failure recovery), see [MAINTENANCE.md](./MAINTENANCE.md).

## Repo layout

```
README.md           goals + non-goals (this file)
SETUP.md            one-time stand-up: Airtable, MapTiler, Cloudflare, etc.
MAINTENANCE.md      day-to-day: geocoding, backups, failure recovery
docs/brainstorms/   the WHAT and WHY
docs/plans/         the HOW
src/                the Astro site
scripts/            backup, restore, geocoding CLIs
public/fixtures/    sample data so the site builds without secrets
```

## License

MIT.

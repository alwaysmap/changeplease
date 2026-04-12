# Maintenance Guide

Day-to-day operation of the live site. For one-time setup, see [SETUP.md](./SETUP.md).

1. [Geocoding new cafés](#1-geocoding-new-cafés)
2. [Deploy triggers](#2-deploy-triggers)
3. [Backups & restore](#3-backups--restore)
4. [Failure modes & recovery](#4-failure-modes--recovery)
5. [Admin day-to-day](#5-admin-day-to-day)
6. [Env var reference](#6-env-var-reference)

---

## 1. Geocoding new cafés

When a new café is added or approved in Airtable, the row will have an Address but blank Lat/Lng. Geocoding runs **manually from your laptop** (the in-Airtable "Run script" automation requires a paid Team plan, so we keep it out of Airtable):

```bash
set -a; source .env; set +a
npm run geocode:pending
```

What this does:
- Scans Airtable for any Approved/Hidden rows missing Lat or Lng
- Geocodes each via MapTiler
- Writes Lat, Lng, and `Geocoded Address` back into Airtable
- Prints a per-row diff: "you typed X / MapTiler resolved Y"

It's idempotent — already-geocoded rows are skipped, and any manually-entered lat/lng is **never** overwritten. Safe to re-run.

### Verification

The script labels each row as ✓ (street-level), ⚠️ LOW PRECISION (city/region fallback), or ✗ (failed). For street-level matches you can usually trust the result; coarse matches always need a manual lat/lng fix.

If you see the warning, common causes:
- **Suite/unit/floor numbers in the Address field** — e.g., "2115 N Scranton St. Suite #1080" geocodes to just "Aurora" because the parser chokes on `Suite #1080`. Strip the suite from `Address` (move it to `Notes` if you need to keep it) and re-run.
- **Missing street number** — "Welton Street, Denver" with no number gets a street-centroid match; usually still fine for a café marker, but verify.
- **Address simply not in OpenStreetMap** — newer buildings or rural addresses may not be there. Use Google Maps right-click for the exact coordinates and paste into Lat/Lng manually. The script never overwrites manual values.

### What submitters should put in the form

The Airtable submission form's `Address` field should have help text:

> Street address only. Don't include suite, unit, or floor numbers — those confuse the geocoder. Put any extra detail in Notes.

Set this once in the Airtable form designer (click the field → "Help text"). Prevents most coarse-fallback warnings before they happen.

### Cadence

Run whenever the admin has approved new rows. Takes ~5 seconds per cafe.

---

## 2. Deploy triggers

### Automatic (set up in SETUP.md §5.5)

When the admin sets `Status = Approved` on any row, an Airtable webhook fires the Cloudflare deploy hook. The site rebuilds and updates in ~30 seconds.

This works for **edits to existing cafés** (where Lat/Lng are already populated). For **brand-new cafés**, the rebuild won't show the new pin until you've also run `npm run geocode:pending` to fill in Lat/Lng.

### Manual deploy trigger

If the Airtable webhook automation is unavailable (or you just want to push a deploy without changing Airtable), click **"Trigger build"** in the Cloudflare Pages dashboard for the project. One-click manual rebuild.

---

## 3. Backups & restore

Airtable's own data protection covers most disasters: deleted rows are recoverable from trash for **7 days on free plans, indefinitely on paid plans**. We also keep manual snapshots — peace of mind, and because we don't trust any single vendor with no backup.

### 3.1 Take a backup (manual, ~10 seconds)

```bash
set -a; source .env; set +a
npm run backup
```

Writes a timestamped JSON file to `backups/`:

```
backups/airtable-2026-04-12T15-30-00-000Z.json
```

Contains every record from the Locations table, with all field values returned by **field ID** (so renaming fields after a backup won't make the backup unreadable).

### 3.2 Backup cadence

- **Manual:** before any schema change, before deleting more than one record, or any time you're about to do something that makes you nervous.
- **Quarterly:** as a calendar habit. Three minutes of work.
- **Optional automated:** add a cron job (GitHub Actions, your laptop's launchd, whatever you already use) that runs `npm run backup` weekly and commits the result. The `backups/` directory is gitignored by default — edit `.gitignore` to track them if you want git history of your data.

### 3.3 Restore from a backup

**Test this once when you set up the project, before you actually need it.**

```bash
set -a; source .env; set +a
node scripts/restore-airtable.mjs backups/airtable-2026-04-12T15-30-00-000Z.json
```

Safety behavior:
- Refuses to run if the destination table already has records, unless you set `RESTORE_FORCE=1` (don't do this by accident).
- Records are recreated with new IDs. Original record IDs are not preserved (Airtable doesn't allow setting IDs on create).
- Restored in batches of 10 (Airtable's create-record API limit).
- Photo attachments uploaded *to Airtable* are referenced by URL. **Airtable garbage-collects unreferenced attachment URLs after some time**, so old backups may have broken photo links. If photos are critical, also save them to Cloudflare Images or Drive.

### 3.4 Catastrophic recovery

If the entire base is gone (deleted, account hijacked, vendor outage):

1. Create a new Airtable base with the same schema (SETUP.md §2).
2. Get the new Base ID and Table ID; update `.env`.
3. Get the new field IDs; update `src/services/airtable.ts` AND `scripts/geocode-pending.mjs` and commit.
4. Run `node scripts/restore-airtable.mjs backups/<latest>.json`.
5. Re-create the deploy webhook automation (SETUP.md §5.5) and the public form (SETUP.md §4).
6. Update env vars `AIRTABLE_BASE_ID` / `AIRTABLE_TABLE_ID` in Cloudflare Pages.
7. Trigger a manual rebuild from Cloudflare.

Lat/Lng are preserved in the backup, so no re-geocoding needed.

Realistic time to recovery from total loss with a recent backup: **about an hour**.

---

## 4. Failure modes & recovery

| Symptom | Likely cause | Recovery |
|---|---|---|
| New café doesn't appear after approval | Lat/Lng are still blank — `geocode:pending` hasn't been run | Run `npm run geocode:pending` locally; the next build picks it up. |
| Edits don't propagate after `Status` change | Cloudflare deploy hook not firing, or build is failing | Check Cloudflare Pages → Deployments. Read the latest log if it's red. Most common: a field was deleted from Airtable. Fix and re-trigger. |
| Pin appears in the wrong place | MapTiler resolved an ambiguous address to the wrong location | Compare `Address` vs `Geocoded Address` in Airtable. Paste correct lat/lng manually (Google Maps right-click). The script never overwrites manual values. |
| Build fails with "field not found" | A field was deleted or its ID changed | Run the field-ID query (SETUP.md §6.1) and update `src/services/airtable.ts` AND `scripts/geocode-pending.mjs`. |
| Build fails with `401 Unauthorized` | Airtable PAT was revoked or expired | Generate a new PAT (SETUP.md §2.4), update Cloudflare env vars + local `.env`, re-trigger build. |
| `npm run geocode:pending` fails with `403` | PAT is missing the write scope | Regenerate the PAT with `data.records:read` AND `data.records:write` (SETUP.md §2.4). |
| Map tiles don't load on the live site | OpenFreeMap outage (rare) | The map tile source is OpenFreeMap (free, no key). If they're down, the map appears blank. There's no immediate fix — the site stays usable (cards still render); tiles return when they recover. To migrate: change the `style:` URL in `src/components/Locator.astro` to a MapTiler style and ship. |
| MapTiler quota warning email | Geocoding usage spiked (free tier: 100k/mo) | Way above realistic use. If genuine, bump the plan in MapTiler dashboard. |
| Submissions are getting spam | Airtable form has no captcha | Add a hidden honeypot field; require Submitted By Email; if spam continues, route the form through Tally instead (Tally has a built-in captcha). |
| A café closed | Don't delete — set Status to `Hidden` | The cafe page keeps resolving with a "this café has closed" notice, preserving any old shared links. |

**Key property worth repeating:** a failed build does not take the site down. Cloudflare Pages keeps serving the previous successful build. So the worst common case is "edits aren't propagating" — not "the site is offline."

---

## 5. Admin day-to-day

If you're the non-profit administrator, this is the entire mental model:

**Edits to existing café rows propagate automatically (~30 seconds).**

- **Café closed?** Find the row → change Status to `Hidden`. Don't delete.
- **Café details changed?** Edit the row directly. The site updates on the next save.
- **Want to feature one?** Check the `Featured` box on the row.
- **Want to change a café's icon type?** Edit `Category` (`coffeeshop` / `cafe` / `other`).

**Approving a brand-new café needs one extra step.** Because the geocoding step is manual, ping the developer (or do it yourself if you have repo access) after approving:

1. Review the Pending Submissions view → set Status to `Approved`.
2. Tell the developer: "approved a new one."
3. They run `npm run geocode:pending`, which fills in Lat/Lng and writes back the `Geocoded Address`.
4. Both of you eyeball `Address` vs `Geocoded Address` to make sure MapTiler resolved to the right spot.
5. The next deploy (~30 seconds later) shows the new café on the map.

**Spotting duplicate slugs.** Open the Locations table → click the `Slug` column header → "Sort A → Z". Duplicate slugs sit next to each other. Rename one to disambiguate (e.g. "Joe's Coffee" → "Joe's Coffee Capitol Hill"). Save it as a view called "By Slug" so it's one click next time.

That's it. There is no other admin interface. If something feels missing, message the developer — don't try to fix it inside Airtable.

---

## 6. Env var reference

| Variable | Where it's used | Sensitive? |
|---|---|---|
| `AIRTABLE_API_KEY` | Build (Cloudflare) + `npm run geocode:pending` (local). Needs `data.records:read` AND `data.records:write` scopes. | Yes — never expose. |
| `AIRTABLE_BASE_ID` | Build + all CLI scripts | No (but no need to publish). |
| `AIRTABLE_TABLE_ID` | Build + all CLI scripts | No. |
| `PUBLIC_MAPTILER_API_KEY` | Browser bundle (currently unused but reserved). Restrict by HTTP referrer in MapTiler dashboard. | Public — origin-restricted. |
| `MAPTILER_API_KEY` | Local CLI scripts only (`geocode`, `geocode:pending`). Same key as PUBLIC_, kept separate so it can be rotated independently. | Local-only — never set in Cloudflare. |
| `PUBLIC_AIRTABLE_FORM_URL` | Browser (`/suggest` iframe) | Public. |
| `PUBLIC_SITE_URL` | Build (canonical/OG URLs in `<head>`) | No. |

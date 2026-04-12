# Operations & Maintenance Guide

This document is for whoever is responsible for keeping the site running. It covers:

1. [What you need before you start](#1-prerequisites)
2. [Setting up the Airtable base](#2-airtable-setup)
3. [Wiring the geocoding + rebuild automation](#3-airtable-automation)
4. [Setting up the public submission form](#4-public-submission-form)
5. [Connecting Cloudflare Pages](#5-cloudflare-pages-deployment)
6. [Filling in the field IDs in code](#6-field-ids)
7. [Backups & restore](#7-backups--restore)
8. [Failure modes & recovery](#8-failure-modes--recovery)
9. [Day-to-day admin guide](#9-admin-day-to-day)

If you can do all of section 1–6 without help, you have everything you need to rebuild this stack from scratch on a different account, in a different organization, in about 90 minutes.

---

## 1. Prerequisites

You'll need free accounts on:

| Service | Used for | Free tier ceiling |
|---|---|---|
| [Airtable](https://airtable.com/) | CMS, admin UI, public form | 1,000 records/base, 100 automation runs/month |
| [MapTiler Cloud](https://www.maptiler.com/cloud/) | Map tiles + geocoding | 100k tile loads/month, 100k geocoding requests/month |
| [Cloudflare](https://dash.cloudflare.com/sign-up) | Hosting (Cloudflare Pages) | Unlimited bandwidth, 500 builds/month |
| [GitHub](https://github.com/) | Source control + Pages connector | Free for public repos |

Local dev needs:

- Node.js 20+
- A clone of this repo
- A copy of `.env.example` saved as `.env` and filled in (you'll do this as you go)

---

## 2. Airtable setup

### 2.1 Create a base

1. In Airtable, create a new base called **Impact Cafés**.
2. Rename the default first table to **Locations**.
3. Add the following fields **in this order** (order doesn't matter to the code, but it matters for grids being readable):

| Field name | Type | Notes |
|---|---|---|
| Name | Single line text | Primary field. |
| Slug | Formula | `LOWER(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE({Name}, ' ', '-'), '''', ''), '.', ''))` — auto-derived URL slug. |
| Address | Single line text | |
| City | Single line text | |
| State | Single line text | |
| Lat | Number | Precision: 6 decimal places. Auto-filled by automation. |
| Lng | Number | Precision: 6 decimal places. Auto-filled by automation. |
| Website | URL | |
| Mission Summary | Long text | ~2 sentences. Shows on the cafe page and as the OG description. |
| Training Partner | Single line text | |
| Populations Served | Multiple select | Suggested options: `Recovery`, `Reentry`, `Disability employment`, `Youth`, `Veterans`. |
| Hiring Model | Single select | Suggested: `Direct hire`, `Training program`, `Apprenticeship`. |
| Photo | Attachment | First image becomes the OG share image. |
| Pin Color | Single line text | Hex color, e.g. `#3F7D58`. |
| Brand | Single line text | For multi-location operators (DIRT, Prodigy). Optional. |
| Featured | Checkbox | Surfaces on `/` in the "Featured" rail. |
| Status | Single select | `Pending`, `Approved`, `Hidden`. **Default to `Pending`.** |
| Submitted By Email | Email | |
| Notes | Long text | Admin-only scratch space. |

### 2.2 Create the views

- **Pending Submissions** view: filter `Status = Pending`. This is the moderation queue.
- **Approved (live)** view: filter `Status = Approved`.
- **Hidden** view: filter `Status = Hidden`.

### 2.3 Add a "DON'T BREAK ME" note

Open the Locations table description (the small `i` icon at the top) and paste:

> ⚠️ The site reads this table by **field IDs**, not field names. You can rename any field freely. **Do not delete fields without first updating `src/services/airtable.ts` in the website repo.** Deletion will break the next build (the site stays live on the previous build until fixed).

This is the single biggest brittleness mitigation. Future-you will thank present-you.

### 2.4 Generate a Personal Access Token

1. Go to https://airtable.com/create/tokens
2. Create a token with name `impact-cafes-build`.
3. Scopes: `data.records:read` only.
4. Access: only the **Impact Cafés** base.
5. Copy the token. Paste into `.env` as `AIRTABLE_API_KEY` and into Cloudflare Pages env vars later.

### 2.5 Get the Base ID and Table ID

1. Open https://airtable.com/api → click your base.
2. The URL shows the base ID at the top (`appXXXXXXXXXXXXXX`).
3. The table ID is in the same URL after `/v0/{baseId}/`.
4. Paste both into `.env` as `AIRTABLE_BASE_ID` and `AIRTABLE_TABLE_ID`.

---

## 3. Airtable automation

This is the only "wiring" step. Once it's done you never touch it again.

### 3.1 Create the automation

1. In Airtable, click **Automations** → **Create automation**.
2. Name it: `On Approve — geocode + deploy`.

### 3.2 Add the trigger

- Trigger: **When record matches conditions**.
- Table: **Locations**.
- Conditions: `Status` = `Approved`.

### 3.3 Add the geocode action

- Action: **Run script**.
- Paste the contents of `scripts/airtable-on-approve.js` into the script editor.
- Edit the line `const MAPTILER_API_KEY = 'PASTE_KEY_HERE';` with your real MapTiler key.
- In the script's left-hand input panel, add these input variables:

  | Variable name | Value |
  |---|---|
  | `recordId` | Trigger step → Airtable record ID |
  | `address` | Trigger step → Address |
  | `city` | Trigger step → City |
  | `state` | Trigger step → State |
  | `existingLat` | Trigger step → Lat |

### 3.4 Add the deploy hook action

(You'll come back to this after step 5 — Cloudflare Pages gives you the deploy hook URL.)

- Action: **Send a request** (or "Webhook" depending on Airtable's UI).
- Method: POST.
- URL: paste your Cloudflare Pages deploy hook URL.
- Body: empty.

### 3.5 Test and turn on

- Use the "Test action" button on each step.
- Once both succeed end-to-end on a real test record, **toggle the automation ON** (top-right).

---

## 4. Public submission form

### 4.1 Build the form

1. In the Locations table, click **+** in the views sidebar → **Form**.
2. Name it `Suggest a café`.
3. Drag in fields: Name, Address, City, State, Website, Mission Summary, Populations Served, Submitted By Email.
4. **Hide everything else** (especially Status, Lat, Lng, Notes).
5. Set the form's hidden default for `Status` to `Pending`.
6. Click **Share form** → **Embed this form on your site** → copy the embed URL.

### 4.2 Wire it into the site

In `.env` (and in Cloudflare Pages env vars later), set:

```
PUBLIC_AIRTABLE_FORM_URL=https://airtable.com/embed/...
```

The `/suggest` page will pick it up automatically on the next build.

---

## 5. Cloudflare Pages deployment

### 5.1 Push the repo to GitHub

```bash
git remote add origin git@github.com:YOUR_ORG/impact-cafes.git
git push -u origin main
```

### 5.2 Connect to Cloudflare Pages

1. In Cloudflare dashboard → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
2. Select the GitHub repo.
3. Build settings:
   - **Framework preset:** Astro
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add environment variables (Production AND Preview):
   - `AIRTABLE_API_KEY`
   - `AIRTABLE_BASE_ID`
   - `AIRTABLE_TABLE_ID`
   - `PUBLIC_MAPTILER_API_KEY`
   - `PUBLIC_AIRTABLE_FORM_URL`
   - `PUBLIC_SITE_URL`
5. Hit **Save and Deploy**. First build takes ~1 minute.

### 5.3 Create a deploy hook

1. After the first deploy, go to the Pages project → **Settings** → **Builds & deployments** → **Deploy hooks**.
2. Add hook: name `airtable-on-approve`, branch `main`. Copy the URL.
3. Paste into your Airtable automation step 3.4.

### 5.4 (Optional) Custom domain

Settings → Custom domains → add your domain. Cloudflare handles the certificate.

---

## 6. Field IDs

The site uses Airtable **field IDs** (not names) so an admin can rename a field without breaking the build. After creating the base, you need to populate the IDs once.

### Get them via the metadata API

```bash
curl https://api.airtable.com/v0/meta/bases/$AIRTABLE_BASE_ID/tables \
  -H "Authorization: Bearer $AIRTABLE_API_KEY" \
  | jq '.tables[] | select(.name == "Locations") | .fields[] | {name, id}'
```

You'll get a list like:

```json
{ "name": "Name", "id": "fld8aB2cdef..." }
{ "name": "Slug", "id": "fldX9yZmnop..." }
...
```

### Paste them into the code

Open `src/services/airtable.ts` and replace each `fld_REPLACE_ME_*` placeholder with the matching real ID. Commit the change.

(This is the only code edit you should need to make as part of setup.)

---

## 7. Backups & restore

Airtable's own data protection covers most disasters: deleted rows are recoverable from trash for **7 days on free plans, indefinitely on paid plans**. But for peace of mind — and because we don't trust any single vendor with no backup — we keep manual snapshots.

### 7.1 Take a backup (manual, ~10 seconds)

```bash
# Make sure your .env is sourced
set -a; source .env; set +a

npm run backup
```

This writes a timestamped JSON file to `backups/` like:

```
backups/airtable-2026-04-12T15-30-00-000Z.json
```

It contains every record from the Locations table, with all field values, returned by **field ID** (so renaming fields after a backup won't make the backup unreadable).

### 7.2 Backup cadence

We recommend:

- **Manual:** before any schema change, before deleting more than one record, or any time you're about to do something that makes you nervous.
- **Quarterly:** as a calendar habit. Three minutes of work.
- **Optional automated:** add a cron job (GitHub Actions, your laptop's launchd, whatever you already use) that runs `npm run backup` weekly and commits the result. The backups directory has special handling in `.gitignore` — by default the JSON files are ignored. Edit `.gitignore` to track them if you want git history of your data.

### 7.3 Restore from a backup

**Test this once when you set up the project, before you actually need it.**

```bash
# Set up a fresh empty Airtable table first (same schema)
# Update .env to point at the new table
set -a; source .env; set +a

node scripts/restore-airtable.mjs backups/airtable-2026-04-12T15-30-00-000Z.json
```

Safety behavior:

- The script **refuses to run** if the destination table already has records, unless you set `RESTORE_FORCE=1` (don't do this by accident).
- Records are recreated with new IDs. The `_originalId` is **not** preserved by default (Airtable doesn't allow setting record IDs on create). If you need stable IDs, restore into a clone of the original base instead.
- Restored in batches of 10 (Airtable's create-record API limit).
- Photo attachments uploaded *to Airtable* are referenced by URL. **Airtable garbage-collects unreferenced attachment URLs after some time**, so old backups may have broken photo links. This is a known Airtable behavior, not something the script can fix. If photos are critical, also save them to Cloudflare Images or Drive.

### 7.4 Catastrophic recovery checklist

If the entire base is gone (deleted, account hijacked, vendor outage):

1. Create a new Airtable base with the same schema (section 2.1).
2. Get the new Base ID and Table ID; update `.env`.
3. Get the new field IDs; update `src/services/airtable.ts` and commit.
4. Run `node scripts/restore-airtable.mjs backups/<latest>.json`.
5. Re-create the automation (section 3) and form (section 4).
6. Update the env var `AIRTABLE_BASE_ID` and `AIRTABLE_TABLE_ID` in Cloudflare Pages.
7. Trigger a manual rebuild from Cloudflare.

Realistic time to recovery from a total loss with a recent backup: **about an hour**.

---

## 8. Failure modes & recovery

| Symptom | Likely cause | Recovery |
|---|---|---|
| New cafés don't appear after approval | Cloudflare deploy hook not firing, or build is failing | Check Cloudflare Pages → Deployments tab. If the latest build is red, click into it and read the log. Most common cause: a field was deleted from Airtable. Fix the field, re-trigger build. |
| Build fails with "field not found" | A field was deleted or its ID changed | Run the field-ID query (section 6) and update `src/services/airtable.ts`. |
| Build fails with `401 Unauthorized` | Airtable PAT was revoked or expired | Generate a new PAT (section 2.4), update Cloudflare env vars, re-trigger build. |
| Map tiles don't load on the live site | MapTiler key invalid or quota exceeded | Check MapTiler dashboard → Usage. Either bump the plan or rotate the key. |
| Geocoding fails on approval | MapTiler key in the Airtable script is wrong/revoked | Open the automation in Airtable, paste a new key into the script, save. |
| Submissions are getting spam | Airtable form has no captcha | Add a hidden honeypot field; require Submitted By Email; if spam continues, route the form through Tally instead (Tally has a built-in captcha). |
| A café closed | Don't delete — set Status to `Hidden` | The cafe page keeps resolving with a "this café has closed" notice, preserving any old shared links. |

**A key property worth repeating:** a failed build does not take the site down. Cloudflare Pages keeps serving the previous successful build. So the worst common case is "edits aren't propagating" — not "the site is offline."

---

## 9. Admin day-to-day

If you're the non-profit administrator and you just want to know what to do, this is the entire mental model:

- **New submission came in?** Open Airtable → Pending Submissions view → review the row → if good, change Status to `Approved`. The site updates itself in ~30 seconds.
- **Café closed?** Find the row → change Status to `Hidden`. Don't delete.
- **Café details changed?** Edit the row directly. The site updates on the next save.
- **Want to feature one?** Check the `Featured` box on the row.
- **Want to highlight a brand color on the pin?** Edit `Pin Color` to a hex code (e.g., `#3F7D58`).

That's it. There is no other admin interface. If something feels missing, message the developer — don't try to fix it inside Airtable.

---

## Appendix: full env var reference

| Variable | Where it's used | Sensitive? |
|---|---|---|
| `AIRTABLE_API_KEY` | Build (server) | Yes — never expose. |
| `AIRTABLE_BASE_ID` | Build (server) | No (but no need to publish). |
| `AIRTABLE_TABLE_ID` | Build (server) | No. |
| `PUBLIC_MAPTILER_API_KEY` | Browser (map tiles) | Public — restrict by domain in MapTiler. |
| `PUBLIC_AIRTABLE_FORM_URL` | Browser (`/suggest` iframe) | Public. |
| `PUBLIC_SITE_URL` | Build (canonical/OG URLs) | No. |
| `MAPTILER_API_KEY` | `npm run geocode` script | Same key as PUBLIC_, but kept separate so we can rotate independently. |

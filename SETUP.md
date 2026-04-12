# Setup Guide

One-time setup to stand up the site from scratch on a new account, in a new org. Reproducible in ~90 minutes if you follow this top-to-bottom. Once done, see [MAINTENANCE.md](./MAINTENANCE.md) for ongoing operations.

1. [Prerequisites](#1-prerequisites)
2. [Airtable](#2-airtable)
3. [MapTiler](#3-maptiler)
4. [Public submission form](#4-public-submission-form)
5. [Cloudflare Pages](#5-cloudflare-pages)
6. [Field IDs](#6-field-ids)
7. [Test data vs production data](#7-test-data-vs-production-data)

---

## 1. Prerequisites

You'll need free accounts on:

| Service | Used for | Free tier ceiling |
|---|---|---|
| [Airtable](https://airtable.com/) | CMS, admin UI, public form | 1,000 records/base, 100 automation runs/month |
| [MapTiler Cloud](https://www.maptiler.com/cloud/) | Geocoding (tiles come free from OpenFreeMap) | 100k geocoding requests/month |
| [Cloudflare](https://dash.cloudflare.com/sign-up) | Hosting (Cloudflare Pages) | Unlimited bandwidth, 500 builds/month |
| [GitHub](https://github.com/) | Source control + Pages connector | Free for private repos |

Local dev needs:

- Node.js 20+
- A clone of this repo
- A copy of `.env.example` saved as `.env` and filled in (you'll do this as you go through this guide)

---

## 2. Airtable

### 2.1 Create the base

1. In Airtable, create a new base called **Impact Cafés**.
2. Rename the default first table to **Locations**.
3. Add the following fields:

| Field name | Type | Notes |
|---|---|---|
| Name | Single line text | Primary field. |
| Slug | Formula | `LOWER(REGEX_REPLACE(TRIM(REGEX_REPLACE({Name}, '[^A-Za-z0-9]+', ' ')), ' ', '-'))` — auto-derived URL slug. Admin never types this. |
| Address | Single line text | |
| City | Single line text | |
| State | Single line text | |
| Lat | Number | Precision: 6 decimal places. Filled by `npm run geocode:pending` or by hand. |
| Lng | Number | Precision: 6 decimal places. Same as Lat. |
| Geocoded Address | Single line text | Written by `npm run geocode:pending` — what MapTiler *thinks* the row resolves to. Compare against `Address` to spot wrong-place geocodes. |
| Website | URL | |
| Mission Summary | Long text | ~2 sentences. Shows on the cafe page and as the OG description. |
| Training Partner | Single line text | |
| Populations Served | Multiple select | Suggested: `Recovery`, `Reentry`, `Disability employment`, `Youth`, `Veterans`. |
| Hiring Model | Single select | Suggested: `Direct hire`, `Training program`, `Apprenticeship`. |
| Photo | Attachment | First image becomes the OG share image and the cafe-page hero. Landscape works best. |
| Category | Single select | One of `coffeeshop`, `cafe`, `other`. Drives the map pin's icon and color. |
| Brand | Single line text | For multi-location operators. Optional. |
| Featured | Checkbox | Surfaces on `/` in the "Featured" rail. |
| Status | Single select | `Pending`, `Approved`, `Hidden`. **Default to `Pending`.** |
| Submitted By Email | Email | |
| Notes | Long text | Admin-only scratch space. |

### 2.2 Create views

- **Pending Submissions**: filter `Status = Pending` — the moderation queue.
- **Approved (live)**: filter `Status = Approved`.
- **Hidden**: filter `Status = Hidden`.
- **By Slug** (optional): sort by `Slug` ascending — duplicates sit next to each other.

### 2.3 Add a "DON'T BREAK ME" note

Open the Locations table description (the `i` icon at the top) and paste:

> ⚠️ The site reads this table by **field IDs**, not field names. You can rename any field freely. **Do not delete fields without first updating `src/services/airtable.ts` and `scripts/geocode-pending.mjs` in the website repo.** Deletion will break the next build (the site stays live on the previous build until fixed).

### 2.4 Generate a Personal Access Token

1. Go to https://airtable.com/create/tokens
2. Name: `impact-cafes-build`
3. Scopes (all three):
   - **`data.records:read`** — for the build to fetch cafe data
   - **`data.records:write`** — for `npm run geocode:pending` to PATCH lat/lng back
   - **`schema.bases:read`** — for the field-ID lookup in §6.1 (only used at setup time, but harmless to leave on)
4. Access: only the **Impact Cafés** base.
5. Copy the token. Paste into `.env` as `AIRTABLE_API_KEY` and (later) into Cloudflare Pages env vars.

### 2.5 Get the Base ID and Table ID

1. Open https://airtable.com/api → click your base.
2. Base ID is in the URL (`appXXXXXXXXXXXXXX`).
3. Table ID is in the same URL after `/v0/{baseId}/`.
4. Paste both into `.env` as `AIRTABLE_BASE_ID` and `AIRTABLE_TABLE_ID`.

---

## 3. MapTiler

We use MapTiler for **geocoding only** (turning addresses into lat/lng). Map tiles are served free from OpenFreeMap, no key required.

The same key is used by:
- The browser (for any potential future tile or live-geocoding work — currently unused, but exposed via `PUBLIC_MAPTILER_API_KEY`).
- The local `geocode:pending` and `geocode` CLI scripts (via `MAPTILER_API_KEY`).

### 3.1 Create an account

1. Sign up at https://www.maptiler.com/cloud/
2. Confirm your email.

### 3.2 Generate two API keys

MapTiler enforces origin restrictions on **all** requests, including server-side ones with no Origin header. So we need two keys: one for the browser (origin-restricted) and one for local CLI use (unrestricted). The env var separation (`PUBLIC_MAPTILER_API_KEY` vs `MAPTILER_API_KEY`) is built around this.

**Browser key** (`PUBLIC_MAPTILER_API_KEY`):
1. Dashboard → API Keys → **Create new key** named `impact-cafes-browser`.
2. **Allowed origins:** add the hostnames where the site runs. MapTiler's origin format is hostname-only (no scheme, no port):
   - `localhost`
   - `*.pages.dev` (Cloudflare's preview domains; if wildcards are rejected on your plan, list specific subdomains)
   - `impact-cafes.pages.dev` (production hostname; replace with your custom domain when you set one up)

**Server key** (`MAPTILER_API_KEY`):
1. Create a second key named `impact-cafes-server`.
2. **Leave Allowed Origins blank** — used only by `npm run geocode:pending` running on your laptop. It needs to work without an Origin header.
3. Treat this one as more sensitive (no allowlist = no origin enforcement). Don't paste it into Cloudflare Pages env vars; it lives only in your local `.env`.

### 3.3 Set usage alerts (recommended)

In MapTiler dashboard → **Account** → **Notifications**, set an alert at 80% of free tier (80,000 geocoding requests). At our scale this is unlikely to ever fire, but you want the email if it does.

### 3.4 Paste the keys

In `.env`:

```
PUBLIC_MAPTILER_API_KEY=<browser key — origin-restricted>
MAPTILER_API_KEY=<server key — no origin restriction>
```

In Cloudflare Pages env vars (later, in section 5): set **only `PUBLIC_MAPTILER_API_KEY`**. The server key never leaves your laptop.

### 3.5 Why MapTiler specifically

We chose MapTiler over Google Maps Geocoding because **MapTiler's Terms of Service explicitly permit storing geocoded coordinates indefinitely**. Google's ToS forbids storing geocode results for more than 30 days unless you also display the result on a Google Map. Storing lat/lng in Airtable forever — which is the whole point of geocoding once and never re-geocoding — would put us in violation.

If MapTiler's terms ever change, swapping to OpenCage or LocationIQ (also storage-permissive, both have free tiers) is a one-file change in `src/services/geocode.ts`.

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

In `.env` (and in Cloudflare Pages env vars later):

```
PUBLIC_AIRTABLE_FORM_URL=https://airtable.com/embed/...
```

The `/suggest` page picks it up automatically on the next build.

---

## 5. Cloudflare Pages

### 5.1 Push the repo to GitHub

```bash
gh repo create your-org/impact-cafes --private --source=. --push
```

### 5.2 Connect to Cloudflare Pages (one-time, in the dashboard)

This step has to be done in the UI because the Cloudflare API can't install the Cloudflare GitHub App on your behalf.

1. Sign up at https://dash.cloudflare.com/sign-up if you haven't already.
2. Cloudflare dashboard → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
3. Select the GitHub repo. (You'll be prompted to install the Cloudflare GitHub App on your org if you haven't.)
4. Build settings can be left as defaults — `npm run setup:cloudflare` (next step) will set them.
5. Skip the env-vars dialog (same reason — the script will handle them).
6. Click **Save and Deploy**. The first deploy will FAIL because no env vars are set yet — that's expected; we fix it in 5.3.

### 5.3 Push env vars + create deploy hook (script)

Get a Cloudflare API token and account ID, add them to `.env`:

```
CLOUDFLARE_API_TOKEN=…   # https://dash.cloudflare.com/profile/api-tokens
                          # → Create Token → Custom → Permissions: Account →
                          # Cloudflare Pages: Edit
CLOUDFLARE_ACCOUNT_ID=…  # Right sidebar of any dashboard page
CLOUDFLARE_PAGES_PROJECT=impact-cafes  # Whatever you named the project
```

Then run:

```bash
set -a; source .env; set +a
npm run setup:cloudflare
```

This:
- Pushes every Airtable + MapTiler + form + site-URL env var to BOTH Production and Preview scopes
- Sets `npm run build` + `dist` as build config
- Creates the `airtable-on-approve` deploy hook (idempotent — won't duplicate)
- Prints the deploy hook URL ready to paste into Airtable (next step)

Re-run any time you change a value in `.env`. The script syncs everything; nothing manual.

### 5.4 (Optional) Custom domain

Settings → Custom domains → add your domain. Cloudflare handles the certificate.
Remember to add the new hostname to MapTiler's allowed origins (section 3.2).

### 5.5 Wire Airtable to trigger a deploy on approval

The "Run script" automation action is **Team plan only**. We use the free-tier-compatible "Send a webhook" action instead:

1. Airtable: **Automations** → **Create automation** → name `On Approve — deploy`.
2. Trigger: **When record matches conditions**. Table: Locations. Condition: `Status = Approved`.
3. Action: **Send a request** (or "Webhook" — UI naming varies).
   - Method: POST
   - URL: paste your Cloudflare deploy hook URL (printed by `npm run setup:cloudflare` in section 5.3)
   - Body: empty
4. Test the action; toggle the automation **ON**.

If your Airtable plan doesn't include "Send a webhook" either, skip this — see [MAINTENANCE.md → manual deploy trigger](./MAINTENANCE.md#manual-deploy-trigger).

---

## 6. Field IDs

The site reads Airtable using **field IDs** (not names) so an admin can rename any field without breaking the build. Populate the IDs once after creating the base.

### 6.1 Get the IDs

```bash
set -a; source .env; set +a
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

### 6.2 Paste them into the code

Two files have a `FIELDS` const at the top — replace each `fld_REPLACE_ME_*` with the matching real ID:

- `src/services/airtable.ts`
- `scripts/geocode-pending.mjs`

Commit and push. The next build will succeed.

---

## 7. Test data vs production data

Three tiers, switched purely via env vars — no code changes:

### Tier 1: Fixtures (no Airtable needed)
- File: `public/fixtures/cafes.json`
- Used when `AIRTABLE_API_KEY` is unset.
- Use for: new contributors, CI, offline work, quick UX iteration.

### Tier 2: Sandbox Airtable base (recommended for dev + previews)
- A second Airtable base (or a second table in the same base) with the same schema.
- Set `AIRTABLE_BASE_ID` (and `AIRTABLE_TABLE_ID`) to point at it locally in `.env`.
- In Cloudflare Pages, set the **Preview** env-var scope to point here.

### Tier 3: Production Airtable base
- The live data.
- Set Cloudflare Pages's **Production** env-var scope to point here.

### Cloudflare Pages env-var scopes

Cloudflare Pages supports two env scopes per project: **Production** (for `main`) and **Preview** (for any other branch or PR). Set them to different Airtable destinations and your branch deploys will automatically hit sandbox, not prod.

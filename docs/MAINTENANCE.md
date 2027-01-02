# Maintenance Guide

> **Note:** This guide is retained as historical reference for the retired Google Sheets + Cloudflare Pages architecture. For active Cloud Run / Firestore operations and maintenance, see [`docs/OPERATIONS.md`](./OPERATIONS.md) and [`docs/HANDOFF.md`](./HANDOFF.md).

Day-to-day operation of the live site. For one-time setup, see [SETUP.md](./SETUP.md).

1. [Admin day-to-day](#1-admin-day-to-day)
2. [How changes become live](#2-how-changes-become-live)
3. [Watching the pipeline fire (live)](#3-watching-the-pipeline-fire-live)
4. [Verifying geocoding](#4-verifying-geocoding)
5. [Adding a new location type](#5-adding-a-new-location-type)
6. [Troubleshooting: triage any "my edit didn't show up"](#6-troubleshooting-triage-any-my-edit-didnt-show-up)
7. [Failure modes & recovery](#7-failure-modes--recovery)
8. [Backups](#8-backups)
9. [Env var reference](#9-env-var-reference)

---

## 1. Admin day-to-day

The admin only ever opens the Google Sheet. Everything else — geocoding, deploys, rebuilds — happens automatically.

**Adding a new location manually:**
1. On the **Locations** tab, add a row. Fill Name, Address, City, State, Mission, Type (pick one from the dropdown — the values come from the `Types` tab). Leave Lat/Lng blank.
2. Set Status to `Approved`.
3. Watch: Lat/Lng and Geocoded Address auto-populate within a few seconds. The site rebuilds and is live in ~30 seconds.

**Reviewing a public-form submission:**
1. Form responses land in the sheet as new rows with Status blank.
2. Open the sheet, find the new row, review the contents. If the submitter picked a Type that isn't on the `Types` tab (only possible if the form question is short-answer, or got out of sync), set it to a valid key before approving.
3. Set Status to `Approved` (or `Hidden` to reject while keeping the record).
4. Same automatic flow from here.

**Editing an existing location:** just edit the row. Any change to an Approved row triggers a rebuild.

**Closing a location:** set Status to `Hidden`. Don't delete — Hidden preserves the location's URL (`/location/<slug>`) so older shared links keep resolving with a "this location has closed" banner.

**Featuring a location:** tick the `Featured` checkbox.

**Adding a new location type:** see [section 5](#5-adding-a-new-location-type). Short version: if you can use an icon we already have, it's a pure sheet edit (add a row to the `Types` tab). If you need a new icon, it's a one-line code PR first.

**Spotting duplicate slugs:** sort by `Slug`. Duplicates sit adjacent. Rename one's Name (e.g. "Joe's Coffee" → "Joe's Coffee Capitol Hill"); the slug auto-updates.

That's the entire admin loop.

---

## 2. How changes become live

```
You edit a row in the sheet  (OR a form submission adds a row)
             │
             ▼
Apps Script's handleEdit / handleFormSubmit fires
             │
             ├─ Auto-fills Slug if blank
             ├─ Bumps Last Modified
             ├─ If Status = Approved/Soon:
             │     If Lat/Lng are blank → MapTiler geocode → write them back
             │     (If the result looks like a street-centroid match, prefixes
             │      Geocoded Address with "⚠️ LOW PRECISION" so admin sees it)
             │
             └─ If Status = Approved/Soon AND the edit was a "public" column:
                   POST to Cloudflare deploy hook
                        │
                        ▼
                   Cloudflare clones repo, runs Astro build, fetches sheet CSV,
                   uploads static HTML to the edge
                        │
                        ▼
                   Live in ~30 seconds
```

Edits to **Notes**, **Geocoded Address**, and **Last Modified** **do not trigger builds** — they're admin-only or script-generated. Saves Cloudflare build quota.

**Pending** rows are completely inert. **Hidden** rows trigger deploys (so the hidden-banner takes effect) but don't re-geocode.

---

## 3. Watching the pipeline fire (live)

When you want to see an edit flow end-to-end in real time, open three tabs side by side:

**Tab 1: the sheet**
- Watch Lat, Lng, Geocoded Address, and Last Modified populate/update in the seconds after you change Status.

**Tab 2: Apps Script Executions log**
- In the sheet: **Extensions → Apps Script → ⏱ Executions** (sidebar clock icon).
- Refresh the page to see new runs (it doesn't live-update).
- Click a run to expand the log output. The last two lines of a healthy Approved run:
  ```
  Firing deploy hook with id 8dc92c22-52a9-4851-ac4f-6e373f439f02
  Deploy hook fired successfully.
  ```

**Tab 3: Cloudflare Pages Deployments**
- Cloudflare dashboard → Workers & Pages → `changeplease` → **Deployments** tab.
- New deployment appears within ~5 seconds of the Apps Script firing the hook.
- Status goes: Queued → Building → Success (total ~30–60s).

If all three show activity but the live site still looks stale, the HTML is correct but Cloudflare's edge or your browser cached it briefly. Hard-refresh or try an incognito window.

---

## 4. Verifying geocoding

MapTiler's OpenStreetMap backend has uneven coverage of commercial buildings, especially in smaller towns. It will sometimes return a "street centroid" (no house number) but label it as `place_type: "address"`, misleading the admin.

The Apps Script has a guardrail: if the input started with a street number but the resolved address doesn't, it prefixes the Geocoded Address cell with **⚠️ LOW PRECISION**. Scan that column when you approve a new location.

**If you see a ⚠️ LOW PRECISION row:**
1. Open Google Maps, search for the location
2. Right-click its pin → click the lat/lng at the top of the popup (it copies to clipboard)
3. Paste into the row's Lat and Lng cells manually (overwriting the coarse values)
4. Delete the `⚠️ LOW PRECISION: …` text in Geocoded Address so the row looks clean

The Apps Script **never overwrites non-blank Lat/Lng** — your manual fix sticks.

### Editing an address after the fact

If you edit `Address`, `City`, or `State` on an Approved row, the script auto-detects and re-geocodes:
- **Auto-geocoded rows** (Geocoded Address populated): Lat/Lng cleared and re-geocoded.
- **Manually-pasted rows** (Geocoded Address blank): Lat/Lng left alone. Editing the Address won't touch them. Clear Lat/Lng yourself first if you actually want to re-geocode.

---

## 5. Adding a new location type

Location types are defined on the `Types` tab of the sheet. Each row has `key` (kebab-case), `label` (what users see), `color` (hex), and `icon` (a slug from the repo's icon catalog). There are two ways to add a type, depending on whether the icon you want already exists.

### 5.1 If the type needs an icon we already have — pure sheet edit

The repo ships a curated icon catalog in `src/lib/location-type-icons.ts`. As of this writing, the slugs are:

```
coffee   restaurant   shop   bag   bakery
heart    book         leaf   sparkle   hands
```

If one of those works, no code change is needed:

1. Open the sheet's **`Types`** tab.
2. Add a new row. Example — a thrift shop type:
   - `key`: `thrift-shop` (kebab-case, lowercase letters / digits / hyphens only)
   - `label`: `Thrift shop`
   - `color`: `#7b5e9a` (any 6-digit hex)
   - `icon`: `bag` (must be one of the slugs above)
3. On any Location row, the Type dropdown will now include `thrift-shop` (the dropdown reads from `Types!A2:A`).
4. Save the sheet. Next rebuild (triggered by editing any Location row, or by running the deploy hook manually) picks up the new type — the pin will render in your color with the `bag` icon, and the filter picker will show a new `Thrift shop` row.

> **Apps Script note:** the `onEdit` trigger fires on edits to any tab. Depending on how your trigger is set up, adding a row to the `Types` tab alone may or may not kick off a deploy. If the site doesn't update after a Types-tab edit, either edit any Approved row on the Locations tab (which *definitely* triggers a deploy) or manually POST to the deploy hook (see section 6, "Last-last resort").

### 5.2 If the type needs a new icon — one-line code PR first

The build **fails loudly** on an unknown icon slug, so you can't reference `coffee-roaster` in the sheet before it exists in the catalog. Workflow:

1. Pick a Material Icons glyph (or similar 24×24 filled-white path) for the new slug.
2. Open `src/lib/location-type-icons.ts` and add a new entry to the `LOCATION_TYPE_ICONS` record:
   ```ts
   'coffee-roaster': {
     svgPath: 'M...',  // paste the path-d string from your SVG
   },
   ```
3. PR → merge → Cloudflare rebuilds with the expanded catalog.
4. *Now* do the sheet edit from section 5.1, referencing the new slug.

Order matters: if the sheet references an icon slug that isn't in the catalog, the build fails and the site stays stuck on the previous successful build until you fix one side or the other.

---

## 6. Troubleshooting: triage any "my edit didn't show up"

This is the workflow whenever you edit the sheet and the live site doesn't reflect it within ~90 seconds. Walk through in order; each step eliminates one suspect.

### Step 1 — is the edit in the sheet?
- Open the sheet; confirm the cell value is what you expect, no trailing spaces, correct row.
- If the edit was a form submission, confirm the new row appears in the sheet.

### Step 2 — did Apps Script fire?
- Apps Script editor → ⏱ Executions → look for `handleEdit` / `handleFormSubmit` at the edit's timestamp.
- **No matching execution?** The trigger didn't fire. Likely causes:
  - Tab was renamed away from `Locations` (Apps Script's sheet-name check failed — you'll see a `Sheet tab is named "..."` warning in a recent execution)
  - Trigger got deleted (Apps Script → ⏱ Triggers should show both `handleEdit` and `handleFormSubmit`)
  - Your Google account's Apps Script quotas blown (very unlikely at this scale)

### Step 3 — what did Apps Script DO?
- Click the most recent execution. Scan the log:
  - `Row X geocoded: …` → geocoding succeeded
  - `⚠️ LOW PRECISION` warning → geocoding was coarse; admin fix needed
  - `Firing deploy hook with id …` + `Deploy hook fired successfully.` → hook fired cleanly; go to Step 4
  - `Deploy hook 400: The deploy hook ID you have provided is invalid.` → your Script Property `CLOUDFLARE_DEPLOY_HOOK_URL` has a wrong UUID. See Failure modes below.
  - `Deploy hook 400: invalid git provider` → you pasted the Cloudflare API *project* URL, not the *webhook* URL. The path must be `/pages/webhooks/deploy_hooks/<uuid>`, NOT `/accounts/.../pages/projects/...`.
  - `MapTiler 403: Key usage restricted` → the MapTiler key has HTTP origin allowlist set. Apps Script runs server-side with no Origin header — use an unrestricted key. In MapTiler, open the key Apps Script uses → clear "Allowed HTTP Origins" → Save.
  - `MAPTILER_API_KEY not set in Script Properties.` → add it: Apps Script → Project Settings → Script Properties.
  - `CLOUDFLARE_DEPLOY_HOOK_URL not set in Script Properties.` → same place, add the URL.

### Step 4 — did Cloudflare build?
- Cloudflare dashboard → Workers & Pages → `changeplease` → Deployments.
- Most recent deployment should be within the last minute, with trigger `deploy_hook`, status `success`.
- **Build is red?** Click into it, read the log. Most common: a required column header was renamed or deleted in the sheet. Fix it back and it'll auto-retry.
- **No new deployment at all?** Apps Script's Executions said hook fired, but Cloudflare didn't see it. Very rare — wait 60 seconds, refresh. If still nothing, the hook URL's validity got revoked between runs (unlikely but possible after deleting/recreating).

### Step 5 — do I just need to wait?
- Cloudflare builds typically take 30–60s.
- Edge cache: Cloudflare Pages serves HTML with `cache-control: max-age=0, must-revalidate`, so the browser always revalidates. But CDN edge caching can briefly serve stale for ~30–60s after a deploy while new version propagates. Open an incognito window to bypass browser state; the CDN will catch up shortly.

### Last resort — run the doctor
```bash
set -a; source .env; set +a
npm run doctor
```
Checks env vars, sheet accessibility, MapTiler key, Cloudflare project, deploy hook existence. Prints exactly what's wrong. Does NOT check Apps Script itself (only observable inside Google's UI).

### Last-last resort — manually kick a build
If you're confident the sheet data is correct but the site is out of sync and you just need it to catch up:
- Cloudflare dashboard → Deployments → "Create new deployment" (or POST to the deploy hook URL from the terminal).
- This bypasses Apps Script entirely — useful for verifying the data pipeline works even when Apps Script is misbehaving.

---

## 7. Failure modes & recovery

| Symptom | Likely cause | Recovery |
|---|---|---|
| New location doesn't appear after approval | Apps Script trigger didn't fire, or geocoding failed | Triage via section 6. Most common: `MAPTILER_API_KEY` script property missing or revoked. |
| Edits don't propagate | Deploy hook not firing, or build failing | Triage via section 6. Most common: `CLOUDFLARE_DEPLOY_HOOK_URL` in Script Properties is stale (pointed at a deleted hook). |
| Build fails with `Required column header 'X' not found` | Header renamed or deleted | Rename it back. (Reordering columns is safe; renaming is not.) |
| Pin appears in the wrong place | MapTiler resolved an ambiguous address | Paste correct coords from Google Maps (section 4). |
| Apps Script log: `MapTiler 403: Key usage restricted` | Origin restrictions enabled on the key Apps Script uses | MapTiler dashboard → that key → clear "Allowed HTTP Origins". Apps Script has no Origin header. |
| Apps Script log: `Deploy hook 400: invalid deploy hook ID` | Script property URL has a wrong UUID | Script Properties → delete → re-add with exactly the URL from `npm run setup:cloudflare`. No extra whitespace. |
| Apps Script log: `Deploy hook 400: invalid git provider` | You pasted the Cloudflare API project URL, not the webhook URL | The correct URL's path is `/pages/webhooks/deploy_hooks/<uuid>`. If you see `/accounts/.../pages/projects/...`, that's wrong. Re-paste. |
| Apps Script log: `handleEdit` runs all show "Completed" but no deploys fire | Hook URL wrong, or edit was on a non-public column (Notes, Geocoded Address, Last Modified — deploys are intentionally skipped) | Check the specific log output in Step 3 of section 6. |
| Sheet tab is named `Sheet1` (or anything not `Locations`) | Tab was renamed or never renamed | Apps Script logs a clear warning. Rename the tab back to `Locations`. |
| LinkedIn share of a location page shows generic/blank preview | LinkedIn doesn't render SVG or placehold.co OG images | Commit a real 1200×630 PNG to `public/og-default.png` and update `src/layouts/Base.astro` to reference `${siteUrl}/og-default.png`. |
| `PUBLIC_SITE_URL` mismatches the real hostname | Domain changed (custom domain added, or Cloudflare appended a random suffix) | Update `PUBLIC_SITE_URL` in `.env` AND re-run `npm run setup:cloudflare` to push to Cloudflare. Then trigger a rebuild. |
| Map tiles don't load (gray map) | OpenFreeMap outage (rare) | No immediate fix — tiles return when they recover. The site itself stays usable. Longer-term: swap to a MapTiler tile URL in `src/components/Locator.astro`. |
| Form submissions are spam | Google Forms defaults are minimal | Form settings → enable reCAPTCHA. |
| Doctor: `Sheet CSV fetch returned HTML/login page` | Sheet sharing isn't "Anyone with the link" | File → Share → change to Anyone with the link → Viewer. |
| Latest Apps Script execution took 3+ seconds | Geocoding is slow (~2s) plus deploy-hook roundtrip. Normal. | No action. |

**Key property worth repeating:** a failed build does not take the site down. Cloudflare Pages keeps serving the previous successful build. Worst case is "edits aren't propagating" — never "the site is offline."

---

## 8. Backups

Google takes care of this for you. Sheet version history is **unlimited** on any free Google account: File → Version history → See version history → every change is restorable forever.

Optional hardening:
- **File → Make a copy** before any bulk operation or schema change
- **Periodic CSV download** (File → Download → CSV) committed to a private repo if you want git-tracked snapshots

If the **Apps Script code** itself ever gets corrupted, the source of truth is `scripts/apps-script.gs` in this repo — paste from there.

---

## 9. Env var reference

| Variable | Where it's used | Sensitive? |
|---|---|---|
| `SHEET_ID` | Build (Cloudflare) | Treat as URL-secret. Don't publish. |
| `SHEET_TAB` | Build. Optional; defaults to `Locations`. | No. |
| `PUBLIC_FORM_URL` | Browser (`/suggest` iframe) | Public. |
| `PUBLIC_MAPTILER_API_KEY` | Browser (reserved) | Public — origin-restricted. |
| `PUBLIC_SITE_URL` | Build (canonical + OG URLs). **Must match the real live hostname.** | No. |
| `CLOUDFLARE_API_TOKEN` | Local only | Yes. Pages:Edit permission. |
| `CLOUDFLARE_ACCOUNT_ID` | Local only | No. |
| `CLOUDFLARE_PAGES_PROJECT` | Local only | No. |
| `MAPTILER_API_KEY` | Local only (reserved; Apps Script has its own copy) | Yes. |

The Apps Script has **its own** copies in Project Settings → Script Properties:
- `MAPTILER_API_KEY` — unrestricted server-side key
- `CLOUDFLARE_DEPLOY_HOOK_URL` — full webhook URL. Rotate carefully; see Failure modes.

**These are NOT synced automatically from `.env`.** If you rotate either, update both places.

---

## 10. Pre-push hooks

A pre-push hook at `.githooks/pre-push` gates pushes against `npm run verify` + `npm run test:unit` unconditionally, plus `npm run test:visual` (Playwright) when changed paths touch UI surfaces (`src/components/`, `src/pages/`, `tests/`, `src/styles/`, or any `.css` file).

The hook is wired up by the `prepare` script in `package.json`, which runs `git config core.hooksPath .githooks` automatically on `npm install` / `npm ci`. **No husky or other dependency.**

If a fresh clone misses the wiring (some environments skip lifecycle scripts), run:

```bash
git config core.hooksPath .githooks
```

once, manually. Verify with `git config --get core.hooksPath`.

To bypass the hook in a genuine emergency (CI is wedged, docs-only push needed urgently): `git push --no-verify`. Use sparingly; the hook compensates for branch protection being unavailable on the GitHub Free tier private-repo setup.

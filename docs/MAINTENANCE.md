# Maintenance Guide

Day-to-day operation of the live site. For one-time setup, see [SETUP.md](./SETUP.md).

1. [Admin day-to-day](#1-admin-day-to-day)
2. [How changes become live](#2-how-changes-become-live)
3. [Verifying geocoding](#3-verifying-geocoding)
4. [Failure modes & recovery](#4-failure-modes--recovery)
5. [Backups](#5-backups)
6. [Env var reference](#6-env-var-reference)

---

## 1. Admin day-to-day

The admin only ever opens the Google Sheet. Everything else — geocoding, deploys, rebuilds — happens automatically.

**Adding a new cafe manually (not via the public form):**
1. Add a row. Fill Name, Address, City, State, Mission, Category. Leave Lat/Lng blank.
2. Set Status to `Approved`.
3. Watch: Lat/Lng and Geocoded Address auto-populate within a few seconds. The site rebuilds in the background and is live ~30 seconds later.

**Reviewing a public-form submission:**
1. Form responses land in the sheet as new rows with Status blank.
2. Open the sheet, find the new row, review the contents.
3. Set Status to `Approved` (or `Hidden` if rejecting — keeps the record without publishing).
4. Same automatic flow from here.

**Editing an existing cafe:** just edit the row. Any change to an Approved row triggers a rebuild. Live in ~30 seconds.

**Closing a cafe:** set Status to `Hidden`. Don't delete — the Hidden state preserves the cafe's URL so older shared links keep resolving with a "this cafe has closed" banner.

**Featuring a cafe:** tick the `Featured` checkbox on the row. It'll surface in the Featured section on `/`.

**Changing a cafe's category or icon:** edit the `Category` column (`coffeeshop` / `cafe` / `other`).

**Spotting duplicate slugs:** sort the sheet by the `Slug` column. Duplicates sit adjacent. Rename one's Name (e.g. "Joe's Coffee" → "Joe's Coffee Capitol Hill") — the slug auto-updates from the formula, and the duplicate resolves.

That's the entire admin loop. There is no other interface.

---

## 2. How changes become live

```
You edit a row in the sheet  (OR a form submission adds a row)
             │
             ▼
Apps Script's handleEdit / handleFormSubmit trigger fires
             │
             ├─ If Status = Approved and Lat/Lng blank:
             │    geocode via MapTiler, write Lat/Lng + Geocoded Address
             │
             ├─ Bump Last Modified timestamp (useful for debugging)
             │
             └─ If Status = Approved:
                  POST to Cloudflare deploy hook
                       │
                       ▼
                  Cloudflare clones the repo
                       │
                       ▼
                  Astro build fetches the sheet's CSV export
                       │
                       ▼
                  Static HTML uploaded to the edge
                       │
                       ▼
                  Live in ~30 seconds
```

Pending rows are inert — they don't trigger geocoding or deploys. Hidden rows trigger deploys (so the hidden-banner shows up) but don't geocode again.

---

## 3. Verifying geocoding

MapTiler sometimes resolves ambiguous addresses to the wrong place (e.g. a suite number confuses the parser and you get the city centroid instead of the street). The sheet surfaces this explicitly:

- **`Address`** column: what you typed.
- **`Geocoded Address`** column: what MapTiler thinks it resolved to.

Glance at these whenever a new cafe is approved. If they don't match sensibly:

1. Open Google Maps, right-click the actual cafe location, click the lat/lng at the top of the popup — it's copied to your clipboard.
2. Paste it into the row's `Lat` and `Lng` columns manually (replace the bad values).
3. Apps Script **never overwrites non-blank Lat/Lng** — your manual values persist forever. Safe.

Common causes of coarse geocoding:
- Suite / unit / floor number in Address (move to Notes instead)
- Missing street number
- Address newer than OpenStreetMap's dataset

### Editing an address after the fact

If you edit `Address`, `City`, or `State` on an Approved row, the script auto-detects that and re-geocodes:

- **Auto-geocoded rows** (Geocoded Address column populated): Lat/Lng/Geocoded Address are cleared on the edit, then the geocoder runs fresh against the new address. Pin moves to the new coordinates.
- **Manually-pasted rows** (Geocoded Address blank — you right-clicked in Google Maps and typed the coordinates yourself): Lat/Lng are left alone. Editing the Address won't touch them. If you actually want to re-geocode after manual coords, clear Lat/Lng yourself first.

---

## 4. Failure modes & recovery

| Symptom | Likely cause | Recovery |
|---|---|---|
| New cafe doesn't appear after approval | Apps Script trigger didn't fire, or geocoding failed | Check Apps Script Executions log (Apps Script editor → Executions). Most common: `MAPTILER_API_KEY` script property missing or revoked. |
| Edits don't propagate | Deploy hook not firing, or Cloudflare build failing | Check Cloudflare Pages → Deployments. If red, read the log. Most common: a column header was renamed in the sheet. |
| Build fails with "Required column header 'X' not found" | Column header renamed or deleted | Rename it back in the sheet. (Reordering columns is safe; renaming is not.) |
| Pin appears in the wrong place | MapTiler resolved an ambiguous address | See [section 3](#3-verifying-geocoding). Paste correct coords from Google Maps. |
| Apps Script run fails with `MapTiler 403` | Origin restriction turned on for the MapTiler key | In MapTiler dashboard, clear "Allowed HTTP Origins" on the key Apps Script uses. That key has to work server-to-server. |
| Apps Script run fails with `Deploy hook 401/403/404` | Hook URL in Script Properties points at a deleted/rotated hook | Re-run `npm run setup:cloudflare` locally, copy the freshly-printed hook URL, paste into Apps Script Project Settings → Script Properties → `CLOUDFLARE_DEPLOY_HOOK_URL`. **Script properties do not auto-sync** — you update them by hand every time the hook rotates. |
| Sheet edits succeed, rows geocode, Apps Script Executions all show "Completed" — but no Cloudflare build fires | Same as above: Apps Script silently POSTs to a dead hook; Cloudflare never hears about it | Open the most recent Execution log — you'll see a `Deploy hook <status>` warning. Fix via the row above. |
| Map tiles don't load on the live site | OpenFreeMap outage (rare) | The map appears blank; cards still render. No immediate fix — tiles return when they recover. To migrate away: change `style:` URL in `src/components/Locator.astro` to a MapTiler style. |
| A cafe closed | Don't delete — set Status to `Hidden` | The cafe page keeps resolving with a closed-banner, preserving older shared links. |
| Form submissions are getting spam | Google Forms includes basic protections | Enable reCAPTCHA in form settings if it becomes a problem. |

**Key property worth repeating:** a failed build does not take the site down. Cloudflare Pages keeps serving the previous successful build. Worst case is "edits aren't propagating" — never "the site is offline."

---

## 5. Backups

Google takes care of this for you more than any previous approach. Sheet version history is **unlimited** on any free Google account — File → Version history → See version history → every change is recoverable forever.

Additional optional hardening:
- **File → Make a copy** before any bulk operation (mass delete, schema change) you're nervous about.
- **Periodic CSV download** — File → Download → Comma-separated values — commit to a private repo if you want git-tracked snapshots.

---

## 6. Env var reference

| Variable | Where it's used | Sensitive? |
|---|---|---|
| `SHEET_ID` | Build (Cloudflare) | Not strictly secret, but don't publish — it's the URL-secret for read access. |
| `SHEET_TAB` | Build (Cloudflare). Optional; defaults to `Locations`. | No. |
| `PUBLIC_FORM_URL` | Browser (`/suggest` iframe) | Public. |
| `PUBLIC_MAPTILER_API_KEY` | Browser (reserved; currently unused since OpenFreeMap serves tiles) | Public — origin-restricted. |
| `PUBLIC_SITE_URL` | Build (canonical + OG URLs) | No. |
| `CLOUDFLARE_API_TOKEN` | Local only (`npm run setup:cloudflare`) | Yes. Pages:Edit permission. |
| `CLOUDFLARE_ACCOUNT_ID` | Local only | No. |
| `CLOUDFLARE_PAGES_PROJECT` | Local only | No. |
| `MAPTILER_API_KEY` | Local only (reserved for future CLI tools — Apps Script has its own copy in Script Properties) | Yes. |

The Apps Script additionally stores its own copies of the MapTiler key + Cloudflare deploy hook URL in the Apps Script project's **Script Properties** (Project Settings → Script Properties in the Apps Script editor). Those aren't in any `.env` file.

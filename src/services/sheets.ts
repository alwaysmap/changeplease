import type { Location, LocationType } from './types';
import { loadFixtures, loadTypesFixture } from './fixtures';
import { LocationSchema, LocationTypeSchema } from './schemas';

// Read via Google Sheets' public CSV export. Requires the sheet to be
// "Anyone with the link → Viewer". No API key, no service account — the
// sheet ID itself is the credential. Treat it like one.
//
// We read column by HEADER NAME (never index), so the admin can reorder
// columns freely. Renaming a header will fail the build with a clear error.

const REQUIRED_HEADERS = [
  'Name', 'Slug', 'Address', 'City', 'State', 'Lat', 'Lng',
  'Geocoded Address', 'Website', 'Mission', 'Populations Served',
  'Hiring Model', 'Photo URL', 'Type', 'Featured', 'Status',
  'Notes', 'Last Modified',
] as const;

export async function fetchLocations(): Promise<Location[]> {
  // Explicit opt-in to fixtures regardless of whether SHEET_ID is set. Lets
  // you run `USE_FIXTURES=1 npm run build` (or `npm run dev:fast`) without
  // having to blank out your .env.
  if (process.env.USE_FIXTURES) {
    console.log('[sheets] USE_FIXTURES set; using fixtures from public/fixtures/locations.json');
    return loadFixtures();
  }

  const sheetId = process.env.SHEET_ID;
  const sheetTab = process.env.SHEET_TAB || 'Locations';

  if (!sheetId) {
    console.warn('[sheets] SHEET_ID not set; using fixtures from public/fixtures/locations.json');
    return loadFixtures();
  }

  // Cache-bust the CSV endpoint. Google's gviz endpoint has its own edge
  // cache (~1-5 min) that can serve stale sheet data to a fresh build right
  // after an edit, which makes the build look "broken" until the next rebuild.
  // A timestamp query param forces a fresh fetch every build.
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetTab)}&_t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`[sheets] CSV fetch failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  const csv = await res.text();
  const rows = parseCsv(csv);
  if (rows.length === 0) return [];

  const headers = rows[0].map((h) => h.trim());
  const indexOf = (name: string) => {
    const i = headers.indexOf(name);
    if (i < 0) {
      throw new Error(
        `[sheets] Required column header "${name}" not found in sheet "${sheetTab}". ` +
        `Found headers: ${headers.join(', ')}. ` +
        `If you renamed this column, either rename it back or update src/services/sheets.ts.`
      );
    }
    return i;
  };
  for (const h of REQUIRED_HEADERS) indexOf(h);

  const cols = Object.fromEntries(REQUIRED_HEADERS.map((h) => [h, indexOf(h)])) as Record<string, number>;

  const locations: Location[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;
    const name = (row[cols.Name] ?? '').trim();
    const statusRaw = (row[cols.Status] ?? '').trim();
    if (!name) continue;
    if (statusRaw !== 'Approved' && statusRaw !== 'Hidden' && statusRaw !== 'Soon') continue;

    const lat = Number(row[cols.Lat]);
    const lng = Number(row[cols.Lng]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const slug = (row[cols.Slug] ?? '').trim() || slugify(name);
    const type = (row[cols.Type] ?? '').trim().toLowerCase() || 'other';
    const photoUrl = (row[cols['Photo URL']] ?? '').trim();
    const featuredRaw = (row[cols.Featured] ?? '').trim().toLowerCase();

    const candidate = {
      id: slug,
      name,
      slug,
      address: (row[cols.Address] ?? '').trim(),
      city: (row[cols.City] ?? '').trim(),
      state: (row[cols.State] ?? '').trim(),
      lat,
      lng,
      website: (row[cols.Website] ?? '').trim() || null,
      mission: (row[cols.Mission] ?? '').trim(),
      populationsServed: parseMulti(row[cols['Populations Served']] ?? ''),
      hiringModel: (row[cols['Hiring Model']] ?? '').trim() || null,
      photo: photoUrl ? { url: photoUrl } : null,
      type,
      featured: featuredRaw === 'true' || featuredRaw === 'yes',
      lastModified: (row[cols['Last Modified']] ?? '').trim() || null,
      status: statusRaw,
    };

    // Schema gate: per-row safeParse so a single bad row warns and is skipped,
    // not the whole sheet. Structural shape errors (missing headers) already
    // threw at the REQUIRED_HEADERS check above; this catches per-row
    // semantic issues (bad slug format, unknown status, type mismatches).
    const parsed = LocationSchema.safeParse(candidate);
    if (parsed.success) {
      locations.push(parsed.data);
    } else {
      const fields = parsed.error.issues
        .map((iss) => `${iss.path.join('.')}: ${iss.message}`)
        .join('; ');
      console.warn(`[sheets] row ${r + 1} ("${name}") failed schema validation; skipping. ${fields}`);
    }
  }

  return ensureUniqueSlugs(locations);
}

function parseMulti(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Defensive: if two locations end up with the same slug, suffix the duplicates
// so URLs stay unique and the build doesn't crash on a getStaticPaths collision.
function ensureUniqueSlugs(locations: Location[]): Location[] {
  const seen = new Map<string, number>();
  return locations.map((loc) => {
    const count = (seen.get(loc.slug) ?? 0) + 1;
    seen.set(loc.slug, count);
    if (count === 1) return loc;
    const uniqueSlug = `${loc.slug}-${count}`;
    console.warn(`[sheets] duplicate slug "${loc.slug}" — using "${uniqueSlug}". Fix this in the sheet.`);
    return { ...loc, slug: uniqueSlug, id: uniqueSlug };
  });
}

// Minimal CSV parser: handles quoted values, doubled-quote escapes, and CRLF.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\r') { /* skip */ }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Types tab
// ---------------------------------------------------------------------------

const TYPES_REQUIRED_HEADERS = ['key', 'label', 'color', 'icon'] as const;

export async function fetchTypes(): Promise<LocationType[]> {
  if (process.env.USE_FIXTURES) {
    console.log('[sheets] USE_FIXTURES set; using fixtures from public/fixtures/types.json');
    return loadTypesFixture();
  }

  const sheetId = process.env.SHEET_ID;
  const sheetTab = process.env.SHEET_TAB_TYPES || 'Types';

  if (!sheetId) {
    console.warn('[sheets] SHEET_ID not set; using fixtures from public/fixtures/types.json');
    return loadTypesFixture();
  }

  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetTab)}&_t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`[sheets] CSV fetch failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  const csv = await res.text();
  return parseTypesFromCsv(csv, sheetTab);
}

export function parseTypesFromCsv(csv: string, sheetTab: string = 'Types'): LocationType[] {
  const rows = parseCsv(csv);
  if (rows.length === 0) return [];

  const headers = rows[0].map((h) => h.trim());

  // Google's gviz CSV endpoint silently falls back to the FIRST sheet when
  // the named tab doesn't exist. Without this check we'd then fail with a
  // misleading "Required column header 'key' not found" error against what
  // are actually the Locations tab's headers. If none of the Types-tab
  // headers are present but the Locations signature is, point the user at
  // the real problem: the Types tab doesn't exist yet.
  const foundAnyTypesHeader = TYPES_REQUIRED_HEADERS.some((h) => headers.includes(h));
  const looksLikeLocationsTab = headers.includes('Name') && headers.includes('Address');
  if (!foundAnyTypesHeader && looksLikeLocationsTab) {
    throw new Error(
      `[sheets] No tab named "${sheetTab}" found in the spreadsheet ` +
      `(gviz fell back to the Locations tab). ` +
      `Create a tab named "${sheetTab}" with columns: ${TYPES_REQUIRED_HEADERS.join(', ')}. ` +
      `See docs/SETUP.md § "Create the Types tab" for the seed rows.`
    );
  }

  const indexOf = (name: string) => {
    const i = headers.indexOf(name);
    if (i < 0) {
      throw new Error(
        `[sheets] Required column header "${name}" not found in sheet "${sheetTab}". ` +
        `Found headers: ${headers.join(', ')}. ` +
        `If you renamed this column, either rename it back or update src/services/sheets.ts.`
      );
    }
    return i;
  };
  for (const h of TYPES_REQUIRED_HEADERS) indexOf(h);

  const cols = Object.fromEntries(TYPES_REQUIRED_HEADERS.map((h) => [h, indexOf(h)])) as Record<string, number>;

  const types: LocationType[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const keyRaw = (row[cols.key] ?? '').trim();
    if (!keyRaw) continue; // skip empty rows silently

    const candidate = {
      key: keyRaw.toLowerCase(),
      label: (row[cols.label] ?? '').trim(),
      color: (row[cols.color] ?? '').trim(),
      icon: (row[cols.icon] ?? '').trim(),
    };

    // Schema gate: Types are reference data — a bad row breaks downstream
    // rendering for every Location of that type, so fail loudly rather than
    // skipping. Surface the row index and field details in the message.
    const parsed = LocationTypeSchema.safeParse(candidate);
    if (!parsed.success) {
      const fields = parsed.error.issues
        .map((iss) => `${iss.path.join('.')}: ${iss.message}`)
        .join('; ');
      throw new Error(
        `[sheets] Types row ${r + 1} (key="${candidate.key}") failed schema validation: ${fields}`
      );
    }

    types.push(parsed.data);
  }

  return types;
}

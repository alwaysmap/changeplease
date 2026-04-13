import type { Cafe, CafeCategory, CafeStatus } from './types';
import { loadFixtures } from './fixtures';

// Read via Google Sheets' public CSV export. Requires the sheet to be
// "Anyone with the link → Viewer". No API key, no service account — the
// sheet ID itself is the credential. Treat it like one.
//
// We read column by HEADER NAME (never index), so the admin can reorder
// columns freely. Renaming a header will fail the build with a clear error.

const REQUIRED_HEADERS = [
  'Name', 'Slug', 'Address', 'City', 'State', 'Lat', 'Lng',
  'Geocoded Address', 'Website', 'Mission', 'Populations Served',
  'Hiring Model', 'Photo URL', 'Category', 'Featured', 'Status',
  'Notes', 'Last Modified',
] as const;

export async function fetchCafes(): Promise<Cafe[]> {
  // Explicit opt-in to fixtures regardless of whether SHEET_ID is set. Lets
  // you run `USE_FIXTURES=1 npm run build` (or `npm run dev:fast`) without
  // having to blank out your .env.
  if (process.env.USE_FIXTURES) {
    console.log('[sheets] USE_FIXTURES set; using fixtures from public/fixtures/cafes.json');
    return loadFixtures();
  }

  const sheetId = process.env.SHEET_ID;
  const sheetTab = process.env.SHEET_TAB || 'Locations';

  if (!sheetId) {
    console.warn('[sheets] SHEET_ID not set; using fixtures from public/fixtures/cafes.json');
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

  const cafes: Cafe[] = [];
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
    const categoryRaw = (row[cols.Category] ?? '').trim().toLowerCase();
    const category: CafeCategory =
      categoryRaw === 'coffeeshop' || categoryRaw === 'cafe' ? categoryRaw : 'other';
    const photoUrl = (row[cols['Photo URL']] ?? '').trim();
    const featuredRaw = (row[cols.Featured] ?? '').trim().toLowerCase();

    cafes.push({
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
      category,
      featured: featuredRaw === 'true' || featuredRaw === 'yes',
      lastModified: (row[cols['Last Modified']] ?? '').trim() || null,
      status: statusRaw as CafeStatus,
    });
  }

  return ensureUniqueSlugs(cafes);
}

function parseMulti(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Defensive: if two cafes end up with the same slug, suffix the duplicates
// so URLs stay unique and the build doesn't crash on a getStaticPaths collision.
function ensureUniqueSlugs(cafes: Cafe[]): Cafe[] {
  const seen = new Map<string, number>();
  return cafes.map((cafe) => {
    const count = (seen.get(cafe.slug) ?? 0) + 1;
    seen.set(cafe.slug, count);
    if (count === 1) return cafe;
    const uniqueSlug = `${cafe.slug}-${count}`;
    console.warn(`[sheets] duplicate slug "${cafe.slug}" — using "${uniqueSlug}". Fix this in the sheet.`);
    return { ...cafe, slug: uniqueSlug, id: uniqueSlug };
  });
}

// Minimal CSV parser: handles quoted values, doubled-quote escapes, and CRLF.
function parseCsv(text: string): string[][] {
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

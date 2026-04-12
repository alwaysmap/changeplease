import type { Cafe, CafeStatus } from './types';
import { loadFixtures } from './fixtures';

// Field IDs from the Airtable schema. Using IDs (not names) means an admin
// can rename a field in the UI without breaking the build.
//
// To populate these after creating your base, see OPS.md → "Get field IDs".
const FIELDS = {
  name: 'fldLIbYwt6tp2awo5',
  slug: 'fldOeF7JD3CFdQHYx',
  address: 'fldsdRQPZCbduxdYu',
  city: 'fldb148CM2zBJnUFP',
  state: 'fld2fxnGauvCwJyzj',
  lat: 'fldOOPDxE3caxSkK6',
  lng: 'fldZ2wkrOjc8oDjW9',
  website: 'fld1yc4t7R6SuI6A2',
  missionSummary: 'fldNcyBJXsBvpVjKd',
  trainingPartner: 'fldBL75hNflqAmLWh',
  populationsServed: 'fldQLHoBcFcZzwvrO',
  hiringModel: 'fldJUDg4uoLW2BMZm',
  photo: 'fld6leUa0zDOHy2yj',
  category: 'fld8vTDMxxeWnZbmU',
  brand: 'fld5G1UxERH8lOQ3O',
  featured: 'fldgCqq0Sl3Id3vda',
  status: 'fldPmINSloRMOpdJN',
} as const;

interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
}

interface AirtableResponse {
  records: AirtableRecord[];
  offset?: string;
}

export async function fetchCafes(): Promise<Cafe[]> {
  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;
  const tableId = process.env.AIRTABLE_TABLE_ID;

  if (!apiKey || !baseId || !tableId) {
    console.warn('[airtable] Credentials not set; using fixtures from public/fixtures/cafes.json');
    return loadFixtures();
  }

  const records: AirtableRecord[] = [];
  let offset: string | undefined;

  do {
    const url = new URL(`https://api.airtable.com/v0/${baseId}/${tableId}`);
    url.searchParams.set('returnFieldsByFieldId', 'true');
    url.searchParams.set('pageSize', '100');
    url.searchParams.set('filterByFormula', `OR({${FIELDS.status}}='Approved',{${FIELDS.status}}='Hidden')`);
    if (offset) url.searchParams.set('offset', offset);

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      throw new Error(`Airtable fetch failed: ${res.status} ${await res.text()}`);
    }

    const json = (await res.json()) as AirtableResponse;
    records.push(...json.records);
    offset = json.offset;
  } while (offset);

  const cafes = records.map(toCafe).filter((c): c is Cafe => c !== null);
  return ensureUniqueSlugs(cafes);
}

// Defensive last-line-of-defense: if two cafes ended up with the same slug
// (e.g. admin missed the duplicate-flag warning), suffix the later ones with
// -2, -3 etc. so URLs stay unique and the build doesn't crash.
function ensureUniqueSlugs(cafes: Cafe[]): Cafe[] {
  const seen = new Map<string, number>();
  return cafes.map((cafe) => {
    const count = (seen.get(cafe.slug) ?? 0) + 1;
    seen.set(cafe.slug, count);
    if (count === 1) return cafe;
    const uniqueSlug = `${cafe.slug}-${count}`;
    console.warn(`[airtable] duplicate slug "${cafe.slug}" — using "${uniqueSlug}". Fix this in Airtable.`);
    return { ...cafe, slug: uniqueSlug };
  });
}

function toCafe(record: AirtableRecord): Cafe | null {
  const f = record.fields;
  const name = str(f[FIELDS.name]);
  const slug = str(f[FIELDS.slug]) || slugify(name);
  const lat = num(f[FIELDS.lat]);
  const lng = num(f[FIELDS.lng]);

  if (!name || lat === null || lng === null) {
    console.warn(`[airtable] Skipping record ${record.id}: missing name or coordinates`);
    return null;
  }

  const photoAttachments = f[FIELDS.photo] as Array<{ url: string; width: number; height: number }> | undefined;
  const photo = photoAttachments?.[0] ?? null;
  const rawCategory = str(f[FIELDS.category]).toLowerCase();
  const category: 'coffeeshop' | 'cafe' | 'other' =
    rawCategory === 'coffeeshop' || rawCategory === 'cafe' ? rawCategory : 'other';

  return {
    id: record.id,
    name,
    slug,
    address: str(f[FIELDS.address]),
    city: str(f[FIELDS.city]),
    state: str(f[FIELDS.state]),
    lat,
    lng,
    website: str(f[FIELDS.website]) || null,
    missionSummary: str(f[FIELDS.missionSummary]),
    trainingPartner: str(f[FIELDS.trainingPartner]) || null,
    populationsServed: arr(f[FIELDS.populationsServed]),
    hiringModel: str(f[FIELDS.hiringModel]) || null,
    photo,
    category,
    brand: str(f[FIELDS.brand]) || null,
    featured: Boolean(f[FIELDS.featured]),
    status: (str(f[FIELDS.status]) as CafeStatus) || 'Pending',
  };
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function arr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

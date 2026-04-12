import type { Cafe, CafeStatus } from './types';
import { loadFixtures } from './fixtures';

// Field IDs from the Airtable schema. Using IDs (not names) means an admin
// can rename a field in the UI without breaking the build.
//
// To populate these after creating your base, see OPS.md → "Get field IDs".
const FIELDS = {
  name: 'fld_REPLACE_ME_name',
  slug: 'fld_REPLACE_ME_slug',
  address: 'fld_REPLACE_ME_address',
  city: 'fld_REPLACE_ME_city',
  state: 'fld_REPLACE_ME_state',
  lat: 'fld_REPLACE_ME_lat',
  lng: 'fld_REPLACE_ME_lng',
  website: 'fld_REPLACE_ME_website',
  missionSummary: 'fld_REPLACE_ME_mission',
  trainingPartner: 'fld_REPLACE_ME_partner',
  populationsServed: 'fld_REPLACE_ME_populations',
  hiringModel: 'fld_REPLACE_ME_hiring',
  photo: 'fld_REPLACE_ME_photo',
  pinColor: 'fld_REPLACE_ME_pin_color',
  brand: 'fld_REPLACE_ME_brand',
  featured: 'fld_REPLACE_ME_featured',
  status: 'fld_REPLACE_ME_status',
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

  return records.map(toCafe).filter((c): c is Cafe => c !== null);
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
    pinColor: str(f[FIELDS.pinColor]) || '#1F2937',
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

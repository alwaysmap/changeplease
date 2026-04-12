#!/usr/bin/env node
// Manual local geocoder. Runs against Airtable, finds any Approved/Hidden rows
// with a blank Lat or Lng, geocodes them via MapTiler, and PATCHes back:
//   - Lat
//   - Lng
//   - Geocoded Address  (so the admin can spot when MapTiler resolved to the
//                        wrong place — if it doesn't match the address they
//                        typed, the row is suspicious)
//
// Idempotent: rows that already have lat/lng are skipped. A manually-corrected
// row will never be overwritten.
//
// Run with:
//   set -a; source .env; set +a
//   npm run geocode:pending
//
// Vanilla Node only — no npm deps, just built-in fetch + node:built-ins.
// Requires Node 20+ for top-level await + global fetch.
//
// Env vars:
//   AIRTABLE_API_KEY    (write scope: data.records:write)
//   AIRTABLE_BASE_ID
//   AIRTABLE_TABLE_ID
//   MAPTILER_API_KEY

const apiKey = process.env.AIRTABLE_API_KEY;
const baseId = process.env.AIRTABLE_BASE_ID;
const tableId = process.env.AIRTABLE_TABLE_ID;
const maptilerKey = process.env.MAPTILER_API_KEY;

if (!apiKey || !baseId || !tableId || !maptilerKey) {
  console.error('[geocode-pending] Missing env. Run:  set -a; source .env; set +a');
  console.error('  Required: AIRTABLE_API_KEY, AIRTABLE_BASE_ID, AIRTABLE_TABLE_ID, MAPTILER_API_KEY');
  process.exit(1);
}

// Field IDs — keep in sync with src/services/airtable.ts.
const FIELDS = {
  address: 'fldsdRQPZCbduxdYu',
  city: 'fldb148CM2zBJnUFP',
  state: 'fld2fxnGauvCwJyzj',
  lat: 'fldOOPDxE3caxSkK6',
  lng: 'fldZ2wkrOjc8oDjW9',
  geocodedAddress: 'fldZN9bDJnpdhMX9x',
  status: 'fldPmINSloRMOpdJN',
};

async function fetchRows() {
  const records = [];
  let offset;
  do {
    const url = new URL(`https://api.airtable.com/v0/${baseId}/${tableId}`);
    url.searchParams.set('returnFieldsByFieldId', 'true');
    url.searchParams.set('pageSize', '100');
    url.searchParams.set(
      'filterByFormula',
      `OR({${FIELDS.status}}='Approved',{${FIELDS.status}}='Hidden')`
    );
    if (offset) url.searchParams.set('offset', offset);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) {
      console.error(`[geocode-pending] Airtable fetch ${res.status}: ${await res.text()}`);
      process.exit(1);
    }
    const json = await res.json();
    records.push(...json.records);
    offset = json.offset;
  } while (offset);
  return records;
}

async function geocode(address) {
  const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(address)}.json`);
  url.searchParams.set('key', maptilerKey);
  url.searchParams.set('limit', '1');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`MapTiler ${res.status}: ${await res.text()}`);
  const json = await res.json();
  const f = json.features?.[0];
  if (!f) throw new Error(`No geocode result for: ${address}`);
  const [lng, lat] = f.center;
  // place_type tells us how precise the match was. "address", "street", and
  // "poi" are street-level matches we trust; "place", "neighbourhood",
  // "region", "country" are coarse fallbacks we want to flag for the operator.
  const STREET_LEVEL = new Set(['address', 'street', 'poi']);
  const placeType = (f.place_type ?? [])[0] ?? 'unknown';
  const isCoarse = !STREET_LEVEL.has(placeType);
  return {
    lat, lng,
    formatted: f.place_name ?? '',
    placeType,
    isCoarse,
  };
}

async function patchRow(recordId, lat, lng, formatted) {
  const fields = { [FIELDS.lat]: lat, [FIELDS.lng]: lng };
  // Only include geocoded address if the field has been added to the base.
  if (!FIELDS.geocodedAddress.startsWith('fld_REPLACE_ME')) {
    fields[FIELDS.geocodedAddress] = formatted;
  }
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${tableId}/${recordId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields, typecast: true }),
  });
  if (!res.ok) throw new Error(`Airtable PATCH ${res.status}: ${await res.text()}`);
}

const records = await fetchRows();
const pending = records.filter((r) => {
  const f = r.fields;
  const hasLat = typeof f[FIELDS.lat] === 'number';
  const hasLng = typeof f[FIELDS.lng] === 'number';
  return !hasLat || !hasLng;
});

if (pending.length === 0) {
  console.log(`[geocode-pending] All ${records.length} rows already geocoded.`);
  process.exit(0);
}

console.log(`[geocode-pending] Geocoding ${pending.length} of ${records.length} rows...`);

let succeeded = 0;
let coarse = 0;
let failed = 0;
for (const r of pending) {
  const f = r.fields;
  const parts = [f[FIELDS.address], f[FIELDS.city], f[FIELDS.state]].filter(Boolean);
  const query = parts.join(', ');
  if (!query) {
    console.warn(`[geocode-pending] Skipping ${r.id}: no address fields.`);
    failed++;
    continue;
  }
  try {
    const { lat, lng, formatted, placeType, isCoarse } = await geocode(query);
    await patchRow(r.id, lat, lng, formatted);
    const marker = isCoarse ? '⚠️' : '✓';
    console.log(`  ${marker} ${r.id}`);
    console.log(`    you typed:  ${query}`);
    console.log(`    geocoded:   ${formatted}    (${placeType})`);
    console.log(`    coords:     ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    if (isCoarse) {
      console.log(`    LOW PRECISION — only resolved to ${placeType}-level, not street-level.`);
      console.log(`    Likely cause: suite/unit number, missing street number, or address not in OSM.`);
      console.log(`    Fix: open the row in Airtable, paste correct lat/lng (Google Maps right-click).`);
      coarse++;
    } else {
      succeeded++;
    }
  } catch (err) {
    console.warn(`  ✗ ${r.id}: ${err.message}`);
    failed++;
  }
}

console.log(`\n[geocode-pending] Done. ${succeeded} street-level, ${coarse} coarse (need manual fix), ${failed} failed.`);
if (coarse > 0) {
  console.log(`⚠️  Rows marked LOW PRECISION above need a manual lat/lng fix in Airtable.`);
}
process.exit(0);

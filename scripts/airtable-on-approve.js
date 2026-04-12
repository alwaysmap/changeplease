// PASTE THIS INTO AIRTABLE → Automations → Run script action.
//
// Trigger: "When record matches conditions" — Status is Approved.
// Input variables (configure in the script's left-hand panel):
//   - recordId    → Record ID from the trigger
//   - address     → Address from the trigger
//   - city        → City from the trigger
//   - state       → State from the trigger
//   - existingLat → Lat from the trigger (so we skip if already geocoded)
//
// Required secret: a MapTiler API key, set in Airtable Automations → Settings.
// We read it via fetch and a hardcoded key here because Airtable scripting
// doesn't expose env vars cleanly. Treat this script like a deployable artifact
// and rotate the key in Airtable when needed.

const TABLE_NAME = 'Locations'; // change if you renamed the table
const MAPTILER_API_KEY = 'PASTE_KEY_HERE';

const config = input.config();
const recordId = config.recordId;

if (config.existingLat) {
    console.log(`Record ${recordId} already has lat/lng — skipping geocode.`);
    return;
}

const query = [config.address, config.city, config.state].filter(Boolean).join(', ');
if (!query) {
    throw new Error(`Record ${recordId} has no address fields to geocode.`);
}

const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json?key=${MAPTILER_API_KEY}&limit=1`;
const res = await fetch(url);
if (!res.ok) {
    throw new Error(`MapTiler ${res.status}: ${await res.text()}`);
}
const json = await res.json();
const feature = json.features && json.features[0];
if (!feature) {
    throw new Error(`No geocode result for: ${query}`);
}
const [lng, lat] = feature.center;

const table = base.getTable(TABLE_NAME);
await table.updateRecordAsync(recordId, {
    'Lat': lat,
    'Lng': lng,
});

console.log(`Geocoded ${recordId} → ${lat}, ${lng}`);

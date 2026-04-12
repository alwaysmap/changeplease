#!/usr/bin/env node
// One-off geocoder for backfilling rows or testing the MapTiler key.
// Usage: npm run geocode -- "1601 Wewatta St, Denver, CO"

const address = process.argv.slice(2).join(' ').trim();
if (!address) {
  console.error('Usage: npm run geocode -- "<address>"');
  process.exit(1);
}

const apiKey = process.env.MAPTILER_API_KEY;
if (!apiKey) {
  console.error('MAPTILER_API_KEY is not set. Source your .env first:');
  console.error('  set -a; source .env; set +a');
  process.exit(1);
}

const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(address)}.json`);
url.searchParams.set('key', apiKey);
url.searchParams.set('limit', '1');

const res = await fetch(url);
if (!res.ok) {
  console.error(`MapTiler ${res.status}: ${await res.text()}`);
  process.exit(1);
}
const json = await res.json();
const f = json.features?.[0];
if (!f) {
  console.error(`No result for: ${address}`);
  process.exit(1);
}
const [lng, lat] = f.center;
console.log(JSON.stringify({ lat, lng, formatted: f.place_name }, null, 2));

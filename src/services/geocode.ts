// One-shot geocoder using MapTiler. ToS allows storing the returned lat/lng
// — that's why we don't use the Google Maps Geocoding API here.
//
// Called from the Airtable automation when a cafe's Status flips to Approved,
// or runnable locally via `npm run geocode -- "<address>"`.

export interface GeocodeResult {
  lat: number;
  lng: number;
  formatted: string;
}

export async function geocode(address: string): Promise<GeocodeResult> {
  const apiKey = process.env.MAPTILER_API_KEY;
  if (!apiKey) throw new Error('MAPTILER_API_KEY is not set');

  const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(address)}.json`);
  url.searchParams.set('key', apiKey);
  url.searchParams.set('limit', '1');

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`MapTiler geocode failed: ${res.status} ${await res.text()}`);
  }

  const json = (await res.json()) as {
    features?: Array<{ center: [number, number]; place_name: string }>;
  };

  const feature = json.features?.[0];
  if (!feature) throw new Error(`No geocode result for: ${address}`);

  const [lng, lat] = feature.center;
  return { lat, lng, formatted: feature.place_name };
}

// Lightweight address geocoding via OpenStreetMap Nominatim with deterministic
// offline fixture fallback when USE_FIXTURES=1 (zero external network in tests).

export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
  address: string;
  city: string;
  state: string;
}

export function normalizeGeocodeQuery(raw: string): string {
  return raw
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^,+|,+$/g, '')
    .trim();
}

export function parseNominatimResults(raw: unknown): GeocodeResult[] {
  if (!Array.isArray(raw)) return [];
  const results: GeocodeResult[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const lat = Number(rec.lat);
    const lng = Number(rec.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;

    const addrObj =
      rec.address && typeof rec.address === 'object'
        ? (rec.address as Record<string, unknown>)
        : {};
    const streetParts = [addrObj.house_number, addrObj.road].filter(
      (p): p is string => typeof p === 'string' && p.trim().length > 0,
    );
    const city =
      (typeof addrObj.city === 'string' && addrObj.city) ||
      (typeof addrObj.town === 'string' && addrObj.town) ||
      (typeof addrObj.village === 'string' && addrObj.village) ||
      '';
    const state = typeof addrObj.state === 'string' ? addrObj.state : '';
    const label =
      typeof rec.display_name === 'string' && rec.display_name.trim()
        ? rec.display_name.trim()
        : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

    results.push({
      label,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      address: streetParts.join(' '),
      city,
      state,
    });
  }
  return results;
}

function deterministicFixtureGeocode(query: string): GeocodeResult[] {
  // Deterministic hash anchored near Denver/Madison so offline tests always
  // produce valid, repeatable coordinates without external HTTP requests.
  let hash = 0;
  for (let i = 0; i < query.length; i += 1) {
    hash = (hash * 31 + query.charCodeAt(i)) % 10000;
  }
  const latOffset = ((hash % 100) - 50) * 0.001;
  const lngOffset = (Math.floor(hash / 100) - 50) * 0.001;
  const parts = query.split(',').map((s) => s.trim()).filter(Boolean);
  return [
    {
      label: `${query} (Geocoded)`,
      lat: Math.round((39.7392 + latOffset) * 1e6) / 1e6,
      lng: Math.round((-104.9903 + lngOffset) * 1e6) / 1e6,
      address: parts[0] ?? '',
      city: parts[1] ?? '',
      state: parts[2] ?? '',
    },
  ];
}

export interface GeocodeOptions {
  fixtureMode?: boolean;
  fetchImpl?: typeof fetch;
}

export async function geocodeAddress(
  rawQuery: string,
  options: GeocodeOptions = {},
): Promise<GeocodeResult[]> {
  const query = normalizeGeocodeQuery(rawQuery);
  if (query.length < 3) return [];

  if (options.fixtureMode) {
    return deterministicFixtureGeocode(query);
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=3&q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetchFn(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SocialImpactDirectories/1.0 (https://github.com/alwaysmap/ese-web)',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    return parseNominatimResults(data);
  } finally {
    clearTimeout(timer);
  }
}

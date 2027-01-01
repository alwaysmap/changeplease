import type { APIRoute } from 'astro';
import { jsonResponse } from '../../lib/api-helpers';
import { geocodeAddress, normalizeGeocodeQuery } from '../../lib/geocode';
import { getSessionFromRequest, isFixtureAuthMode } from '../../services/auth/session';

export const GET: APIRoute = async ({ request, url }) => {
  const user = await getSessionFromRequest(request);
  if (!user) {
    return jsonResponse({ error: 'Authentication required to geocode addresses.' }, 401);
  }

  const query = normalizeGeocodeQuery(url.searchParams.get('q') ?? '');
  if (query.length < 3 || query.length > 240) {
    return jsonResponse({ error: 'Please enter a street address, city, or ZIP code.' }, 400);
  }

  try {
    const results = await geocodeAddress(query, { fixtureMode: isFixtureAuthMode() });
    return jsonResponse({ query, results });
  } catch {
    return jsonResponse({ error: 'Address lookup timed out. Please try again or enter coordinates manually.' }, 502);
  }
};

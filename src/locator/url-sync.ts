/** Keep URL params in sync with state that's shareable:
 *  - ?focus=<slug>       — currently-focused location card
 *  - ?types=a,b,c        — active type filter pills
 *  Uses history.replaceState so changes don't pollute browser back-history
 *  — these are state, not navigation events. */

/** Pure: extract ?focus= from a query string. */
export function parseFocus(search: string): string | null {
  return new URLSearchParams(search).get('focus');
}

/** Pure: return an href with ?focus= set/removed. */
export function withFocus(href: string, slug: string | null): string {
  const url = new URL(href);
  if (slug) url.searchParams.set('focus', slug);
  else url.searchParams.delete('focus');
  return url.toString();
}

export function readFocusFromUrl(): string | null {
  return parseFocus(window.location.search);
}

export function writeFocusToUrl(slug: string | null): void {
  window.history.replaceState(null, '', withFocus(window.location.href, slug));
}

/** Pure: parse ?types=a,b,c into a normalized key list.
 *  Trims whitespace, lowercases, drops empties, dedupes. Returns [] when
 *  the param is missing or empty. */
export function parseTypes(search: string): string[] {
  const raw = new URLSearchParams(search).get('types');
  if (raw === null) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const key = part.trim().toLowerCase();
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/** Pure: return an href with ?types= set/removed. Empty keys = no param. */
export function withTypes(href: string, keys: string[]): string {
  const url = new URL(href);
  if (keys.length === 0) {
    url.searchParams.delete('types');
  } else {
    url.searchParams.set('types', keys.join(','));
  }
  return url.toString();
}

export function readTypesFromUrl(): string[] {
  return parseTypes(window.location.search);
}

export function writeTypesToUrl(keys: string[]): void {
  window.history.replaceState(null, '', withTypes(window.location.href, keys));
}

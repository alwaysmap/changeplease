/** Keep the URL's ?focus= param in sync with the selected location slug.
 *  Uses history.replaceState so clicks don't pollute browser back-history
 *  — the cafe selection is state, not a navigation event. */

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

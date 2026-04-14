/** Keep the URL's ?focus= param in sync with the selected cafe slug.
 *  Uses history.replaceState so clicks don't pollute browser back-history
 *  — the cafe selection is state, not a navigation event. */
export function readFocusFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('focus');
}

export function writeFocusToUrl(slug: string | null): void {
  const url = new URL(window.location.href);
  if (slug) url.searchParams.set('focus', slug);
  else url.searchParams.delete('focus');
  window.history.replaceState(null, '', url.toString());
}

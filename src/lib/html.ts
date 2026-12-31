const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const SCRIPT_JSON_ESC: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/** Escape HTML special characters for safe interpolation into markup. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]!);
}

/**
 * Serialize a value as JSON safe for embedding inside a `<script type="application/json">`
 * tag via `set:html`, preventing `</script>` breakout and JS line-separator issues.
 */
export function serializeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => SCRIPT_JSON_ESC[c]!);
}

/** Build a location detail URL, scoped to `/<tenant>/location/<slug>` when `tenantId` is set. */
export function buildLocationPath(slug: string, tenantId?: string | null): string {
  const encodedSlug = encodeURIComponent(slug);
  if (tenantId && tenantId.trim()) {
    return `/${encodeURIComponent(tenantId.trim())}/location/${encodedSlug}`;
  }
  return `/location/${encodedSlug}`;
}

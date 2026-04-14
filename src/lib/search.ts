/** Minimal Levenshtein distance — O(n*m) with a single-row rolling buffer.
 *  Used to rank typo-tolerant matches; case-insensitive via lowercasing both
 *  strings before comparison. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const curr = new Array(b.length + 1);
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

export interface SearchableCafe {
  slug: string;
  name: string;
}

export interface SearchHit<C extends SearchableCafe> {
  cafe: C;
  score: number;
}

/** Search cafes by name. Ranking (lower = better):
 *   - exact match (lowercased) → 0
 *   - prefix match → 1 + position-bonus
 *   - substring match → 2 + position-bonus
 *   - Levenshtein distance → 10 + distance
 *  Returns up to `limit` hits, filtered to "reasonable" matches only. */
export function searchCafes<C extends SearchableCafe>(
  cafes: C[],
  query: string,
  limit = 8,
): SearchHit<C>[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit<C>[] = [];
  for (const cafe of cafes) {
    const name = cafe.name.toLowerCase();
    let score: number;
    if (name === q) {
      score = 0;
    } else if (name.startsWith(q)) {
      score = 1;
    } else if (name.includes(q)) {
      score = 2 + name.indexOf(q) / 100; // earlier substring wins
    } else {
      // Fall back to Levenshtein against each word in the name — comparing
      // against the full multi-word name blows past any reasonable typo
      // threshold. Take the minimum across all words.
      const words = name.split(/\s+/);
      let dist = Infinity;
      for (const w of words) dist = Math.min(dist, levenshtein(q, w));
      // Threshold scales with query length; single letter off wins easily,
      // longer queries allow proportionally more edits.
      const threshold = Math.max(1, Math.floor(q.length / 3) + 1);
      if (dist > threshold) continue;
      score = 10 + dist;
    }
    hits.push({ cafe, score });
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit);
}

export type CafeStatus = 'Pending' | 'Approved' | 'Soon' | 'Hidden';
export type CafeCategory = 'coffeeshop' | 'cafe' | 'other';

export interface LocationType {
  key: string;
  label: string;
  color: string;
  icon: string;
}

export interface Cafe {
  /** Stable identifier. Currently the slug (derived from Name by sheet formula). */
  id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  website: string | null;
  mission: string;
  populationsServed: string[];
  hiringModel: string | null;
  photo: { url: string } | null;
  category: CafeCategory;
  featured: boolean;
  /** ISO-8601 date string (or null). Source of truth for which "Featured"
      cafes float to the top — only the 3 most recently-updated featured
      cafes are treated as featured in the list, the rest fall through to
      normal distance sort. */
  lastModified: string | null;
  status: CafeStatus;
}

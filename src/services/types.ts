export type LocationStatus = 'Pending' | 'Approved' | 'Soon' | 'Hidden';

export interface LocationType {
  key: string;
  label: string;
  color: string;
  icon: string;
}

export interface Location {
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
  type: string;
  featured: boolean;
  /** ISO-8601 date string (or null). Source of truth for which "Featured"
      locations float to the top — only the 3 most recently-updated featured
      locations are treated as featured in the list, the rest fall through to
      normal distance sort. */
  lastModified: string | null;
  status: LocationStatus;
}

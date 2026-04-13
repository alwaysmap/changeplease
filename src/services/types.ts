export type CafeStatus = 'Pending' | 'Approved' | 'Soon' | 'Hidden';
export type CafeCategory = 'coffeeshop' | 'cafe' | 'other';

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
  status: CafeStatus;
}

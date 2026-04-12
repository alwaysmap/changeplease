export type CafeStatus = 'Pending' | 'Approved' | 'Hidden';
export type CafeCategory = 'coffeeshop' | 'cafe' | 'other';

export interface Cafe {
  id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  website: string | null;
  missionSummary: string;
  trainingPartner: string | null;
  populationsServed: string[];
  hiringModel: string | null;
  photo: { url: string; width: number; height: number } | null;
  category: CafeCategory;
  brand: string | null;
  featured: boolean;
  status: CafeStatus;
}

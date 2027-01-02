import { describe, expect, it } from 'vitest';
import { getAdminStore } from './index';

// Approximate open-water bounding boxes for the three Madison/Riverbend lakes
// (Lake Mendota, Lake Monona, and Lake Wingra) so fictional sample pins never
// land in the middle of a lake.
function isInsideRiverbendLake(lat: number, lng: number): string | null {
  // Lake Mendota (north/northwest of the isthmus, including University Bay)
  if (lat > 43.079 && lat < 43.14 && lng > -89.49 && lng < -89.374) {
    return 'Lake Mendota';
  }
  // Lake Monona (south/southeast of the isthmus)
  if (lat > 43.042 && lat < 43.075 && lng > -89.386 && lng < -89.332) {
    return 'Lake Monona';
  }
  // Lake Wingra (southwest near Vilas/Nakoma)
  if (lat > 43.047 && lat < 43.06 && lng > -89.433 && lng < -89.408) {
    return 'Lake Wingra';
  }
  return null;
}

describe('/example fictional sample directory', () => {
  it('contains at least 15 approved fictional businesses, all placed on dry land', async () => {
    const store = await getAdminStore();
    const locations = await store.listLocations('example');

    expect(locations.length).toBeGreaterThanOrEqual(15);
    for (const loc of locations) {
      expect(loc.status).toBe('Approved');
      expect(loc.lat).not.toBeNull();
      expect(loc.lng).not.toBeNull();
      const lake = isInsideRiverbendLake(loc.lat!, loc.lng!);
      expect(
        lake,
        `${loc.name} (${loc.lat}, ${loc.lng}) should be on dry land, not in ${lake ?? 'water'}`,
      ).toBeNull();
    }

    // Ensure Harbor & Hearth Roasters (first pin) and nearby markers have enough spacing
    // that compact mobile embed pins do not stack directly on top of each other.
    for (let i = 0; i < locations.length; i++) {
      for (let j = i + 1; j < locations.length; j++) {
        const a = locations[i];
        const b = locations[j];
        const distDeg = Math.hypot(a.lat! - b.lat!, a.lng! - b.lng!);
        expect(
          distDeg,
          `${a.name} and ${b.name} are too close (${distDeg.toFixed(4)} deg) and will overlap on mobile`,
        ).toBeGreaterThanOrEqual(0.012);
      }
    }
  });
});

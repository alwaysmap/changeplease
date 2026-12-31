import { describe, it, expect } from 'vitest';
import {
  formatDistance,
  haversineMeters,
  latLngDeltaToMeters,
  metersToLatLngDelta,
  toRad,
} from './distance';

describe('distance helpers', () => {
  it('converts degrees to radians', () => {
    expect(toRad(180)).toBeCloseTo(Math.PI, 6);
  });

  it('round-trips metersToLatLngDelta and latLngDeltaToMeters', () => {
    const lat = 39.7392;
    const { dLat, dLng } = metersToLatLngDelta(1000, lat);
    const { dLatM, dLngM } = latLngDeltaToMeters(dLat, dLng, lat);
    expect(dLatM).toBeCloseTo(1000, 3);
    expect(dLngM).toBeCloseTo(1000, 3);
  });

  it('computes haversine distance in meters', () => {
    const d = haversineMeters({ lat: 39.7392, lng: -104.9903 }, { lat: 39.7392, lng: -104.9903 });
    expect(d).toBe(0);
    const oneDeg = haversineMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(oneDeg).toBeGreaterThan(110_000);
    expect(oneDeg).toBeLessThan(112_000);
  });

  it('formats imperial distances in miles and feet for en-US', () => {
    expect(formatDistance(1609.344, 'en-US')).toBe('1 mi');
    expect(formatDistance(50, 'en-US')).toBe('164 ft');
  });

  it('formats metric distances in km and m for non-US locales', () => {
    expect(formatDistance(2500, 'en-GB')).toBe('2.5 km');
    expect(formatDistance(450, 'en-GB')).toBe('450 m');
  });
});

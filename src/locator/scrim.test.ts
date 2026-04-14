import { describe, it, expect } from 'vitest';
import { radiusScrimFeature } from './scrim';

describe('radiusScrimFeature', () => {
  const center = { lat: 39.75, lng: -104.99 };

  it('returns a polygon Feature with outer + inner rings', () => {
    const f = radiusScrimFeature(center, 1609);
    expect(f.type).toBe('Feature');
    expect(f.geometry.type).toBe('Polygon');
    expect(f.geometry.coordinates).toHaveLength(2);
  });

  it('inner ring is closed (first === last point)', () => {
    const f = radiusScrimFeature(center, 1609, 32);
    const inner = f.geometry.coordinates[1];
    expect(inner[0]).toEqual(inner[inner.length - 1]);
  });

  it('inner ring has steps+1 vertices', () => {
    const f = radiusScrimFeature(center, 1609, 32);
    expect(f.geometry.coordinates[1]).toHaveLength(33);
  });

  it('inner ring sits near the supplied center', () => {
    // Every vertex should be within ~radius degrees of the center.
    const radiusMeters = 1609; // 1 mile
    const f = radiusScrimFeature(center, radiusMeters);
    for (const [lng, lat] of f.geometry.coordinates[1]) {
      expect(Math.abs(lat - center.lat)).toBeLessThan(0.03);
      expect(Math.abs(lng - center.lng)).toBeLessThan(0.03);
    }
  });

  it('outer ring covers most of the world', () => {
    const f = radiusScrimFeature(center, 1609);
    const outer = f.geometry.coordinates[0];
    const lngs = outer.map((p) => p[0]);
    const lats = outer.map((p) => p[1]);
    expect(Math.min(...lngs)).toBeLessThanOrEqual(-179);
    expect(Math.max(...lngs)).toBeGreaterThanOrEqual(179);
    expect(Math.min(...lats)).toBeLessThanOrEqual(-84);
    expect(Math.max(...lats)).toBeGreaterThanOrEqual(84);
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  NOISY_BASEMAP_LAYERS,
  PIN_MARKER_OPTIONS,
  POPUP_OFFSET,
  buildPinSvg,
  stripNoisyBasemapLayers,
} from './map-visuals';

describe('map-visuals shared helpers', () => {
  it('builds the 48x60 teardrop SVG pin with inset viewBox, category color, and icon path', () => {
    const svg = buildPinSvg({ color: '#c85a32', svgPath: 'M10 10h4v4h-4z' });
    expect(svg).toContain('class="cafe-pin__svg"');
    expect(svg).toContain('width="48"');
    expect(svg).toContain('height="60"');
    expect(svg).toContain('viewBox="-2 -2 48 60"');
    expect(svg).toContain('fill="#c85a32"');
    expect(svg).toContain('d="M10 10h4v4h-4z"');
    expect(svg).toContain('class="cafe-pin__full"');
    expect(svg).toContain('class="cafe-pin__dot"');
  });

  it('uses bottom anchor with -2px vertical offset matching the inset viewBox', () => {
    expect(PIN_MARKER_OPTIONS).toEqual({ anchor: 'bottom', offset: [0, -2] });
    expect(POPUP_OFFSET.bottom).toEqual([0, -60]);
  });

  it('strips noisy POI, exit, housenumber, transit, and oneway layers from MapLibre styles', () => {
    const setLayoutProperty = vi.fn();
    const fakeMap = {
      getStyle: () => ({
        layers: [
          { id: 'landcover_grass' },
          { id: 'poi_r1' },
          { id: 'highway_exit_label' },
          { id: 'housenumber' },
          { id: 'transit_rail' },
          { id: 'road_oneway_arrow' },
          { id: 'place_city' },
        ],
      }),
      setLayoutProperty,
    };

    stripNoisyBasemapLayers(fakeMap);

    expect(NOISY_BASEMAP_LAYERS.length).toBeGreaterThanOrEqual(5);
    expect(setLayoutProperty).toHaveBeenCalledTimes(5);
    expect(setLayoutProperty).toHaveBeenCalledWith('poi_r1', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('highway_exit_label', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('housenumber', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('transit_rail', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('road_oneway_arrow', 'visibility', 'none');
  });
});

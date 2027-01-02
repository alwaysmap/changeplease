import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  NOISY_BASEMAP_LAYERS,
  PIN_MARKER_OPTIONS,
  POPUP_OFFSET,
  buildPinSvg,
  createTapGuard,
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

  it('distinguishes clean taps and keyboard clicks from map drags', () => {
    const guard = createTapGuard(8);

    // Clean tap (movement within threshold) is allowed.
    guard.onStart(100, 100);
    guard.onMove(103, 104);
    expect(guard.shouldIgnoreClick(1)).toBe(false);

    // Drag beyond threshold suppresses the synthetic click.
    guard.onStart(100, 100);
    guard.onMove(115, 100);
    expect(guard.shouldIgnoreClick(1)).toBe(true);

    // Keyboard activation (detail === 0) is never blocked by a prior drag.
    expect(guard.shouldIgnoreClick(0)).toBe(false);

    // Map dragstart suppresses click even if pointermove was small.
    guard.onStart(50, 50);
    guard.onDragStart();
    expect(guard.shouldIgnoreClick(1)).toBe(true);

    // Subsequent clean tap resets the guard immediately.
    guard.onStart(60, 60);
    expect(guard.shouldIgnoreClick(1)).toBe(false);
  });
});

function collectAstroFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectAstroFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.astro')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

describe('MapLibre Astro mount invariants', () => {
  const repoRoot = process.cwd();
  const runtimeMaplibreImportRe = /\bimport\s+(?!type\b)[^;]*from\s+['"]maplibre-gl['"]/;

  it('configures worker URL, CSS, dev tile proxy, and noisy layer stripping in every runtime MapLibre .astro file', () => {
    const astroFiles = collectAstroFiles(join(repoRoot, 'src')).map((fullPath) => ({
      rel: relative(repoRoot, fullPath),
      content: readFileSync(fullPath, 'utf8'),
    }));

    const mapFiles = astroFiles.filter((file) => runtimeMaplibreImportRe.test(file.content));
    expect(mapFiles.length).toBeGreaterThanOrEqual(5);

    const violations: string[] = [];
    for (const file of mapFiles) {
      if (!file.content.includes('maplibre-gl/dist/maplibre-gl-worker.mjs?url')) {
        violations.push(`${file.rel}: missing maplibre-gl-worker.mjs?url import`);
      }
      if (!file.content.includes('maplibregl.setWorkerUrl(')) {
        violations.push(`${file.rel}: missing maplibregl.setWorkerUrl(...) call`);
      }
      if (!file.content.includes('maplibre-gl/dist/maplibre-gl.css')) {
        violations.push(`${file.rel}: missing maplibre-gl/dist/maplibre-gl.css import`);
      }
      if (!file.content.includes('transformRequest') || !file.content.includes('/__tiles')) {
        violations.push(`${file.rel}: missing transformRequest /__tiles dev tile proxy`);
      }
      if (!file.content.includes('stripNoisyBasemapLayers(')) {
        violations.push(`${file.rel}: missing stripNoisyBasemapLayers(...) call`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('imports styles/maplibre.css in every .astro file mounting .cafe-pin markers', () => {
    const astroFiles = collectAstroFiles(join(repoRoot, 'src')).map((fullPath) => ({
      rel: relative(repoRoot, fullPath),
      content: readFileSync(fullPath, 'utf8'),
    }));

    const pinFiles = astroFiles.filter((file) => file.content.includes('cafe-pin'));
    expect(pinFiles.length).toBeGreaterThanOrEqual(4);

    const missing = pinFiles
      .filter((file) => !file.content.includes('styles/maplibre.css'))
      .map((file) => file.rel);

    expect(missing).toEqual([]);
  });

  it('frames initial bounds synchronously, prevents scroll hijack, and hides filtered cards on /map', () => {
    const mapPage = readFileSync(join(repoRoot, 'src/pages/map.astro'), 'utf8');
    expect(mapPage).toContain('fitVisible(entries, false)');
    expect(mapPage).toMatch(/\.community-map\s*\{[^}]*touch-action:\s*none\s*!important/);
    expect(mapPage).toMatch(/\.community-card\[hidden\]\s*\{[^}]*display:\s*none/);
  });
});


import { test, expect, type Page } from '@playwright/test';
import { waitForMapReady } from './helpers';

/**
 * Guards against a blank basemap (markers and controls visible over a flat
 * background with no geospatial tiles/features rendered underneath).
 *
 * Existing helpers (`waitForMapReady`) only check DOM markers (`.cafe-pin`)
 * and `#cafe-count`, which still populate even when the tile server fails,
 * is blocked, or WebGL renders a blank canvas.
 */

interface BasemapStatus {
  styleLoaded: boolean;
  basemapSources: string[];
  loadedBasemapSources: string[];
  renderedBasemapFeatureCount: number;
  canvasVisible: boolean;
  distinctCanvasColors: number;
  canvasSize: { width: number; height: number };
}

/** Own overlay sources/layers added by Locator.astro, not basemap data. */
const OVERLAY_IDS = new Set(['radius-scrim', 'radius-scrim-fill', 'radius-scrim-outline']);

async function inspectBasemap(page: Page): Promise<BasemapStatus> {
  const mapState = await page.evaluate((overlayIds: string[]) => {
    const overlays = new Set(overlayIds);
    const map = (window as unknown as {
      __locatorMap?: {
        isStyleLoaded(): boolean;
        getStyle(): { sources?: Record<string, unknown> } | undefined;
        isSourceLoaded(id: string): boolean;
        queryRenderedFeatures(): Array<{ layer?: { id?: string }; source?: string }>;
        getCanvas(): HTMLCanvasElement;
      };
    }).__locatorMap;

    if (!map) {
      return {
        styleLoaded: false,
        basemapSources: [],
        loadedBasemapSources: [],
        renderedBasemapFeatureCount: 0,
        canvasSize: { width: 0, height: 0 },
      };
    }

    const style = map.getStyle();
    const allSources = Object.keys(style?.sources ?? {});
    const basemapSources = allSources.filter((id) => !overlays.has(id));
    const loadedBasemapSources = basemapSources.filter((id) => {
      try {
        return map.isSourceLoaded(id);
      } catch {
        return false;
      }
    });

    let renderedBasemapFeatureCount: number;
    try {
      const features = map.queryRenderedFeatures();
      renderedBasemapFeatureCount = features.filter(
        (f) => !overlays.has(f.layer?.id ?? '') && !overlays.has(f.source ?? ''),
      ).length;
    } catch {
      renderedBasemapFeatureCount = 0;
    }

    const canvas = map.getCanvas();
    const rect = canvas.getBoundingClientRect();

    return {
      styleLoaded: map.isStyleLoaded(),
      basemapSources,
      loadedBasemapSources,
      renderedBasemapFeatureCount,
      canvasSize: { width: Math.round(rect.width), height: Math.round(rect.height) },
    };
  }, [...OVERLAY_IDS]);

  // Capture the composited WebGL canvas frame via Playwright screenshot
  // (MapLibre uses preserveDrawingBuffer: false, so canvas.toDataURL() can
  // read back empty even when WebGL painted correctly). Decode the PNG in a
  // 2D canvas and count distinct quantized colors: a blank/unloaded basemap
  // has 0–1 colors (hidden or flat background); rendered tiles have many.
  const canvasLocator = page.locator('.locator__map canvas.maplibregl-canvas');
  const canvasVisible = await canvasLocator.isVisible();
  let distinctCanvasColors = 0;

  if (canvasVisible) {
    // Hide DOM overlays (pins, map controls, mobile bottom sheet) for the
    // screenshot so distinctCanvasColors measures only the WebGL basemap
    // canvas itself — preventing DOM markers from masking a blank basemap or
    // tripping the tile-failure test after revealMap() runs.
    const pngBuffer = await canvasLocator.screenshot({
      style: [
        '.maplibregl-marker,',
        '.maplibregl-control-container,',
        '.maplibregl-popup,',
        '.locator__sidebar,',
        '.map-wrap__pending,',
        '.map-wrap__denied {',
        '  visibility: hidden !important;',
        '}',
      ].join('\n'),
    });
    const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;

    distinctCanvasColors = await page.evaluate(async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();

      // Crop a small inset from the edges so fractional-pixel container
      // borders / border-radius anti-aliasing on 2x/3x DPR screens cannot
      // introduce extra edge colors on an otherwise blank canvas.
      const inset = Math.min(8, Math.floor(Math.min(img.naturalWidth, img.naturalHeight) / 10));
      const sw = img.naturalWidth - inset * 2;
      const sh = img.naturalHeight - inset * 2;

      // Downsample slightly for speed while preserving roads/labels/parks.
      const w = Math.min(sw, 240);
      const h = Math.min(sh, 240);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return 0;
      ctx.drawImage(img, inset, inset, sw, sh, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);

      // Quantize each channel to 8-step buckets so subtle dithering doesn't
      // masquerade as real map geometry.
      const colors = new Set<number>();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] >> 3;
        const g = data[i + 1] >> 3;
        const b = data[i + 2] >> 3;
        colors.add((r << 10) | (g << 5) | b);
      }
      return colors.size;
    }, dataUrl);
  }

  return {
    ...mapState,
    canvasVisible,
    distinctCanvasColors,
  };
}

test('renders geospatial basemap tiles and features in the background', async ({ page }) => {
  await page.goto('/denver');
  await waitForMapReady(page);

  // Wait for MapLibre to finish loading style + initial vector tiles.
  await page.waitForFunction(
    () => {
      const m = (window as unknown as {
        __locatorMap?: { loaded(): boolean; isStyleLoaded(): boolean };
      }).__locatorMap;
      return Boolean(m && m.isStyleLoaded() && m.loaded());
    },
    null,
    { timeout: 6000 },
  );

  const status = await inspectBasemap(page);

  expect(status.canvasSize.width).toBeGreaterThan(0);
  expect(status.canvasSize.height).toBeGreaterThan(0);
  expect(status.styleLoaded, 'MapLibre style should finish loading').toBe(true);
  expect(
    status.loadedBasemapSources.length,
    `Expected at least one loaded basemap source, got: ${JSON.stringify(status)}`,
  ).toBeGreaterThan(0);
  expect(
    status.renderedBasemapFeatureCount,
    'Expected rendered geospatial features (roads, boundaries, labels) in viewport',
  ).toBeGreaterThan(0);
  expect(
    status.distinctCanvasColors,
    'Basemap canvas looks blank / single-color — geospatial tiles may not have painted',
  ).toBeGreaterThanOrEqual(4);
});

test('detects missing geospatial data when tile requests fail', async ({ page }) => {
  // Simulate the failure mode: tile server blocked / unreachable while
  // the app HTML, JS, and DOM pins still load normally.
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort('failed'));

  await page.goto('/denver');
  await waitForMapReady(page);

  const status = await inspectBasemap(page);

  expect(status.loadedBasemapSources).toEqual([]);
  expect(status.renderedBasemapFeatureCount).toBe(0);
  expect(status.distinctCanvasColors).toBeLessThanOrEqual(1);
});

test('embedded map renders geospatial basemap tiles and matches main map visuals 1:1', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/denver/embed?compact=1');

  // Pins must use the exact same 48x60 teardrop SVG marker (.cafe-pin.embed-pin) as the main map.
  const firstPin = page.locator('.cafe-pin.embed-pin').first();
  await expect(firstPin).toBeVisible({ timeout: 10_000 });

  const pinBox = await firstPin.boundingBox();
  expect(pinBox, 'Expected .cafe-pin.embed-pin to have a bounding box').not.toBeNull();
  expect(Math.round(pinBox!.width), 'Expected teardrop pin width of 48px').toBe(48);
  expect(Math.round(pinBox!.height), 'Expected teardrop pin height of 60px').toBe(60);

  const pinSvg = firstPin.locator('svg.cafe-pin__svg');
  await expect(pinSvg).toHaveAttribute('viewBox', '-2 -2 48 60');
  expect(await pinSvg.locator('path').count()).toBeGreaterThanOrEqual(2);

  // Zoom controls match the main map's top-right NavigationControl.
  await expect(page.locator('.maplibregl-ctrl-zoom-in')).toBeVisible();
  await expect(page.locator('.maplibregl-ctrl-zoom-out')).toBeVisible();

  const canvasLocator = page.locator('#embed-map canvas.maplibregl-canvas');
  await expect(canvasLocator).toBeVisible({ timeout: 10_000 });

  // Wait for MapLibre style to finish loading and confirm noisy POI/housenumber/transit layers are stripped.
  await page.waitForFunction(
    () => {
      const m = (window as unknown as {
        __embedMap?: { isStyleLoaded(): boolean; loaded(): boolean };
      }).__embedMap;
      return Boolean(m && m.isStyleLoaded() && m.loaded());
    },
    null,
    { timeout: 8_000 },
  );

  const visibleNoisyLayers = await page.evaluate(() => {
    const m = (window as unknown as {
      __embedMap?: {
        getStyle(): { layers?: Array<{ id: string }> } | undefined;
        getLayoutProperty(id: string, name: string): unknown;
      };
    }).__embedMap;
    if (!m) return ['__embedMap missing'];
    const noisy = [/poi/i, /exit|junction/i, /housenumber/i, /transit|aerialway/i, /^road_oneway/i];
    return (m.getStyle()?.layers ?? [])
      .filter((l) => noisy.some((re) => re.test(l.id)))
      .filter((l) => m.getLayoutProperty(l.id, 'visibility') !== 'none')
      .map((l) => l.id);
  });
  expect(visibleNoisyLayers, 'Noisy basemap layers should be hidden just like Locator').toEqual([]);

  // Poll until the WebGL basemap canvas paints real geospatial tiles (>= 4 quantized colors).
  await expect
    .poll(
      async () => {
        const pngBuffer = await canvasLocator.screenshot({
          style: [
            '.maplibregl-marker,',
            '.maplibregl-control-container,',
            '.maplibregl-popup {',
            '  visibility: hidden !important;',
            '}',
          ].join('\n'),
        });
        const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
        return page.evaluate(async (src: string) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          const inset = Math.min(8, Math.floor(Math.min(img.naturalWidth, img.naturalHeight) / 10));
          const sw = img.naturalWidth - inset * 2;
          const sh = img.naturalHeight - inset * 2;
          const w = Math.min(sw, 240);
          const h = Math.min(sh, 240);
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) return 0;
          ctx.drawImage(img, inset, inset, sw, sh, 0, 0, w, h);
          const { data } = ctx.getImageData(0, 0, w, h);
          const colors = new Set<number>();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] >> 3;
            const g = data[i + 1] >> 3;
            const b = data[i + 2] >> 3;
            colors.add((r << 10) | (g << 5) | b);
          }
          return colors.size;
        }, dataUrl);
      },
      {
        message: 'Embedded map basemap canvas looks blank / single-color — vector tiles failed to render',
        timeout: 8_000,
      },
    )
    .toBeGreaterThanOrEqual(4);

  // Clicking the topmost pin activates it and opens the same MapLibre .popup as the main map.
  // Embed pins must preserve natural DOM stacking order (no inline zIndex overrides).
  const inlineZIndexes = await page.locator('.cafe-pin.embed-pin').evaluateAll((els) =>
    els.map((el) => (el as HTMLElement).style.zIndex).filter(Boolean),
  );
  expect(inlineZIndexes).toEqual([]);
  const topPin = page.locator('.cafe-pin.embed-pin').last();
  await topPin.click();
  await expect(topPin).toHaveClass(/cafe-pin--active/);
  const popup = page.locator('.maplibregl-popup #embed-card.popup');
  await expect(popup).toBeVisible();
  await expect(popup.locator('.popup__name')).toBeVisible();
  await expect(popup.locator('.popup__addr')).toBeVisible();
  await expect(popup.locator('.popup__close')).toBeVisible();

  expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
  expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
});

test('community /map frames all public places, loads vector basemap tiles, and styles teardrop pins', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/map');

  const mapEl = page.locator('#community-map');
  await expect(mapEl).toBeVisible();
  const touchAction = await mapEl.evaluate((el) => getComputedStyle(el).touchAction);
  expect(touchAction).toBe('none');

  const pins = page.locator('#community-map .cafe-pin');
  const pinCount = await pins.count();
  expect(pinCount, 'Expected at least 2 public places on /map').toBeGreaterThanOrEqual(2);

  const firstPin = pins.first();
  await expect(firstPin).toBeVisible({ timeout: 10_000 });
  const firstPinBox = await firstPin.boundingBox();
  expect(firstPinBox, 'Expected .cafe-pin to have a bounding box').not.toBeNull();
  expect(Math.round(firstPinBox!.width), 'Expected teardrop pin width of 48px').toBe(48);
  expect(Math.round(firstPinBox!.height), 'Expected teardrop pin height of 60px').toBe(60);

  const pinStyles = await firstPin.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      backgroundColor: style.backgroundColor,
      borderTopWidth: style.borderTopWidth,
    };
  });
  expect(pinStyles.backgroundColor, 'Pin button should have transparent background').toBe(
    'rgba(0, 0, 0, 0)',
  );
  expect(pinStyles.borderTopWidth, 'Pin button should have no native border').toBe('0px');

  await page.waitForFunction(
    () => {
      const m = (window as unknown as {
        __communityMap?: { isStyleLoaded(): boolean; loaded(): boolean };
      }).__communityMap;
      return Boolean(m && m.isStyleLoaded() && m.loaded());
    },
    null,
    { timeout: 8_000 },
  );

  const zoom = await page.evaluate(() => {
    const m = (window as unknown as {
      __communityMap?: { getZoom(): number };
    }).__communityMap;
    return m ? m.getZoom() : 0;
  });
  expect(zoom, 'Expected /map to frame metro places instead of staying stuck at zoom 4').toBeGreaterThan(8);

  const mapBox = await mapEl.boundingBox();
  expect(mapBox).not.toBeNull();
  const centers: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < pinCount; i++) {
    const box = await pins.nth(i).boundingBox();
    expect(box, `Expected pin ${i} to have a bounding box`).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(mapBox!.x - 2);
    expect(box!.y).toBeGreaterThanOrEqual(mapBox!.y - 2);
    expect(box!.x + box!.width).toBeLessThanOrEqual(mapBox!.x + mapBox!.width + 2);
    expect(box!.y + box!.height).toBeLessThanOrEqual(mapBox!.y + mapBox!.height + 2);
    centers.push({ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 });
  }
  let maxDist = 0;
  for (let i = 0; i < centers.length; i++) {
    for (let j = i + 1; j < centers.length; j++) {
      maxDist = Math.max(maxDist, Math.hypot(centers[i].x - centers[j].x, centers[i].y - centers[j].y));
    }
  }
  expect(maxDist, 'Expected pins to be spatially separated instead of stacked at one point').toBeGreaterThan(30);

  const visibleNoisyLayers = await page.evaluate(() => {
    const m = (window as unknown as {
      __communityMap?: {
        getStyle(): { layers?: Array<{ id: string }> } | undefined;
        getLayoutProperty(id: string, name: string): unknown;
      };
    }).__communityMap;
    if (!m) return ['__communityMap missing'];
    const noisy = [/poi/i, /exit|junction/i, /housenumber/i, /transit|aerialway/i, /^road_oneway/i];
    return (m.getStyle()?.layers ?? [])
      .filter((l) => noisy.some((re) => re.test(l.id)))
      .filter((l) => m.getLayoutProperty(l.id, 'visibility') !== 'none')
      .map((l) => l.id);
  });
  expect(visibleNoisyLayers, 'Noisy basemap layers should be hidden on /map').toEqual([]);

  const canvasLocator = page.locator('#community-map canvas.maplibregl-canvas');
  await expect(canvasLocator).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(
      async () => {
        const pngBuffer = await canvasLocator.screenshot({
          style: [
            '.maplibregl-marker,',
            '.maplibregl-control-container,',
            '.maplibregl-popup {',
            '  visibility: hidden !important;',
            '}',
          ].join('\n'),
        });
        const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
        return page.evaluate(async (src: string) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          const inset = Math.min(8, Math.floor(Math.min(img.naturalWidth, img.naturalHeight) / 10));
          const sw = img.naturalWidth - inset * 2;
          const sh = img.naturalHeight - inset * 2;
          const w = Math.min(sw, 240);
          const h = Math.min(sh, 240);
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) return 0;
          ctx.drawImage(img, inset, inset, sw, sh, 0, 0, w, h);
          const { data } = ctx.getImageData(0, 0, w, h);
          const colors = new Set<number>();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] >> 3;
            const g = data[i + 1] >> 3;
            const b = data[i + 2] >> 3;
            colors.add((r << 10) | (g << 5) | b);
          }
          return colors.size;
        }, dataUrl);
      },
      {
        message: 'Community /map basemap canvas looks blank / single-color — vector tiles failed to render',
        timeout: 8_000,
      },
    )
    .toBeGreaterThanOrEqual(4);

  const topPin = pins.last();
  await topPin.click();
  await expect(topPin).toHaveClass(/cafe-pin--active/);
  const popup = page.locator('.maplibregl-popup .popup');
  await expect(popup).toBeVisible();
  await expect(popup.locator('.popup__coalition')).toBeVisible();
  await expect(popup.locator('.popup__name')).toBeVisible();
  await expect(popup.locator('.popup__addr')).toBeVisible();
  await expect(popup.locator('.popup__close')).toBeVisible();

  await popup.locator('.popup__close').click();
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
  await expect(topPin).not.toHaveClass(/cafe-pin--active/);

  const searchInput = page.locator('#community-search-input');
  await searchInput.fill('zzzz-no-match-anywhere');
  await expect(page.locator('#community-visible-count')).toHaveText('0');
  await expect(page.locator('#community-list .community-card').first()).toBeHidden();
  await expect(pins.first()).toBeHidden();

  await searchInput.fill('');
  await expect(page.locator('#community-list .community-card').first()).toBeVisible();
  await expect(pins.first()).toBeVisible();

  expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
  expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
});

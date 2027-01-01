// Shared MapLibre visual constants and helpers used across Locator, EmbedMap,
// and MiniMap so pins, popups, and basemap label filtering stay 1:1 identical.

export const NOISY_BASEMAP_LAYERS: readonly RegExp[] = [
  /poi/i,
  /exit|junction/i,
  /housenumber/i,
  /transit|aerialway/i,
  /^road_oneway/i,
];

export interface BasemapLayerTarget {
  getStyle(): { layers?: Array<{ id: string }> } | undefined;
  setLayoutProperty(layerId: string, name: string, value: unknown): unknown;
}

/** Hide noisy third-party POI, exit, house number, transit, and oneway layers. */
export function stripNoisyBasemapLayers(map: BasemapLayerTarget): void {
  for (const layer of map.getStyle()?.layers ?? []) {
    if (NOISY_BASEMAP_LAYERS.some((re) => re.test(layer.id))) {
      try {
        map.setLayoutProperty(layer.id, 'visibility', 'none');
      } catch {
        // Ignore layers that do not support the visibility layout property.
      }
    }
  }
}

/**
 * Marker anchor/offset matching `buildPinSvg`: the viewBox is inset by 2px on
 * every side so the 2.5px white stroke never clips, placing the visual tip 2px
 * above the bottom edge; `offset: [0, -2]` re-aligns the tip onto the lat/lng.
 */
export const PIN_MARKER_OPTIONS = {
  anchor: 'bottom' as const,
  offset: [0, -2] as [number, number],
};

/** Per-anchor popup offsets matching the 56px-tall bottom-anchored teardrop pin. */
export const POPUP_OFFSET: Record<
  | 'bottom'
  | 'top'
  | 'left'
  | 'right'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-left'
  | 'top-right'
  | 'center',
  [number, number]
> = {
  bottom: [0, -60],
  top: [0, 8],
  left: [16, -28],
  right: [-16, -28],
  'bottom-left': [16, -52],
  'bottom-right': [-16, -52],
  'top-left': [16, 8],
  'top-right': [-16, 8],
  center: [0, 0],
};

export interface PinSvgStyle {
  color: string;
  svgPath: string;
}

/** Render the standard 48x60 teardrop SVG pin with category color and icon. */
export function buildPinSvg(style: PinSvgStyle): string {
  return `
      <svg class="cafe-pin__svg" width="48" height="60" viewBox="-2 -2 48 60" aria-hidden="true">
        <g class="cafe-pin__full">
          <path d="M22 0C9.85 0 0 9.85 0 22c0 16.5 22 34 22 34s22-17.5 22-34C44 9.85 34.15 0 22 0z"
                fill="${style.color}" stroke="white" stroke-width="2.5"/>
          <g transform="translate(13 13) scale(0.75)" fill="white"><path d="${style.svgPath}"/></g>
        </g>
        <g class="cafe-pin__dot">
          <circle cx="22" cy="50" r="6" fill="${style.color}" stroke="white" stroke-width="2"/>
        </g>
      </svg>
    `;
}

export interface TapGuard {
  onStart(x: number, y: number): void;
  onMove(x: number, y: number): void;
  onDragStart(): void;
  shouldIgnoreClick(detail: number): boolean;
}

/**
 * Pure gesture guard preventing map pan/scroll drags from triggering synthetic
 * pin clicks on lift while still allowing clean taps and keyboard activation
 * (`detail === 0`).
 */
export function createTapGuard(thresholdPx = 8): TapGuard {
  let origin: { x: number; y: number } | null = null;
  let moved = false;

  return {
    onStart(x: number, y: number) {
      origin = { x, y };
      moved = false;
    },
    onMove(x: number, y: number) {
      if (!origin) return;
      if (Math.hypot(x - origin.x, y - origin.y) > thresholdPx) {
        moved = true;
      }
    },
    onDragStart() {
      moved = true;
    },
    shouldIgnoreClick(detail: number) {
      return detail !== 0 && moved;
    },
  };
}

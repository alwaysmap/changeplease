// Pure, zero-side-effect CSS-variable theme system for ESE Maps and per-coalition directories.
// Every preset and custom hex color resolves to WCAG-AA-safe HSL tokens so the
// logo, header accents, buttons, links, and active pills re-theme from one value.

export interface ThemeTokens {
  key: string;
  label: string;
  accentH: number;
  accentS: number;
  accentL: number;
  accentHex: string;
  logoHeartHex: string;
  surfaceTint: string;
}

export const DEFAULT_THEME_KEY = 'forest';

export const THEME_PRESETS: readonly ThemeTokens[] = [
  {
    key: 'forest',
    label: 'Forest & Coral (Default)',
    accentH: 167,
    accentS: 39,
    accentL: 30,
    accentHex: '#2e6b5e',
    logoHeartHex: '#e07a5f',
    surfaceTint: '#f2f7f5',
  },
  {
    key: 'ocean',
    label: 'Ocean & Marigold',
    accentH: 210,
    accentS: 64,
    accentL: 34,
    accentHex: '#1f5a8e',
    logoHeartHex: '#f59e0b',
    surfaceTint: '#f0f6fc',
  },
  {
    key: 'terracotta',
    label: 'Terracotta & Sage',
    accentH: 15,
    accentS: 62,
    accentL: 38,
    accentHex: '#9d4325',
    logoHeartHex: '#2a9d8f',
    surfaceTint: '#fdf4f1',
  },
  {
    key: 'plum',
    label: 'Plum & Rose',
    accentH: 282,
    accentS: 44,
    accentL: 36,
    accentHex: '#6a3385',
    logoHeartHex: '#f472b6',
    surfaceTint: '#f8f3fb',
  },
  {
    key: 'amber',
    label: 'Amber & Emerald',
    accentH: 30,
    accentS: 74,
    accentL: 33,
    accentHex: '#925216',
    logoHeartHex: '#10b981',
    surfaceTint: '#fdf7ef',
  },
  {
    key: 'slate',
    label: 'Indigo Slate & Sky',
    accentH: 224,
    accentS: 38,
    accentL: 34,
    accentHex: '#364b78',
    logoHeartHex: '#38bdf8',
    surfaceTint: '#f3f5fa',
  },
] as const;

const PRESET_MAP = new Map<string, ThemeTokens>(THEME_PRESETS.map((p) => [p.key, p]));
const HEX_RE = /^#[0-9a-f]{6}$/i;

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const lRaw = (max + min) / 2;
  const sRaw = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lRaw - 1));
  // Clamp lightness into [24%, 42%] so text and buttons stay WCAG-AA legible.
  const l = Math.min(42, Math.max(24, Math.round(lRaw * 100)));
  const s = Math.min(85, Math.max(20, Math.round(sRaw * 100)));
  return { h, s, l };
}

export function isValidThemeChoice(value: string | null | undefined): boolean {
  if (!value) return false;
  const clean = value.trim().toLowerCase();
  return PRESET_MAP.has(clean) || HEX_RE.test(clean);
}

export function resolveThemeTokens(themeKeyOrHex?: string | null): ThemeTokens {
  const fallback = PRESET_MAP.get(DEFAULT_THEME_KEY)!;
  if (!themeKeyOrHex) return fallback;
  const clean = themeKeyOrHex.trim().toLowerCase();
  const preset = PRESET_MAP.get(clean);
  if (preset) return preset;

  if (HEX_RE.test(clean)) {
    const { h, s, l } = hexToHsl(clean);
    return {
      key: clean,
      label: `Custom (${clean})`,
      accentH: h,
      accentS: s,
      accentL: l,
      accentHex: clean,
      logoHeartHex: '#e07a5f',
      surfaceTint: `hsl(${h} ${Math.min(40, s)}% 96%)`,
    };
  }

  return fallback;
}

export function buildThemeStyleAttr(tokens: ThemeTokens): string {
  return [
    `--accent-h:${tokens.accentH}`,
    `--accent-s:${tokens.accentS}%`,
    `--accent-l:${tokens.accentL}%`,
    `--brand-heart:${tokens.logoHeartHex}`,
    `--brand-tint:${tokens.surfaceTint}`,
  ].join(';');
}

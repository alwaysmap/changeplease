import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_KEY,
  THEME_PRESETS,
  buildThemeStyleAttr,
  isValidThemeChoice,
  resolveThemeTokens,
} from './theme';

describe('theme tokens & CSS-variable theming', () => {
  it('exposes curated accessible theme presets with default forest palette', () => {
    expect(DEFAULT_THEME_KEY).toBe('forest');
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(5);
    const keys = THEME_PRESETS.map((p) => p.key);
    expect(keys).toEqual(expect.arrayContaining(['forest', 'ocean', 'terracotta', 'plum', 'amber']));
    for (const preset of THEME_PRESETS) {
      expect(preset.accentH).toBeGreaterThanOrEqual(0);
      expect(preset.accentH).toBeLessThanOrEqual(360);
      expect(preset.logoHeartHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(preset.accentHex).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('resolves named presets cleanly and falls back safely for unknown or hostile input', () => {
    const ocean = resolveThemeTokens('ocean');
    expect(ocean.key).toBe('ocean');
    expect(ocean.label).toMatch(/ocean/i);

    expect(resolveThemeTokens(undefined).key).toBe('forest');
    expect(resolveThemeTokens(null).key).toBe('forest');
    expect(resolveThemeTokens('').key).toBe('forest');
    expect(resolveThemeTokens('ocean; background: url(evil)').key).toBe('forest');
  });

  it('converts a valid custom #rrggbb hex color into safe HSL theme tokens', () => {
    expect(isValidThemeChoice('terracotta')).toBe(true);
    expect(isValidThemeChoice('#1d4ed8')).toBe(true);
    expect(isValidThemeChoice('javascript:alert(1)')).toBe(false);

    const custom = resolveThemeTokens('#1d4ed8');
    expect(custom.key).toBe('#1d4ed8');
    expect(custom.accentHex).toBe('#1d4ed8');
    expect(custom.accentH).toBeGreaterThanOrEqual(210);
    expect(custom.accentH).toBeLessThanOrEqual(235);
    expect(custom.accentS).toBeGreaterThan(50);
    expect(custom.accentL).toBeGreaterThanOrEqual(24);
    expect(custom.accentL).toBeLessThanOrEqual(45);
  });

  it('builds a safe inline CSS custom-property style string', () => {
    const style = buildThemeStyleAttr(resolveThemeTokens('plum'));
    expect(style).toContain('--accent-h:');
    expect(style).toContain('--accent-s:');
    expect(style).toContain('--accent-l:');
    expect(style).toContain('--brand-heart:');
    expect(style).toContain('--brand-tint:');
    expect(style).not.toContain('url(');
    expect(style).not.toContain('<');
  });
});

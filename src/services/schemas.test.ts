import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LocationSchema, LocationTypeSchema, LocationStatusSchema } from './schemas';

const FIXTURES_DIR = join(process.cwd(), 'public/fixtures');

function loadJson<T = unknown>(file: string): T {
  return JSON.parse(readFileSync(join(FIXTURES_DIR, file), 'utf-8')) as T;
}

describe('LocationSchema', () => {
  it('accepts a valid Location row from public/fixtures/locations.json', () => {
    const fixtures = loadJson<unknown[]>('locations.json');
    expect(fixtures.length).toBeGreaterThan(0);
    const first = fixtures[0];
    const result = LocationSchema.safeParse(first);
    expect(result.success).toBe(true);
  });

  it('parses every row in public/fixtures/locations.json without error', () => {
    const fixtures = loadJson<unknown[]>('locations.json');
    for (const [i, row] of fixtures.entries()) {
      const result = LocationSchema.safeParse(row);
      if (!result.success) {
        throw new Error(
          `Row ${i} failed: ${JSON.stringify(result.error.issues, null, 2)}\n` +
          `Row data: ${JSON.stringify(row, null, 2)}`
        );
      }
    }
  });

  it('parses every row in public/fixtures/locations.dense.json without error', () => {
    const fixtures = loadJson<unknown[]>('locations.dense.json');
    expect(fixtures.length).toBeGreaterThanOrEqual(50);
    for (const [i, row] of fixtures.entries()) {
      const result = LocationSchema.safeParse(row);
      if (!result.success) {
        throw new Error(
          `Dense fixture row ${i} failed: ${JSON.stringify(result.error.issues, null, 2)}`
        );
      }
    }
  });

  it('rejects a row missing slug, with the field name in the error', () => {
    const fixtures = loadJson<Record<string, unknown>[]>('locations.json');
    const broken = { ...fixtures[0] };
    delete broken.slug;
    const result = LocationSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const slugIssue = result.error.issues.find((iss) => iss.path[0] === 'slug');
      expect(slugIssue).toBeDefined();
    }
  });

  it('rejects a row with lat = NaN', () => {
    const fixtures = loadJson<Record<string, unknown>[]>('locations.json');
    const broken = { ...fixtures[0], lat: NaN };
    const result = LocationSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it('rejects a row with lat = "abc" (non-numeric string)', () => {
    const fixtures = loadJson<Record<string, unknown>[]>('locations.json');
    const broken = { ...fixtures[0], lat: 'abc' };
    const result = LocationSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it('rejects an unknown status value', () => {
    const fixtures = loadJson<Record<string, unknown>[]>('locations.json');
    const broken = { ...fixtures[0], status: 'NotAStatus' };
    const result = LocationSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it('rejects a slug that is not lowercase kebab-case', () => {
    const fixtures = loadJson<Record<string, unknown>[]>('locations.json');
    const broken = { ...fixtures[0], slug: 'Not Valid Slug' };
    const result = LocationSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });
});

describe('LocationStatusSchema', () => {
  it('accepts capitalized status values', () => {
    expect(LocationStatusSchema.parse('Approved')).toBe('Approved');
    expect(LocationStatusSchema.parse('Soon')).toBe('Soon');
    expect(LocationStatusSchema.parse('Hidden')).toBe('Hidden');
    expect(LocationStatusSchema.parse('Pending')).toBe('Pending');
  });

  it('accepts lowercase status values and normalizes to capitalized', () => {
    expect(LocationStatusSchema.parse('approved')).toBe('Approved');
    expect(LocationStatusSchema.parse('soon')).toBe('Soon');
    expect(LocationStatusSchema.parse('hidden')).toBe('Hidden');
    expect(LocationStatusSchema.parse('pending')).toBe('Pending');
  });

  it('accepts mixed-case status values and normalizes to capitalized', () => {
    expect(LocationStatusSchema.parse('APPROVED')).toBe('Approved');
    expect(LocationStatusSchema.parse('hIdDeN')).toBe('Hidden');
  });
});

describe('LocationTypeSchema', () => {
  it('accepts a valid Type row from public/fixtures/types.json', () => {
    const fixtures = loadJson<unknown[]>('types.json');
    for (const [i, row] of fixtures.entries()) {
      const result = LocationTypeSchema.safeParse(row);
      if (!result.success) {
        throw new Error(`Type row ${i} failed: ${JSON.stringify(result.error.issues)}`);
      }
    }
  });

  it('rejects an invalid hex color', () => {
    const broken = { key: 'cafe', label: 'Cafe', color: '#ZZZ', icon: 'restaurant' };
    const result = LocationTypeSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const colorIssue = result.error.issues.find((iss) => iss.path[0] === 'color');
      expect(colorIssue).toBeDefined();
    }
  });

  it('rejects a 3-char hex color (only #RRGGBB allowed)', () => {
    const broken = { key: 'cafe', label: 'Cafe', color: '#abc', icon: 'restaurant' };
    const result = LocationTypeSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it('rejects an unknown icon slug', () => {
    const broken = { key: 'cafe', label: 'Cafe', color: '#5d4037', icon: 'not-a-real-icon' };
    const result = LocationTypeSchema.safeParse(broken);
    expect(result.success).toBe(false);
    if (!result.success) {
      const iconIssue = result.error.issues.find((iss) => iss.path[0] === 'icon');
      expect(iconIssue).toBeDefined();
    }
  });

  it('rejects a key that is not lowercase kebab-case', () => {
    const broken = { key: 'Coffee Shop', label: 'Coffee', color: '#5d4037', icon: 'coffee' };
    const result = LocationTypeSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });
});

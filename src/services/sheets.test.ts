import { describe, it, expect } from 'vitest';
import { parseTypesFromCsv } from './sheets';

// Helper: build a CSV string from header + data rows.
function buildCsv(headers: string[], rows: string[][]): string {
  return [headers, ...rows].map((r) => r.join(',')).join('\n');
}

const VALID_ROWS = [
  ['coffee-shop', 'Coffee Shop', '#5d4037', 'coffee'],
  ['cafe', 'Cafe', '#c97551', 'restaurant'],
  ['bakery', 'Bakery', '#8d6e63', 'bakery'],
  ['other', 'Other', '#4a7c59', 'heart'],
];

const HEADERS = ['key', 'label', 'color', 'icon'];

describe('parseTypesFromCsv', () => {
  it('parses well-formed Types CSV into expected LocationType[]', () => {
    const csv = buildCsv(HEADERS, VALID_ROWS);
    const types = parseTypesFromCsv(csv);
    expect(types).toHaveLength(4);
    expect(types[0]).toEqual({ key: 'coffee-shop', label: 'Coffee Shop', color: '#5d4037', icon: 'coffee' });
    expect(types[1]).toEqual({ key: 'cafe', label: 'Cafe', color: '#c97551', icon: 'restaurant' });
    expect(types[2]).toEqual({ key: 'bakery', label: 'Bakery', color: '#8d6e63', icon: 'bakery' });
    expect(types[3]).toEqual({ key: 'other', label: 'Other', color: '#4a7c59', icon: 'heart' });
  });

  it('throws when a required column header is missing', () => {
    const csv = buildCsv(['key', 'label', 'icon'], VALID_ROWS); // missing 'color'
    expect(() => parseTypesFromCsv(csv)).toThrowError(
      /Required column header "color" not found/
    );
  });

  it('throws on unknown icon slug, naming the row', () => {
    const rows = [['test-type', 'Test', '#112233', 'zebra']];
    const csv = buildCsv(HEADERS, rows);
    expect(() => parseTypesFromCsv(csv)).toThrowError(
      /Unknown icon slug "zebra" in Types row 2/
    );
  });

  it('throws on malformed hex color', () => {
    const rows = [['test-type', 'Test', 'red', 'coffee']];
    const csv = buildCsv(HEADERS, rows);
    expect(() => parseTypesFromCsv(csv)).toThrowError(
      /Invalid hex color "red" in Types row 2/
    );
  });

  it('skips empty rows after the header silently', () => {
    const csv = buildCsv(HEADERS, [
      VALID_ROWS[0],
      ['', '', '', ''],  // empty row
      ['', '', '', ''],  // another empty row
      VALID_ROWS[1],
    ]);
    const types = parseTypesFromCsv(csv);
    expect(types).toHaveLength(2);
    expect(types[0].key).toBe('coffee-shop');
    expect(types[1].key).toBe('cafe');
  });

  it('normalizes key with uppercase to lowercase', () => {
    const rows = [['Coffee-Shop', 'Coffee Shop', '#5d4037', 'coffee']];
    const csv = buildCsv(HEADERS, rows);
    const types = parseTypesFromCsv(csv);
    expect(types[0].key).toBe('coffee-shop');
  });

  it('returns empty array for CSV with only headers', () => {
    const csv = HEADERS.join(',');
    const types = parseTypesFromCsv(csv);
    expect(types).toEqual([]);
  });

  it('returns empty array for empty CSV', () => {
    const types = parseTypesFromCsv('');
    expect(types).toEqual([]);
  });

  it('throws a helpful error when gviz fell back to the Locations tab', () => {
    // Google's gviz CSV endpoint silently serves the first sheet when the
    // named tab doesn't exist, and the first sheet is always Locations.
    // Detection signature: no Types headers present AND the two always-
    // present Locations headers (Name, Address) are both in the row.
    const csv = [
      'Name,Status,Address,City,State,Website,Mission,Photo URL,Populations Served,Hiring Model,Category,Featured,Notes,Slug,Geocoded Address,Lat,Lng,Last Modified',
      'Anchor Cafe,Approved,123 Main St,Denver,CO,,,,,,cafe,,,anchor-cafe,,,,',
    ].join('\n');
    expect(() => parseTypesFromCsv(csv)).toThrowError(
      /No tab named "Types" found.*Create a tab named "Types"/s
    );
  });
});

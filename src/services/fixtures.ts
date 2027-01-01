import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Location, LocationType } from './types';
import { LocationSchema, LocationTypeSchema } from './schemas';

const FIXTURES_DIR = resolve(process.cwd(), 'public/fixtures');

/** Resolve a fixture JSON file from `<cwd>/public/fixtures/`. */
export function resolveFixturePath(fileName: string): string {
  return resolve(FIXTURES_DIR, fileName);
}

// Swap in a different fixture file via FIXTURE_FILE (e.g. locations.dense.json
// for a dense 50-pin Denver-metro test set). Defaults to the canonical fixture.
const FIXTURE_FILE = process.env.FIXTURE_FILE ?? 'locations.json';
const FIXTURE_PATH = resolveFixturePath(FIXTURE_FILE);

const TYPES_FIXTURE_FILE = process.env.TYPES_FIXTURE_FILE ?? 'types.json';
const TYPES_FIXTURE_PATH = resolveFixturePath(TYPES_FIXTURE_FILE);

export async function loadFixtures(): Promise<Location[]> {
  const raw = await readFile(FIXTURE_PATH, 'utf-8');
  const rows = JSON.parse(raw) as unknown[];
  // Strict validation for fixtures — they're committed to the repo, so any
  // shape mismatch is a real error worth surfacing as a build failure.
  // Per-row safeParse to surface ALL bad rows in one shot rather than failing
  // on the first.
  const validated: Location[] = [];
  const errors: string[] = [];
  for (const [i, row] of rows.entries()) {
    const result = LocationSchema.safeParse(row);
    if (result.success) {
      validated.push(result.data);
    } else {
      errors.push(`[fixtures] ${FIXTURE_FILE} row ${i}: ${formatZodErrors(result.error.issues)}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`[fixtures] schema validation failed:\n${errors.join('\n')}`);
  }
  return validated;
}

export async function loadTypesFixture(): Promise<LocationType[]> {
  const raw = await readFile(TYPES_FIXTURE_PATH, 'utf-8');
  const rows = JSON.parse(raw) as unknown[];
  const validated: LocationType[] = [];
  const errors: string[] = [];
  for (const [i, row] of rows.entries()) {
    const result = LocationTypeSchema.safeParse(row);
    if (result.success) {
      validated.push(result.data);
    } else {
      errors.push(`[fixtures] ${TYPES_FIXTURE_FILE} row ${i}: ${formatZodErrors(result.error.issues)}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`[fixtures] schema validation failed:\n${errors.join('\n')}`);
  }
  return validated;
}

function formatZodErrors(issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>): string {
  return issues
    .map((iss) => `${iss.path.length > 0 ? iss.path.map(String).join('.') : '<root>'}: ${iss.message}`)
    .join('; ');
}

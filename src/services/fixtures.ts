import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { Location, LocationType } from './types';

const here = dirname(fileURLToPath(import.meta.url));
// Swap in a different fixture file via FIXTURE_FILE (e.g. locations.dense.json
// for a dense 50-pin Denver-metro test set). Defaults to the canonical fixture.
const FIXTURE_FILE = process.env.FIXTURE_FILE ?? 'locations.json';
const FIXTURE_PATH = resolve(here, '../../public/fixtures/', FIXTURE_FILE);

const TYPES_FIXTURE_FILE = process.env.TYPES_FIXTURE_FILE ?? 'types.json';
const TYPES_FIXTURE_PATH = resolve(here, '../../public/fixtures/', TYPES_FIXTURE_FILE);

export async function loadFixtures(): Promise<Location[]> {
  const raw = await readFile(FIXTURE_PATH, 'utf-8');
  return JSON.parse(raw) as Location[];
}

export async function loadTypesFixture(): Promise<LocationType[]> {
  const raw = await readFile(TYPES_FIXTURE_PATH, 'utf-8');
  return JSON.parse(raw) as LocationType[];
}

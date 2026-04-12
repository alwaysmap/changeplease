import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { Cafe } from './types';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = resolve(here, '../../public/fixtures/cafes.json');

export async function loadFixtures(): Promise<Cafe[]> {
  const raw = await readFile(FIXTURE_PATH, 'utf-8');
  return JSON.parse(raw) as Cafe[];
}

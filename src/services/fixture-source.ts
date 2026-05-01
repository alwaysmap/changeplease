// FixtureSource — DataSource implementation backed by committed JSON fixtures
// in `public/fixtures/`. Used by `npm run dev:fast`, `npm run build:fast`, and
// `npm run verify` so they work offline and without secrets.
//
// Real-vs-test data separation per origin R14: fixtures hold the 47-row
// variety/coverage test set; production Directus contains only the 3 real
// businesses at v1 launch. Editors use FixtureSource to preview against test
// data before promoting changes to Directus.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { DataSource } from './datasource';
import type { Story } from './types';
import { loadFixtures, loadTypesFixture } from './fixtures';
import { StorySchema } from './schemas';

const here = dirname(fileURLToPath(import.meta.url));
const STORIES_FIXTURE_FILE = process.env.STORIES_FIXTURE_FILE ?? 'stories.json';
const STORIES_FIXTURE_PATH = resolve(here, '../../public/fixtures/', STORIES_FIXTURE_FILE);

async function loadStoriesFixture(): Promise<Story[]> {
  let raw: string;
  try {
    raw = await readFile(STORIES_FIXTURE_PATH, 'utf-8');
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      // No stories fixture yet — Stories rendering ships in v1.5. Empty is fine.
      return [];
    }
    throw err;
  }
  const rows = JSON.parse(raw) as unknown[];
  const validated: Story[] = [];
  const errors: string[] = [];
  for (const [i, row] of rows.entries()) {
    const result = StorySchema.safeParse(row);
    if (result.success) {
      validated.push(result.data);
    } else {
      errors.push(`[fixtures] ${STORIES_FIXTURE_FILE} row ${i}: ${formatZodErrors(result.error.issues)}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`[fixtures] schema validation failed:\n${errors.join('\n')}`);
  }
  return validated;
}

function formatZodErrors(issues: ReadonlyArray<{ path: (string | number)[]; message: string }>): string {
  return issues
    .map((iss) => `${iss.path.length > 0 ? iss.path.join('.') : '<root>'}: ${iss.message}`)
    .join('; ');
}

export const fixtureSource: DataSource = {
  fetchLocations: loadFixtures,
  fetchTypes: loadTypesFixture,
  fetchStories: loadStoriesFixture,
};

import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { resolveFixturePath } from './fixtures';

describe('resolveFixturePath', () => {
  it('resolves fixture files relative to process.cwd()/public/fixtures for SSR bundles', () => {
    expect(resolveFixturePath('locations.json')).toBe(
      resolve(process.cwd(), 'public/fixtures', 'locations.json'),
    );
  });
});

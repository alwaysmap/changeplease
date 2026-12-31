import { describe, it, expect } from 'vitest';
import { createFirestoreDataSource, type FirestoreLike } from './firestore-source';

function makeInMemoryFirestore(collections: Record<string, Array<{ id: string; data: Record<string, unknown> }>>) {
  const accessedPaths: string[] = [];
  const db: FirestoreLike = {
    collection(path: string) {
      accessedPaths.push(path);
      return {
        async get() {
          const rows = collections[path] ?? [];
          return {
            docs: rows.map((row) => ({
              id: row.id,
              data: () => ({ ...row.data }),
            })),
          };
        },
      };
    },
  };
  return { db, accessedPaths };
}

describe('FirestoreDataSource strict tenant scoping', () => {
  it('reads locations, types, and stories strictly under tenants/{tenantId}/...', async () => {
    const { db, accessedPaths } = makeInMemoryFirestore({
      'tenants/denver/locations': [
        {
          id: 'loc-denver-1',
          data: {
            name: 'Purple Door Coffee',
            slug: 'purple-door-coffee',
            address: '2962 Welton St',
            city: 'Denver',
            state: 'CO',
            lat: 39.7576,
            lng: -104.9748,
            website: 'https://purpledoorcoffee.com',
            mission: 'Employing youth exiting homelessness',
            populationsServed: ['Youth'],
            hiringModel: 'Apprenticeship',
            photo: null,
            type: 'coffee',
            featured: true,
            lastModified: null,
            status: 'approved',
          },
        },
      ],
      'tenants/boulder/locations': [
        {
          id: 'loc-boulder-1',
          data: {
            name: 'Boulder Bakery',
            slug: 'boulder-bakery',
            address: '100 Pearl St',
            city: 'Boulder',
            state: 'CO',
            lat: 40.015,
            lng: -105.2705,
            website: null,
            mission: 'Second-chance baking',
            populationsServed: ['Reentry'],
            hiringModel: null,
            photo: null,
            type: 'bakery',
            featured: false,
            lastModified: null,
            status: 'Approved',
          },
        },
      ],
      'tenants/denver/types': [
        {
          id: 'coffee',
          data: {
            key: 'coffee',
            label: 'Coffee',
            color: '#6f4e37',
            icon: 'coffee',
          },
        },
      ],
      'tenants/denver/stories': [],
    });

    const ds = createFirestoreDataSource(db, 'denver');
    const denverLocs = await ds.fetchLocations('denver');
    const boulderLocs = await ds.fetchLocations('boulder');
    const denverTypes = await ds.fetchTypes('denver');
    const denverStories = await ds.fetchStories('denver');

    expect(denverLocs).toHaveLength(1);
    expect(denverLocs[0].slug).toBe('purple-door-coffee');
    expect(denverLocs[0].status).toBe('Approved');

    expect(boulderLocs).toHaveLength(1);
    expect(boulderLocs[0].slug).toBe('boulder-bakery');

    expect(denverTypes).toHaveLength(1);
    expect(denverTypes[0].key).toBe('coffee');
    expect(denverStories).toEqual([]);

    expect(accessedPaths).toEqual([
      'tenants/denver/locations',
      'tenants/boulder/locations',
      'tenants/denver/types',
      'tenants/denver/stories',
    ]);
  });

  it('rejects invalid and traversal tenant IDs before touching the database', async () => {
    const { db, accessedPaths } = makeInMemoryFirestore({});
    const ds = createFirestoreDataSource(db, 'denver');
    for (const bad of ['../other', 'denver/locations', 'denver/../boulder', 'Denver', '']) {
      await expect(ds.fetchLocations(bad)).rejects.toThrow(/Invalid tenant slug/);
      await expect(ds.fetchTypes(bad)).rejects.toThrow(/Invalid tenant slug/);
      await expect(ds.fetchStories(bad)).rejects.toThrow(/Invalid tenant slug/);
    }
    expect(accessedPaths).toEqual([]);
  });

  it('never leaks types or stories across tenants', async () => {
    const { db } = makeInMemoryFirestore({
      'tenants/denver/types': [
        { id: 'coffee', data: { key: 'coffee', label: 'Coffee', color: '#6f4e37', icon: 'coffee' } },
      ],
      'tenants/boulder/types': [
        { id: 'bakery', data: { key: 'bakery', label: 'Bakery', color: '#8d6e63', icon: 'bakery' } },
      ],
      'tenants/denver/stories': [
        {
          id: 's-1',
          data: {
            title: 'Denver Story',
            body: 'Body',
            photos: [],
            location: 'purple-door-coffee',
            status: 'Approved',
            publishedAt: null,
          },
        },
      ],
      'tenants/boulder/stories': [
        {
          id: 's-2',
          data: {
            title: 'Boulder Secret Draft',
            body: 'Private',
            photos: [],
            location: 'boulder-bakery',
            status: 'Pending',
            publishedAt: null,
          },
        },
      ],
    });

    const ds = createFirestoreDataSource(db, 'denver');
    const denverTypes = await ds.fetchTypes('denver');
    const boulderTypes = await ds.fetchTypes('boulder');
    const denverStories = await ds.fetchStories('denver');

    expect(denverTypes.map((t) => t.key)).toEqual(['coffee']);
    expect(boulderTypes.map((t) => t.key)).toEqual(['bakery']);
    expect(denverStories.map((s) => s.title)).toEqual(['Denver Story']);
  });
});

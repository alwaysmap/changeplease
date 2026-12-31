// Tenant-scoped Firestore DataSource adapter.
//
// All reads strictly live under `tenants/{tenantId}/...` — never top-level
// business collections. Every document passes through read-time upcasting +
// Zod validation before reaching Astro pages.

import { DEFAULT_TENANT_ID, resolveTenantId } from '../lib/tenant-slugs';
import type { DataSource } from './datasource';
import { upcastLocation, upcastLocationType, upcastStory } from './migrations/upcast';
import type { Location, LocationType, Story } from './types';

export interface FirestoreDocLike {
  id: string;
  data(): Record<string, unknown>;
}

export interface FirestoreCollectionLike {
  get(): Promise<{ docs: FirestoreDocLike[] }>;
}

export interface FirestoreLike {
  collection(path: string): FirestoreCollectionLike;
}

export function tenantCollectionPath(tenantId: string, subcollection: string): string {
  const validTenant = resolveTenantId(tenantId);
  return `tenants/${validTenant}/${subcollection}`;
}

export function createFirestoreDataSource(
  db: FirestoreLike,
  defaultTenantId: string = DEFAULT_TENANT_ID,
): DataSource {
  return {
    async fetchLocations(tenantId?: string): Promise<Location[]> {
      const path = tenantCollectionPath(tenantId ?? defaultTenantId, 'locations');
      const snap = await db.collection(path).get();
      return snap.docs.map((doc) => upcastLocation({ id: doc.id, ...doc.data() }));
    },

    async fetchTypes(tenantId?: string): Promise<LocationType[]> {
      const path = tenantCollectionPath(tenantId ?? defaultTenantId, 'types');
      const snap = await db.collection(path).get();
      return snap.docs.map((doc) => upcastLocationType({ key: doc.id, ...doc.data() }));
    },

    async fetchStories(tenantId?: string): Promise<Story[]> {
      const path = tenantCollectionPath(tenantId ?? defaultTenantId, 'stories');
      const snap = await db.collection(path).get();
      return snap.docs.map((doc) => upcastStory({ id: doc.id, ...doc.data() }));
    },
  };
}

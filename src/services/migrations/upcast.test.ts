import { describe, it, expect } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  upcastLocation,
  upcastLocationType,
  upcastTenant,
} from './upcast';

describe('schema upcasters (non-destructive read-time migrations)', () => {
  it('upcasts legacy v0 location documents with defaults while preserving deprecated fields', () => {
    const legacy = {
      id: 'loc-1',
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
      status: 'Approved',
      legacySheetRowNumber: 42,
    };

    const upcasted = upcastLocation(legacy);
    expect(upcasted.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(upcasted.ownerUid).toBeNull();
    expect(upcasted.pendingDraft).toBeNull();
    // Deprecated fields are preserved, never stripped.
    expect((upcasted as Record<string, unknown>).legacySheetRowNumber).toBe(42);
  });

  it('allows nullable paired lat/lng for draft/hidden locations', () => {
    const draft = {
      id: 'loc-draft',
      name: 'Draft Cafe',
      slug: 'draft-cafe',
      address: '123 Main St',
      city: 'Denver',
      state: 'CO',
      lat: null,
      lng: null,
      website: null,
      mission: 'In progress',
      populationsServed: [],
      hiringModel: null,
      photo: null,
      type: 'coffee',
      featured: false,
      lastModified: null,
      status: 'Pending',
    };

    const upcasted = upcastLocation(draft);
    expect(upcasted.lat).toBeNull();
    expect(upcasted.lng).toBeNull();
  });

  it('upcasts location types and preserves extra fields', () => {
    const upcasted = upcastLocationType({
      key: 'coffee',
      label: 'Coffee',
      color: '#6f4e37',
      icon: 'coffee',
      deprecatedOrder: 1,
    });
    expect(upcasted.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect((upcasted as Record<string, unknown>).deprecatedOrder).toBe(1);
  });

  it('upcasts tenant config with default coalition mode and stable release channel', () => {
    const upcasted = upcastTenant({
      slug: 'denver',
      displayName: 'Denver Social Impact',
      defaultCenter: { lat: 39.7392, lng: -104.9903 },
      defaultZoom: 11,
    });
    expect(upcasted.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(upcasted.mode).toBe('coalition');
    expect(upcasted.releaseChannel).toBe('stable');
  });
});

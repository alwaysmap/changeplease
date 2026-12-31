import { describe, expect, it } from 'vitest';
import type { Location } from '../types';
import {
  LocationDraftSchema,
  applyDraftToLocation,
  computeDraftDiff,
} from './drafts';

const baseLocation: Location = {
  schemaVersion: 1,
  id: 'loc-1',
  name: 'Dirt Coffee Bar',
  slug: 'dirt-coffee-bar-littleton',
  address: '5767 S Rapp St',
  city: 'Littleton',
  state: 'CO',
  lat: 39.613,
  lng: -105.016,
  website: 'https://dirtcoffee.org',
  mission: 'Neurodivergent workforce training.',
  populationsServed: ['Neurodivergent adults'],
  hiringModel: 'Paid apprenticeship',
  photo: null,
  type: 'coffee-shop',
  featured: false,
  lastModified: '2026-01-01T00:00:00.000Z',
  status: 'Approved',
  ownerUid: 'uid-owner-1',
  pendingDraft: null,
};

describe('Business-owner draft diffing and approval', () => {
  it('computes field-by-field diff entries for an edited existing location', () => {
    const draft = LocationDraftSchema.parse({
      locationId: 'loc-1',
      ownerUid: 'uid-owner-1',
      name: 'Dirt Coffee Bar & Bakery',
      mission: 'Expanded neurodivergent workforce training and baking.',
      website: 'https://dirtcoffee.org',
      note: 'Added our new bakery program',
      submittedAt: '2026-12-30T12:00:00.000Z',
    });

    const diff = computeDraftDiff(baseLocation, draft);
    expect(diff.map((d) => d.field)).toEqual(['name', 'mission']);
    expect(diff[0]).toMatchObject({
      field: 'name',
      before: 'Dirt Coffee Bar',
      after: 'Dirt Coffee Bar & Bakery',
    });
    expect(diff[1]).toMatchObject({
      field: 'mission',
      before: 'Neurodivergent workforce training.',
      after: 'Expanded neurodivergent workforce training and baking.',
    });
  });

  it('computes diff entries with null before values for brand-new submissions', () => {
    const draft = LocationDraftSchema.parse({
      locationId: 'loc-new',
      ownerUid: 'uid-owner-2',
      name: 'Brewability Lab',
      address: '3445 S Broadway',
      city: 'Englewood',
      state: 'CO',
      type: 'restaurant',
      mission: 'Inclusive brewery and kitchen.',
      submittedAt: '2026-12-30T12:00:00.000Z',
    });

    const diff = computeDraftDiff(null, draft);
    expect(diff.length).toBeGreaterThanOrEqual(4);
    expect(diff.every((entry) => entry.before === null)).toBe(true);
  });

  it('applies an approved draft to an existing location while preserving its slug', () => {
    const draft = LocationDraftSchema.parse({
      locationId: 'loc-1',
      ownerUid: 'uid-owner-1',
      name: 'Dirt Coffee Bar & Bakery',
      mission: 'Updated mission.',
      submittedAt: '2026-12-30T12:00:00.000Z',
    });

    const updated = applyDraftToLocation(
      baseLocation,
      draft,
      new Set([baseLocation.slug]),
      '2026-12-31T00:00:00.000Z',
    );
    expect(updated.slug).toBe('dirt-coffee-bar-littleton');
    expect(updated.name).toBe('Dirt Coffee Bar & Bakery');
    expect(updated.mission).toBe('Updated mission.');
    expect(updated.status).toBe('Approved');
    expect(updated.pendingDraft).toBeNull();
    expect(updated.lastModified).toBe('2026-12-31T00:00:00.000Z');
  });

  it('generates a unique tenant-scoped slug when approving a brand-new location draft', () => {
    const draft = LocationDraftSchema.parse({
      locationId: 'loc-new',
      ownerUid: 'uid-owner-2',
      name: 'Dirt Coffee Bar',
      address: '100 Main St',
      city: 'Littleton',
      state: 'CO',
      lat: 39.61,
      lng: -105.01,
      type: 'coffee-shop',
      mission: 'Second location.',
      submittedAt: '2026-12-30T12:00:00.000Z',
    });

    const created = applyDraftToLocation(
      null,
      draft,
      new Set(['dirt-coffee-bar-littleton']),
      '2026-12-31T00:00:00.000Z',
    );
    expect(created.slug).not.toBe('dirt-coffee-bar-littleton');
    expect(created.slug).toMatch(/^dirt-coffee-bar-littleton-[a-z2-9]{4}$/);
    expect(created.status).toBe('Approved');
    expect(created.ownerUid).toBe('uid-owner-2');
  });
});

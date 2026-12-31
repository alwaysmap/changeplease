import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const RULES_PATH = resolve(process.cwd(), 'firestore.rules');

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-sib-rules',
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tenants/denver'), {
      schemaVersion: 1,
      slug: 'denver',
      displayName: 'Denver Impact',
      mode: 'coalition',
      releaseChannel: 'stable',
    });
    await setDoc(doc(db, 'tenants/boulder'), {
      schemaVersion: 1,
      slug: 'boulder',
      displayName: 'Boulder Impact',
      mode: 'coalition',
      releaseChannel: 'stable',
    });
    await setDoc(doc(db, 'tenants/denver/locations/loc-approved'), {
      schemaVersion: 1,
      name: 'Purple Door Coffee',
      slug: 'purple-door-coffee',
      status: 'Approved',
      ownerUid: 'owner-1',
    });
    await setDoc(doc(db, 'tenants/denver/locations/loc-pending'), {
      schemaVersion: 1,
      name: 'Pending Roastery',
      slug: 'pending-roastery',
      status: 'Pending',
      ownerUid: 'owner-1',
    });
    await setDoc(doc(db, 'tenants/boulder/locations/loc-boulder'), {
      schemaVersion: 1,
      name: 'Boulder Bakery',
      slug: 'boulder-bakery',
      status: 'Pending',
      ownerUid: 'owner-2',
    });
    await setDoc(doc(db, 'tenants/denver/locationDrafts/loc-approved'), {
      schemaVersion: 1,
      ownerUid: 'owner-1',
      mission: 'Updated draft mission',
    });
    await setDoc(doc(db, 'tenants/denver/campaigns/camp-1'), {
      schemaVersion: 1,
      locationId: 'loc-approved',
      locationSlug: 'purple-door-coffee',
      name: 'Counter Sign',
      code: 'counter-sign',
      active: true,
    });
    await setDoc(doc(db, 'tenants/denver/campaignStats/camp-1'), {
      locationId: 'loc-approved',
      totalScans: 12,
      outboundClicks: 3,
    });
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

describe('Firestore Security Rules — strict multi-tenant isolation & RBAC', () => {
  it('allows public read of approved locations and active campaigns, but denies pending/drafts/stats', async () => {
    const pub = testEnv.unauthenticatedContext().firestore();

    await assertSucceeds(getDoc(doc(pub, 'tenants/denver')));
    await assertSucceeds(getDoc(doc(pub, 'tenants/denver/locations/loc-approved')));
    await assertSucceeds(getDoc(doc(pub, 'tenants/denver/campaigns/camp-1')));

    await assertFails(getDoc(doc(pub, 'tenants/denver/locations/loc-pending')));
    await assertFails(getDoc(doc(pub, 'tenants/denver/locationDrafts/loc-approved')));
    await assertFails(getDoc(doc(pub, 'tenants/denver/campaignStats/camp-1')));
    await assertFails(
      setDoc(doc(pub, 'tenants/denver/locations/hacked'), {
        schemaVersion: 1,
        name: 'Hacked',
        slug: 'hacked',
        status: 'Approved',
      }),
    );
  });

  it('enforces strict cross-tenant isolation for tenant_admin', async () => {
    const denverAdmin = testEnv
      .authenticatedContext('admin-denver', { role: 'tenant_admin', tenantId: 'denver' })
      .firestore();

    await assertSucceeds(getDoc(doc(denverAdmin, 'tenants/denver/locations/loc-pending')));
    await assertSucceeds(
      updateDoc(doc(denverAdmin, 'tenants/denver/locations/loc-pending'), {
        status: 'Approved',
      }),
    );

    // Must NOT read or mutate Boulder's pending locations!
    await assertFails(getDoc(doc(denverAdmin, 'tenants/boulder/locations/loc-boulder')));
    await assertFails(
      updateDoc(doc(denverAdmin, 'tenants/boulder/locations/loc-boulder'), {
        status: 'Approved',
      }),
    );

    // Campaign stats are server-only (Admin SDK).
    await assertFails(
      updateDoc(doc(denverAdmin, 'tenants/denver/campaignStats/camp-1'), {
        totalScans: 999,
      }),
    );
  });

  it('restricts business_owner to own drafts and non-coupon campaigns without self-approval', async () => {
    const owner = testEnv
      .authenticatedContext('owner-1', { role: 'business_owner', tenantId: 'denver' })
      .firestore();

    // Can read own pending location and update own draft
    await assertSucceeds(getDoc(doc(owner, 'tenants/denver/locations/loc-pending')));
    await assertSucceeds(
      updateDoc(doc(owner, 'tenants/denver/locationDrafts/loc-approved'), {
        mission: 'Revised draft mission',
      }),
    );

    // Cannot self-approve or write directly to locations/*
    await assertFails(
      updateDoc(doc(owner, 'tenants/denver/locations/loc-pending'), {
        status: 'Approved',
      }),
    );

    // Can create a clean campaign for their own location, but NOT with coupon fields
    await assertSucceeds(
      setDoc(doc(owner, 'tenants/denver/campaigns/camp-event'), {
        schemaVersion: 1,
        locationId: 'loc-approved',
        locationSlug: 'purple-door-coffee',
        name: 'Farmers Market',
        code: 'farmers-market-4x9p',
        active: true,
      }),
    );
    await assertFails(
      setDoc(doc(owner, 'tenants/denver/campaigns/camp-coupon'), {
        schemaVersion: 1,
        locationId: 'loc-approved',
        locationSlug: 'purple-door-coffee',
        name: 'Coupon Campaign',
        code: 'coupon-camp',
        couponCode: 'FREECOFFEE',
        active: true,
      }),
    );

    // Cannot access another tenant's locations, drafts, snapshots, or campaigns
    await assertFails(getDoc(doc(owner, 'tenants/boulder/locations/loc-boulder')));
    await assertFails(
      setDoc(doc(owner, 'tenants/boulder/locationDrafts/loc-boulder'), {
        schemaVersion: 1,
        ownerUid: 'owner-1',
        mission: 'Cross-tenant draft injection',
      }),
    );
    await assertFails(getDoc(doc(owner, 'tenants/denver/snapshots/snap-1')));
    await assertFails(getDoc(doc(owner, 'tenants/denver/slugs/purple-door-coffee')));
  });

  it('blocks cross-tenant access across snapshots, drafts, slugs, types, campaigns, and stats', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants/boulder/snapshots/snap-boulder'), {
        schemaVersion: 1,
        reason: 'manual',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'admin-boulder',
        payloadJson: '{}',
      });
      await setDoc(doc(db, 'tenants/boulder/locationDrafts/loc-boulder'), {
        schemaVersion: 1,
        ownerUid: 'owner-2',
        mission: 'Private Boulder draft',
      });
      await setDoc(doc(db, 'tenants/boulder/slugs/boulder-bakery'), {
        locationId: 'loc-boulder',
      });
      await setDoc(doc(db, 'tenants/boulder/campaignStats/camp-boulder'), {
        locationId: 'loc-boulder',
        totalScans: 42,
        outboundClicks: 7,
      });
    });

    const denverAdmin = testEnv
      .authenticatedContext('admin-denver', { role: 'tenant_admin', tenantId: 'denver' })
      .firestore();

    // Denver admin cannot read or write ANY private subcollection in Boulder
    await assertFails(getDoc(doc(denverAdmin, 'tenants/boulder/snapshots/snap-boulder')));
    await assertFails(getDoc(doc(denverAdmin, 'tenants/boulder/locationDrafts/loc-boulder')));
    await assertFails(getDoc(doc(denverAdmin, 'tenants/boulder/slugs/boulder-bakery')));
    await assertFails(getDoc(doc(denverAdmin, 'tenants/boulder/campaignStats/camp-boulder')));
    await assertFails(
      setDoc(doc(denverAdmin, 'tenants/boulder/types/coffee'), {
        schemaVersion: 1,
        key: 'coffee',
        label: 'Coffee',
        color: '#6f4e37',
        icon: 'coffee',
      }),
    );
    await assertFails(
      setDoc(doc(denverAdmin, 'tenants/boulder/campaigns/hijack'), {
        schemaVersion: 1,
        locationId: 'loc-boulder',
        locationSlug: 'boulder-bakery',
        name: 'Hijack',
        code: 'hijack',
        active: true,
      }),
    );

    // Arbitrary top-level collections are strictly denied
    await assertFails(getDoc(doc(denverAdmin, 'locations/global-leak')));
    await assertFails(setDoc(doc(denverAdmin, 'locations/global-leak'), { name: 'Leak' }));
  });
});

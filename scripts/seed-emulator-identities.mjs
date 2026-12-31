#!/usr/bin/env node
// Seeds 5 distinct dev personas across 2 completely unrelated tenants/domains
// into the local Firebase Auth Emulator so developers can switch roles and
// verify strict multi-tenant isolation honestly:
//
//   - Site Owner:            steward@alwaysmap.org      (super_admin)
//   - Denver Org Admin:      admin@denvercoalition.org  (tenant_admin, denver)
//   - Denver Member Owner:   owner@dirtcoffee.org       (business_owner, denver)
//   - Portland Org Admin:    admin@portlandarts.net     (tenant_admin, portland-arts)
//   - Portland Member Owner: owner@rosecityprint.net    (business_owner, portland-arts)
//
// Usage:
//   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 pnpm emulators:seed

import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const DEV_IDENTITIES = [
  {
    uid: 'dev-site-owner',
    email: 'steward@alwaysmap.org',
    password: 'dev-password-123',
    displayName: 'Site Owner',
    claims: { role: 'super_admin' },
  },
  {
    uid: 'dev-denver-admin',
    email: 'admin@denvercoalition.org',
    password: 'dev-password-123',
    displayName: 'Denver Organization Admin',
    claims: { role: 'tenant_admin', tenantId: 'denver' },
  },
  {
    uid: 'dev-denver-owner',
    email: 'owner@dirtcoffee.org',
    password: 'dev-password-123',
    displayName: 'Dirt Coffee Owner',
    claims: { role: 'business_owner', tenantId: 'denver' },
  },
  {
    uid: 'dev-portland-admin',
    email: 'admin@portlandarts.net',
    password: 'dev-password-123',
    displayName: 'Portland Arts Admin',
    claims: { role: 'tenant_admin', tenantId: 'portland-arts' },
  },
  {
    uid: 'dev-portland-owner',
    email: 'owner@rosecityprint.net',
    password: 'dev-password-123',
    displayName: 'Rose City Print Owner',
    claims: { role: 'business_owner', tenantId: 'portland-arts' },
  },
];

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error(
    'Refusing to seed identities without FIREBASE_AUTH_EMULATOR_HOST set (safety guard against touching production).',
  );
  process.exit(1);
}

const projectId = process.env.GCLOUD_PROJECT || 'demo-sib-local';
if (getApps().length === 0) {
  initializeApp({ projectId });
}

const auth = getAuth();

for (const person of DEV_IDENTITIES) {
  try {
    await auth.getUser(person.uid);
    await auth.updateUser(person.uid, {
      email: person.email,
      displayName: person.displayName,
    });
  } catch {
    await auth.createUser({
      uid: person.uid,
      email: person.email,
      password: person.password,
      displayName: person.displayName,
      emailVerified: true,
    });
  }
  await auth.setCustomUserClaims(person.uid, person.claims);
  console.log(`Seeded ${person.displayName} <${person.email}> -> ${JSON.stringify(person.claims)}`);
}

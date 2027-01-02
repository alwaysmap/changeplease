// Singleton AdminStore accessor for Astro SSR pages and API routes.
//
// In offline/fixture mode (`USE_FIXTURES=1`), lazily seeds two completely
// unrelated tenants on distinct domains so developers and E2E tests can verify
// strict multi-tenant isolation honestly:
//   - `denver`        (listedPublicly: true,  denvercoalition.org, CO)
//   - `portland-arts` (listedPublicly: false, portlandarts.net,    OR)

import { DEFAULT_TENANT_ID } from '../../lib/tenant-slugs';
import { dataSource } from '../index';
import { createMemoryAdminStore, type AdminStore } from './store';

let storePromise: Promise<AdminStore> | null = null;

export async function getAdminStore(): Promise<AdminStore> {
  if (!storePromise) {
    storePromise = (async () => {
      if (process.env.EMPTY_SEED === '1') {
        return createMemoryAdminStore();
      }

      const [locations, types] = await Promise.all([
        dataSource.fetchLocations(DEFAULT_TENANT_ID),
        dataSource.fetchTypes(DEFAULT_TENANT_ID),
      ]);
      // Assign the first fixture location to the demo business owner so
      // offline portal testing has an immediately editable listing.
      const seededLocations = locations.map((loc, idx) =>
        idx === 0 && !loc.ownerUid ? { ...loc, ownerUid: 'demo-owner-1' } : loc,
      );

      const store = createMemoryAdminStore({
        seed: {
          tenantId: DEFAULT_TENANT_ID,
          locations: seededLocations,
          types,
        },
      });

      await store.updateTenantSettings(DEFAULT_TENANT_ID, {
        displayName: 'Denver Social Impact Coalition',
        listedPublicly: true,
        aboutText:
          'A regional coalition of Denver-area social enterprises, nonprofits, and community organizations.',
        websiteUrl: 'https://denvercoalition.org/',
      });

      // Second completely unrelated tenant on a different domain & state (unlisted by default)
      await store.updateTenantSettings('portland-arts', {
        displayName: 'Portland Community Arts Alliance',
        mode: 'coalition',
        defaultCenter: { lat: 45.5152, lng: -122.6784 },
        defaultZoom: 12,
        listedPublicly: false,
        aboutText:
          'An independent Portland network of nonprofit print shops, community studios, and tool libraries.',
        websiteUrl: 'https://portlandarts.net/',
      });

      await store.upsertType('portland-arts', {
        key: 'community-studio',
        label: 'Community Studio',
        color: '#2563eb',
        icon: 'hands',
      });

      await store.upsertLocation('portland-arts', {
        id: 'pdx-loc-1',
        name: 'Rose City Print Collective',
        address: '412 SE Morrison St',
        city: 'Portland',
        state: 'OR',
        lat: 45.5172,
        lng: -122.6615,
        website: 'https://rosecityprint.net/',
        mission: 'Nonprofit screen-printing studio offering paid youth apprenticeships.',
        type: 'community-studio',
        status: 'Approved',
        ownerUid: 'demo-owner-portland-arts',
      });

      await store.upsertLocation('portland-arts', {
        id: 'pdx-loc-2',
        name: 'Willamette Tool Library',
        address: '2108 NE Alberta St',
        city: 'Portland',
        state: 'OR',
        lat: 45.5589,
        lng: -122.6442,
        website: 'https://portlandarts.net/tools',
        mission: 'Free community lending library of woodworking and repair tools.',
        type: 'community-studio',
        status: 'Approved',
      });

      // Live public fictional sample directory at `/example` (embedded on the landing page).
      // Strictly 100% fictional businesses with diverse categories, icons, colors, and logos.
      await store.updateTenantSettings('example', {
        displayName: 'Riverbend Community Network',
        mode: 'coalition',
        defaultCenter: { lat: 43.0731, lng: -89.4012 },
        defaultZoom: 12,
        listedPublicly: true,
        aboutText:
          'A fictional example directory demonstrating how local coalitions and mission-driven businesses appear on an interactive community map.',
        websiteUrl: 'https://example.org/',
      });

      await store.upsertType('example', {
        key: 'coffee-shop',
        label: 'Coffee Shop',
        color: '#5d4037',
        icon: 'coffee',
      });
      await store.upsertType('example', {
        key: 'bakery',
        label: 'Bakery',
        color: '#b45309',
        icon: 'bakery',
      });
      await store.upsertType('example', {
        key: 'community-kitchen',
        label: 'Community Kitchen',
        color: '#c2410c',
        icon: 'restaurant',
      });
      await store.upsertType('example', {
        key: 'youth-hub',
        label: 'Bookshop & Learning',
        color: '#2563eb',
        icon: 'book',
      });
      await store.upsertType('example', {
        key: 'green-coop',
        label: 'Urban Farm & Reuse',
        color: '#15803d',
        icon: 'leaf',
      });
      await store.upsertType('example', {
        key: 'social-enterprise',
        label: 'Fair-Trade Goods',
        color: '#7c3aed',
        icon: 'shop',
      });
      await store.upsertType('example', {
        key: 'maker-studio',
        label: 'Maker & Repair Studio',
        color: '#0f766e',
        icon: 'hands',
      });
      await store.upsertType('example', {
        key: 'thrift-reuse',
        label: 'Thrift & Reuse',
        color: '#be185d',
        icon: 'bag',
      });
      await store.upsertType('example', {
        key: 'arts-culture',
        label: 'Arts & Print Co-op',
        color: '#9333ea',
        icon: 'sparkle',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-1',
        name: 'Harbor & Hearth Roasters',
        address: '214 State St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0747,
        lng: -89.3895,
        website: 'https://example.org/',
        mission:
          'Fictional neighborhood coffee roastery and paid 16-week barista apprenticeship supporting adults rebuilding careers after housing insecurity.',
        populationsServed: ['Job Seekers', 'Reentry'],
        hiringModel: 'Paid 16-week barista & roasting fellowship',
        photo: { url: 'https://placehold.co/1200x630/5d4037/ffffff/png?text=Harbor+%26+Hearth+Roasters' },
        type: 'coffee-shop',
        types: ['coffee-shop', 'community-kitchen'],
        featured: true,
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-2',
        name: 'Northside Tool & Bike Co-op',
        address: '1120 Williamson St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0802,
        lng: -89.3668,
        website: 'https://example.org/',
        mission:
          'Fictional community workshop offering affordable bicycle repairs, tool lending, and paid youth mechanic apprenticeships.',
        populationsServed: ['Youth', 'Neighbors'],
        hiringModel: 'Youth apprenticeship & cooperative ownership',
        photo: { url: 'https://placehold.co/1200x630/0f766e/ffffff/png?text=Northside+Bike+Co-op' },
        type: 'maker-studio',
        types: ['maker-studio', 'green-coop'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-3',
        name: 'Meadowbrook Bookshop & Studio',
        address: '805 S Park St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0585,
        lng: -89.4018,
        website: 'https://example.org/',
        mission:
          'Fictional community bookstore and after-school design studio providing paid mentorship and first jobs for local teens.',
        populationsServed: ['Youth'],
        hiringModel: 'Paid teen employment & mentorship',
        photo: { url: 'https://placehold.co/1200x630/2563eb/ffffff/png?text=Meadowbrook+Bookshop' },
        type: 'youth-hub',
        types: ['youth-hub'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-4',
        name: 'Loom & Thread Goods',
        address: '1840 Monroe St',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0654,
        lng: -89.4176,
        website: 'https://example.org/',
        mission:
          'Fictional fair-wage textile studio and boutique employing refugee and newcomer artisans.',
        populationsServed: ['Refugees & Newcomers'],
        hiringModel: 'Living-wage cooperative employment',
        photo: { url: 'https://placehold.co/1200x630/7c3aed/ffffff/png?text=Loom+%26+Thread+Goods' },
        type: 'social-enterprise',
        types: ['social-enterprise', 'maker-studio'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-5',
        name: 'Cedar Grove Urban Farm',
        address: '2410 Atwood Ave',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0955,
        lng: -89.3365,
        website: 'https://example.org/',
        mission:
          'Fictional neighborhood farm stand and greenhouse growing fresh produce with paid seasonal jobs for veterans and families.',
        populationsServed: ['Veterans', 'Families'],
        hiringModel: 'Seasonal transitional employment',
        photo: { url: 'https://placehold.co/1200x630/15803d/ffffff/png?text=Cedar+Grove+Urban+Farm' },
        type: 'green-coop',
        types: ['green-coop'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-6',
        name: 'Sunrise Crumb Bakery',
        address: '1512 Rimrock Rd',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0462,
        lng: -89.3915,
        website: 'https://example.org/',
        mission:
          'Fictional sourdough bakery and pastry training kitchen creating permanent culinary careers for people in recovery.',
        populationsServed: ['Recovery', 'Job Seekers'],
        hiringModel: 'Direct hire with on-the-job coaching',
        photo: { url: 'https://placehold.co/1200x630/b45309/ffffff/png?text=Sunrise+Crumb+Bakery' },
        type: 'bakery',
        types: ['bakery', 'coffee-shop'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-7',
        name: 'Common Table Kitchen',
        address: '4320 University Ave',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0762,
        lng: -89.4595,
        website: 'https://example.org/',
        mission:
          'Fictional neighborhood lunch counter and catering social enterprise offering culinary certificates and job placement.',
        populationsServed: ['Reentry', 'Job Seekers'],
        hiringModel: 'Transitional culinary training',
        photo: { url: 'https://placehold.co/1200x630/c2410c/ffffff/png?text=Common+Table+Kitchen' },
        type: 'community-kitchen',
        types: ['community-kitchen'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-8',
        name: 'Willow Creek Ceramic Works',
        address: '3910 Cottage Grove Rd',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0842,
        lng: -89.3185,
        website: 'https://example.org/',
        mission:
          'Fictional inclusive pottery studio and gift shop providing supportive studio employment for adults with disabilities.',
        populationsServed: ['Disability Employment'],
        hiringModel: 'Inclusive direct hire',
        photo: { url: 'https://placehold.co/1200x630/0f766e/ffffff/png?text=Willow+Creek+Ceramics' },
        type: 'maker-studio',
        types: ['maker-studio', 'social-enterprise'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-9',
        name: 'Bridgewater Thrift & Vintage',
        address: '5115 Mineral Point Rd',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0608,
        lng: -89.4715,
        website: 'https://example.org/',
        mission:
          'Fictional community thrift boutique funding paid retail leadership training and circular-economy textile sorting.',
        populationsServed: ['Families', 'Job Seekers'],
        hiringModel: 'Paid retail training & store management track',
        photo: { url: 'https://placehold.co/1200x630/be185d/ffffff/png?text=Bridgewater+Thrift' },
        type: 'thrift-reuse',
        types: ['thrift-reuse', 'social-enterprise'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-10',
        name: 'Lantern Light Print & Zine Co-op',
        address: '1640 Packers Ave',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0952,
        lng: -89.3595,
        website: 'https://example.org/',
        mission:
          'Fictional screen-printing and community publishing collective offering paid studio fellowships for emerging local artists.',
        populationsServed: ['Youth', 'Neighbors'],
        hiringModel: 'Worker-owned cooperative with paid youth fellowships',
        photo: { url: 'https://placehold.co/1200x630/9333ea/ffffff/png?text=Lantern+Light+Print' },
        type: 'arts-culture',
        types: ['arts-culture', 'maker-studio'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-11',
        name: 'Oakhaven Espresso & Tea House',
        address: '2618 Fish Hatchery Rd',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0385,
        lng: -89.4145,
        website: 'https://example.org/',
        mission:
          'Fictional neighborhood espresso and tea bar pairing paid barista apprenticeships with workplace language coaching for newcomers.',
        populationsServed: ['Refugees & Newcomers'],
        hiringModel: 'Paid hospitality & English-at-work fellowship',
        photo: { url: 'https://placehold.co/1200x630/5d4037/ffffff/png?text=Oakhaven+Espresso' },
        type: 'coffee-shop',
        types: ['coffee-shop', 'bakery'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-12',
        name: 'Solstice Hearth Pizzeria',
        address: '2810 N Sherman Ave',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.1125,
        lng: -89.3622,
        website: 'https://example.org/',
        mission:
          'Fictional wood-fired neighborhood pizzeria offering fair-chance kitchen careers, mentorship, and culinary credentials.',
        populationsServed: ['Reentry', 'Youth'],
        hiringModel: 'Fair-chance kitchen careers & culinary mentorship',
        photo: { url: 'https://placehold.co/1200x630/c2410c/ffffff/png?text=Solstice+Hearth+Pizza' },
        type: 'community-kitchen',
        types: ['community-kitchen'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-13',
        name: 'Prairie Seed Market & Refillery',
        address: '1510 Verona Rd',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0485,
        lng: -89.4525,
        website: 'https://example.org/',
        mission:
          'Fictional zero-waste neighborhood pantry and refill shop creating living-wage cooperative grocery jobs.',
        populationsServed: ['Neighbors', 'Job Seekers'],
        hiringModel: 'Living-wage cooperative employment',
        photo: { url: 'https://placehold.co/1200x630/15803d/ffffff/png?text=Prairie+Seed+Market' },
        type: 'green-coop',
        types: ['green-coop', 'social-enterprise'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-14',
        name: 'Second Chapter Books & Vinyl',
        address: '2742 University Ave',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0752,
        lng: -89.4342,
        website: 'https://example.org/',
        mission:
          'Fictional used bookshop and listening room providing inclusive employment and supportive scheduling for adults with disabilities.',
        populationsServed: ['Disability Employment', 'Youth'],
        hiringModel: 'Inclusive part-time & full-time retail roles',
        photo: { url: 'https://placehold.co/1200x630/2563eb/ffffff/png?text=Second+Chapter+Books' },
        type: 'youth-hub',
        types: ['youth-hub', 'thrift-reuse'],
        status: 'Approved',
      });

      await store.upsertLocation('example', {
        id: 'example-loc-15',
        name: 'Copper Kettle Soup & Sourdough',
        address: '4405 Monona Dr',
        city: 'Riverbend',
        state: 'WI',
        lat: 43.0645,
        lng: -89.3265,
        website: 'https://example.org/',
        mission:
          'Fictional neighborhood bakery and soup counter running a paid 12-week culinary and bread-baking placement program for veterans.',
        populationsServed: ['Veterans', 'Recovery'],
        hiringModel: 'Paid 12-week bakery & kitchen placement program',
        photo: { url: 'https://placehold.co/1200x630/b45309/ffffff/png?text=Copper+Kettle+Sourdough' },
        type: 'bakery',
        types: ['bakery', 'community-kitchen'],
        status: 'Approved',
      });

      return store;
    })().catch((err) => {
      storePromise = null;
      throw err;
    });
  }
  return storePromise;
}

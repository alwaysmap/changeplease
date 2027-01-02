import { describe, expect, it } from 'vitest';
import {
  buildAdminActionSummary,
  collectPublicDirectoryBusinesses,
  filterPublicDirectoryBusinesses,
} from './admin-dashboard';
import type { Location, Tenant } from '../services/schemas';
import { LocationSchema } from '../services/schemas';

const makeTenant = (overrides: Partial<Tenant>): Tenant => ({
  schemaVersion: 1,
  slug: 'denver',
  displayName: 'Denver Coalition',
  mode: 'coalition',
  defaultCenter: { lat: 39.7392, lng: -104.9903 },
  defaultZoom: 11,
  releaseChannel: 'stable',
  listedPublicly: true,
  aboutText: '',
  websiteUrl: null,
  heroGraphic: null,
  createdAt: null,
  ...overrides,
});

const makeLocation = (overrides: Partial<Location>): Location =>
  LocationSchema.parse({
    schemaVersion: 1,
    id: 'loc-1',
    name: 'Sunrise Coffee',
    slug: 'sunrise-coffee',
    type: 'coffee-shop',
    types: ['coffee-shop'],
    address: '100 Main St',
    city: 'Denver',
    state: 'CO',
    lat: 39.74,
    lng: -104.99,
    website: null,
    status: 'Approved',
    mission: 'Youth barista training.',
    populationsServed: [],
    hiringModel: '',
    photo: null,
    featured: false,
    lastModified: null,
    ownerUids: [],
    ...overrides,
  });

describe('collectPublicDirectoryBusinesses', () => {
  it('collects active public businesses from other public tenants and excludes already-added ones', () => {
    const tenants = [
      makeTenant({ slug: 'denver', displayName: 'Denver Coalition', listedPublicly: true }),
      makeTenant({ slug: 'boulder', displayName: 'Boulder Collective', listedPublicly: true }),
      makeTenant({ slug: 'private-org', displayName: 'Private Org', listedPublicly: false }),
    ];

    const locationsByTenant: Record<string, Location[]> = {
      denver: [makeLocation({ id: 'd1', name: 'Sunrise Coffee', slug: 'sunrise-coffee' })],
      boulder: [
        makeLocation({
          id: 'b1',
          name: 'Sunrise Coffee',
          slug: 'sunrise-coffee',
          city: 'Boulder',
        }),
        makeLocation({
          id: 'b2',
          name: 'Mountain Bakery',
          slug: 'mountain-bakery',
          type: 'bakery',
          types: ['bakery', 'community'],
          city: 'Boulder',
        }),
        makeLocation({
          id: 'b3',
          name: 'Hidden Shop',
          slug: 'hidden-shop',
          status: 'Hidden',
          city: 'Boulder',
        }),
      ],
      'private-org': [
        makeLocation({ id: 'p1', name: 'Secret Cafe', slug: 'secret-cafe', city: 'Austin' }),
      ],
    };

    const result = collectPublicDirectoryBusinesses({
      currentTenantId: 'denver',
      currentLocations: locationsByTenant.denver,
      publicTenants: tenants.filter((t) => t.listedPublicly),
      locationsByTenant,
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      sourceTenantId: 'boulder',
      sourceTenantName: 'Boulder Collective',
      name: 'Mountain Bakery',
      slug: 'mountain-bakery',
      city: 'Boulder',
      types: ['bakery', 'community'],
    });
  });

  it('filters public directory businesses by name, city, or category tag', () => {
    const items = [
      {
        id: 'b2',
        sourceTenantId: 'boulder',
        sourceTenantName: 'Boulder Collective',
        name: 'Mountain Bakery',
        slug: 'mountain-bakery',
        type: 'bakery',
        types: ['bakery', 'community'],
        address: '200 Pearl St',
        city: 'Boulder',
        state: 'CO',
        lat: 40.015,
        lng: -105.27,
        mission: 'Artisan bread with second-chance hiring.',
      },
      {
        id: 'm1',
        sourceTenantId: 'madison',
        sourceTenantName: 'Madison Hub',
        name: 'Lakeside Bikes',
        slug: 'lakeside-bikes',
        type: 'retail',
        types: ['retail'],
        address: '10 State St',
        city: 'Madison',
        state: 'WI',
        lat: 43.073,
        lng: -89.4,
        mission: 'Neighborhood bike repair.',
      },
    ];

    expect(filterPublicDirectoryBusinesses(items, '')).toHaveLength(2);
    expect(filterPublicDirectoryBusinesses(items, 'bakery').map((i) => i.slug)).toEqual([
      'mountain-bakery',
    ]);
    expect(filterPublicDirectoryBusinesses(items, 'madison').map((i) => i.slug)).toEqual([
      'lakeside-bikes',
    ]);
    expect(filterPublicDirectoryBusinesses(items, 'community').map((i) => i.slug)).toEqual([
      'mountain-bakery',
    ]);
  });
});

describe('buildAdminActionSummary', () => {
  it('computes upfront action item counts and plain-English summary', () => {
    expect(buildAdminActionSummary({ pendingJoinRequests: 0, pendingDrafts: 0 })).toEqual({
      total: 0,
      hasActions: false,
      headline: 'All caught up',
      detail: 'No pending approvals or join requests right now.',
    });

    expect(buildAdminActionSummary({ pendingJoinRequests: 2, pendingDrafts: 1 })).toEqual({
      total: 3,
      hasActions: true,
      headline: '3 items need your review',
      detail: '2 business join requests · 1 business edit',
    });

    expect(buildAdminActionSummary({ pendingJoinRequests: 0, pendingDrafts: 1 })).toEqual({
      total: 1,
      hasActions: true,
      headline: '1 item needs your review',
      detail: '1 business edit',
    });

    expect(buildAdminActionSummary({ pendingJoinRequests: 1, pendingDrafts: 2 })).toEqual({
      total: 3,
      hasActions: true,
      headline: '3 items need your review',
      detail: '1 business join request · 2 business edits',
    });
  });
});

describe('tabs and dialog helpers', () => {
  it('wires click and arrow-key tab switching plus dialog backdrop light dismiss', async () => {
    const { initTabs, wireDialogLightDismiss } = await import('./tabs');

    type Listener = (ev: { key?: string; target?: unknown; preventDefault?: () => void }) => void;
    const makeEl = (attrs: Record<string, string> = {}) => {
      const listeners: Record<string, Listener[]> = {};
      return {
        attrs: { ...attrs },
        dataset: { tabPanel: attrs['data-tab-panel'] ?? '' },
        tabIndex: 0,
        hidden: false,
        focused: false,
        scrolled: false,
        closedWith: null as string | null,
        setAttribute(k: string, v: string) {
          this.attrs[k] = v;
        },
        addEventListener(type: string, fn: Listener) {
          (listeners[type] ??= []).push(fn);
        },
        dispatch(type: string, ev: { key?: string; target?: unknown; preventDefault?: () => void } = {}) {
          for (const fn of listeners[type] ?? []) fn(ev);
        },
        scrollIntoView() {
          this.scrolled = true;
        },
        focus() {
          this.focused = true;
        },
        close(val: string) {
          this.closedWith = val;
        },
      };
    };

    const tab1 = makeEl({ 'data-tab-panel': 'p1' });
    const tab2 = makeEl({ 'data-tab-panel': 'p2' });
    const panel1 = makeEl();
    const panel2 = makeEl();
    panel2.hidden = true;

    const tablist = {
      querySelectorAll: () => [tab1, tab2],
    };
    const container = {
      dataset: {} as Record<string, string>,
      querySelector(sel: string) {
        if (sel === '[role="tablist"]') return tablist;
        if (sel === '#p1') return panel1;
        if (sel === '#p2') return panel2;
        return null;
      },
    };
    const root = {
      querySelectorAll: () => [container],
    } as unknown as ParentNode;

    const origCss = globalThis.CSS;
    (globalThis as unknown as { CSS: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
    try {
      initTabs(root);
      expect(container.dataset.tabsReady).toBe('1');
      tab2.dispatch('click');
      expect(tab2.attrs['aria-selected']).toBe('true');
      expect(tab1.attrs['aria-selected']).toBe('false');
      expect(panel1.hidden).toBe(true);
      expect(panel2.hidden).toBe(false);

      let prevented = false;
      tab2.dispatch('keydown', { key: 'ArrowLeft', preventDefault: () => { prevented = true; } });
      expect(prevented).toBe(true);
      expect(tab1.focused).toBe(true);
      expect(panel1.hidden).toBe(false);

      tab1.dispatch('keydown', { key: 'ArrowRight', preventDefault: () => {} });
      expect(tab2.focused).toBe(true);

      tab2.dispatch('keydown', { key: 'Home', preventDefault: () => {} });
      expect(tab1.attrs['aria-selected']).toBe('true');

      tab1.dispatch('keydown', { key: 'End', preventDefault: () => {} });
      expect(tab2.attrs['aria-selected']).toBe('true');
    } finally {
      (globalThis as unknown as { CSS: typeof origCss }).CSS = origCss;
    }

    const dlg = makeEl();
    wireDialogLightDismiss(null);
    wireDialogLightDismiss(dlg as unknown as HTMLDialogElement);
    dlg.dispatch('click', { target: {} });
    expect(dlg.closedWith).toBeNull();
    dlg.dispatch('click', { target: dlg });
    expect(dlg.closedWith).toBe('backdrop');
  });

  it('hydrates portal tabs in a dedicated script decoupled from the heavy MapLibre bundle', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const portal = readFileSync(
      join(process.cwd(), 'src/pages/[tenant]/portal/index.astro'),
      'utf8',
    );
    const scripts = Array.from(portal.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)).map(
      (m) => m[1],
    );
    const tabScripts = scripts.filter((body) => body.includes('initTabs('));
    expect(tabScripts.length).toBeGreaterThanOrEqual(1);
    for (const body of tabScripts) {
      expect(body).not.toContain('maplibre-gl');
    }
  });
});


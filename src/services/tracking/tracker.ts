// Pluggable, zero-coupon, zero-cookie, zero-PII QR & event campaign tracker.
//
// Isolated behind the `CampaignTracker` interface so the built-in counter
// adapter can be swapped via `CAMPAIGN_TRACKER=memory|noop|<future-adapter>`
// without touching UI or core directory code.

import { resolveTenantId } from '../../lib/tenant-slugs';

export type OutboundClickKind = 'directions' | 'website';

export interface CampaignStatEntry {
  scans: number;
  outboundClicks: number;
  dailyScans: Record<string, number>;
}

export interface BusinessTrafficSummary {
  totalScans: number;
  outboundDirections: number;
  outboundWebsite: number;
  byCampaign: Record<string, CampaignStatEntry>;
}

export interface CampaignTracker {
  recordScan(
    tenantId: string,
    campaignId: string,
    locationId: string,
    day?: string,
  ): Promise<void>;
  recordOutboundClick(
    tenantId: string,
    locationId: string,
    kind: OutboundClickKind,
    campaignId?: string,
  ): Promise<void>;
  getBusinessSummary(tenantId: string, locationId: string): Promise<BusinessTrafficSummary>;
}

function emptySummary(): BusinessTrafficSummary {
  return {
    totalScans: 0,
    outboundDirections: 0,
    outboundWebsite: 0,
    byCampaign: {},
  };
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createNoopCampaignTracker(): CampaignTracker {
  return {
    async recordScan() {},
    async recordOutboundClick() {},
    async getBusinessSummary() {
      return emptySummary();
    },
  };
}

export interface MemoryCampaignTrackerOptions {
  maxBuckets?: number;
  maxDays?: number;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pruneDailyScans(dailyScans: Record<string, number>, maxDays: number): void {
  const keys = Object.keys(dailyScans);
  if (keys.length <= maxDays) return;
  keys.sort();
  const excess = keys.length - maxDays;
  for (let i = 0; i < excess; i++) {
    delete dailyScans[keys[i]!];
  }
}

export function createMemoryCampaignTracker(
  options: MemoryCampaignTrackerOptions = {},
): CampaignTracker {
  // Keyed strictly by `${tenantId}:${locationId}` for cross-tenant isolation.
  const store = new Map<string, BusinessTrafficSummary>();
  const maxBuckets = options.maxBuckets ?? 2000;
  const maxDays = options.maxDays ?? 365;

  function getOrCreate(rawTenantId: string, locationId: string): BusinessTrafficSummary {
    const tenantId = resolveTenantId(rawTenantId);
    const key = `${tenantId}:${locationId}`;
    let entry = store.get(key);
    if (entry) {
      // Refresh LRU order
      store.delete(key);
      store.set(key, entry);
      return entry;
    }
    entry = emptySummary();
    store.set(key, entry);
    while (store.size > maxBuckets) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      store.delete(oldestKey);
    }
    return entry;
  }

  function getOrCreateCampaign(
    summary: BusinessTrafficSummary,
    campaignId: string,
  ): CampaignStatEntry {
    let camp = summary.byCampaign[campaignId];
    if (!camp) {
      camp = { scans: 0, outboundClicks: 0, dailyScans: {} };
      summary.byCampaign[campaignId] = camp;
    }
    return camp;
  }

  return {
    async recordScan(
      tenantId: string,
      campaignId: string,
      locationId: string,
      day: string = todayKey(),
    ): Promise<void> {
      const safeDay = DAY_KEY_RE.test(day) ? day : todayKey();
      const summary = getOrCreate(tenantId, locationId);
      summary.totalScans += 1;
      const camp = getOrCreateCampaign(summary, campaignId);
      camp.scans += 1;
      camp.dailyScans[safeDay] = (camp.dailyScans[safeDay] ?? 0) + 1;
      pruneDailyScans(camp.dailyScans, maxDays);
    },

    async recordOutboundClick(
      tenantId: string,
      locationId: string,
      kind: OutboundClickKind,
      campaignId?: string,
    ): Promise<void> {
      const summary = getOrCreate(tenantId, locationId);
      if (kind === 'directions') {
        summary.outboundDirections += 1;
      } else {
        summary.outboundWebsite += 1;
      }
      if (campaignId) {
        const camp = getOrCreateCampaign(summary, campaignId);
        camp.outboundClicks += 1;
      }
    },

    async getBusinessSummary(
      tenantId: string,
      locationId: string,
    ): Promise<BusinessTrafficSummary> {
      const resolved = resolveTenantId(tenantId);
      const existing = store.get(`${resolved}:${locationId}`);
      if (!existing) return emptySummary();
      return {
        totalScans: existing.totalScans,
        outboundDirections: existing.outboundDirections,
        outboundWebsite: existing.outboundWebsite,
        byCampaign: Object.fromEntries(
          Object.entries(existing.byCampaign).map(([k, v]) => [
            k,
            { ...v, dailyScans: { ...v.dailyScans } },
          ]),
        ),
      };
    },
  };
}

export function createCampaignTracker(
  env: Record<string, string | undefined> = process.env,
): CampaignTracker {
  const mode = (env.CAMPAIGN_TRACKER ?? 'memory').trim().toLowerCase();
  if (mode === 'noop') return createNoopCampaignTracker();
  return createMemoryCampaignTracker();
}

export const campaignTracker: CampaignTracker = createCampaignTracker();

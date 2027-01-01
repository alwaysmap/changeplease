// Pluggable, zero-coupon, zero-cookie, zero-PII QR & event campaign tracker.
//
// Isolated behind the `CampaignTracker` interface so the built-in counter
// adapter can be swapped via `CAMPAIGN_TRACKER=memory|noop|<future-adapter>`
// without touching UI or core directory code.
//
// Anti-gaming protections (still zero cookies & zero stored PII):
//   1. Filters known bots, crawlers, link-previewers, and browser prefetches.
//   2. Deduplicates repeated scans per salted SHA-256(salt + tenant + campaign +
//      client IP + User-Agent) over a bounded rolling window (default 1 hour).

import { createHash, randomBytes } from 'node:crypto';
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

export interface RecordScanOptions {
  /** Non-reversible salted hash for rolling-window deduplication. */
  fingerprint?: string;
  /** Optional timestamp override (ms) for deterministic unit testing. */
  nowMs?: number;
}

export interface CampaignTracker {
  recordScan(
    tenantId: string,
    campaignId: string,
    locationId: string,
    day?: string,
    options?: RecordScanOptions,
  ): Promise<void>;
  recordOutboundClick(
    tenantId: string,
    locationId: string,
    kind: OutboundClickKind,
    campaignId?: string,
  ): Promise<void>;
  getBusinessSummary(tenantId: string, locationId: string): Promise<BusinessTrafficSummary>;
}

const BOT_UA_RE =
  /bot|crawler|spider|slurp|facebookexternalhit|linkedinbot|slackbot|discordbot|whatsapp|twitterbot|telegrambot|applebot|curl\/|wget\/|python-requests|go-http-client/i;

/**
 * Returns true if the request looks like a crawler, social link-preview bot,
 * or browser prefetch that should not inflate real QR scan counts.
 */
export function isAutomatedScanRequest(headers: Headers): boolean {
  const purpose = (
    headers.get('sec-purpose') ||
    headers.get('purpose') ||
    headers.get('x-purpose') ||
    ''
  ).toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('prerender') || purpose.includes('preview')) {
    return true;
  }
  const ua = headers.get('user-agent') ?? '';
  if (!ua.trim()) return true;
  return BOT_UA_RE.test(ua);
}

/**
 * Extracts the originating client IP from reverse-proxy headers (Cloud Run sets
 * `x-forwarded-for`). Used only as an ephemeral input to a salted one-way hash.
 */
export function extractClientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

const PROCESS_SCAN_SALT = randomBytes(32).toString('hex');

/**
 * Computes a non-reversible salted SHA-256 fingerprint for privacy-preserving
 * QR scan deduplication (zero cookies, zero raw IP persistence).
 */
export function computeScanFingerprint(opts: {
  ip: string;
  userAgent: string;
  tenantId: string;
  campaignId: string;
  salt?: string;
}): string {
  const salt = opts.salt ?? PROCESS_SCAN_SALT;
  return createHash('sha256')
    .update(`${salt}|${opts.tenantId}|${opts.campaignId}|${opts.ip}|${opts.userAgent}`)
    .digest('hex');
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
  /** Rolling window (ms) during which repeat scans from the same fingerprint are ignored. Default: 1 hour. */
  dedupWindowMs?: number;
  /** Maximum bounded number of dedup fingerprints retained in memory. Default: 10,000. */
  maxDedupEntries?: number;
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
  // Bounded fingerprint -> expiresAtMs map for rolling-window scan dedup.
  const recentScans = new Map<string, number>();
  const maxBuckets = options.maxBuckets ?? 2000;
  const maxDays = options.maxDays ?? 365;
  const dedupWindowMs = options.dedupWindowMs ?? 60 * 60 * 1000;
  const maxDedupEntries = options.maxDedupEntries ?? 10_000;

  function isDuplicateFingerprint(fingerprint: string, nowMs: number): boolean {
    if (dedupWindowMs <= 0) return false;
    const expiresAt = recentScans.get(fingerprint);
    if (expiresAt !== undefined && expiresAt > nowMs) {
      return true;
    }
    if (expiresAt !== undefined) {
      recentScans.delete(fingerprint);
    }
    recentScans.set(fingerprint, nowMs + dedupWindowMs);
    while (recentScans.size > maxDedupEntries) {
      const oldestKey = recentScans.keys().next().value;
      if (oldestKey === undefined) break;
      recentScans.delete(oldestKey);
    }
    return false;
  }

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
      scanOpts?: RecordScanOptions,
    ): Promise<void> {
      if (scanOpts?.fingerprint) {
        const nowMs = scanOpts.nowMs ?? Date.now();
        if (isDuplicateFingerprint(scanOpts.fingerprint, nowMs)) {
          return;
        }
      }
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

/**
 * Convenience helper for SSR routes: ignores automated bots/prefetchers and
 * deduplicates repeated scans per device/campaign over the rolling window.
 */
export async function recordVerifiedScan(
  tracker: CampaignTracker,
  request: Request,
  tenantId: string,
  campaignId: string,
  locationId: string,
): Promise<void> {
  if (isAutomatedScanRequest(request.headers)) {
    return;
  }
  const fingerprint = computeScanFingerprint({
    ip: extractClientIp(request.headers),
    userAgent: request.headers.get('user-agent') ?? '',
    tenantId,
    campaignId,
  });
  await tracker.recordScan(tenantId, campaignId, locationId, undefined, { fingerprint });
}

export function createCampaignTracker(
  env: Record<string, string | undefined> = process.env,
): CampaignTracker {
  const mode = (env.CAMPAIGN_TRACKER ?? 'memory').trim().toLowerCase();
  if (mode === 'noop') return createNoopCampaignTracker();
  return createMemoryCampaignTracker();
}

export const campaignTracker: CampaignTracker = createCampaignTracker();

import { describe, expect, it } from 'vitest';
import {
  computeScanFingerprint,
  createCampaignTracker,
  createMemoryCampaignTracker,
  createNoopCampaignTracker,
  extractClientIp,
  isAutomatedScanRequest,
  recordVerifiedScan,
} from './tracker';

describe('Pluggable CampaignTracker (zero-coupon event & store rollup)', () => {
  it('rolls up scans and outbound clicks per business and per campaign within a tenant', async () => {
    const tracker = createMemoryCampaignTracker();

    await tracker.recordScan('denver', 'camp-counter', 'loc-1', '2026-12-30');
    await tracker.recordScan('denver', 'camp-counter', 'loc-1', '2026-12-30');
    await tracker.recordScan('denver', 'camp-market', 'loc-1', '2026-12-31');
    await tracker.recordOutboundClick('denver', 'loc-1', 'directions', 'camp-counter');
    await tracker.recordOutboundClick('denver', 'loc-1', 'website', 'camp-market');
    await tracker.recordOutboundClick('denver', 'loc-1', 'website');

    const summary = await tracker.getBusinessSummary('denver', 'loc-1');
    expect(summary.totalScans).toBe(3);
    expect(summary.outboundDirections).toBe(1);
    expect(summary.outboundWebsite).toBe(2);
    expect(summary.byCampaign['camp-counter']).toMatchObject({
      scans: 2,
      outboundClicks: 1,
    });
    expect(summary.byCampaign['camp-market']).toMatchObject({
      scans: 1,
      outboundClicks: 1,
    });
  });

  it('strictly isolates campaign stats across tenants', async () => {
    const tracker = createMemoryCampaignTracker();
    await tracker.recordScan('denver', 'camp-1', 'loc-1', '2026-12-30');
    await tracker.recordScan('boulder', 'camp-1', 'loc-1', '2026-12-30');
    await tracker.recordScan('boulder', 'camp-1', 'loc-1', '2026-12-30');

    expect((await tracker.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(1);
    expect((await tracker.getBusinessSummary('boulder', 'loc-1')).totalScans).toBe(2);
  });

  it('supports NoopCampaignTracker and CAMPAIGN_TRACKER env factory', async () => {
    const noop = createNoopCampaignTracker();
    await noop.recordScan('denver', 'camp-1', 'loc-1');
    await noop.recordOutboundClick('denver', 'loc-1', 'directions', 'camp-1');
    const summary = await noop.getBusinessSummary('denver', 'loc-1');
    expect(summary.totalScans).toBe(0);
    expect(summary.outboundDirections).toBe(0);

    const fromEnvNoop = createCampaignTracker({ CAMPAIGN_TRACKER: 'noop' });
    await fromEnvNoop.recordScan('denver', 'camp-1', 'loc-1');
    expect((await fromEnvNoop.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(0);

    const fromEnvMemory = createCampaignTracker({ CAMPAIGN_TRACKER: 'memory' });
    await fromEnvMemory.recordScan('denver', 'camp-1', 'loc-1');
    expect((await fromEnvMemory.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(1);
  });

  it('filters bots/prefetchers and deduplicates repeat scans within a rolling window without storing raw IPs', async () => {
    expect(
      isAutomatedScanRequest(new Headers({ 'user-agent': 'Slackbot-LinkExpanding 1.0' })),
    ).toBe(true);
    expect(
      isAutomatedScanRequest(new Headers({ 'user-agent': 'Mozilla/5.0', 'sec-purpose': 'prefetch' })),
    ).toBe(true);
    expect(isAutomatedScanRequest(new Headers({}))).toBe(true);
    expect(
      isAutomatedScanRequest(
        new Headers({ 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }),
      ),
    ).toBe(false);

    expect(
      extractClientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })),
    ).toBe('203.0.113.7');
    expect(extractClientIp(new Headers({ 'x-real-ip': '198.51.100.4' }))).toBe('198.51.100.4');
    expect(extractClientIp(new Headers({}))).toBe('unknown');

    const fp1 = computeScanFingerprint({
      ip: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      tenantId: 'denver',
      campaignId: 'camp-1',
      salt: 'unit-salt',
    });
    expect(fp1).not.toContain('203.0.113.7');
    expect(fp1).toHaveLength(64);

    const tracker = createMemoryCampaignTracker({ dedupWindowMs: 60_000, maxDedupEntries: 2 });
    await tracker.recordScan('denver', 'camp-1', 'loc-1', '2027-01-01', {
      fingerprint: fp1,
      nowMs: 1_000,
    });
    // Repeat within 1 minute is ignored
    await tracker.recordScan('denver', 'camp-1', 'loc-1', '2027-01-01', {
      fingerprint: fp1,
      nowMs: 30_000,
    });
    expect((await tracker.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(1);

    // After window expires, next scan counts again
    await tracker.recordScan('denver', 'camp-1', 'loc-1', '2027-01-01', {
      fingerprint: fp1,
      nowMs: 62_000,
    });
    expect((await tracker.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(2);

    // recordVerifiedScan ignores bots and deduplicates real browsers
    const botReq = new Request('https://esemaps.org/denver/location/cafe?c=camp-2', {
      headers: { 'user-agent': 'LinkedInBot/1.0' },
    });
    await recordVerifiedScan(tracker, botReq, 'denver', 'camp-2', 'loc-1');
    expect((await tracker.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(2);

    const humanReq = new Request('https://esemaps.org/denver/location/cafe?c=camp-2', {
      headers: {
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        'x-forwarded-for': '203.0.113.99',
      },
    });
    await recordVerifiedScan(tracker, humanReq, 'denver', 'camp-2', 'loc-1');
    await recordVerifiedScan(tracker, humanReq, 'denver', 'camp-2', 'loc-1');
    expect((await tracker.getBusinessSummary('denver', 'loc-1')).totalScans).toBe(3);
  });
});

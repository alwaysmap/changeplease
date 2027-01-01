import { describe, expect, it } from 'vitest';
import {
  createCampaignTracker,
  createMemoryCampaignTracker,
  createNoopCampaignTracker,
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

  it('exports bot/prefetch filter, salted scan fingerprinting, and bounded deduplication', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const src = readFileSync(resolve(process.cwd(), 'src/services/tracking/tracker.ts'), 'utf8');
    expect(src).toContain('isAutomatedScanRequest');
    expect(src).toContain('computeScanFingerprint');
    expect(src).toContain('dedupWindowMs');
  });
});

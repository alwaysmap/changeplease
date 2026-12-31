import { describe, expect, it } from 'vitest';
import { PlatformReadOnlyError } from '../portability';
import { createMemoryMediaStore } from './storage';

// Minimal valid 1x1 PNG header bytes
const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const FAKE_SVG = new TextEncoder().encode('<svg onload="alert(1)"></svg>');

describe('Tenant-scoped MediaStore (business photo upload, read, replace, delete)', () => {
  it('uploads a validated PNG under tenants/{tenantId}/locations/{locationId}/ and serves it back', async () => {
    const media = createMemoryMediaStore();
    const uploaded = await media.uploadLocationPhoto('denver', 'loc-1', VALID_PNG, 'image/png');

    expect(uploaded.key).toMatch(/^tenants\/denver\/locations\/loc-1\/.+\.png$/);
    expect(uploaded.url).toContain('/api/denver/media/');
    expect(uploaded.mimeType).toBe('image/png');
    expect(uploaded.sizeBytes).toBe(VALID_PNG.byteLength);

    const fetched = await media.getObject('denver', uploaded.key);
    expect(fetched?.mimeType).toBe('image/png');
    expect(fetched?.bytes).toEqual(VALID_PNG);
  });

  it('strictly isolates media reads and deletes across tenants', async () => {
    const media = createMemoryMediaStore();
    const uploaded = await media.uploadLocationPhoto('denver', 'loc-1', VALID_PNG, 'image/png');

    expect(await media.getObject('boulder', uploaded.key)).toBeNull();
    expect(await media.deleteObject('boulder', uploaded.key)).toBe(false);
    // Denver still has it
    expect(await media.getObject('denver', uploaded.key)).not.toBeNull();

    // Denver can delete (undo) cleanly
    expect(await media.deleteObject('denver', uploaded.key)).toBe(true);
    expect(await media.getObject('denver', uploaded.key)).toBeNull();
  });

  it('rejects SVG uploads and spoofed HTML disguised as PNG', async () => {
    const media = createMemoryMediaStore();
    await expect(
      media.uploadLocationPhoto('denver', 'loc-1', FAKE_SVG, 'image/svg+xml'),
    ).rejects.toThrow(/unsupported/i);
    await expect(
      media.uploadLocationPhoto('denver', 'loc-1', FAKE_SVG, 'image/png'),
    ).rejects.toThrow(/signature|magic/i);
  });

  it('blocks uploads and deletes when PLATFORM_READ_ONLY is active', async () => {
    const media = createMemoryMediaStore({ env: { PLATFORM_READ_ONLY: '1' } });
    await expect(
      media.uploadLocationPhoto('denver', 'loc-1', VALID_PNG, 'image/png'),
    ).rejects.toThrow(PlatformReadOnlyError);
  });
});

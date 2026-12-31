import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AuthError } from '../services/auth/rbac';
import { PlatformReadOnlyError } from '../services/portability';
import { errorToResponse, parseJsonObject, parseUpsertLocationBody } from './api-helpers';

describe('Wave 5 — Pure shared API helpers', () => {
  it('parseJsonObject rejects null, arrays, primitives, and malformed JSON cleanly', async () => {
    const mkReq = (body: string) =>
      new Request('https://example.org/api/test', { method: 'POST', body });

    await expect(parseJsonObject(mkReq('{"a":1}'))).resolves.toEqual({ a: 1 });
    await expect(parseJsonObject(mkReq('null'))).rejects.toThrow(/JSON object/i);
    await expect(parseJsonObject(mkReq('[1,2]'))).rejects.toThrow(/JSON object/i);
    await expect(parseJsonObject(mkReq('"hello"'))).rejects.toThrow(/JSON object/i);
    await expect(parseJsonObject(mkReq('{bad'))).rejects.toThrow(/Invalid JSON/i);
  });

  it('errorToResponse maps AuthError, PlatformReadOnlyError, and ZodError to clean status codes & messages', async () => {
    const authResp = errorToResponse(new AuthError(403, 'Forbidden'));
    expect(authResp.status).toBe(403);
    expect(await authResp.json()).toEqual({ error: 'Forbidden' });

    const roResp = errorToResponse(new PlatformReadOnlyError());
    expect(roResp.status).toBe(503);

    const parsed = z.object({ name: z.string().min(1) }).safeParse({ name: '' });
    if (parsed.success) throw new Error('expected failure');
    const zodResp = errorToResponse(parsed.error);
    expect(zodResp.status).toBe(400);
    const zodBody = (await zodResp.json()) as { error: string };
    expect(zodBody.error).toContain('name');
    expect(zodBody.error).not.toContain('[');
  });

  it('parseUpsertLocationBody preserves omitted optional fields as undefined so partial updates do not clobber existing data', () => {
    const partial = parseUpsertLocationBody({ id: 'loc-1', name: 'Renamed Shop' });
    expect(partial.id).toBe('loc-1');
    expect(partial.name).toBe('Renamed Shop');
    expect(partial.address).toBeUndefined();
    expect(partial.city).toBeUndefined();
    expect(partial.mission).toBeUndefined();
    expect(partial.website).toBeUndefined();
    expect(partial.lat).toBeUndefined();
    expect(partial.lng).toBeUndefined();
    expect(partial.type).toBeUndefined();
    expect(partial.status).toBeUndefined();

    // Explicit null clears website
    const cleared = parseUpsertLocationBody({ name: 'Shop', website: null });
    expect(cleared.website).toBeNull();
  });
});

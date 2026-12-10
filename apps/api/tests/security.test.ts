import { describe, expect, it } from 'vitest';
import { escapeRegex, hashPassword, signAccessToken, signRefreshToken, verifyAccessToken, verifyPassword, verifyRefreshToken } from '../src/utils/security';

describe('security utils', () => {
  it('hashes and verifies passwords', async () => {
    const h = await hashPassword('correct horse');
    expect(h).not.toContain('correct horse');
    expect(await verifyPassword('correct horse', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
  });
  it('keeps access and refresh tokens separate', () => {
    const a = signAccessToken('u1'), r = signRefreshToken('u1');
    expect(verifyAccessToken(a)).toBe('u1');
    expect(verifyRefreshToken(r)).toBe('u1');
    expect(verifyAccessToken(r)).toBeNull();
    expect(verifyRefreshToken(a)).toBeNull();
    expect(verifyAccessToken('garbage')).toBeNull();
  });
  it('escapes regex input', () => {
    expect(new RegExp(escapeRegex('a.b(c)*')).test('a.b(c)*')).toBe(true);
    expect(new RegExp(escapeRegex('a.b')).test('axb')).toBe(false);
  });
});

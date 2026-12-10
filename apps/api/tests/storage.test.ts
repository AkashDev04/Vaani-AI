import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorage } from '../src/storage/local';

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vaani-')); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

describe('LocalStorage', () => {
  it('overwrites content with zeros before unlinking', async () => {
    const s = new LocalStorage(dir);
    await s.put('u1/a.wav', Buffer.from('SECRET-AUDIO-BYTES'));
    const fh = await fs.open(path.join(dir, 'u1/a.wav'), 'r'); // keep the inode alive past unlink
    await s.secureDelete('u1/a.wav');
    expect(await s.exists('u1/a.wav')).toBe(false);
    const { buffer } = await fh.read(Buffer.alloc(18), 0, 18, 0);
    await fh.close();
    expect(buffer.every((b) => b === 0)).toBe(true);
  });
  it('treats missing files as already deleted', async () => {
    await expect(new LocalStorage(dir).secureDelete('nope.wav')).resolves.toBeUndefined();
  });
  it('rejects path traversal', async () => {
    const s = new LocalStorage(dir);
    await expect(s.put('../escape.txt', Buffer.from('x'))).rejects.toThrow('Invalid storage key');
    await expect(s.secureDelete('../../etc/passwd')).rejects.toThrow('Invalid storage key');
  });
});

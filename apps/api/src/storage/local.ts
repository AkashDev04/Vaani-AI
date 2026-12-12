import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config';

export interface StorageProvider {
  put(key: string, data: Buffer): Promise<void>;
  /** Moves a local temp file into storage (copy + remove, works across drives). */
  putFile(key: string, srcPath: string): Promise<void>;
  /** Overwrite then remove. Missing files are treated as already deleted. */
  secureDelete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export class LocalStorage implements StorageProvider {
  private root: string;
  constructor(root = config.STORAGE_DIR) { this.root = path.resolve(root); }

  private resolve(key: string) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error('Invalid storage key');
    return full;
  }
  async put(key: string, data: Buffer) {
    const p = this.resolve(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }
  async putFile(key: string, srcPath: string) {
    const p = this.resolve(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.copyFile(srcPath, p);
    await fs.unlink(srcPath).catch(() => undefined);
  }
  async exists(key: string) {
    try { await fs.access(this.resolve(key)); return true; } catch { return false; }
  }
  async secureDelete(key: string) {
    const p = this.resolve(key);
    let fh;
    try {
      fh = await fs.open(p, 'r+');
    } catch (e: any) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    try {
      const { size } = await fh.stat();
      const zeros = Buffer.alloc(64 * 1024);
      for (let off = 0; off < size; off += zeros.length) {
        await fh.write(zeros, 0, Math.min(zeros.length, size - off), off);
      }
      await fh.sync();
    } finally {
      await fh.close();
    }
    await fs.unlink(p);
  }
}
export const storage: StorageProvider = new LocalStorage();

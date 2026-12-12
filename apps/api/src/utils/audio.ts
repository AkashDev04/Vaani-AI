export const ALLOWED_EXTENSIONS = ['wav', 'mp3', 'm4a', 'mp4', 'webm', 'ogg', 'oga', 'flac'];
export const LANGUAGES = ['auto', 'mr', 'hi', 'en', 'kn'] as const;

/** Identify audio by magic bytes so a renamed file cannot slip through. Returns a storage extension or null. */
export function sniffAudio(h: Buffer): string | null {
  const ascii = (a: number, b: number) => h.subarray(a, b).toString('latin1');
  if (h.length < 12) return null;
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav';
  if (ascii(0, 3) === 'ID3' || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0)) return 'mp3';
  if (ascii(4, 8) === 'ftyp') return 'm4a';
  if (h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3) return 'webm';
  if (ascii(0, 4) === 'OggS') return 'ogg';
  if (ascii(0, 4) === 'fLaC') return 'flac';
  return null;
}

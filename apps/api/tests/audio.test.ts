import { describe, expect, it } from 'vitest';
import { sniffAudio } from '../src/utils/audio';

const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc(16)]);
describe('sniffAudio', () => {
  it('recognises supported containers by content', () => {
    expect(sniffAudio(pad(Buffer.from('RIFF\0\0\0\0WAVE')))).toBe('wav');
    expect(sniffAudio(pad(Buffer.from('ID3\x03')))).toBe('mp3');
    expect(sniffAudio(pad(Buffer.from([0xff, 0xfb, 0x90, 0x00])))).toBe('mp3');
    expect(sniffAudio(pad(Buffer.from('\0\0\0\x20ftypM4A ')))).toBe('m4a');
    expect(sniffAudio(pad(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])))).toBe('webm');
    expect(sniffAudio(pad(Buffer.from('OggS')))).toBe('ogg');
  });
  it('rejects non-audio', () => {
    expect(sniffAudio(pad(Buffer.from('MZ\x90\0 an exe')))).toBeNull();
    expect(sniffAudio(pad(Buffer.from('<html>hello</html>')))).toBeNull();
    expect(sniffAudio(Buffer.from('abc'))).toBeNull();
  });
});

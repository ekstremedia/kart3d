import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadWebpDecoder, webpDimensions } from '../../src/cli/webp.js';
import { TerrainSampler } from '../../src/terrain/sampler.js';
import type { TileImage } from '../../src/core/terrain.js';

// test/fixtures/terrain holds four real Mapterhorn tiles (lossless WebP) and expected.json, written by
// demo/scripts/terrainFixtures.mjs from what headless Chrome decodes out of the same bytes. The command
// line has no browser, so its decoder has to give the browser's bytes exactly, or the heights differ.
const dir = fileURLToPath(new URL('../fixtures/terrain/', import.meta.url));
interface Expected {
  chrome: string;
  tiles: Record<string, { z: number; x: number; y: number; size: number; sha256: string; samples: Array<{ px: number; py: number; lon: number; lat: number; rgba: number[]; height: number }> }>;
}
const expected = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8')) as Expected;
const files = Object.keys(expected.tiles);

/** The first bytes of a WebP of the given kind and size (not an image that can be decoded): enough for the header to be read. */
function craft(kind: 'vp8l' | 'vp8x' | 'vp8', width: number, height: number): Buffer {
  const b = Buffer.alloc(64);
  b.write('RIFF', 0);
  b.writeUInt32LE(56, 4);
  b.write('WEBP', 8);
  if (kind === 'vp8l') {
    b.write('VP8L', 12);
    b.writeUInt32LE(40, 16);
    b[20] = 0x2f;
    b.writeUInt32LE((width - 1) | ((height - 1) << 14), 21);
  } else if (kind === 'vp8x') {
    b.write('VP8X', 12);
    b.writeUInt32LE(10, 16);
    b.writeUIntLE(width - 1, 24, 3);
    b.writeUIntLE(height - 1, 27, 3);
  } else {
    b.write('VP8 ', 12);
    b.writeUInt32LE(40, 16);
    b.set([0x9d, 0x01, 0x2a], 23);
    b.writeUInt16LE(width, 26);
    b.writeUInt16LE(height, 28);
  }
  return b;
}

describe('the WebP decoder of the command line', () => {
  it('has fixture tiles to check against: a coastal plain, a higher zoom and two mountain tiles', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
    const tops = files.map((f) => Math.max(...(expected.tiles[f]?.samples ?? []).map((s) => s.height)));
    expect(Math.min(...tops)).toBeLessThan(300);
    expect(Math.max(...tops)).toBeGreaterThan(1800);
  });

  it.each(files)('decodes %s to exactly the bytes Chrome gives', async (file) => {
    const decode = await loadWebpDecoder();
    const image = await decode(readFileSync(join(dir, file)));
    const want = expected.tiles[file] as Expected['tiles'][string];
    expect([image.width, image.height]).toEqual([want.size, want.size]);
    const bytes = Buffer.from(image.data as Uint8ClampedArray);
    expect(bytes.length).toBe(want.size * want.size * 4);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(want.sha256);
    for (const s of want.samples) {
      const i = (s.py * want.size + s.px) * 4;
      expect([...bytes.subarray(i, i + 4)], `${file} pixel ${s.px},${s.py}`).toEqual(s.rgba);
    }
  });

  it.each(files)('gives the sampler the heights Chrome gives, at the known longitudes and latitudes of %s', async (file) => {
    const decode = await loadWebpDecoder();
    const want = expected.tiles[file] as Expected['tiles'][string];
    const sampler = new TerrainSampler({
      tilesUrl: 'x://{z}/{x}/{y}',
      zoom: want.z,
      fetchTile: async (): Promise<TileImage> => decode(readFileSync(join(dir, file))),
    });
    await sampler.load(want.samples.map((s) => [s.lon, s.lat] as [number, number]));
    for (const s of want.samples) {
      // At a pixel's centre the bilinear height is that pixel's height.
      expect(sampler.heightAt(s.lon, s.lat) as number, `${file} ${s.px},${s.py}`).toBeCloseTo(s.height, 3);
    }
  });

  it('says what the file is when it is not a WebP image', async () => {
    const decode = await loadWebpDecoder();
    await expect(decode(Buffer.from('<html>Not found</html>'))).rejects.toThrow(/WebP/);
    await expect(decode(readFileSync(join(dir, 'expected.json')))).rejects.toThrow(/WebP/);
  });

  it('reads the size of a WebP from its header, for the three kinds of file', () => {
    const real = readFileSync(join(dir, '12_2163_1205.webp'));
    expect(webpDimensions(real)).toEqual({ width: 512, height: 512 });
    expect(webpDimensions(craft('vp8l', 2048, 1000))).toEqual({ width: 2048, height: 1000 });
    expect(webpDimensions(craft('vp8x', 5000, 3000))).toEqual({ width: 5000, height: 3000 });
    expect(webpDimensions(craft('vp8', 16383, 16383))).toEqual({ width: 16383, height: 16383 });
    expect(webpDimensions(Buffer.from('RIFF....WEBPjunkjunkjunkjunkjunk'))).toBeNull();
  });

  it('refuses an image over 1024 x 1024 from its header, before the decoder allocates it', async () => {
    const decode = await loadWebpDecoder();
    for (const kind of ['vp8l', 'vp8x', 'vp8'] as const) {
      await expect(decode(craft(kind, 16383, 16383)), kind).rejects.toThrow(/16383 x 16383.*1024 x 1024/);
    }
    // A tile of the real size goes through, and so does one exactly at the limit (it then fails to decode: the bytes are not an image).
    const atLimit = await decode(craft('vp8l', 1024, 1024)).catch((e: Error) => e);
    expect(String((atLimit as Error).message ?? '')).not.toMatch(/largest accepted/);
  });

  it('tells the user what to install when the decoder package is missing', async () => {
    const missing = Object.assign(new Error("Cannot find package '@jsquash/webp'"), { code: 'ERR_MODULE_NOT_FOUND' });
    await expect(loadWebpDecoder(async () => Promise.reject(missing))).rejects.toThrow(/npm i @jsquash\/webp/);
  });
});

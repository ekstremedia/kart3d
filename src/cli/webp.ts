/**
 * WebP decoding for the command line.
 *
 * Mapterhorn's tiles are lossless WebP (VP8L): every correct decoder gives the same pixels, so
 * the heights read here are the ones the browser reads. That is checked against what Chrome
 * decodes out of the fixture tiles (test/cli/webp.test.ts, test/fixtures/terrain).
 *
 * The decoder is @jsquash/webp: libwebp compiled to WebAssembly, about 1 MB, no native binary, so
 * `npm i` cannot fail on a server for want of a prebuilt module (which a native decoder like
 * `sharp` risks, and brings 15 to 20 MB). It is imported here, when the command runs, and nowhere
 * else: the browser entries never reach this file. docs/architecture.md has the comparison.
 *
 * The decoder's glue code finds its .wasm file by URL, which does not work from every package
 * layout, so the file is located with `require.resolve` and handed over compiled.
 */

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { TileImage } from '../core/terrain.js';
import { MAX_TILE_SIDE } from './nodeTiles.js';

export type DecodeWebp = (bytes: Uint8Array) => Promise<TileImage>;

interface JsquashDecode {
  default(buffer: ArrayBuffer): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  init(module: WebAssembly.Module): Promise<void>;
}

const importDecoder = (): Promise<JsquashDecode> => import('@jsquash/webp/decode.js') as Promise<JsquashDecode>;

function isWebp(bytes: Uint8Array): boolean {
  // "RIFF" size "WEBP"
  return bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
}

/** The size a WebP file says it has (lossless, lossy or extended), read from its header without decoding; null if the header is not readable. */
export function webpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!isWebp(bytes) || bytes.length < 30) return null;
  const kind = String.fromCharCode(bytes[12] as number, bytes[13] as number, bytes[14] as number, bytes[15] as number);
  const b = (i: number): number => bytes[i] as number;
  if (kind === 'VP8L' && b(20) === 0x2f) {
    const bits = (b(21) | (b(22) << 8) | (b(23) << 16) | (b(24) << 24)) >>> 0;
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (kind === 'VP8X') {
    return { width: (b(24) | (b(25) << 8) | (b(26) << 16)) + 1, height: (b(27) | (b(28) << 8) | (b(29) << 16)) + 1 };
  }
  if (kind === 'VP8 ' && b(23) === 0x9d && b(24) === 0x01 && b(25) === 0x2a) {
    return { width: (b(26) | (b(27) << 8)) & 0x3fff, height: (b(28) | (b(29) << 8)) & 0x3fff };
  }
  return null;
}

/** Loads the decoder (once per call) and returns a function from the bytes of a .webp file to its pixels, unchanged. */
export async function loadWebpDecoder(importer: () => Promise<JsquashDecode> = importDecoder): Promise<DecodeWebp> {
  let decoder: JsquashDecode;
  try {
    decoder = await importer();
    const wasmPath = createRequire(import.meta.url).resolve('@jsquash/webp/codec/dec/webp_dec.wasm');
    await decoder.init(await WebAssembly.compile(await readFile(wasmPath)));
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND') {
      throw new Error('The WebP decoder is not installed. Install it with: npm i @jsquash/webp', { cause: error });
    }
    throw error;
  }
  return async (bytes) => {
    if (!isWebp(bytes)) throw new Error('The terrain tile is not a WebP image.');
    const size = webpDimensions(bytes);
    if (size && (size.width > MAX_TILE_SIDE || size.height > MAX_TILE_SIDE)) {
      throw new Error(`The terrain tile is ${size.width} x ${size.height}; the largest accepted is ${MAX_TILE_SIDE} x ${MAX_TILE_SIDE}.`);
    }
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const image = await decoder.default(copy);
    return { width: image.width, height: image.height, data: image.data };
  };
}

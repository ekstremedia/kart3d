/**
 * The browser's way of fetching an elevation tile and getting its pixels back unchanged.
 *
 * Terrarium stores the height in the red, green and blue bytes, so any colour handling by the
 * decoder corrupts it. `createImageBitmap` is told to do none (`colorSpaceConversion: 'none'`,
 * `premultiplyAlpha: 'none'`), and the pixels are read from a 2D canvas that is not colour
 * managed. Checked against the map's own `queryTerrainElevation` in `demo/scripts/verify/06-flyover-profile.mjs`.
 */

import type { TileId, TileImage } from '../core/terrain.js';

export async function fetchTileImage(_tile: TileId, url: string, signal?: AbortSignal): Promise<TileImage | null> {
  const response = await fetch(url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) return null;
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  try {
    const { width, height } = bitmap;
    const canvas: OffscreenCanvas | HTMLCanvasElement = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, width, height, { colorSpace: 'srgb' });
    return { width, height, data: image.data };
  } finally {
    bitmap.close();
  }
}

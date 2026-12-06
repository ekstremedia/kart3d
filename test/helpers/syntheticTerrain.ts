import { encodeTerrarium } from './encodeTerrarium.js';
import type { TileId, TileImage } from '../../src/core/terrain.js';

/** Longitude and latitude of a fractional slippy-map tile position (the inverse of lonLatToTile). */
export function tileToLonLat(x: number, y: number, z: number): { lon: number; lat: number } {
  const n = 2 ** z;
  const lon = (x / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { lon, lat };
}

export const TILE_SIZE = 512;

/**
 * A Terrarium tile (RGBA pixels, as a decoder gives them) whose height at every pixel centre is
 * `height(lon, lat)`. This is the terrain of a test: known by construction, so what comes out of
 * the code under test can be compared with what the function says.
 */
export function syntheticTile(tile: TileId, height: (lon: number, lat: number) => number, size = TILE_SIZE): TileImage {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const { lon, lat } = tileToLonLat(tile.x + (px + 0.5) / size, tile.y + (py + 0.5) / size, tile.z);
      const [r, g, b] = encodeTerrarium(height(lon, lat));
      data.set([r, g, b, 255], (py * size + px) * 4);
    }
  }
  return { width: size, height: size, data };
}

/** Metres per degree of latitude, to write test terrain in metres. */
export const M_PER_DEG_LAT = 111194.9;

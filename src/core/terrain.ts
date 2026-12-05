/**
 * The pure part of reading heights from elevation tiles: tile arithmetic, the Terrarium (and
 * Mapbox) height decoding, and bilinear sampling inside one tile. No fetching, no image
 * decoding: those are injected by `terrain/sampler.ts`, so all of this runs in plain Node on
 * tiles built by hand.
 *
 * Terrarium: height_m = (R * 256 + G + B / 256) - 32768. The pixels must reach this code exactly
 * as stored: an image decoder that converts colour spaces or premultiplies alpha changes them,
 * and the heights come out wrong. See `terrain/browserTiles.ts`.
 */

export type TerrainEncoding = 'terrarium' | 'mapbox';

export interface TileId {
  z: number;
  x: number;
  y: number;
}

/** Highest latitude of the web-mercator map. */
const MAX_LAT = 85.0511287798;

/** Heights from a tile's RGBA: 4 bytes per pixel, row by row. */
export interface TileImage {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function decodeMapbox(r: number, g: number, b: number): number {
  return -10000 + (r * 65536 + g * 256 + b) * 0.1;
}

/** The heights of a whole tile, in metres, one per pixel. The alpha byte is ignored. */
export function heightsFromRgba(rgba: ArrayLike<number>, encoding: TerrainEncoding): Float32Array {
  const n = Math.floor(rgba.length / 4);
  const out = new Float32Array(n);
  const decode = encoding === 'mapbox' ? decodeMapbox : decodeTerrarium;
  for (let i = 0; i < n; i++) out[i] = decode(rgba[i * 4] as number, rgba[i * 4 + 1] as number, rgba[i * 4 + 2] as number);
  return out;
}

/** Fractional slippy-map tile coordinates of a point at zoom `z`: floor() gives the tile. */
export function lonLatToTile(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const clampedLat = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

export function tileKey(tile: TileId): string {
  return `${tile.z}/${tile.x}/${tile.y}`;
}

/**
 * The distinct tiles that contain these points, in the order first met. Only the points given are
 * looked at: nothing is interpolated between them, so a gap between two far-apart points does not
 * pull in the tiles in between.
 */
export function tilesForPoints(points: Iterable<readonly [number, number]>, z: number): TileId[] {
  const n = 2 ** z;
  const seen = new Map<string, TileId>();
  for (const [lon, lat] of points) {
    const t = lonLatToTile(lon, lat, z);
    const tile = { z, x: Math.min(n - 1, Math.max(0, Math.floor(t.x))), y: Math.min(n - 1, Math.max(0, Math.floor(t.y))) };
    const key = tileKey(tile);
    if (!seen.has(key)) seen.set(key, tile);
  }
  return [...seen.values()];
}

/**
 * Bilinear sample of a square tile of `size` x `size` heights at pixel position (u, v), where a
 * pixel's centre is at +0.5. Outside the tile the nearest edge pixel is used: a point at most one
 * pixel from the edge (about 10 m at z12) is off by far less than the terrain model's own error.
 */
export function bilinear(heights: ArrayLike<number>, size: number, u: number, v: number): number {
  const max = size - 1;
  const px = Math.min(max, Math.max(0, u - 0.5));
  const py = Math.min(max, Math.max(0, v - 0.5));
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(max, x0 + 1);
  const y1 = Math.min(max, y0 + 1);
  const fx = px - x0;
  const fy = py - y0;
  const h00 = heights[y0 * size + x0] as number;
  const h10 = heights[y0 * size + x1] as number;
  const h01 = heights[y1 * size + x0] as number;
  const h11 = heights[y1 * size + x1] as number;
  const top = h00 + (h10 - h00) * fx;
  const bottom = h01 + (h11 - h01) * fx;
  return top + (bottom - top) * fy;
}

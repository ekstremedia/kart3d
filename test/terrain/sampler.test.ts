import { describe, expect, it, vi } from 'vitest';
import { TerrainSampler, chooseSamplerZoom } from '../../src/terrain/sampler.js';
import { lonLatToTile, tileKey } from '../../src/core/terrain.js';
import { encodeTerrarium } from '../helpers/encodeTerrarium.js';
import type { TileId, TileImage } from '../../src/core/terrain.js';

const SIZE = 8;
const URL_TEMPLATE = 'https://tiles.example/{z}/{x}/{y}.webp';

/** A fixture tile whose height is a known function of the world position in tile units at its zoom: h = 10 * X + 20 * Y + 300. */
function planeTile(tile: TileId): TileImage {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const X = tile.x + (px + 0.5) / SIZE;
      const Y = tile.y + (py + 0.5) / SIZE;
      const [r, g, b] = encodeTerrarium(10 * (X - 2000) + 20 * (Y - 1000) + 300);
      data.set([r, g, b, 255], (py * SIZE + px) * 4);
    }
  }
  return { width: SIZE, height: SIZE, data };
}
const planeAt = (lon: number, lat: number, z: number): number => {
  const t = lonLatToTile(lon, lat, z);
  return 10 * (t.x - 2000) + 20 * (t.y - 1000) + 300;
};

function makeSampler(overrides: { fetchTile?: (tile: TileId, url: string) => Promise<TileImage | null>; zoom?: number } = {}) {
  const fetchTile = vi.fn(overrides.fetchTile ?? (async (tile: TileId) => planeTile(tile)));
  const sampler = new TerrainSampler({ tilesUrl: URL_TEMPLATE, encoding: 'terrarium', zoom: overrides.zoom ?? 12, fetchTile });
  return { sampler, fetchTile };
}

// Inside z12 tile x=2170, y=1189 (near Oslo); the plane is only meaningful as a known function, not as real terrain.
const p0: [number, number] = [10.75, 59.91];

describe('TerrainSampler', () => {
  it('reads the height of the plane at a point, to within the 1/256 m of the encoding and the bilinear step', async () => {
    const { sampler } = makeSampler();
    await sampler.load([p0]);
    const h = sampler.heightAt(p0[0], p0[1]) as number;
    expect(h).toBeCloseTo(planeAt(p0[0], p0[1], 12), 1);
  });

  it('reads across the tile edge as if it were one surface (each tile is sampled in its own pixels)', async () => {
    const { sampler } = makeSampler();
    const t = lonLatToTile(p0[0], p0[1], 12);
    const lonAtEdge = ((Math.floor(t.x) + 1) / 2 ** 12) * 360 - 180;
    await sampler.load([[lonAtEdge - 0.0005, p0[1]], [lonAtEdge + 0.0005, p0[1]]]);
    const left = sampler.heightAt(lonAtEdge - 0.0005, p0[1]) as number;
    const right = sampler.heightAt(lonAtEdge + 0.0005, p0[1]) as number;
    // The plane rises 10 m per tile width in X: a tile apart would be 10 m; 0.001 degrees is a few centimetres of that.
    expect(Math.abs(right - left)).toBeLessThan(1.5);
  });

  it('fetches each tile once, however many points fall in it and however often load is called', async () => {
    const { sampler, fetchTile } = makeSampler();
    const points: Array<[number, number]> = Array.from({ length: 200 }, (_, i) => [p0[0] + i * 1e-5, p0[1]]);
    await sampler.load(points);
    await sampler.load(points);
    await Promise.all([sampler.load(points), sampler.load([p0])]);
    expect(fetchTile).toHaveBeenCalledTimes(1);
  });

  it('builds the tile address from the template', async () => {
    const { sampler, fetchTile } = makeSampler();
    await sampler.load([p0]);
    const t = lonLatToTile(p0[0], p0[1], 12);
    expect(fetchTile.mock.calls[0]?.[1]).toBe(`https://tiles.example/12/${Math.floor(t.x)}/${Math.floor(t.y)}.webp`);
  });

  it('a tile that fails (null, or a rejection) gives null heights for its points only, and does not throw', async () => {
    const bad = lonLatToTile(11.5, 59.91, 12);
    const { sampler } = makeSampler({
      fetchTile: async (tile) => {
        if (tile.x === Math.floor(bad.x)) throw new Error('blocked');
        return planeTile(tile);
      },
    });
    const result = await sampler.load([p0, [11.5, 59.91]]);
    expect(result).toEqual({ tiles: 2, loaded: 1, failed: 1 });
    expect(sampler.heightAt(11.5, 59.91)).toBeNull();
    expect(sampler.heightAt(p0[0], p0[1])).not.toBeNull();
  });

  it('a tile answered with null (404, undecodable) is a failure too, and is not retried by a second load', async () => {
    const { sampler, fetchTile } = makeSampler({ fetchTile: async () => null });
    expect(await sampler.load([p0])).toEqual({ tiles: 1, loaded: 0, failed: 1 });
    expect(sampler.heightAt(p0[0], p0[1])).toBeNull();
    await sampler.load([p0]);
    expect(fetchTile).toHaveBeenCalledTimes(1);
  });

  it('a point whose tile was never asked for has no height', async () => {
    const { sampler } = makeSampler();
    await sampler.load([p0]);
    expect(sampler.heightAt(20, 40)).toBeNull();
  });

  it('two segments far apart fetch two tiles and nothing in between: only the points given are used', async () => {
    const { sampler, fetchTile } = makeSampler();
    await sampler.load([[10.0, 59.0], [10.0001, 59.0001], [13.0, 59.0], [13.0001, 59.0001]]);
    const keys = fetchTile.mock.calls.map((c) => tileKey(c[0] as TileId)).sort();
    expect(keys).toHaveLength(2);
  });

  it('reads the Terrarium decode with the alpha byte ignored, on a flat tile of 1469.25 m', async () => {
    const flat = (): TileImage => {
      const data = new Uint8ClampedArray(SIZE * SIZE * 4);
      const [r, g, b] = encodeTerrarium(1469.25);
      for (let i = 0; i < SIZE * SIZE; i++) data.set([r, g, b, 0], i * 4);
      return { width: SIZE, height: SIZE, data };
    };
    const { sampler } = makeSampler({ fetchTile: async () => flat() });
    await sampler.load([p0]);
    expect(sampler.heightAt(p0[0], p0[1])).toBe(1469.25);
  });

  it('stops when the caller aborts', async () => {
    const { sampler } = makeSampler();
    const controller = new AbortController();
    controller.abort();
    await expect(sampler.load([p0], controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('chooseSamplerZoom: z12 unless the route needs too many tiles', () => {
  const walk5km: Array<[number, number]> = Array.from({ length: 50 }, (_, i) => [10.15 + i * 0.001, 59.28]);
  it('z12 for a short route', () => {
    expect(chooseSamplerZoom(walk5km)).toBe(12);
  });

  it('steps down until the route fits the tile budget', () => {
    // 4 degrees of longitude along one parallel is about 25 tiles wide at z10 and more at z12.
    const long: Array<[number, number]> = Array.from({ length: 400 }, (_, i) => [8 + i * 0.01, 59.28]);
    const z = chooseSamplerZoom(long, { maxTiles: 30 });
    expect(z).toBeLessThan(12);
    // 4 degrees at z11: 4 / 360 * 2048 = 22.7 tiles wide.
    expect(z).toBe(11);
  });

  it('never goes below the minimum zoom', () => {
    const world: Array<[number, number]> = [[-170, 0], [170, 0], [0, 60], [90, -40]];
    expect(chooseSamplerZoom(world, { maxTiles: 1, minZoom: 9 })).toBe(9);
  });
});

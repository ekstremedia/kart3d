import { describe, expect, it } from 'vitest';
import {
  bilinear,
  decodeMapbox,
  decodeTerrarium,
  heightsFromRgba,
  lonLatToTile,
  tileKey,
  tilesForPoints,
} from '../../src/core/terrain.js';
import { encodeTerrarium } from '../helpers/encodeTerrarium.js';

// Expected values below come from the Terrarium and slippy-map definitions, written out by hand, not from the code.

describe('Terrarium decode: height = (R * 256 + G + B / 256) - 32768', () => {
  it('known colours', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(128, 100, 0)).toBe(100);
    expect(decodeTerrarium(128, 100, 128)).toBe(100.5);
    expect(decodeTerrarium(127, 255, 0)).toBe(-1);
    expect(decodeTerrarium(0, 0, 0)).toBe(-32768);
    expect(decodeTerrarium(129, 44, 64)).toBe(300.25); // 33068.25 - 32768
    expect(decodeTerrarium(130, 0, 0)).toBe(512);
  });

  it('round-trips through the encoder to the 1/256 m the format holds', () => {
    for (const h of [0, 1, 37.5, 1469.25, 2469.996, -12.5]) {
      const [r, g, b] = encodeTerrarium(h);
      expect(Math.abs(decodeTerrarium(r, g, b) - h)).toBeLessThanOrEqual(1 / 256);
    }
  });

  it('Mapbox encoding: -10000 + (R * 65536 + G * 256 + B) * 0.1', () => {
    expect(decodeMapbox(0, 0, 0)).toBe(-10000);
    expect(decodeMapbox(1, 134, 160)).toBeCloseTo(0, 6); // 100000 * 0.1 - 10000
    expect(decodeMapbox(1, 135, 160)).toBeCloseTo(25.6, 6);
  });

  it('whole tiles: RGBA to heights, with the alpha byte ignored', () => {
    const rgba = new Uint8ClampedArray([128, 100, 128, 255, 129, 44, 64, 7]);
    expect(Array.from(heightsFromRgba(rgba, 'terrarium'))).toEqual([100.5, 300.25]);
  });
});

describe('tile math', () => {
  it('the corners of the world, and the middle', () => {
    expect(lonLatToTile(-180, 0, 1)).toEqual({ x: 0, y: 1 });
    expect(lonLatToTile(0, 0, 1)).toEqual({ x: 1, y: 1 });
    const west = lonLatToTile(-180, 85.0511287798, 3);
    expect(west.x).toBeCloseTo(0, 9);
    expect(west.y).toBeCloseTo(0, 6);
    expect(lonLatToTile(180, 0, 2).x).toBeCloseTo(4, 9);
  });

  it('inverts the textbook formula for a point in Norway', () => {
    const z = 12;
    const { x, y } = lonLatToTile(10.15, 59.28, z);
    const n = 2 ** z;
    const lon = (x / n) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    expect(lon).toBeCloseTo(10.15, 9);
    expect(lat).toBeCloseTo(59.28, 9);
  });

  it('a tile at 59 N is about 5 km wide at z12 (the figure in docs/performance.md)', () => {
    const a = lonLatToTile(10, 59, 12);
    const b = lonLatToTile(10 + 0.01, 59, 12);
    const tilesPerDegree = (b.x - a.x) / 0.01;
    const metresPerTile = (111_320 * Math.cos((59 * Math.PI) / 180)) / tilesPerDegree;
    expect(metresPerTile).toBeGreaterThan(4_600);
    expect(metresPerTile).toBeLessThan(5_300);
  });

  it('tilesForPoints lists each tile once', () => {
    const points: Array<[number, number]> = [[10.0, 59.0], [10.0001, 59.0001], [10.0002, 59.0002]];
    const tiles = tilesForPoints(points, 12);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toEqual({ z: 12, x: Math.floor(lonLatToTile(10, 59, 12).x), y: Math.floor(lonLatToTile(10, 59, 12).y) });
    expect(tileKey(tiles[0] as { z: number; x: number; y: number })).toBe(`12/${tiles[0]?.x}/${tiles[0]?.y}`);
  });

  it('tilesForPoints does not invent tiles between far apart points', () => {
    const tiles = tilesForPoints([[10, 59], [12, 59]], 12);
    expect(tiles).toHaveLength(2);
  });
});

describe('bilinear sampling of a tile', () => {
  // A 4 x 4 tile that is the plane h = 10 * x + 100 * y (x, y in pixels).
  const size = 4;
  const plane = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) plane[y * size + x] = 10 * x + 100 * y;

  it('is exact at pixel centres', () => {
    // pixel (1, 2) has its centre at u = 1.5, v = 2.5 pixels
    expect(bilinear(plane, size, 1.5, 2.5)).toBe(210);
  });

  it('reproduces a plane between the centres', () => {
    expect(bilinear(plane, size, 1.75, 1.5)).toBeCloseTo(10 * 1.25 + 100 * 1, 9);
    expect(bilinear(plane, size, 2.0, 2.0)).toBeCloseTo(10 * 1.5 + 100 * 1.5, 9);
  });

  it('clamps at the tile edge', () => {
    expect(bilinear(plane, size, 0, 0)).toBe(0);
    expect(bilinear(plane, size, 4, 4)).toBe(330);
    expect(bilinear(plane, size, -3, 1.5)).toBe(100);
  });
});

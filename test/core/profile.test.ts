import { describe, expect, it } from 'vitest';
import { chooseHeightSource, defaultProfileStep, hasConstantHeights, profileData, profileHeightAt, profileSamplePoints } from '../../src/core/profile.js';
import { routeLength } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';

// Roughly 111.2 m per 0.001 degree of latitude.
const line = (lat0: number, lat1: number, lon: number, ele: (number | null)[] | null = null): Coord[] => {
  const n = ele ? ele.length : 2;
  return Array.from({ length: n }, (_, i): Coord => [lon, lat0 + ((lat1 - lat0) * i) / (n - 1), ele ? (ele[i] as number | null) : null]);
};
const doc = (...segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });

describe('chooseHeightSource: one profile, one height source', () => {
  it('uses the route when every point of every segment has a height', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [1, 2, 3]), line(61, 61.01, 10, [4, 5])))).toBe('route');
  });

  it('uses the terrain as soon as one point has none, for the whole route, never a mix', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [1, null, 3])))).toBe('terrain');
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [1, 2]), line(61, 61.01, 10, [4, null])))).toBe('terrain');
  });

  it('a route whose heights are already from the terrain (eleSource terrain) keeps them when complete', () => {
    expect(chooseHeightSource({ ...doc(line(60, 60.01, 10, [1, 2])), eleSource: 'terrain' })).toBe('route');
    expect(chooseHeightSource({ ...doc(line(60, 60.01, 10, [1, null])), eleSource: 'terrain' })).toBe('terrain');
  });

  it('treats a non-finite height as missing', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [1, Number.NaN])))).toBe('terrain');
  });
});

describe('chooseHeightSource: heights that are all the same number are no heights', () => {
  it('uses the terrain for a route of three points or more with one height on every point, across segments too', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [-30, -30, -30])))).toBe('terrain');
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [0, 0, 0, 0, 0])))).toBe('terrain');
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [0, 0]), line(61, 61.01, 10, [0, 0])))).toBe('terrain');
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [7, 7, 7])))).toBe(true);
  });

  it('keeps the route for two distinct values, however close', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [-30, -30, -29.9])))).toBe('route');
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [5, 5, 5, 5, 6])))).toBe('route');
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [5, 5, 6])))).toBe(false);
  });

  it('leaves a route of two points alone, and so one of one point', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [12, 12])))).toBe('route');
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [12])))).toBe('route');
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [12, 12])))).toBe(false);
  });

  it('is no change for a route with no heights or some missing (the terrain, as before)', () => {
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [null, null, null])))).toBe('terrain');
    expect(chooseHeightSource(doc(line(60, 60.01, 10, [3, 3, null])))).toBe('terrain');
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [3, 3, null])))).toBe(false);
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [3, 3, Number.NaN])))).toBe(false);
  });

  it('counts the points of every segment together: two segments of two points are four', () => {
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [1, 1]), line(61, 61.01, 10, [1, 1])))).toBe(true);
    expect(hasConstantHeights(doc(line(60, 60.01, 10, [1, 1]), line(61, 61.01, 10, [1, 2])))).toBe(false);
  });

  it('a route with no segments is not constant', () => {
    expect(hasConstantHeights({ version: 1, segments: [] })).toBe(false);
  });
});

describe('profileData from the route heights', () => {
  const route = doc(line(60, 60.01, 10, [100, 200, 100]));

  it('covers the horizontal length with the first and last sample at the ends', () => {
    const p = profileData(route, { kind: 'route' }, { stepM: 50 });
    const length = routeLength(route);
    expect(p.length_m).toBeCloseTo(length, 6);
    expect(p.distances_m[0]).toBe(0);
    expect(p.distances_m[p.distances_m.length - 1]).toBeCloseTo(length, 6);
    expect(p.source).toBe('route');
    expect(p.distances_m.length).toBe(p.heights_m.length);
  });

  it('distances never go backwards, and heights are interpolated along the line', () => {
    const p = profileData(route, { kind: 'route' }, { stepM: 50 });
    for (let i = 1; i < p.distances_m.length; i++) expect(p.distances_m[i] as number).toBeGreaterThanOrEqual(p.distances_m[i - 1] as number);
    // 0.01 degree of latitude is 1111.95 m; the peak (200 m) is half way, at 555.98 m. A sample at 250 m is 44.97 % up the first half.
    const i = p.distances_m.findIndex((d) => Math.abs(d - 250) < 1e-6);
    expect(p.heights_m[i]).toBeCloseTo(100 + 100 * (250 / 555.975), 1);
    expect(p.min_m).toBe(100);
    expect(p.max_m).toBeLessThanOrEqual(200);
    expect(p.max_m).toBeGreaterThan(190);
  });
});

describe('profileData from the terrain', () => {
  it('asks the terrain at each sample and nowhere else', () => {
    const asked: Array<[number, number]> = [];
    const route = doc(line(60, 60.002, 10));
    const p = profileData(route, { kind: 'terrain', heightAt: (lon, lat) => { asked.push([lon, lat]); return 500 + (lat - 60) * 10000; } }, { stepM: 100 });
    expect(p.source).toBe('terrain');
    expect(asked).toHaveLength(p.distances_m.length);
    expect(p.heights_m[0]).toBe(500);
    expect(p.max_m).toBeCloseTo(520, 6);
  });

  it('a null from the terrain is a break in the line, and not counted in min and max', () => {
    const route = doc(line(60, 60.003, 10));
    const p = profileData(route, { kind: 'terrain', heightAt: (_lon, lat) => (lat > 60.0012 && lat < 60.0018 ? null : 100 + (lat - 60) * 10000) }, { stepM: 50 });
    expect(p.heights_m.some((h) => h === null)).toBe(true);
    expect(p.min_m).toBe(100);
    expect(p.max_m).toBeLessThan(131);
  });
});

describe('a gap between segments is a break in the profile, never a line', () => {
  const route = doc(line(60, 60.001, 10, [10, 20]), line(61, 61.001, 10, [30, 40]));

  it('puts one null between the segments, at the metre where the first one ends', () => {
    const p = profileData(route, { kind: 'route' }, { stepM: 30 });
    const breakAt = p.heights_m.indexOf(null);
    expect(breakAt).toBeGreaterThan(0);
    expect(p.heights_m.filter((h) => h === null)).toHaveLength(1);
    const first = routeLength({ version: 1, segments: [route.segments[0] as RouteDocument['segments'][number]] });
    expect(p.distances_m[breakAt]).toBeCloseTo(first, 6);
    expect(p.heights_m[breakAt - 1]).toBe(20);
    expect(p.heights_m[breakAt + 1]).toBe(30);
    expect(p.distances_m[breakAt + 1]).toBeCloseTo(first, 6); // the second segment starts where the first ended: the gap has no length
    expect(p.length_m).toBeCloseTo(routeLength(route), 6);
  });

  it('samples no point inside the gap', () => {
    const points = profileSamplePoints(route, 30);
    expect(points.every((pt) => pt.lat < 60.002 || pt.lat > 60.99)).toBe(true);
  });
});

describe('sampling density', () => {
  it('at most about 1200 samples however long the route, and 10 m on a short one', () => {
    expect(defaultProfileStep(5_000)).toBe(10);
    expect(defaultProfileStep(120_000)).toBeCloseTo(100, 6);
    expect(defaultProfileStep(0)).toBe(10);
  });
});

describe('profileHeightAt: the profile\'s height at a metre along the route', () => {
  const data = {
    length_m: 300,
    source: 'terrain' as const,
    distances_m: [0, 100, 200, 200, 300],
    heights_m: [10, 30, 50, null, 70] as Array<number | null>,
    min_m: 10,
    max_m: 70,
  };
  it('interpolates between samples', () => {
    expect(profileHeightAt(data, 0)).toBe(10);
    expect(profileHeightAt(data, 50)).toBe(20);
    expect(profileHeightAt(data, 150)).toBe(40);
    expect(profileHeightAt(data, 300)).toBe(70);
  });
  it('clamps outside the route and is null where the profile has a break or no data', () => {
    expect(profileHeightAt(data, -5)).toBe(10);
    expect(profileHeightAt(data, 999)).toBe(70);
    expect(profileHeightAt({ ...data, heights_m: [10, null, 50, null, 70] }, 50)).toBeNull();
    expect(profileHeightAt(null, 10)).toBeNull();
    expect(profileHeightAt({ ...data, distances_m: [], heights_m: [] }, 10)).toBeNull();
    expect(profileHeightAt(data, Number.NaN)).toBeNull();
  });
});

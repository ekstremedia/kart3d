import { describe, expect, it } from 'vitest';
import { CURSOR_MAX_OFFSET_M, assertCursorTarget, buildCursorIndex, resolveCursor } from '../../src/core/cursor.js';
import { buildRig } from '../../src/core/cameraPath.js';
import { haversine } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';

const METRES_PER_DEG = 111195.0802;
const north = (lon: number, lat0: number, metres: number): Coord[] => Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, 200]);
const doc = (segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });
/** 3 km due north from (10, 60). */
const LINE = doc([north(10, 60, 3000)]);
/** Two stretches of 1 km, a long way apart: the gap between them has no length. */
const GAP = doc([north(10, 60, 1000), north(10.5, 60.5, 1000)]);

const metresNorth = (lat: number): number => (lat - 60) * METRES_PER_DEG;
const metresEast = (lon: number, lat: number): number => (lon - 10) * METRES_PER_DEG * Math.cos((lat * Math.PI) / 180);

describe('buildCursorIndex: a distance along the route', () => {
  const index = buildCursorIndex(LINE)!;

  it('is where the flyover\'s own marker is at that distance: the same rig, the same place', () => {
    const rig = buildRig(LINE, { headingWindow_m: 1 });
    for (const d of [0, 1, 999.5, 1500, 2999, 3000]) {
      const p = rig.at(d);
      expect(index.at(d)).toEqual({ distance: d, position: [p.lon, p.lat] });
    }
  });

  it('is on the route: 1500 m is half way up 3 km', () => {
    const c = index.at(1500);
    expect(c.distance).toBe(1500);
    expect(metresNorth(c.position[1])).toBeCloseTo(1500, 0);
    expect(c.position[0]).toBeCloseTo(10, 9);
  });

  it('clamps to the ends of the route, and says the distance it clamped to', () => {
    expect(index.at(-50)).toEqual({ distance: 0, position: [10, 60] });
    const end = index.at(1e9);
    expect(end.distance).toBeCloseTo(3000, 0);
    expect(metresNorth(end.position[1])).toBeCloseTo(3000, 0);
    expect(index.at(Infinity).distance).toBe(end.distance);
    expect(index.at(-Infinity).distance).toBe(0);
  });

  it('counts a gap as no length: 1 km of the first stretch and 1 m into the second is 1001 m', () => {
    const gap = buildCursorIndex(GAP)!;
    expect(gap.at(999).position[0]).toBeCloseTo(10, 9);
    const second = gap.at(1001);
    expect(second.position[0]).toBeCloseTo(10.5, 9);
    expect(metresNorth(second.position[1]) - metresNorth(60.5)).toBeCloseTo(1, 0);
  });

  it('has nothing to point at on a route with no length', () => {
    expect(buildCursorIndex(doc([[[10, 60, null], [10, 60, null]]]))).toBeNull();
  });
});

describe('buildCursorIndex: a coordinate snapped to the route', () => {
  const index = buildCursorIndex(LINE)!;

  it('a point on the route is its own distance', () => {
    const c = index.snap(10, 60 + 1234 / METRES_PER_DEG)!;
    expect(c.distance).toBeCloseTo(1234, 1);
    expect(c.position[0]).toBeCloseTo(10, 9);
  });

  it('a point beside the route snaps to the nearest place on it, not to the nearest vertex', () => {
    const lon = 10 + 80 / (METRES_PER_DEG * Math.cos((60 * Math.PI) / 180)); // 80 m east
    const c = index.snap(lon, 60 + 1237 / METRES_PER_DEG)!;
    expect(c.distance).toBeCloseTo(1237, 1);
    expect(c.position[0]).toBeCloseTo(10, 9);
    expect(metresNorth(c.position[1])).toBeCloseTo(1237, 1);
    expect(metresEast(c.position[0], 60)).toBeCloseTo(0, 6);
  });

  it('a point past either end snaps to that end', () => {
    expect(index.snap(10, 60 - 100 / METRES_PER_DEG)).toEqual({ distance: 0, position: [10, 60] });
    const end = index.snap(10, 60 + 3100 / METRES_PER_DEG)!;
    expect(end.distance).toBeCloseTo(3000, 0);
  });

  it('in a route with a gap it snaps to the stretch it is nearest, and counts the length of the first before it', () => {
    const gap = buildCursorIndex(GAP)!;
    const c = gap.snap(10.5, 60.5 + 400 / METRES_PER_DEG)!;
    expect(c.distance).toBeCloseTo(1400, 1);
    expect(haversine(c.position, [10.5, 60.5 + 400 / METRES_PER_DEG])).toBeLessThan(0.01);
  });

  it('is exact at the last interval, which is shorter than the spacing: the end of a 1005 m route is 1005 m', () => {
    const odd = buildCursorIndex(doc([north(10, 60, 1000).concat([[10, 60 + 1005 / METRES_PER_DEG, 200]])]))!;
    const c = odd.snap(10, 60 + 1005 / METRES_PER_DEG)!;
    expect(c.distance).toBeCloseTo(1005, 1);
  });

  it('draws nothing for a point further from the route than the threshold, and does for one just inside it', () => {
    expect(CURSOR_MAX_OFFSET_M).toBe(200);
    const east = (metres: number): number => 10 + metres / (METRES_PER_DEG * Math.cos((60.01 * Math.PI) / 180));
    expect(index.snap(east(CURSOR_MAX_OFFSET_M + 5), 60.01)).toBeNull();
    expect(index.snap(east(CURSOR_MAX_OFFSET_M - 5), 60.01)).not.toBeNull();
    expect(index.snap(11, 61)).toBeNull();
  });
});

describe('assertCursorTarget and resolveCursor', () => {
  it('accepts null, { distance } and [lon, lat]', () => {
    for (const ok of [null, { distance: 5 }, { distance: Number.NaN }, [10, 60], [Number.NaN, 60]]) expect(() => assertCursorTarget(ok)).not.toThrow();
  });

  it('refuses everything else with a TypeError', () => {
    for (const bad of [undefined, 5, '5', {}, { distance: '5' }, [10], [10, 60, 3], ['10', '60'], [10, null], true, () => 1]) {
      expect(() => assertCursorTarget(bad), String(bad)).toThrow(TypeError);
    }
  });

  it('no place on the route for a NaN, a coordinate that is not finite, or no route at all', () => {
    const index = buildCursorIndex(LINE);
    expect(resolveCursor(index, { distance: Number.NaN })).toBeNull();
    expect(resolveCursor(index, [Number.NaN, 60])).toBeNull();
    expect(resolveCursor(index, [10, Infinity])).toBeNull();
    expect(resolveCursor(null, { distance: 5 })).toBeNull();
    expect(resolveCursor(null, [10, 60])).toBeNull();
  });

  it('a distance beyond the route is its end; a coordinate is snapped', () => {
    const index = buildCursorIndex(LINE);
    expect(resolveCursor(index, { distance: 9e9 })?.distance).toBeCloseTo(3000, 0);
    expect(resolveCursor(index, [10, 60 + 500 / METRES_PER_DEG])?.distance).toBeCloseTo(500, 1);
  });
});

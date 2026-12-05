import { describe, expect, it } from 'vitest';
import {
  MAX_RESAMPLED_POINTS,
  cumulativeLengths,
  haversine,
  resampleRoute,
  resampleSegment,
  routeLength,
  segmentLength,
  simplifyRoute,
} from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';

// One degree of arc on a sphere of radius 6371008.8 m is 6371008.8 * pi / 180 = 111195.0802 m.
const DEGREE_M = 111195.0802;

function route(...segments: RouteDocument['segments']): RouteDocument {
  return { version: 1, segments };
}

describe('haversine', () => {
  it('is zero for the same point', () => {
    expect(haversine([10, 59], [10, 59])).toBe(0);
  });

  it('one degree of latitude is 111195 m (mean earth radius 6371008.8 m)', () => {
    expect(haversine([10, 59], [10, 60])).toBeCloseTo(DEGREE_M, 1);
  });

  it('one degree of longitude on the equator is the same as one degree of latitude', () => {
    expect(haversine([0, 0], [1, 0])).toBeCloseTo(DEGREE_M, 1);
  });

  it('a quarter and a half of the equator', () => {
    expect(haversine([0, 0], [90, 0])).toBeCloseTo(10007557.221, 1);
    expect(haversine([0, 0], [180, 0])).toBeCloseTo(20015114.442, 1);
  });

  it('shrinks longitude degrees with latitude: 1 degree at 59 N is about 57.27 km', () => {
    expect(haversine([10, 59], [11, 59])).toBeCloseTo(57269.7, -1);
    // A degree of longitude at 59 N is cos(59 deg) = 0.515 of one at the equator, to within the
    // small curvature effect.
  });

  it('is symmetric', () => {
    const a: Coord = [10.75, 59.91, null];
    const b: Coord = [5.32, 60.39, 12];
    expect(haversine(a, b)).toBe(haversine(b, a));
  });

  it('matches known city distances: Oslo to Bergen about 304 km, London to Paris about 343 km', () => {
    const oslo = [10.7522, 59.9139] as const;
    const bergen = [5.3221, 60.3913] as const;
    const london = [-0.1278, 51.5074] as const;
    const paris = [2.3522, 48.8566] as const;
    expect(haversine(oslo, bergen) / 1000).toBeGreaterThan(303);
    expect(haversine(oslo, bergen) / 1000).toBeLessThan(306);
    expect(haversine(london, paris) / 1000).toBeGreaterThan(342);
    expect(haversine(london, paris) / 1000).toBeLessThan(345);
  });

  it('uses lon first, lat second: swapping them gives a different distance', () => {
    const a = [10, 59] as const;
    const b = [11, 59] as const;
    const swapped = haversine([a[1], a[0]], [b[1], b[0]]);
    expect(swapped).not.toBeCloseTo(haversine(a, b), -2);
  });
});

describe('cumulativeLengths and lengths', () => {
  const equator: Coord[] = [
    [0, 0, null],
    [1, 0, null],
    [2, 0, null],
    [2, 1, null],
  ];

  it('starts at 0 and has one entry per coordinate', () => {
    const lengths = cumulativeLengths(equator);
    expect(lengths).toHaveLength(4);
    expect(lengths[0]).toBe(0);
    expect(lengths[1]).toBeCloseTo(DEGREE_M, 1);
    expect(lengths[2]).toBeCloseTo(2 * DEGREE_M, 1);
    expect(lengths[3]).toBeCloseTo(3 * DEGREE_M, 1);
  });

  it('segmentLength is the last cumulative length', () => {
    expect(segmentLength(equator)).toBeCloseTo(3 * DEGREE_M, 1);
    expect(segmentLength([])).toBe(0);
    expect(segmentLength([[1, 1, null]])).toBe(0);
  });

  it('routeLength sums segments and never adds the gap between them', () => {
    const r = route(
      { coords: [[0, 0, null], [1, 0, null]] },
      { coords: [[50, 0, null], [51, 0, null]] },
    );
    expect(routeLength(r)).toBeCloseTo(2 * DEGREE_M, 1);
  });
});

describe('resampleSegment', () => {
  // About 1111.95 m along the equator.
  const line = {
    coords: [
      [0, 0, null],
      [0.01, 0, null],
    ] as Coord[],
  };

  it('puts points at an even spacing and ends exactly on the last point', () => {
    const out = resampleSegment(line, 100);
    // 0, 100, ..., 1100 and the end at 1111.95 m.
    expect(out.coords).toHaveLength(13);
    expect(out.coords[0]).toEqual([0, 0, null]);
    expect(out.coords[12]).toEqual([0.01, 0, null]);
    const lengths = cumulativeLengths(out.coords);
    for (let i = 1; i < 12; i++) {
      expect((lengths[i] as number) - (lengths[i - 1] as number)).toBeCloseTo(100, 3);
    }
    expect((lengths[12] as number) - (lengths[11] as number)).toBeCloseTo(11.95, 1);
  });

  it('keeps the total length', () => {
    const out = resampleSegment(line, 100);
    expect(segmentLength(out.coords)).toBeCloseTo(segmentLength(line.coords), 3);
  });

  it('follows the polyline round a corner', () => {
    const bent = {
      coords: [
        [0, 0, null],
        [0.009, 0, null],
        [0.009, 0.009, null],
      ] as Coord[],
    };
    const out = resampleSegment(bent, 250);
    const total = segmentLength(bent.coords);
    expect(segmentLength(out.coords)).toBeLessThanOrEqual(total + 1e-6);
    // A resampled path cuts the corner a little but stays within one spacing of the length.
    expect(segmentLength(out.coords)).toBeGreaterThan(total - 250);
    // The first leg is 1000.76 m, so 250 m spacing has points at 250, 500, 750, 1000 on leg one.
    expect(out.coords[4]?.[1]).toBeCloseTo(0, 6);
    expect(out.coords[5]?.[1]).toBeGreaterThan(0);
  });

  it('interpolates height when both ends have it, otherwise gives null', () => {
    const withEle = resampleSegment(
      {
        coords: [
          [0, 0, 100],
          [0.01, 0, 200],
        ],
      },
      inHalf(),
    );
    // Spacing is half the length, so the middle point is at 50 percent of the way.
    expect(withEle.coords).toHaveLength(3);
    expect(withEle.coords[1]?.[2]).toBeCloseTo(150, 6);

    const oneEnd = resampleSegment(
      {
        coords: [
          [0, 0, 100],
          [0.01, 0, null],
        ],
      },
      inHalf(),
    );
    expect(oneEnd.coords[1]?.[2]).toBeNull();
    expect(oneEnd.coords[0]?.[2]).toBe(100);
  });

  it('interpolates times the same way and leaves them out when the source has none', () => {
    const timed = resampleSegment({ ...line, times: [1000, 3000] }, inHalf());
    expect(timed.times).toEqual([1000, 2000, 3000]);
    const partial = resampleSegment({ ...line, times: [1000, null] }, inHalf());
    expect(partial.times).toEqual([1000, null, null]);
    expect(resampleSegment(line, 100).times).toBeUndefined();
  });

  it('survives duplicate points and a zero-length segment', () => {
    const dup = resampleSegment(
      {
        coords: [
          [0, 0, null],
          [0, 0, null],
          [0.01, 0, null],
          [0.01, 0, null],
        ],
      },
      500,
    );
    expect(dup.coords[0]).toEqual([0, 0, null]);
    expect(dup.coords[dup.coords.length - 1]).toEqual([0.01, 0, null]);
    expect(dup.coords.every((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]))).toBe(true);

    const still = resampleSegment(
      {
        coords: [
          [5, 5, null],
          [5, 5, null],
        ],
      },
      100,
    );
    expect(still.coords).toEqual([
      [5, 5, null],
      [5, 5, null],
    ]);
  });

  it('a one-point segment gives that point once; an empty one stays empty', () => {
    expect(resampleSegment({ coords: [[5, 6, 7]] }, 10).coords).toEqual([[5, 6, 7]]);
    expect(resampleSegment({ coords: [[5, 6, 7]], times: [42] }, 10)).toEqual({ coords: [[5, 6, 7]], times: [42] });
    expect(resampleSegment({ coords: [] }, 10).coords).toEqual([]);
  });

  it('refuses a spacing that would make an absurd number of points, with a RangeError', () => {
    expect(MAX_RESAMPLED_POINTS).toBe(5_000_000);
    // 111 km at 1 cm spacing is 11 million points.
    const long = { coords: [[0, 0, null], [1, 0, null]] as Coord[] };
    expect(() => resampleSegment(long, 0.01)).toThrowError(RangeError);
    expect(() => resampleSegment(long, 0.01)).toThrowError(/points/);
    expect(() => resampleSegment(long, 1e-300)).toThrowError(RangeError);
    // Just under the cap works: 111 km every 100 m is 1,113 points.
    expect(resampleSegment(long, 100).coords.length).toBe(1113);
  });

  it('rejects a spacing that is not a positive number', () => {
    expect(() => resampleSegment(line, 0)).toThrowError(RangeError);
    expect(() => resampleSegment(line, -5)).toThrowError(RangeError);
    expect(() => resampleSegment(line, Number.NaN)).toThrowError(RangeError);
    expect(() => resampleSegment(line, Number.POSITIVE_INFINITY)).toThrowError(RangeError);
  });

  function inHalf(): number {
    return segmentLength(line.coords) / 2;
  }
});

describe('resampleRoute', () => {
  it('resamples every segment on its own and never joins them', () => {
    const r = route(
      { coords: [[0, 0, null], [0.01, 0, null]] },
      { coords: [[10, 10, null], [10.01, 10, null]] },
    );
    const out = resampleRoute(r, 200);
    expect(out.segments).toHaveLength(2);
    expect(out.segments[0]?.coords[0]).toEqual([0, 0, null]);
    expect(out.segments[1]?.coords[0]).toEqual([10, 10, null]);
    // No point of segment 0 is anywhere near segment 1.
    expect(Math.max(...(out.segments[0]?.coords.map((c) => c[0]) ?? []))).toBeCloseTo(0.01, 9);
  });

  it('does not mutate the original', () => {
    const r = route({ coords: [[0, 0, null], [0.01, 0, null]] });
    const before = JSON.stringify(r);
    resampleRoute(r, 100);
    expect(JSON.stringify(r)).toBe(before);
  });
});

describe('simplifyRoute', () => {
  /** An L shape: 100 points east along the equator, then 100 points north. */
  function ell(): Coord[] {
    const coords: Coord[] = [];
    for (let i = 0; i <= 100; i++) coords.push([i * 0.001, 0, null]);
    for (let i = 1; i <= 100; i++) coords.push([0.1, i * 0.001, null]);
    return coords;
  }

  it('keeps the corner of an L when the budget is three points', () => {
    const out = simplifyRoute(route({ coords: ell() }), 3);
    expect(out.segments[0]?.coords).toEqual([
      [0, 0, null],
      [0.1, 0, null],
      [0.1, 0.1, null],
    ]);
  });

  it('never exceeds the budget and keeps first and last', () => {
    const coords: Coord[] = [];
    for (let i = 0; i < 1000; i++) coords.push([i * 0.0001, Math.sin(i / 20) * 0.001, i % 7 === 0 ? null : i]);
    const out = simplifyRoute(route({ coords }), 50);
    const kept = out.segments[0]?.coords ?? [];
    expect(kept.length).toBeLessThanOrEqual(50);
    expect(kept.length).toBeGreaterThan(40);
    expect(kept[0]).toEqual(coords[0]);
    expect(kept[kept.length - 1]).toEqual(coords[999]);
  });

  it('follows the original closely: no original point is far from the simplified line', () => {
    const coords: Coord[] = [];
    for (let i = 0; i < 2000; i++) coords.push([i * 0.0001, Math.sin(i / 40) * 0.001, null]);
    const out = simplifyRoute(route({ coords }), 100);
    const kept = out.segments[0]?.coords ?? [];
    // The sine has a peak-to-peak of 220 m. With 100 points over 8 periods that is about 12
    // points per period, so every original point should be within a few metres of the chord.
    let worst = 0;
    let k = 0;
    for (const c of coords) {
      while (k < kept.length - 2 && (kept[k + 1] as Coord)[0] < c[0]) k++;
      const a = kept[k] as Coord;
      const b = kept[k + 1] as Coord;
      const t = (c[0] - a[0]) / (b[0] - a[0]);
      const y = a[1] + t * (b[1] - a[1]);
      worst = Math.max(worst, Math.abs(y - c[1]) * DEGREE_M);
    }
    expect(worst).toBeLessThan(5);
  });

  it('returns an equal copy when the route is already within the budget', () => {
    const r = route({ coords: ell() });
    const out = simplifyRoute(r, 10_000);
    expect(out).toEqual(r);
    expect(out).not.toBe(r);
    expect(out.segments[0]?.coords).not.toBe(r.segments[0]?.coords);
  });

  it('keeps first and last of every segment and never joins segments', () => {
    const a = ell();
    const b = ell().map((c): Coord => [c[0] + 20, c[1] + 20, null]);
    const out = simplifyRoute(route({ coords: a }, { coords: b }), 10);
    expect(out.segments).toHaveLength(2);
    const [s0, s1] = out.segments;
    expect(s0?.coords[0]).toEqual(a[0]);
    expect(s0?.coords[s0.coords.length - 1]).toEqual(a[a.length - 1]);
    expect(s1?.coords[0]).toEqual(b[0]);
    expect(s1?.coords[s1.coords.length - 1]).toEqual(b[b.length - 1]);
    const total = (s0?.coords.length ?? 0) + (s1?.coords.length ?? 0);
    expect(total).toBeLessThanOrEqual(10);
  });

  it('gives each segment two points even if the budget is smaller than that', () => {
    const out = simplifyRoute(route({ coords: ell() }, { coords: ell() }), 1);
    expect(out.segments.map((s) => s.coords.length)).toEqual([2, 2]);
  });

  it('keeps times and heights aligned with the points it keeps', () => {
    const coords = ell().map((c, i): Coord => [c[0], c[1], i]);
    const times = coords.map((_c, i) => 1_000_000 + i * 1000);
    const out = simplifyRoute(route({ coords, times }), 3);
    const seg = out.segments[0];
    expect(seg?.coords).toHaveLength(3);
    expect(seg?.times).toEqual([1_000_000, 1_000_000 + 100 * 1000, 1_000_000 + 200 * 1000]);
    expect(seg?.coords.map((c) => c[2])).toEqual([0, 100, 200]);
  });

  it('does not mutate the original document', () => {
    const r = route({ coords: ell() });
    const before = JSON.stringify(r);
    simplifyRoute(r, 3);
    expect(JSON.stringify(r)).toBe(before);
    expect(r.segments[0]?.coords).toHaveLength(201);
  });

  it('handles a very large segment without blowing the stack', () => {
    const coords: Coord[] = [];
    for (let i = 0; i < 200_000; i++) coords.push([i * 0.00001, Math.sin(i / 500) * 0.01, null]);
    const out = simplifyRoute(route({ coords }), 2000);
    expect(out.segments[0]?.coords.length).toBeLessThanOrEqual(2000);
  });

  it('rejects a budget that is not a positive integer', () => {
    const r = route({ coords: ell() });
    expect(() => simplifyRoute(r, 0)).toThrowError(RangeError);
    expect(() => simplifyRoute(r, 2.5)).toThrowError(RangeError);
    expect(() => simplifyRoute(r, Number.NaN)).toThrowError(RangeError);
  });
});

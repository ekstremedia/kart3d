import { describe, expect, it } from 'vitest';
import { routeLength } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import { computeStats } from '../../src/core/stats.js';

function route(...segments: RouteDocument['segments']): RouteDocument {
  return { version: 1, segments };
}

/** Points a metre or so apart; the position does not matter for the height tests. */
function withHeights(heights: Array<number | null>): Coord[] {
  return heights.map((ele, i): Coord => [10 + i * 0.00001, 59, ele]);
}

describe('computeStats', () => {
  it('distance is the horizontal length of the route', () => {
    const r = route({ coords: [[0, 0, null], [1, 0, null]] }, { coords: [[5, 5, null], [5, 6, null]] });
    expect(computeStats(r).distance_m).toBeCloseTo(2 * 111195.0802, 1);
    expect(computeStats(r).distance_m).toBeCloseTo(routeLength(r), 6);
  });

  it('leaves out height stats when no point has a height', () => {
    const stats = computeStats(route({ coords: withHeights([null, null, null]) }));
    expect(stats.max_alt_m).toBeUndefined();
    expect(stats.ascent_m).toBeUndefined();
    expect(stats.descent_m).toBeUndefined();
    expect(stats.distance_m).toBeGreaterThan(0);
  });

  it('highest point is the largest height over all segments, ignoring null', () => {
    const stats = computeStats(
      route({ coords: withHeights([100, null, 250, 90]) }, { coords: withHeights([300, 120]) }),
    );
    expect(stats.max_alt_m).toBe(300);
  });

  it('ascent and descent add up the climbs and the drops', () => {
    const stats = computeStats(route({ coords: withHeights([0, 10, 5, 20]) }), { threshold: 0 });
    expect(stats.ascent_m).toBe(25);
    expect(stats.descent_m).toBe(5);
  });

  it('ignores height noise below the threshold (3 m by default)', () => {
    const noisy = withHeights([100, 101, 100, 101, 100, 102, 100, 101]);
    const stats = computeStats(route({ coords: noisy }));
    expect(stats.ascent_m).toBe(0);
    expect(stats.descent_m).toBe(0);
    // But a real climb in noisy data still counts, from the last confirmed height.
    const climb = withHeights([100, 101, 100, 104, 103, 108]);
    expect(computeStats(route({ coords: climb })).ascent_m).toBe(8);
    expect(computeStats(route({ coords: climb })).descent_m).toBe(0);
  });

  it('does not count the jump between two segments, and skips null heights', () => {
    const stats = computeStats(
      route({ coords: withHeights([0, 10]) }, { coords: withHeights([500, null, 490]) }),
      { threshold: 0 },
    );
    expect(stats.ascent_m).toBe(10);
    expect(stats.descent_m).toBe(10);
  });

  it('duration is the span of the timestamps in seconds, and absent without times', () => {
    const base = Date.UTC(2026, 5, 20, 8, 0, 0);
    const timed = computeStats(
      route({
        coords: withHeights([null, null, null]),
        times: [base, null, base + 90_000],
      }),
    );
    expect(timed.duration_s).toBe(90);
    expect(computeStats(route({ coords: withHeights([null, null]) })).duration_s).toBeUndefined();
  });

  it('rejects a threshold that is not a finite number of 0 or more', () => {
    const r = route({ coords: withHeights([0, 10]) });
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => computeStats(r, { threshold: bad })).toThrowError(RangeError);
    }
    expect(computeStats(r, { threshold: 0 }).ascent_m).toBe(10);
  });

  it('duration spans several segments, from the earliest to the latest time', () => {
    const base = 1_000_000;
    const stats = computeStats(
      route(
        { coords: withHeights([null, null]), times: [base, base + 10_000] },
        { coords: withHeights([null, null]), times: [base + 60_000, base + 70_000] },
      ),
    );
    expect(stats.duration_s).toBe(70);
  });
});

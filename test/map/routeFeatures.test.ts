import { describe, expect, it } from 'vitest';
import { DEFAULT_DRAW_BUDGET, EMPTY_LINES, EMPTY_POINTS, buildRouteFeatures } from '../../src/map/routeFeatures.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';

const doc = (...segments: Coord[][]): RouteDocument => ({
  version: 1,
  segments: segments.map((coords) => ({ coords })),
});

/** A wiggly line of n points starting at lon0, so simplification has something to remove. */
function wiggle(n: number, lon0: number, lat0 = 60): Coord[] {
  const out: Coord[] = [];
  for (let i = 0; i < n; i++) out.push([lon0 + i * 0.0001, lat0 + Math.sin(i / 3) * 0.001, 100 + i]);
  return out;
}

describe('buildRouteFeatures', () => {
  it('draws a segment as one line of [lon, lat] pairs, dropping the height', () => {
    const r = buildRouteFeatures(doc([[10, 60, 5], [10.1, 60.1, 9]]));
    expect(r.line.features).toHaveLength(1);
    expect(r.line.features[0]?.geometry).toEqual({
      type: 'MultiLineString',
      coordinates: [[[10, 60], [10.1, 60.1]]],
    });
  });

  it('never joins segments: a gap is two lines in the same MultiLineString', () => {
    const r = buildRouteFeatures(doc([[10, 60, 0], [10.1, 60, 0]], [[11, 61, 0], [11.1, 61, 0]]));
    const g = r.line.features[0]?.geometry;
    expect(g?.type).toBe('MultiLineString');
    expect(g?.coordinates).toEqual([
      [[10, 60], [10.1, 60]],
      [[11, 61], [11.1, 61]],
    ]);
  });

  it('puts a start marker on the first point and an end marker on the last point of the whole route', () => {
    const r = buildRouteFeatures(doc([[10, 60, 0], [10.1, 60, 0]], [[11, 61, 0], [11.1, 61.2, 0]]));
    expect(r.ends.features.map((f) => [f.properties.kind, f.geometry.coordinates])).toEqual([
      ['start', [10, 60]],
      ['end', [11.1, 61.2]],
    ]);
  });

  it('simplifies for drawing to the vertex budget but keeps both ends of every segment', () => {
    const a = wiggle(500, 10);
    const b = wiggle(500, 12);
    const original = doc(a, b);
    const r = buildRouteFeatures(original, 100);
    const lines = r.line.features[0]?.geometry.coordinates ?? [];
    const drawn = lines.reduce((n, l) => n + l.length, 0);
    expect(drawn).toBeLessThanOrEqual(100);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.[0]).toEqual([a[0]?.[0], a[0]?.[1]]);
    expect(lines[0]?.at(-1)).toEqual([a.at(-1)?.[0], a.at(-1)?.[1]]);
    expect(lines[1]?.[0]).toEqual([b[0]?.[0], b[0]?.[1]]);
  });

  it('does not change the document it was given', () => {
    const original = doc(wiggle(500, 10));
    const copy = structuredClone(original);
    buildRouteFeatures(original, 50);
    expect(original).toEqual(copy);
  });

  it('has a default budget generous enough that an ordinary walk is drawn whole', () => {
    expect(DEFAULT_DRAW_BUDGET).toBeGreaterThanOrEqual(10_000);
    const r = buildRouteFeatures(doc(wiggle(2000, 10)));
    expect(r.line.features[0]?.geometry.coordinates[0]).toHaveLength(2000);
  });

  it('rejects a budget that is not a positive integer', () => {
    expect(() => buildRouteFeatures(doc(wiggle(5, 10)), 0)).toThrow(RangeError);
  });

  it('returns empty collections for no route', () => {
    const r = buildRouteFeatures(null);
    expect(r.line).toEqual(EMPTY_LINES);
    expect(r.ends).toEqual(EMPTY_POINTS);
    expect(r.bounds).toBeNull();
  });

  it('reports the bounds of the whole original route, not of the simplified drawing', () => {
    const r = buildRouteFeatures(doc([[10, 60, 0], [10.5, 60.5, 0]], [[9, 59, 0], [9.2, 59.1, 0]]));
    expect(r.bounds).toEqual([9, 59, 10.5, 60.5]);
  });
});

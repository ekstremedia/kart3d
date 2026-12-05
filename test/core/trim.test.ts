import { describe, expect, it } from 'vitest';
import { trimRoute } from '../../src/core/trim.js';
import { routeLength, segmentLength } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';

// A straight line due north from 59.0 N: 0.001 degrees of latitude is 111.2 m, so 11 points make about 1112 m.
const line = (n: number, lon = 10, lat0 = 59): Coord[] => Array.from({ length: n }, (_, i) => [lon, lat0 + i * 0.001, 100 + i] as Coord);
const doc = (...segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });

describe('trimRoute', () => {
  it('cuts the requested metres from the start and the end of a single segment', () => {
    const route = doc(line(11));
    const total = routeLength(route);
    const out = trimRoute(route, { startM: 200, endM: 150 });
    expect(routeLength(out)).toBeCloseTo(total - 350, 3);
    // The new first point is 200 m along the old line, not the old first point.
    const first = out.segments[0]?.coords[0] as Coord;
    expect(first[1]).toBeCloseTo(59 + 200 / 111194.9, 5);
    expect(first[2]).toBeGreaterThan(101);
  });

  it('keeps the vertices strictly between the cuts and interpolates the heights at the cut points', () => {
    const out = trimRoute(doc(line(11)), { startM: 55.6, endM: 0 });
    const coords = out.segments[0]?.coords as Coord[];
    // 55.6 m is half way between vertex 0 and 1 (111.2 m apart): height 100.5, and the old vertex 0 is gone.
    expect(coords[0]?.[2]).toBeCloseTo(100.5, 1);
    expect(coords).toHaveLength(11);
    expect(coords[coords.length - 1]).toEqual([10, 59.01, 110]);
  });

  it('consumes whole short segments and cuts the next one, across a gap', () => {
    const route = doc(line(3, 10, 59), line(11, 10.1, 59));
    const first = segmentLength(route.segments[0]?.coords as Coord[]);
    const out = trimRoute(route, { startM: first + 100, endM: 0 });
    expect(out.segments).toHaveLength(1);
    expect(out.segments[0]?.coords[0]?.[0]).toBe(10.1);
    expect(routeLength(out)).toBeCloseTo(routeLength(route) - first - 100, 3);
  });

  it('cuts the end across segments too, and keeps a gap between the segments that remain', () => {
    const route = doc(line(11, 10, 59), line(3, 10.1, 59), line(11, 10.2, 59));
    const last = segmentLength(route.segments[2]?.coords as Coord[]);
    const middle = segmentLength(route.segments[1]?.coords as Coord[]);
    const out = trimRoute(route, { startM: 0, endM: last + middle + 50 });
    expect(out.segments).toHaveLength(1);
    expect(routeLength(out)).toBeCloseTo(routeLength(route) - last - middle - 50, 3);

    const both = trimRoute(route, { startM: 100, endM: 100 });
    expect(both.segments).toHaveLength(3);
  });

  it('does nothing for 0 and 0, and never changes its input', () => {
    const route = doc(line(5));
    const before = JSON.stringify(route);
    const out = trimRoute(route, { startM: 0, endM: 0 });
    expect(out).toEqual(route);
    trimRoute(route, { startM: 100, endM: 100 });
    expect(JSON.stringify(route)).toBe(before);
  });

  it('carries times along, interpolated at the cut points', () => {
    const route: RouteDocument = { version: 1, segments: [{ coords: line(3), times: [0, 1000, 2000] }] };
    const out = trimRoute(route, { startM: 55.6, endM: 0 });
    expect(out.segments[0]?.times?.[0]).toBeCloseTo(500, 0);
    expect(out.segments[0]?.times).toHaveLength(out.segments[0]?.coords.length as number);
  });

  it('throws when nothing would remain, naming the lengths', () => {
    const route = doc(line(11));
    expect(() => trimRoute(route, { startM: 600, endM: 600 })).toThrow(/nothing|remain/i);
    expect(() => trimRoute(route, { startM: 5000, endM: 0 })).toThrow(/1112 m/);
    // Exactly the whole route is also nothing.
    expect(() => trimRoute(route, { startM: routeLength(route), endM: 0 })).toThrow();
  });

  it('fails closed when less than a metre would remain (a sliver is not a route)', () => {
    const route = doc(line(11));
    const total = routeLength(route);
    expect(() => trimRoute(route, { startM: total - 0.5, endM: 0 })).toThrow(/leaves nothing/);
    expect(() => trimRoute(route, { startM: 500, endM: total - 500 - 0.99 })).toThrow(/leaves nothing/);
    // A metre and a bit is a route.
    expect(routeLength(trimRoute(route, { startM: total - 1.5, endM: 0 }))).toBeCloseTo(1.5, 2);
  });

  it('drops a segment that the trim leaves shorter than a metre, and keeps the others', () => {
    const route = doc(line(11, 10, 59), line(11, 10.1, 59));
    const first = segmentLength(route.segments[0]?.coords as Coord[]);
    const out = trimRoute(route, { startM: first - 0.4, endM: 0 });
    expect(out.segments).toHaveLength(1);
    expect(out.segments[0]?.coords[0]?.[0]).toBe(10.1);
    // The same at the other end.
    const second = segmentLength(route.segments[1]?.coords as Coord[]);
    const out2 = trimRoute(route, { startM: 0, endM: second - 0.4 });
    expect(out2.segments).toHaveLength(1);
    expect(out2.segments[0]?.coords[0]?.[0]).toBe(10);
  });

  it('cuts exactly at a segment boundary and exactly at a vertex without a duplicate or empty piece', () => {
    const route = doc(line(3, 10, 59), line(3, 10.1, 59));
    const first = segmentLength(route.segments[0]?.coords as Coord[]);
    const atBoundary = trimRoute(route, { startM: first, endM: 0 });
    expect(atBoundary.segments).toHaveLength(1);
    expect(atBoundary.segments[0]?.coords).toHaveLength(3);
    const endBoundary = trimRoute(route, { startM: 0, endM: first });
    expect(endBoundary.segments).toHaveLength(1);
    expect(endBoundary.segments[0]?.coords).toHaveLength(3);

    const one = segmentLength((line(3) as Coord[]).slice(0, 2));
    const atVertex = trimRoute(doc(line(5)), { startM: one, endM: 0 });
    const coords = atVertex.segments[0]?.coords as Coord[];
    expect(coords).toHaveLength(4);
    expect(coords[0]?.[1]).toBeCloseTo(59.001, 7);
    expect(coords[1]?.[1]).toBeCloseTo(59.002, 7);
  });

  it('copes with duplicate points and with segments of no length', () => {
    const dup: Coord[] = [[10, 59, 1], [10, 59, 1], [10, 59.001, 2], [10, 59.001, 2], [10, 59.002, 3]];
    const out = trimRoute(doc(dup), { startM: 50, endM: 50 });
    const coords = out.segments[0]?.coords as Coord[];
    expect(routeLength(out)).toBeCloseTo(routeLength(doc(dup)) - 100, 3);
    for (let i = 1; i < coords.length; i++) expect(coords[i]?.[1]).toBeGreaterThanOrEqual(coords[i - 1]?.[1] as number);
    // A segment whose points are all the same place has no length: a trim removes it, no trim keeps it as it was.
    const still: Coord[] = [[11, 60, 5], [11, 60, 5]];
    const route = doc(line(11), still);
    expect(trimRoute(route, { startM: 10, endM: 0 }).segments).toHaveLength(1);
    expect(trimRoute(route, { startM: 0, endM: 0 }).segments).toHaveLength(2);
  });

  it('rejects negative or non-finite amounts', () => {
    expect(() => trimRoute(doc(line(5)), { startM: -1, endM: 0 })).toThrow(RangeError);
    expect(() => trimRoute(doc(line(5)), { startM: 0, endM: Number.NaN })).toThrow(RangeError);
  });
});

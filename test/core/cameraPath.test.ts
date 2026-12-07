import { describe, expect, it } from 'vitest';
import {
  COURSE_ARM_M,
  HEADING_TAU_S,
  buildRig,
  computePose,
  newPoseState,
  shortestAngleDelta,
  walkedPath,
} from '../../src/core/cameraPath.js';
import { PRESETS } from '../../src/core/presets.js';
import { chooseHeightSource } from '../../src/core/profile.js';
import { haversine, routeLength } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import { legs } from '../helpers/legs.js';

const angleDistance = (a: number, b: number): number => Math.abs(shortestAngleDelta(a, b));
// 0.001 degree of latitude is 111.195 m.
const north = (lon: number, lat0: number, metres: number, ele: number | null = 0): Coord[] => {
  const n = Math.round(metres / 10) + 1;
  return Array.from({ length: n }, (_, i): Coord => [lon, lat0 + (i * 10) / 111195.0802, ele]);
};
const east = (lon0: number, lat: number, metres: number): Coord[] => {
  const n = Math.round(metres / 10) + 1;
  const dLon = 10 / (111195.0802 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: n }, (_, i): Coord => [lon0 + i * dLon, lat, 0]);
};
const doc = (...segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });

/** A line of steps of 10 m, each turned by the next bearing in `bearings` (degrees, 0 = north), from [10, 60]. */
const walkBearings = (bearings: number[]): Coord[] => {
  const coords: Coord[] = [[10, 60, 0]];
  let lon = 10;
  let lat = 60;
  for (const b of bearings) {
    lat += (10 * Math.cos((b * Math.PI) / 180)) / 111195.0802;
    lon += (10 * Math.sin((b * Math.PI) / 180)) / (111195.0802 * Math.cos((lat * Math.PI) / 180));
    coords.push([lon, lat, 0]);
  }
  return coords;
};

// The heading of the rig is the circular mean of the step directions ahead (the rig's `headings()`).
describe('the rig heading is a circular mean', () => {
  it('steps at 359 and 1 degrees average to north (0), never south (180)', () => {
    const rig = buildRig(doc(walkBearings([359, 1, 359, 1, 359, 1, 359, 1, 359, 1])), { headingWindow_m: 40 });
    for (const s of [0, 20, 40]) expect(angleDistance(rig.at(s).heading, 0)).toBeLessThan(0.5);
  });

  it('wraps: steps at 350, 10 and 0 degrees average to north', () => {
    const rig = buildRig(doc(walkBearings([350, 10, 0, 350, 10, 0, 350, 10, 0, 350])), { headingWindow_m: 30 });
    expect(angleDistance(rig.at(0).heading, 0)).toBeLessThan(0.5);
    expect(angleDistance(rig.at(30).heading, 0)).toBeLessThan(0.5);
  });

  it('is the ordinary mean away from north: 80 and 100 degrees average to 90', () => {
    const rig = buildRig(doc(walkBearings([80, 100, 80, 100, 80, 100])), { headingWindow_m: 20 });
    expect(angleDistance(rig.at(0).heading, 90)).toBeLessThan(0.5);
  });

  it('is in [0, 360): a route going west heads 270, not -90', () => {
    const rig = buildRig(doc(walkBearings(Array.from({ length: 30 }, () => 270))), { headingWindow_m: 100 });
    const h = rig.at(100).heading;
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(360);
    expect(h).toBeCloseTo(270, 0);
  });

  it('steps that cancel out (there and back) leave a heading that is still a number in [0, 360)', () => {
    const rig = buildRig(doc(walkBearings([0, 0, 0, 0, 0, 180, 180, 180, 180, 180])), { headingWindow_m: 100 });
    for (const s of [0, 30, 50, 80]) {
      const h = rig.at(s).heading;
      expect(Number.isFinite(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
    }
  });
});

describe('shortestAngleDelta', () => {
  it('goes the short way round', () => {
    expect(shortestAngleDelta(359, 1)).toBeCloseTo(2, 9);
    expect(shortestAngleDelta(1, 359)).toBeCloseTo(-2, 9);
    expect(shortestAngleDelta(90, 100)).toBeCloseTo(10, 9);
  });
});

describe('buildRig', () => {
  it('has the horizontal length of the route, and the gap between segments counts for nothing', () => {
    const route = doc(north(10, 60, 1000), north(11, 61, 500));
    const rig = buildRig(route, { headingWindow_m: 200 });
    expect(rig.length_m).toBeCloseTo(routeLength(route), 6);
    expect(rig.segments).toHaveLength(2);
    expect(rig.segments[1]?.start_m).toBeCloseTo(rig.segments[0]?.length_m ?? NaN, 9);
  });

  it('at() follows the line by metres, not by vertex', () => {
    const rig = buildRig(doc(north(10, 60, 1000)), { headingWindow_m: 200 });
    const p = rig.at(500);
    expect(p.lon).toBeCloseTo(10, 9);
    expect(haversine([10, 60], [p.lon, p.lat])).toBeCloseTo(500, 1);
    const end = rig.at(1e9);
    expect(haversine([10, 60], [end.lon, end.lat])).toBeCloseTo(1000, 1);
    const start = rig.at(-5);
    expect(start.lat).toBe(60);
  });

  it('heights are interpolated, and null where the route has none', () => {
    const withEle: Coord[] = [[10, 60, 100], [10, 60.01, 200]];
    const rig = buildRig(doc(withEle), { headingWindow_m: 200 });
    expect(rig.at(rig.length_m / 2).ele).toBeCloseTo(150, 1);
    const none = buildRig(doc([[10, 60, null], [10, 60.01, null]]), { headingWindow_m: 200 });
    expect(none.at(100).ele).toBeNull();
  });

  it('heading: north is 0, east is 90', () => {
    expect(angleDistance(buildRig(doc(north(10, 60, 1000)), { headingWindow_m: 200 }).at(300).heading, 0)).toBeLessThan(0.01);
    expect(angleDistance(buildRig(doc(east(10, 60, 1000)), { headingWindow_m: 200 }).at(300).heading, 90)).toBeLessThan(0.1);
  });

  it('heading: a zigzag across north averages to north, not south', () => {
    // Steps alternate between about 20 degrees west and 20 degrees east of north.
    const zig: Coord[] = [[10, 60, 0]];
    const dLat = 100 / 111195.0802;
    const dLon = (36.4 / (111195.0802 * Math.cos((60 * Math.PI) / 180)));
    for (let i = 1; i <= 20; i++) zig.push([10 + (i % 2 === 1 ? dLon : 0), 60 + i * dLat, 0]);
    const rig = buildRig(doc(zig), { headingWindow_m: 400 });
    for (const s of [0, 150, 700, 1200]) expect(angleDistance(rig.at(s).heading, 0)).toBeLessThan(12);
  });

  it('heading: a window that spans a turn averages the two directions ahead (a quarter turn is 45 degrees at the corner)', () => {
    // 1000 m north, then 1000 m east: at the corner a 200 m look-ahead sees only the east leg.
    const corner = north(10, 60, 1000);
    const last = corner[corner.length - 1] as Coord;
    const route = doc([...corner, ...east(last[0], last[1], 1000).slice(1)]);
    const rig = buildRig(route, { headingWindow_m: 200 });
    expect(angleDistance(rig.at(900).heading, 45)).toBeLessThan(15); // 100 m north, 100 m east ahead
    expect(angleDistance(rig.at(500).heading, 0)).toBeLessThan(0.5);
    expect(angleDistance(rig.at(1200).heading, 90)).toBeLessThan(0.5);
  });

  it('heading across north: a leg going north-west then north-east is not turned round', () => {
    const lat = 60;
    const dLon = 50 / (111195.0802 * Math.cos((lat * Math.PI) / 180));
    const dLat = 100 / 111195.0802;
    const pts: Coord[] = [[10, lat, 0]];
    for (let i = 1; i <= 10; i++) pts.push([10 + (i <= 5 ? -i : i - 10) * dLon, lat + i * dLat, 0]);
    const rig = buildRig(doc(pts), { headingWindow_m: 300 });
    for (let s = 0; s < rig.length_m; s += 50) {
      const h = rig.at(s).heading;
      expect(Math.min(h, 360 - h)).toBeLessThan(40);
    }
  });

  it('the heading window never reaches across a gap', () => {
    const route = doc(north(10, 60, 1000), east(10.5, 60, 1000));
    const rig = buildRig(route, { headingWindow_m: 400 });
    const firstEnd = rig.segments[0]?.length_m ?? 0;
    // Just before the end of the first segment, still north; just after the start of the second, east.
    expect(angleDistance(rig.at(firstEnd - 10, 0).heading, 0)).toBeLessThan(0.01);
    expect(angleDistance(rig.at(firstEnd - 1, 0).heading, 0)).toBeLessThan(0.01);
    expect(angleDistance(rig.at(firstEnd + 1).heading, 90)).toBeLessThan(0.5);
    expect(angleDistance(rig.at(firstEnd).heading, 90)).toBeLessThan(0.5);
  });

  it('segmentIndexAt: the segment a metre belongs to, the boundary to the later one, the end to the last', () => {
    const rig = buildRig(doc(north(10, 60, 1000), north(11, 61, 500)), { headingWindow_m: 200 });
    const first = rig.segments[0]?.length_m ?? 0;
    expect(rig.segmentIndexAt(0)).toBe(0);
    expect(rig.segmentIndexAt(first - 0.001)).toBe(0);
    expect(rig.segmentIndexAt(first)).toBe(1);
    expect(rig.segmentIndexAt(rig.length_m)).toBe(1);
    expect(rig.segmentIndexAt(1e12)).toBe(1);
    expect(rig.segmentIndexAt(-1)).toBe(0);
  });

  it('at(s, segment) can hold the end of the earlier segment at the boundary', () => {
    const rig = buildRig(doc(north(10, 60, 1000), north(11, 61, 500)), { headingWindow_m: 200 });
    const first = rig.segments[0]?.length_m ?? 0;
    const held = rig.at(first, 0);
    expect(held.lon).toBeCloseTo(10, 9);
    expect(held.segment).toBe(0);
    expect(rig.at(first).lon).toBeCloseTo(11, 9);
  });
});

// The course is the direction of the line itself at a place: the chord from COURSE_ARM_M behind to COURSE_ARM_M ahead, on one segment.
describe('the course at a place on the route', () => {
  const rigOf = (...segments: Coord[][]) => buildRig(doc(...segments), { headingWindow_m: 200 });
  const START: [number, number] = [10, 60];

  it('the arm is 25 m', () => {
    expect(COURSE_ARM_M).toBe(25);
  });

  it('on a straight line it is the line\'s direction wherever you ask: north 0, east 90, south 180, west 270, in [0, 360)', () => {
    for (const bearing of [0, 90, 180, 270, 45, 315]) {
      const rig = rigOf(legs(START, [[bearing, 600]]));
      for (const s of [0, 7, 100, 333, 590, 600]) expect(angleDistance(rig.courseAt(s), bearing)).toBeLessThan(0.1);
      const c = rig.courseAt(300);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(360);
    }
  });

  it('a non-finite place (NaN, an infinity) is read as the start: the course is a number in [0, 360), never NaN', () => {
    const rig = rigOf(legs(START, [[90, 600]]));
    for (const s of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const c = rig.courseAt(s);
      expect(Number.isNaN(c)).toBe(false);
      expect(c).toBe(rig.courseAt(0));
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(360);
    }
    expect(angleDistance(rig.courseAt(Number.NaN), 90)).toBeLessThan(0.1);
  });

  it('at a right-angle corner it is the leg\'s own direction before it and the next leg\'s after it, while the heading is still the mean of both', () => {
    // North 500 m, then east 500 m. 100 m before the corner the camera's heading (a 200 m look-ahead) is 45 degrees: half north, half east.
    const rig = rigOf(legs(START, [[0, 500], [90, 500]]));
    expect(angleDistance(rig.at(400).heading, 45)).toBeLessThan(3);
    expect(angleDistance(rig.courseAt(400), 0)).toBeLessThan(0.1);
    // A chord's arm before the corner (30 m) and after it: exactly the legs.
    expect(angleDistance(rig.courseAt(470), 0)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(530), 90)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(700), 90)).toBeLessThan(0.1);
  });

  it('turns through the corner over the two arms, from one leg to the other without a jump, and is 45 degrees at the corner itself', () => {
    const rig = rigOf(legs(START, [[0, 500], [90, 500]]));
    expect(angleDistance(rig.courseAt(500), 45)).toBeLessThan(0.5);
    let previous = rig.courseAt(470);
    for (let s = 471; s <= 530; s++) {
      const c = rig.courseAt(s);
      expect(c).toBeGreaterThanOrEqual(previous - 1e-9); // north towards east: only clockwise
      expect(c - previous).toBeLessThan(5); // no jump: under 5 degrees a metre
      previous = c;
    }
    // A few metres before the corner it has begun to turn, but is nearer the leg it is on than the mean.
    expect(rig.courseAt(495)).toBeGreaterThan(20);
    expect(rig.courseAt(495)).toBeLessThan(40);
    expect(rig.courseAt(505)).toBeGreaterThan(50);
    expect(rig.courseAt(505)).toBeLessThan(70);
  });

  it('a left turn goes the short way round north: west of north is 350, not -10', () => {
    const rig = rigOf(legs(START, [[0, 300], [270, 300]]));
    expect(angleDistance(rig.courseAt(100), 0)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(300), 315)).toBeLessThan(0.5);
    expect(angleDistance(rig.courseAt(500), 270)).toBeLessThan(0.1);
  });

  it('at the start it is the direction of the first stretch (the chord ahead) and at the end the direction of the last (the chord behind), whatever the heading mean says', () => {
    // East 100 m, north 1000 m, east 100 m: the 200 m heading mean at both ends is 45 degrees, the line itself is east.
    const rig = rigOf(legs(START, [[90, 100], [0, 1000], [90, 100]]));
    expect(angleDistance(rig.at(0).heading, 45)).toBeLessThan(3);
    expect(angleDistance(rig.at(rig.length_m).heading, 45)).toBeLessThan(3);
    expect(angleDistance(rig.courseAt(0), 90)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(rig.length_m), 90)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(rig.length_m + 50), 90)).toBeLessThan(0.1); // past the end is the end
    expect(angleDistance(rig.courseAt(-20), 90)).toBeLessThan(0.1); // before the start is the start
    expect(angleDistance(rig.courseAt(600), 0)).toBeLessThan(0.1);
  });

  it('on a drive the heading is a 1 km mean, and the course is still the line under the playhead', () => {
    const drive = buildRig(doc(legs(START, [[0, 1500], [90, 1500]])), { headingWindow_m: 1000 });
    expect(angleDistance(drive.at(1000).heading, 45)).toBeLessThan(5);
    expect(angleDistance(drive.courseAt(1000), 0)).toBeLessThan(0.1);
  });

  it('never reaches across a gap: the end of the earlier segment is the chord behind, the start of the later one the chord ahead', () => {
    // North 300 m, a gap (the next segment starts far away), then east 300 m.
    const rig = rigOf(legs(START, [[0, 300]]), legs([10.5, 60.5], [[90, 300]]));
    expect(rig.segments).toHaveLength(2);
    const b = rig.segments[1]?.start_m as number; // about 300
    expect(angleDistance(rig.courseAt(b, 0), 0)).toBeLessThan(0.1); // the end of the first
    expect(angleDistance(rig.courseAt(b), 90)).toBeLessThan(0.1); // the boundary belongs to the later one: its start
    expect(angleDistance(rig.courseAt(b, 1), 90)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(b - 10), 0)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(b + 10), 90)).toBeLessThan(0.1);
    // Nothing of the gap's direction (north-east, 45) in any metre around it.
    for (let s = b - 30; s <= b + 30; s++) {
      const c = rig.courseAt(s);
      expect(Math.min(angleDistance(c, 0), angleDistance(c, 90))).toBeLessThan(0.1);
    }
  });

  it('on a segment shorter than the arm it is the direction of the whole segment, and defined everywhere on it', () => {
    const rig = rigOf(legs(START, [[0, 200]]), legs([10.2, 60.2], [[90, 20]]), legs([10.4, 60.4], [[180, 200]]));
    const start = rig.segments[1]?.start_m as number;
    for (const s of [start, start + 5, start + 10, start + 20]) expect(angleDistance(rig.courseAt(s), 90)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(start + 20, 1), 90)).toBeLessThan(0.1);
    // A segment of 3 m, a single step.
    const tiny = rigOf(legs(START, [[0, 100]]), [[10.3, 60.3, 0], [10.3, 60.3 + 3 / 111195.0802, 0]], legs([10.5, 60.5], [[90, 100]]));
    const at3 = tiny.segments[1]?.start_m as number;
    expect(tiny.segments[1]?.length_m).toBeCloseTo(3, 1);
    for (const s of [at3, at3 + 1.5, at3 + 3]) expect(angleDistance(tiny.courseAt(s, 1), 0)).toBeLessThan(0.1);
  });

  it('holds through a knot of points with no length: duplicate points in a line change nothing', () => {
    const a = legs(START, [[0, 100], [90, 100]]);
    const knot: Coord[] = [...a.slice(0, 11), a[10] as Coord, a[10] as Coord, a[10] as Coord, ...a.slice(11)];
    const plain = rigOf(a);
    const withKnot = rigOf(knot);
    expect(withKnot.length_m).toBeCloseTo(plain.length_m, 6);
    for (const s of [0, 50, 95, 100, 105, 150, 200]) expect(angleDistance(withKnot.courseAt(s), plain.courseAt(s))).toBeLessThan(0.01);
  });

  it('a knot at the start or at the end of a segment does not take the direction away', () => {
    const a = legs(START, [[90, 200]]);
    const rig = rigOf([a[0] as Coord, a[0] as Coord, a[0] as Coord, ...a, a.at(-1) as Coord, a.at(-1) as Coord]);
    expect(angleDistance(rig.courseAt(0), 90)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(rig.length_m), 90)).toBeLessThan(0.1);
  });

  it('a segment that is one place has no direction of its own: it takes the nearest real one, the earlier segment\'s end first', () => {
    const lonely: Coord[] = [[10.3, 60.3, 0], [10.3, 60.3, 0], [10.3, 60.3, 0]];
    const rig = rigOf(legs(START, [[0, 100]]), lonely, legs([10.5, 60.5], [[90, 100]]));
    expect(rig.segments[1]?.length_m).toBe(0);
    expect(angleDistance(rig.courseAt(100, 1), 0)).toBeLessThan(0.1);
    // With nothing before it, the next one's start.
    const first = rigOf(lonely, legs([10.5, 60.5], [[90, 100]]));
    expect(angleDistance(first.courseAt(0, 0), 90)).toBeLessThan(0.1);
    // Nothing real anywhere: 0, a number.
    expect(rigOf(lonely).courseAt(0)).toBe(0);
  });

  it('where the line goes out and comes back the chord has no length: it is the direction of the nearest real step, a number in [0, 360)', () => {
    const rig = rigOf(legs(START, [[0, 100], [180, 100]]));
    const c = rig.courseAt(100);
    expect(Number.isFinite(c)).toBe(true);
    expect(Math.min(angleDistance(c, 0), angleDistance(c, 180))).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(50), 0)).toBeLessThan(0.1);
    expect(angleDistance(rig.courseAt(150), 180)).toBeLessThan(0.1);
  });

  it('is a function of the place alone: the same metre gives the same course in any order of asking (a seek back is the same lookup)', () => {
    const rig = rigOf(legs(START, [[0, 300], [90, 300], [180, 300]]));
    const forward = [0, 150, 299, 300, 301, 450, 600, 750, 900].map((s) => rig.courseAt(s));
    const backward = [900, 750, 600, 450, 301, 300, 299, 150, 0].map((s) => rig.courseAt(s)).reverse();
    expect(backward).toEqual(forward);
    expect(rig.courseAt(450)).toBe(rig.courseAt(450));
  });

  it('does not change the heading at any point (the camera is not part of it)', () => {
    const rig = rigOf(legs(START, [[0, 500], [90, 500]]));
    rig.courseAt(500);
    const fresh = rigOf(legs(START, [[0, 500], [90, 500]]));
    for (const s of [0, 100, 400, 500, 800]) expect(rig.at(s).heading).toBe(fresh.at(s).heading);
  });
});

describe('walkedPath: the part of the route behind the playhead, one line per segment', () => {
  const route = doc(north(10, 60, 1000), north(11, 61, 500));
  const rig = buildRig(route, { headingWindow_m: 200 });

  it('is empty at 0 and has the whole first line, a part of the second, never joined', () => {
    expect(walkedPath(rig, 0)).toEqual([]);
    const first = rig.segments[0]?.length_m ?? 0;
    const lines = walkedPath(rig, first + 200);
    expect(lines).toHaveLength(2);
    const [a, b] = lines as [Array<[number, number]>, Array<[number, number]>];
    expect(a[0]).toEqual([10, 60]);
    expect(haversine([10, 60], a[a.length - 1] as [number, number])).toBeCloseTo(first, 1);
    expect(b[0]).toEqual([11, 61]);
    expect(haversine([11, 61], b[b.length - 1] as [number, number])).toBeCloseTo(200, 1);
  });

  it('ends exactly at the playhead and never goes past it', () => {
    const lines = walkedPath(rig, 333);
    expect(lines).toHaveLength(1);
    const end = (lines[0] as Array<[number, number]>).at(-1) as [number, number];
    expect(haversine([10, 60], end)).toBeCloseTo(333, 1);
  });

  it('decimates a long walk, keeping the line within the vertex budget', () => {
    const long = buildRig(doc(north(10, 60, 100_000)), { headingWindow_m: 200 });
    const lines = walkedPath(long, 100_000, 800);
    expect((lines[0] as unknown[]).length).toBeLessThanOrEqual(802);
    expect((lines[0] as unknown[]).length).toBeGreaterThan(100);
  });
});

describe('a route whose every height is the same number has no heights of its own', () => {
  const along = (ele: (number | null)[]): RouteDocument =>
    doc(ele.map((e, i): Coord => [10, 60 + (i * 100) / 111195.0802, e]));

  it('the rig has none for three points or more with one height, so the camera falls back to the profile, not to the constant', () => {
    const rig = buildRig(along([-30, -30, -30, -30]), { headingWindow_m: 40 });
    for (const s of [0, 50, 150, 300]) expect(rig.at(s).ele).toBeNull();
  });

  it('the camera aims at the profile\'s height there, where it used to aim at the constant', () => {
    const rig = buildRig(along([-30, -30, -30, -30]), { headingWindow_m: 40 });
    const p = rig.at(150);
    const aim = (ele: number | null, reference_m: number | null) =>
      computePose(
        { target: { lon: p.lon, lat: p.lat, ele }, heading: 0, preset: PRESETS.foot, speed_mps: 10, ground: () => null, reference_m, dt_s: 0 },
        newPoseState(),
      ).target.alt;
    expect(aim(p.ele, 640)).toBe(640);
    // With real heights the route's own value is still the first fallback, and the profile is not asked.
    const real = buildRig(along([-30, -30, -30, -20]), { headingWindow_m: 40 });
    expect(real.at(0).ele).toBe(-30);
    expect(aim(real.at(0).ele, null)).toBe(-30);
  });

  it('two distinct values, no heights and some missing are as before; two points are left alone', () => {
    expect(buildRig(along([5, 5, 5, 6]), { headingWindow_m: 40 }).at(0).ele).toBe(5);
    expect(buildRig(along([null, null, null, null]), { headingWindow_m: 40 }).at(0).ele).toBeNull();
    // Some missing: each point keeps its own height where it has one, as before (the profile's source is the terrain).
    const partial = buildRig(along([4, 4, null, 4]), { headingWindow_m: 40 });
    expect(partial.at(0).ele).toBe(4);
    expect(partial.at(150).ele).toBeNull();
    expect(buildRig(along([4, 4]), { headingWindow_m: 40 }).at(0).ele).toBe(4);
  });

  it('is the profile\'s test: the rig and the profile\'s source agree on every case', () => {
    for (const heights of [[-30, -30, -30], [0, 0, 0, 0], [1, 2, 3], [9, 9], [2, null, 2], [null, null, null]]) {
      const route = along(heights);
      const ownInRig = buildRig(route, { headingWindow_m: 40 }).at(0).ele !== null;
      expect(ownInRig).toBe(chooseHeightSource(route) === 'route');
    }
  });
});

describe('computePose', () => {
  const flat = (h: number) => () => h;
  const input = (over: Partial<Parameters<typeof computePose>[0]> = {}): Parameters<typeof computePose>[0] => ({
    target: { lon: 10, lat: 60, ele: 100 },
    heading: 90,
    preset: PRESETS.foot,
    speed_mps: 100,
    ground: flat(100),
    dt_s: 1 / 60,
    ...over,
  });

  it('puts the camera 350 m behind along the heading and 180 m above the terrain, looking at the point', () => {
    const pose = computePose(input(), newPoseState());
    expect(haversine([10, 60], [pose.camera.lon, pose.camera.lat])).toBeCloseTo(350, 0);
    expect(pose.camera.lon).toBeLessThan(10); // heading east: the camera is to the west
    expect(pose.camera.lat).toBeCloseTo(60, 6);
    expect(pose.camera.alt).toBeCloseTo(280, 6);
    expect(pose.target).toEqual({ lon: 10, lat: 60, alt: 100 });
  });

  it('heading 0: behind means south', () => {
    const pose = computePose(input({ heading: 0 }), newPoseState());
    expect(pose.camera.lat).toBeLessThan(60);
    expect(pose.camera.lon).toBeCloseTo(10, 9);
  });

  it('lifts the camera when the terrain under the camera itself is higher: 30 m of clearance', () => {
    // The target stands at 100 m, but a summit of 400 m is right under the camera and nowhere else.
    const camLon = computePose(input(), newPoseState()).camera.lon;
    const ground = (lon: number) => (Math.abs(lon - camLon) < 1e-5 ? 400 : 100);
    const pose = computePose(input({ ground }), newPoseState());
    expect(pose.camera.alt).toBeCloseTo(430, 6);
  });

  it('raises the camera until the line of sight is clear of a ridge between the camera and the route', () => {
    const baseline = computePose(input(), newPoseState());
    // A ridge 400 m high half way between the camera and the target (175 m behind the target).
    const cam = baseline.camera.lon;
    const mid = (cam + 10) / 2;
    const ridge = (lon: number) => (Math.abs(lon - mid) < (10 - cam) * 0.12 ? 400 : 100);
    const pose = computePose(input({ ground: ridge }), newPoseState());
    expect(pose.camera.alt).toBeGreaterThan(baseline.camera.alt + 100);
    // The line from the camera to the target passes above the ridge.
    const heightAtMid = (pose.camera.alt + pose.target.alt) / 2;
    expect(heightAtMid).toBeGreaterThanOrEqual(400);
  });

  it('a ridge that is not between the camera and the route changes nothing', () => {
    const baseline = computePose(input(), newPoseState());
    const ridge = (lon: number) => (lon > 10.01 ? 900 : 100); // ahead of the route
    expect(computePose(input({ ground: ridge }), newPoseState()).camera.alt).toBeCloseTo(baseline.camera.alt, 6);
  });

  it('a null height from the map uses the route point\'s own height, then the last known one, and never throws', () => {
    const state = newPoseState();
    const first = computePose(input({ ground: () => null, target: { lon: 10, lat: 60, ele: 250 } }), state);
    expect(first.target.alt).toBe(250);
    expect(first.camera.alt).toBeCloseTo(430, 6);
    // Now the map knows the ground (120), then forgets again and the route point has no height either.
    computePose(input({ ground: () => 120, dt_s: 100 }), state);
    const third = computePose(input({ ground: () => null, target: { lon: 10, lat: 60, ele: null }, dt_s: 100 }), state);
    expect(third.target.alt).toBeCloseTo(120, 6);
    expect(Number.isFinite(third.camera.alt)).toBe(true);
    // Nothing known at all.
    const bare = computePose(input({ ground: () => null, target: { lon: 10, lat: 60, ele: null } }), newPoseState());
    expect(bare.target.alt).toBe(0);
    expect(Number.isFinite(bare.camera.alt)).toBe(true);
  });

  it('low-passes the height: a finer tile arriving mid-flight moves the camera smoothly', () => {
    const state = newPoseState();
    computePose(input(), state);
    let h = 100;
    const alts: number[] = [];
    for (let i = 0; i < 120; i++) {
      h = 160; // the target's ground suddenly reads 60 m higher
      alts.push(computePose(input({ ground: flat(h) }), state).target.alt);
    }
    expect(alts[0]).toBeLessThan(105); // one frame: a small step, not a jump of 60 m
    for (let i = 1; i < alts.length; i++) expect(alts[i] as number).toBeGreaterThanOrEqual(alts[i - 1] as number);
    expect(alts[119]).toBeGreaterThan(159); // two seconds later it has arrived
  });

  it('never lets the filter carry the camera under the terrain: a hill ahead lifts it at once', () => {
    const state = newPoseState();
    computePose(input(), state);
    const camLon = computePose(input(), newPoseState()).camera.lon;
    const pose = computePose(input({ ground: (lon) => (Math.abs(lon - camLon) < 1e-5 ? 500 : 100) }), state);
    expect(pose.camera.alt).toBeGreaterThanOrEqual(530);
  });

  describe('a height of 0 from the map (MapLibre answers 0 for a tile that has not loaded, null only when terrain is off)', () => {
    it('is not believed at the route point: the route\'s own height is used, so the camera is not put 180 m above sea level inside a hill', () => {
      const pose = computePose(input({ ground: () => 0, target: { lon: 10, lat: 60, ele: 400 } }), newPoseState());
      expect(pose.target.alt).toBe(400);
      expect(pose.camera.alt).toBeCloseTo(580, 6);
    });

    it('then the profile\'s height at that metre, then the last known one', () => {
      const withReference = computePose(input({ ground: () => 0, target: { lon: 10, lat: 60, ele: null }, reference_m: 330 }), newPoseState());
      expect(withReference.target.alt).toBe(330);
      const state = newPoseState();
      computePose(input({ ground: () => 250, dt_s: 100 }), state); // a loaded tile: 250 m
      const later = computePose(input({ ground: () => 0, target: { lon: 10, lat: 60, ele: null }, dt_s: 100 }), state);
      expect(later.target.alt).toBeCloseTo(250, 6);
    });

    it('is believed where the route itself (its own height, or the profile) says the ground is near sea level', () => {
      expect(computePose(input({ ground: () => 0, target: { lon: 10, lat: 60, ele: 3 } }), newPoseState()).target.alt).toBe(0);
      expect(computePose(input({ ground: () => 0, target: { lon: 10, lat: 60, ele: null }, reference_m: -2 }), newPoseState()).target.alt).toBe(0);
    });

    it('under the camera and along the line of sight it is not believed either: an unloaded tile there is not a floor at sea level or a flat line', () => {
      // Loaded around the route point only (a hill of 400 m); everything farther away reads 0.
      const ground = (lon: number) => (lon > 10 - 5e-4 ? 400 : 0);
      const pose = computePose(input({ ground, target: { lon: 10, lat: 60, ele: 400 } }), newPoseState());
      // Unknown under the camera: the floor is taken from the route point (400 + 30), the camera sits 180 m above it.
      expect(pose.camera.alt).toBeCloseTo(580, 6);
    });

    it('an unloaded tile under the camera does not pull it down once a real height has been seen: the zero is skipped, not trusted', () => {
      const state = newPoseState();
      const loaded = (lon: number) => (lon > 10 - 5e-4 ? 400 : 0);
      for (let i = 0; i < 120; i++) computePose(input({ ground: loaded, target: { lon: 10, lat: 60, ele: 400 } }), state);
      const pose = computePose(input({ ground: loaded, target: { lon: 10, lat: 60, ele: 400 } }), state);
      expect(pose.camera.alt).toBeGreaterThanOrEqual(580 - 1e-6);
    });
  });

  it('a ridge that appears mid-flight (a finer tile arrives) lifts the camera over several frames, not in one; the floor is never violated', () => {
    const state = newPoseState();
    const baseline = computePose(input(), state).camera.alt; // flat 100 m: 280 m
    const camLon = computePose(input(), newPoseState()).camera.lon;
    const mid = (camLon + 10) / 2;
    const ridge = (lon: number) => (Math.abs(lon - mid) < (10 - camLon) * 0.12 ? 400 : 100);
    const required = computePose(input({ ground: ridge }), newPoseState()).camera.alt; // what a fresh state would put the camera at
    expect(required).toBeGreaterThan(baseline + 100);
    const alts: number[] = [];
    for (let i = 0; i < 180; i++) alts.push(computePose(input({ ground: ridge }), state).camera.alt);
    expect(alts[0] as number).toBeLessThan(baseline + (required - baseline) * 0.2); // one frame: a step, not the whole climb
    for (let i = 1; i < alts.length; i++) expect(alts[i] as number).toBeGreaterThanOrEqual(alts[i - 1] as number);
    expect(alts[179] as number).toBeGreaterThanOrEqual(required - 1); // three seconds on it has arrived
    // A summit under the camera is a floor, applied at once however the filter stands.
    const floorState = newPoseState();
    computePose(input(), floorState);
    const summit = computePose(input({ ground: (lon) => (Math.abs(lon - camLon) < 1e-5 ? 500 : 100) }), floorState);
    expect(summit.camera.alt).toBeGreaterThanOrEqual(530);
  });

  it('the filters give the same camera at 30 and at 120 frames a second (the same real time after a step in the terrain and in the heading)', () => {
    // The step is seen by both from the same moment; a frame rate only changes how the time is cut up, not the time constants.
    const run = (fps: number, seconds: number) => {
      const state = newPoseState();
      const dt = 1 / fps;
      let pose = computePose(input({ dt_s: dt, heading: 10 }), state);
      const camLon = pose.camera.lon;
      const mid = (camLon + 10) / 2;
      const ridged = (lon: number) => (Math.abs(lon - mid) < (10 - camLon) * 0.12 ? 400 : 160);
      for (let i = 1; i <= Math.round(seconds * fps); i++) {
        const stepped = i > fps / 2;
        pose = computePose(input({ dt_s: dt, heading: stepped ? 40 : 10, ground: stepped ? ridged : flat(100) }), state);
      }
      return pose;
    };
    for (const seconds of [1.2, 4]) {
      const slow = run(30, seconds);
      const fast = run(120, seconds);
      // After one frame of 33 ms of difference in when the step is seen, the two agree to within the convergence left at that time.
      const tolerance = seconds < 2 ? 40 : 3;
      expect(Math.abs(slow.camera.alt - fast.camera.alt)).toBeLessThan(tolerance);
      expect(Math.abs(slow.target.alt - fast.target.alt)).toBeLessThan(seconds < 2 ? 5 : 0.5);
      expect(angleDistance(slow.heading, fast.heading)).toBeLessThan(seconds < 2 ? 4 : 0.5);
    }
  });

  it('the drive preset moves farther and higher at a higher speed over the ground', () => {
    const slow = computePose(input({ preset: PRESETS.drive, speed_mps: 100 }), newPoseState());
    const fast = computePose(input({ preset: PRESETS.drive, speed_mps: 400 }), newPoseState());
    expect(haversine([10, 60], [slow.camera.lon, slow.camera.lat])).toBeCloseTo(900, 0);
    expect(slow.camera.alt - slow.target.alt).toBeCloseTo(450, 6);
    expect(haversine([10, 60], [fast.camera.lon, fast.camera.lat])).toBeCloseTo(1800, 0);
    expect(fast.camera.alt - fast.target.alt).toBeCloseTo(900, 6);
  });

  it('smooths the heading the short way round: 359 then 1 never swings through 180', () => {
    const state = newPoseState();
    computePose(input({ heading: 359 }), state);
    const headings: number[] = [];
    for (let i = 0; i < 30; i++) headings.push(computePose(input({ heading: 1 }), state).heading);
    for (const h of headings) expect(angleDistance(h, 0)).toBeLessThan(2.5);
    expect(angleDistance(headings[29] as number, 1)).toBeLessThan(1);
    expect(HEADING_TAU_S).toBeGreaterThan(0);
  });

  it('a fresh state starts from the true values, with nothing to smooth from', () => {
    const pose = computePose(input({ heading: 123, dt_s: 0 }), newPoseState());
    expect(pose.heading).toBe(123);
    expect(pose.target.alt).toBe(100);
  });
});

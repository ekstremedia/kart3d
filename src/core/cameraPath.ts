/**
 * The camera of the flyover, as pure functions: no DOM, no MapLibre, no clock of its own.
 *
 * Two parts:
 *
 * - The RIG, built once per route: every segment resampled to an even spacing, with a heading
 *   at every point. The heading is the circular mean of the directions of the steps in a window
 *   AHEAD of the point (so a zigzag does not swing the camera, and 359 and 1 average to 0, not
 *   180). The window stops at the end of its segment: it never reaches across a gap. Progress is
 *   metres along the route, and a gap between segments has no length.
 * - The COURSE, the direction the route runs at a place, for something that stands on the line (a host's marker): the chord from
 *   `COURSE_ARM_M` behind the place to `COURSE_ARM_M` ahead of it, along the same segment. A pure function of the place: no memory.
 * - The POSE, computed every frame from the rig and a terrain function: the camera sits behind the
 *   position along the smoothed heading, above the terrain, lifted if the ground under it is
 *   higher and until no ridge on the line of sight hides the route. Heights and heading are low-
 *   passed in TIME (not per frame), so playback looks the same at 30 and 120 fps.
 *
 * Missing terrain (`null`, or a 0 that cannot be believed): the height comes from the map, else the
 * route point's own, else the elevation profile's (`reference_m`), else the last known height, else
 * sea level. See `computePose`. Nothing here throws on a missing height.
 */

import { EARTH_RADIUS_M, resampleSegment, routeLength, segmentLength } from './geometry.js';
import { hasConstantHeights } from './profile.js';
import { presetScale } from './presets.js';
import type { Preset } from './presets.js';
import type { RouteDocument } from './route.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
/** Metres in one degree of latitude on the sphere `haversine` measures on. */
const METRES_PER_DEGREE = (EARTH_RADIUS_M * Math.PI) / 180;

/** The rig is spaced every 10 m, or wider on a very long route so it never has more than about 20 000 points. */
const MIN_RIG_SPACING_M = 10;
const MAX_RIG_POINTS = 20_000;

// The low-pass time constants, in seconds. A value moves e^-1 (63 %) of the way to a new target in this long.
/** The terrain height under the route position: a finer tile arriving mid-flight moves the camera over about a second. */
export const TARGET_TAU_S = 0.4;
/** The camera's height when it must rise: quick, because a camera that rises late is in the hill. */
export const ALT_UP_TAU_S = 0.25;
/** ...and when it may sink: slow, so a dip in the terrain does not make the camera dive. */
export const ALT_DOWN_TAU_S = 1.0;
export const HEADING_TAU_S = 0.35;
/** The growth of the drive preset with the speed. */
export const SCALE_TAU_S = 1.0;

/**
 * The course is the direction of the chord from this many metres behind the playhead to this many ahead of it, along the same segment.
 * About a car's length and a half each way: short enough that a bend shows as a bend (the camera's heading, a mean over a kilometre in a
 * drive, does not), long enough that the noise of a recorded line does not turn it.
 */
export const COURSE_ARM_M = 25;

/** The line of sight must clear the terrain by this many metres, at these shares of the way from the camera to the route. */
export const LINE_OF_SIGHT_MARGIN_M = 10;
export const LINE_OF_SIGHT_SAMPLES: readonly number[] = [0.15, 0.3, 0.45, 0.6, 0.75];
/** A map height of exactly 0 is believed only where the route's own height (or the profile) is within this many metres of sea level. */
export const SEA_LEVEL_M = 5;

/** An angle in degrees brought into [0, 360). */
export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

/** How far to turn from `from` to `to` the short way round: (-180, 180]. */
export function shortestAngleDelta(from: number, to: number): number {
  let d = normalizeDeg(to - from);
  if (d > 180) d -= 360;
  return d;
}

// ---------------------------------------------------------------------------------------- the rig

export interface RigSegment {
  /** Metres along the route where this segment starts. */
  start_m: number;
  length_m: number;
  /** Spacing of the points; the last interval is shorter. */
  step_m: number;
  lon: Float64Array;
  lat: Float64Array;
  /** The route's own height, NaN where it has none. */
  ele: Float64Array;
  /** Degrees [0, 360): the circular mean of the step directions in the window ahead. */
  heading: Float64Array;
}

export interface RigPoint {
  lon: number;
  lat: number;
  ele: number | null;
  heading: number;
  /** Which segment this is on. */
  segment: number;
}

export interface Rig {
  /** Horizontal metres of the whole route; gaps have no length. */
  length_m: number;
  segments: RigSegment[];
  /** Total points over all segments. */
  pointCount: number;
  /** The segment a metre belongs to: a boundary belongs to the later one, the end to the last. */
  segmentIndexAt(s: number): number;
  /** The point `s` metres along the route (clamped), on `segment` if given. */
  at(s: number, segment?: number): RigPoint;
  /**
   * The direction of the route at `s` metres (on `segment` if given), degrees [0, 360), 0 = north: the chord from `COURSE_ARM_M`
   * behind to `COURSE_ARM_M` ahead, along the same segment, so it never reaches across a gap. At the start of a segment it is the chord
   * ahead, at its end the chord behind, on a segment shorter than the arm the direction of the whole segment. Where the chord has no
   * length (a line that goes out and comes back, a segment of one place) it is the nearest real direction: the nearest step with a
   * length on the same segment, else the nearest segment's end or start, else 0. The same place always gives the same course.
   */
  courseAt(s: number, segment?: number): number;
}

export interface RigOptions {
  headingWindow_m: number;
  /** Metres between points. Default 10 m, wider on a very long route. */
  spacing_m?: number;
}

export function buildRig(route: RouteDocument, options: RigOptions): Rig {
  const total = routeLength(route);
  const spacing = options.spacing_m ?? Math.max(MIN_RIG_SPACING_M, total / MAX_RIG_POINTS);
  // One height on every point is no measurement (`hasConstantHeights`, the same test the profile's source uses): the rig then has no heights of
  // its own, so the camera's fallback height is the profile's (the terrain), not the constant.
  const ownHeights = !hasConstantHeights(route);
  const segments: RigSegment[] = [];
  let offset = 0;
  let pointCount = 0;
  for (const source of route.segments) {
    const length = segmentLength(source.coords);
    const resampled = resampleSegment({ coords: source.coords }, spacing).coords;
    const n = resampled.length;
    const lon = new Float64Array(n);
    const lat = new Float64Array(n);
    const ele = new Float64Array(n);
    resampled.forEach((c, i) => {
      lon[i] = c[0];
      lat[i] = c[1];
      ele[i] = ownHeights && typeof c[2] === 'number' && Number.isFinite(c[2]) ? c[2] : Number.NaN;
    });
    segments.push({ start_m: offset, length_m: length, step_m: spacing, lon, lat, ele, heading: headings(lon, lat, spacing, options.headingWindow_m) });
    offset += length;
    pointCount += n;
  }

  const starts = segments.map((s) => s.start_m);
  const segmentIndexAt = (s: number): number => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] as number) <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const at = (s: number, segment?: number): RigPoint => {
    const index = segment ?? segmentIndexAt(s);
    const seg = segments[index] as RigSegment;
    const local = Math.min(seg.length_m, Math.max(0, s - seg.start_m));
    const n = seg.lon.length;
    const i = Math.min(n - 2, Math.floor(local / seg.step_m));
    const span = i === n - 2 ? seg.length_m - i * seg.step_m : seg.step_m;
    const u = i < 0 || span <= 0 ? 0 : Math.min(1, Math.max(0, (local - i * seg.step_m) / span));
    const j = Math.max(0, i);
    const k = Math.min(n - 1, j + 1);
    const e0 = seg.ele[j] as number;
    const e1 = seg.ele[k] as number;
    return {
      lon: (seg.lon[j] as number) + ((seg.lon[k] as number) - (seg.lon[j] as number)) * u,
      lat: (seg.lat[j] as number) + ((seg.lat[k] as number) - (seg.lat[j] as number)) * u,
      ele: Number.isNaN(e0) || Number.isNaN(e1) ? null : e0 + (e1 - e0) * u,
      heading: normalizeDeg((seg.heading[j] as number) + shortestAngleDelta(seg.heading[j] as number, seg.heading[k] as number) * u),
      segment: index,
    };
  };

  const courseAt = (s0: number, segment?: number): number => {
    // A non-finite place (NaN, an infinity) is read as the start, so the course is never NaN.
    const s = Number.isFinite(s0) ? s0 : 0;
    const index = segment ?? segmentIndexAt(s);
    const seg = segments[index];
    if (!seg) return 0;
    const local = Math.min(seg.length_m, Math.max(0, s - seg.start_m));
    if (seg.length_m > 0) {
      const a = at(seg.start_m + Math.max(0, local - COURSE_ARM_M), index);
      const b = at(seg.start_m + Math.min(seg.length_m, local + COURSE_ARM_M), index);
      const chord = directionDeg(a.lon, a.lat, b.lon, b.lat);
      if (chord !== null) return chord;
      const step = nearestStepDirection(seg, local);
      if (step !== null) return step;
    }
    // A segment with no direction of its own: the nearest one that has one, the earlier ones first (its end), then the later ones (its start).
    for (let k = index - 1; k >= 0; k--) {
      const d = segmentEdgeDirection(k, 'end');
      if (d !== null) return d;
    }
    for (let k = index + 1; k < segments.length; k++) {
      const d = segmentEdgeDirection(k, 'start');
      if (d !== null) return d;
    }
    return 0;
  };

  const segmentEdgeDirection = (index: number, edge: 'start' | 'end'): number | null => {
    const seg = segments[index] as RigSegment;
    if (seg.length_m <= 0) return null;
    const arm = Math.min(COURSE_ARM_M, seg.length_m);
    const from = edge === 'start' ? 0 : seg.length_m - arm;
    const a = at(seg.start_m + from, index);
    const b = at(seg.start_m + from + arm, index);
    return directionDeg(a.lon, a.lat, b.lon, b.lat) ?? nearestStepDirection(seg, edge === 'start' ? 0 : seg.length_m);
  };

  return { length_m: offset, segments, pointCount, segmentIndexAt, at, courseAt };
}

/** The direction from one place to another in degrees [0, 360), 0 = north, or null where they are the same place (to a micrometre or so). */
function directionDeg(lon0: number, lat0: number, lon1: number, lat1: number): number | null {
  const midLat = ((lat0 + lat1) / 2) * RAD;
  const dx = (lon1 - lon0) * Math.cos(midLat);
  const dy = lat1 - lat0;
  if (Math.hypot(dx, dy) <= 1e-12) return null;
  return normalizeDeg(Math.atan2(dx, dy) * DEG);
}

/** The direction of the step with a length nearest `local` metres into the segment (ahead of it first when two are as near), or null when there is none. */
function nearestStepDirection(seg: RigSegment, local: number): number | null {
  const n = seg.lon.length;
  const here = Math.min(n - 2, Math.max(0, Math.floor(local / seg.step_m)));
  for (let d = 0; d < n; d++) {
    for (const i of [here + d, here - 1 - d]) {
      if (i < 0 || i > n - 2) continue;
      const dir = directionDeg(seg.lon[i] as number, seg.lat[i] as number, seg.lon[i + 1] as number, seg.lat[i + 1] as number);
      if (dir !== null) return dir;
    }
  }
  return null;
}

/** The heading at every point: the circular mean of the step directions in a window ahead, never past the segment's end. */
function headings(lon: Float64Array, lat: Float64Array, step: number, lookAhead_m: number): Float64Array {
  const n = lon.length;
  const out = new Float64Array(n);
  if (n < 2) return out;
  // Unit vectors (east, north) of each step; zero for a step with no length.
  const ux = new Float64Array(n - 1);
  const uy = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const midLat = (((lat[i] as number) + (lat[i + 1] as number)) / 2) * RAD;
    const dx = ((lon[i + 1] as number) - (lon[i] as number)) * Math.cos(midLat);
    const dy = (lat[i + 1] as number) - (lat[i] as number);
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      ux[i] = dx / len;
      uy[i] = dy / len;
    }
  }
  // Prefix sums, so every window is two subtractions.
  const sx = new Float64Array(n);
  const sy = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) {
    sx[i + 1] = (sx[i] as number) + (ux[i] as number);
    sy[i + 1] = (sy[i] as number) + (uy[i] as number);
  }
  const w = Math.max(1, Math.round(lookAhead_m / step));
  let previous = 0;
  for (let i = 0; i < n; i++) {
    // Steps [from, to): the ones ahead of point i; the last point looks back at the last w steps.
    const from = i >= n - 1 ? Math.max(0, n - 1 - w) : i;
    const to = Math.min(n - 1, from + w);
    const x = (sx[to] as number) - (sx[from] as number);
    const y = (sy[to] as number) - (sy[from] as number);
    if (Math.hypot(x, y) > 1e-6) {
      previous = normalizeDeg(Math.atan2(x, y) * DEG);
    } else {
      // The steps cancel out (or there are none with length): the direction of the first real step ahead, else keep the last.
      for (let k = from; k < n - 1; k++) {
        if ((ux[k] as number) !== 0 || (uy[k] as number) !== 0) {
          previous = normalizeDeg(Math.atan2(ux[k] as number, uy[k] as number) * DEG);
          break;
        }
      }
    }
    out[i] = previous;
  }
  return out;
}

/** The walked line is thinned to about this many vertices over the whole route. */
export const WALKED_MAX_VERTICES = 1500;

/**
 * The part of the route behind the playhead, as one line per segment (a gap is never bridged),
 * each ending exactly at the playhead. Thinned to about `maxVertices` over the whole route, so
 * redrawing it a few times a second stays cheap.
 */
export function walkedPath(rig: Rig, s: number, maxVertices = WALKED_MAX_VERTICES): Array<Array<[number, number]>> {
  const stride = Math.max(1, Math.ceil(rig.pointCount / maxVertices));
  const lines: Array<Array<[number, number]>> = [];
  rig.segments.forEach((seg, index) => {
    if (!(s > seg.start_m)) return;
    const local = Math.min(seg.length_m, s - seg.start_m);
    const n = seg.lon.length;
    const upTo = Math.min(n - 1, Math.floor(local / seg.step_m));
    const line: Array<[number, number]> = [];
    for (let i = 0; i <= upTo; i += stride) line.push([seg.lon[i] as number, seg.lat[i] as number]);
    const end = rig.at(seg.start_m + local, index);
    const last = line[line.length - 1];
    if (!last || last[0] !== end.lon || last[1] !== end.lat) line.push([end.lon, end.lat]);
    if (line.length >= 2) lines.push(line);
  });
  return lines;
}

// ---------------------------------------------------------------------------------------- the pose

/** The terrain height at a point in metres above sea level, or null when it is not known. */
export type GroundFn = (lon: number, lat: number) => number | null;

export interface PoseInput {
  /** The route position the camera looks at; `ele` is the route's own height, used when the terrain has none. */
  target: { lon: number; lat: number; ele: number | null };
  /** Degrees, 0 = north. */
  heading: number;
  preset: Preset;
  /** Metres per second of route that the playhead covers: it grows the drive preset's distances. */
  speed_mps: number;
  ground: GroundFn;
  /** The height at the route position from another source (the elevation profile), when the route has none of its own and the map does not know. */
  reference_m?: number | null;
  /**
   * The follow distance the viewer chose: a factor on the preset's `back_m` and `above_m`, on top of the drive preset's growth with
   * the speed (1, the default, is the preset's own distance; 0.5 is half as far, 2 twice). `clearance_m` is not scaled. The caller
   * smooths a change of it, so it is not low-passed here.
   */
  distance_factor?: number;
  /** Seconds since the previous pose, for the low-passes. 0 holds every filtered value. */
  dt_s: number;
}

export interface Pose {
  camera: { lon: number; lat: number; alt: number };
  /** `alt` is the filtered terrain height at the route position. */
  target: { lon: number; lat: number; alt: number };
  /** The smoothed heading, degrees [0, 360). */
  heading: number;
  back_m: number;
  above_m: number;
}

/** What the filters remember between frames. Make a new one (`newPoseState`) at the start, after a seek, and after a cut. */
export interface PoseState {
  targetAlt: number | null;
  camAlt: number | null;
  heading: number | null;
  scale: number | null;
  /** The last terrain height seen at the route position, for when the terrain stops answering. */
  lastKnown: number | null;
}

export function newPoseState(): PoseState {
  return { targetAlt: null, camAlt: null, heading: null, scale: null, lastKnown: null };
}

const alpha = (dt: number, tau: number): number => (dt > 0 ? 1 - Math.exp(-dt / tau) : 0);

export function computePose(input: PoseInput, state: PoseState): Pose {
  const { target, preset, ground, dt_s: dt } = input;

  // Heading, smoothed the short way round.
  const heading = state.heading === null ? normalizeDeg(input.heading) : normalizeDeg(state.heading + shortestAngleDelta(state.heading, input.heading) * alpha(dt, HEADING_TAU_S));
  state.heading = heading;

  // The terrain height under the route position: the map's, else the route's own, else the profile's, else the last known, else 0.
  // MapLibre answers 0 (not null) for a tile that has not loaded, so a 0 is believed only where the route itself says the
  // ground is near sea level; anywhere else it is "not known" (also under the camera and along the line of sight).
  const reference = target.ele ?? input.reference_m ?? null;
  const believeZero = reference !== null && Math.abs(reference) <= SEA_LEVEL_M;
  const known = (lon: number, lat: number): number | null => {
    const h = ground(lon, lat);
    if (h === null || !Number.isFinite(h)) return null;
    return h === 0 && !believeZero ? null : h;
  };
  const mapHeight = known(target.lon, target.lat);
  const raw = mapHeight ?? target.ele ?? input.reference_m ?? state.lastKnown ?? 0;
  state.lastKnown = raw;
  const targetAlt = state.targetAlt === null ? raw : state.targetAlt + (raw - state.targetAlt) * alpha(dt, TARGET_TAU_S);
  state.targetAlt = targetAlt;

  // How far back and up: the drive preset grows with the speed over the ground (filtered, so a speed change is not a jump).
  const rawScale = presetScale(preset, input.speed_mps);
  const scale = state.scale === null ? rawScale : state.scale + (rawScale - state.scale) * alpha(dt, SCALE_TAU_S);
  state.scale = scale;
  const factor = input.distance_factor !== undefined && Number.isFinite(input.distance_factor) && input.distance_factor > 0 ? input.distance_factor : 1;
  const back = preset.back_m * scale * factor;
  const above = preset.above_m * scale * factor;

  // The camera's place on the ground: behind the target, along the heading.
  const h = heading * RAD;
  const dNorth = -Math.cos(h) * back;
  const dEast = -Math.sin(h) * back;
  const camLat = target.lat + dNorth / METRES_PER_DEGREE;
  const camLon = target.lon + dEast / (METRES_PER_DEGREE * Math.max(0.01, Math.cos(target.lat * RAD)));

  // Height: above the terrain at the route position, never in the ground under the camera, never behind a ridge.
  const camGround = known(camLon, camLat) ?? targetAlt;
  const floor = camGround + preset.clearance_m;
  let sight = -Infinity;
  for (const t of LINE_OF_SIGHT_SAMPLES) {
    const g = known(camLon + (target.lon - camLon) * t, camLat + (target.lat - camLat) * t);
    if (g === null) continue;
    // The line from (camera, alt) to (target, targetAlt) at t is alt * (1 - t) + targetAlt * t; it must be at least g + margin.
    sight = Math.max(sight, (g + LINE_OF_SIGHT_MARGIN_M - targetAlt * t) / (1 - t));
  }
  // The wish is the preset's height, or what the line of sight needs if that is more. It goes through the filter (quick up, slow
  // down), so a ridge or a finer tile arriving mid-flight moves the camera over a fraction of a second, not in one frame. Only the
  // floor, the camera never in the ground, is applied after the filter and cannot be smoothed away.
  const wanted = Math.max(targetAlt + above, sight);
  const smoothed =
    state.camAlt === null ? wanted : state.camAlt + (wanted - state.camAlt) * alpha(dt, wanted > state.camAlt ? ALT_UP_TAU_S : ALT_DOWN_TAU_S);
  const camAlt = Math.max(smoothed, floor);
  state.camAlt = camAlt;

  return {
    camera: { lon: camLon, lat: camLat, alt: camAlt },
    target: { lon: target.lon, lat: target.lat, alt: targetAlt },
    heading,
    back_m: back,
    above_m: above,
  };
}

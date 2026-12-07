/**
 * The data behind the elevation profile: distance along the route against height, with a break
 * wherever there is no height or the route has a gap. Pure data, no drawing.
 *
 * One profile has ONE height source, never a mix. If every point of the route has a height,
 * those heights are used; if even one is missing, or they are all the same number, every height comes from the terrain model.
 * The distance is always horizontal (haversine along the line); this file computes no ascent.
 */

import { resampleSegment, routeLength, segmentLength } from './geometry.js';
import type { RouteDocument } from './route.js';

export type HeightSourceKind = 'route' | 'terrain';

export type HeightSource =
  | { kind: 'route' }
  | { kind: 'terrain'; heightAt(lon: number, lat: number): number | null };

export interface ProfileOptions {
  /** Metres between samples. Default `defaultProfileStep(length)`. */
  stepM?: number;
}

export interface ProfileData {
  /** Horizontal metres along the route. A gap between segments has no length. */
  length_m: number;
  source: HeightSourceKind;
  /** Same length as `heights_m`; never decreasing. */
  distances_m: number[];
  /** Metres above sea level. `null` is a break in the line: a gap between segments, or a place the terrain has no height for. */
  heights_m: Array<number | null>;
  /** Of the heights that are numbers. Both are 0 when there are none. */
  min_m: number;
  max_m: number;
}

export interface SamplePoint {
  /** Index of the segment this sample is on. */
  segment: number;
  /** Metres along the whole route. */
  d: number;
  lon: number;
  lat: number;
  /** The route's own height at this sample (interpolated), or null. */
  ele: number | null;
}

const MIN_STEP_M = 10;
const MAX_SAMPLES = 1200;

/** About 10 m between samples, wider on a long route so a profile never has more than about 1200. */
export function defaultProfileStep(length_m: number): number {
  return Math.max(MIN_STEP_M, length_m / MAX_SAMPLES);
}

/** A route needs at least this many points before one height on all of them counts as "no heights" (a shorter one is left alone). */
export const MIN_POINTS_FOR_CONSTANT_HEIGHTS = 3;

/**
 * True for a route of three points or more where every point has a finite height and all of them are the same number: a
 * recorder that reports one fixed altitude, a file with `<ele>0</ele>` everywhere. That is not a measurement, so the route is treated as
 * one without heights (the terrain gives the profile and is the camera's fallback height). THE one place that decides it: the profile's
 * source (`chooseHeightSource`) and the camera's rig (`buildRig`) both ask. A route with real heights, with none, or with some missing is
 * not constant (the last two never were usable); two distinct values are real heights.
 */
export function hasConstantHeights(route: RouteDocument): boolean {
  let count = 0;
  let first = Number.NaN;
  for (const segment of route.segments) {
    for (const coord of segment.coords) {
      const h = coord[2];
      if (typeof h !== 'number' || !Number.isFinite(h)) return false;
      if (count === 0) first = h;
      else if (h !== first) return false;
      count += 1;
    }
  }
  return count >= MIN_POINTS_FOR_CONSTANT_HEIGHTS;
}

/**
 * The route's own heights when every point of every segment has a finite one and they are not all the same number
 * (`hasConstantHeights`), else the terrain.
 */
export function chooseHeightSource(route: RouteDocument): HeightSourceKind {
  for (const segment of route.segments) {
    for (const coord of segment.coords) {
      if (typeof coord[2] !== 'number' || !Number.isFinite(coord[2])) return 'terrain';
    }
  }
  return hasConstantHeights(route) ? 'terrain' : 'route';
}

/** Even samples along each segment, segment by segment: nothing is sampled inside a gap. */
export function profileSamplePoints(route: RouteDocument, stepM: number): SamplePoint[] {
  const out: SamplePoint[] = [];
  let offset = 0;
  route.segments.forEach((segment, index) => {
    const length = segmentLength(segment.coords);
    const resampled = resampleSegment({ coords: segment.coords }, stepM).coords;
    const last = resampled.length - 1;
    resampled.forEach((c, i) => {
      const along = i === last ? length : Math.min(length, i * stepM);
      out.push({ segment: index, d: offset + along, lon: c[0], lat: c[1], ele: c[2] });
    });
    offset += length;
  });
  return out;
}

export function profileData(route: RouteDocument, source: HeightSource, options: ProfileOptions = {}): ProfileData {
  const total = routeLength(route);
  const stepM = options.stepM ?? defaultProfileStep(total);
  const samples = profileSamplePoints(route, stepM);

  const distances: number[] = [];
  const heights: Array<number | null> = [];
  let min = Infinity;
  let max = -Infinity;
  let previousSegment = -1;
  let lastD = 0;
  for (const s of samples) {
    if (previousSegment !== -1 && s.segment !== previousSegment) {
      // The gap: a break at the metre where the previous segment ended.
      distances.push(lastD);
      heights.push(null);
    }
    const h = source.kind === 'route' ? s.ele : source.heightAt(s.lon, s.lat);
    const value = typeof h === 'number' && Number.isFinite(h) ? h : null;
    distances.push(s.d);
    heights.push(value);
    if (value !== null) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    previousSegment = s.segment;
    lastD = s.d;
  }
  return {
    length_m: total,
    source: source.kind,
    distances_m: distances,
    heights_m: heights,
    min_m: Number.isFinite(min) ? min : 0,
    max_m: Number.isFinite(max) ? max : 0,
  };
}

/**
 * The height at `metres` along the route read off the profile: linear between two samples that
 * both have a height, clamped to the ends, null at a break, with no data, or for a bad number.
 */
export function profileHeightAt(data: ProfileData | null, metres: number): number | null {
  if (!data || Number.isNaN(metres)) return null;
  const { distances_m: d, heights_m: h } = data;
  const n = d.length;
  if (n === 0) return null;
  if (metres <= (d[0] as number)) return h[0] ?? null;
  if (metres >= (d[n - 1] as number)) return h[n - 1] ?? null;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((d[mid] as number) <= metres) lo = mid;
    else hi = mid;
  }
  const a = h[lo];
  const b = h[hi];
  if (a === null || b === null || a === undefined || b === undefined) return null;
  const span = (d[hi] as number) - (d[lo] as number);
  return span <= 0 ? a : a + ((b - a) * (metres - (d[lo] as number))) / span;
}

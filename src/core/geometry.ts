/**
 * Distances on the sphere, even resampling, and simplification for drawing.
 *
 * Everything here works on [lon, lat, ele] coordinates and returns new objects. The original
 * RouteDocument is never changed: a simplified or resampled document is for the layers, the
 * original stays the truth.
 */

import type { Coord, RouteDocument, RouteSegment } from './route.js';

/** Mean earth radius in metres (IUGG). */
export const EARTH_RADIUS_M = 6371008.8;

const RAD = Math.PI / 180;

/** Anything that starts with [lon, lat]; a Coord fits. */
export type LonLat = readonly [lon: number, lat: number, ...rest: unknown[]];

/** Great-circle distance in metres between two [lon, lat] points (haversine, mean earth radius). */
export function haversine(a: LonLat, b: LonLat): number {
  const lat1 = a[1] * RAD;
  const lat2 = b[1] * RAD;
  const dLat = lat2 - lat1;
  const dLon = (b[0] - a[0]) * RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  let h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  if (h > 1) h = 1;
  if (h < 0) h = 0;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Distance in metres from the start of the segment to each coordinate. The result has one entry
 * per coordinate and starts at 0. Progress along a route is always metres, never a vertex index.
 */
export function cumulativeLengths(coords: readonly Coord[]): number[] {
  const out = new Array<number>(coords.length);
  let total = 0;
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) total += haversine(coords[i - 1] as Coord, coords[i] as Coord);
    out[i] = total;
  }
  return out;
}

/** Length of one polyline in metres. 0 for fewer than two points. */
export function segmentLength(coords: readonly Coord[]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversine(coords[i - 1] as Coord, coords[i] as Coord);
  }
  return total;
}

/** Horizontal length of a route in metres: the sum of its segments. The gap between segments counts for nothing. */
export function routeLength(route: RouteDocument): number {
  let total = 0;
  for (const segment of route.segments) total += segmentLength(segment.coords);
  return total;
}

/** The most points resampleSegment will produce for one segment. A smaller spacing than this allows throws a RangeError. */
export const MAX_RESAMPLED_POINTS = 5_000_000;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpNullable(a: number | null, b: number | null, t: number): number | null {
  return a === null || b === null ? null : lerp(a, b, t);
}

function copyCoord(c: Coord): Coord {
  return [c[0], c[1], c[2]];
}

/**
 * Places points every `spacing` metres along a segment, measured along the line.
 *
 * The first point is the original first point and the last is the original last point; the gap
 * before the last point is shorter than `spacing`. Positions are interpolated linearly in
 * lon/lat, which is accurate for the short steps this is used for. Height and time are
 * interpolated when both neighbours have a value, and are null otherwise. `times` is in the
 * result only when the source has it. A zero-length segment gives its first and last point,
 * and a one-point segment gives that point once.
 *
 * Throws a RangeError if `spacing` is not a positive finite number, or if the result would have
 * more than MAX_RESAMPLED_POINTS points (a 1 cm spacing on a 100 km route, say).
 */
export function resampleSegment(segment: RouteSegment, spacing: number): RouteSegment {
  if (!Number.isFinite(spacing) || spacing <= 0) {
    throw new RangeError(`Spacing must be a positive number of metres, got ${String(spacing)}.`);
  }
  const { coords, times } = segment;
  const n = coords.length;
  if (n === 0) return times ? { coords: [], times: [] } : { coords: [] };
  if (n === 1) {
    const only = copyCoord(coords[0] as Coord);
    return times ? { coords: [only], times: [times[0] ?? null] } : { coords: [only] };
  }

  const cum = cumulativeLengths(coords);
  const total = cum[n - 1] as number;
  const expected = Math.floor(total / spacing) + 2;
  if (expected > MAX_RESAMPLED_POINTS) {
    throw new RangeError(
      `Resampling ${Math.round(total)} m every ${spacing} m would make about ${expected} points; the most allowed is ${MAX_RESAMPLED_POINTS}. Use a larger spacing.`,
    );
  }
  const outCoords: Coord[] = [copyCoord(coords[0] as Coord)];
  const outTimes: Array<number | null> | undefined = times ? [times[0] ?? null] : undefined;

  if (total > 0) {
    let i = 0;
    for (let k = 1; ; k++) {
      const d = k * spacing;
      // Closer than a micrometre to the end: the real last point covers it.
      if (d >= total - 1e-6) break;
      while ((cum[i + 1] as number) <= d) i++;
      const a = coords[i] as Coord;
      const b = coords[i + 1] as Coord;
      const t = (d - (cum[i] as number)) / ((cum[i + 1] as number) - (cum[i] as number));
      outCoords.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerpNullable(a[2], b[2], t)]);
      if (outTimes && times) {
        outTimes.push(lerpNullable(times[i] ?? null, times[i + 1] ?? null, t));
      }
    }
  }

  outCoords.push(copyCoord(coords[n - 1] as Coord));
  if (outTimes && times) outTimes.push(times[n - 1] ?? null);
  return outTimes ? { coords: outCoords, times: outTimes } : { coords: outCoords };
}

/** Resamples every segment on its own (see resampleSegment). Segments are never joined. */
export function resampleRoute(route: RouteDocument, spacing: number): RouteDocument {
  return { ...route, segments: route.segments.map((s) => resampleSegment(s, spacing)) };
}

const METRES_PER_DEGREE = EARTH_RADIUS_M * RAD;

/**
 * Douglas-Peucker importance of every interior point of a segment, in metres: the distance the
 * point was from the line between its two neighbours at the moment it was chosen as the split.
 * Index 0 and the last index get Infinity. Iterative, so a 100,000-point segment cannot overflow the stack.
 */
function importance(coords: readonly Coord[]): Float64Array {
  const n = coords.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  out[0] = Infinity;
  out[n - 1] = Infinity;
  if (n < 3) return out;

  // Local flat projection in metres around the mean latitude of the segment.
  let latSum = 0;
  for (const c of coords) latSum += c[1];
  const kx = METRES_PER_DEGREE * Math.cos((latSum / n) * RAD);
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const lon0 = (coords[0] as Coord)[0];
  for (let i = 0; i < n; i++) {
    const c = coords[i] as Coord;
    xs[i] = (c[0] - lon0) * kx;
    ys[i] = c[1] * METRES_PER_DEGREE;
  }

  const stack: number[] = [0, n - 1];
  while (stack.length > 0) {
    const hi = stack.pop() as number;
    const lo = stack.pop() as number;
    if (hi - lo < 2) continue;
    const ax = xs[lo] as number;
    const ay = ys[lo] as number;
    const dx = (xs[hi] as number) - ax;
    const dy = (ys[hi] as number) - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstIndex = lo + 1;
    for (let i = lo + 1; i < hi; i++) {
      const px = (xs[i] as number) - ax;
      const py = (ys[i] as number) - ay;
      let t = len2 === 0 ? 0 : (px * dx + py * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * dx;
      const ey = py - t * dy;
      const dist = Math.sqrt(ex * ex + ey * ey);
      if (dist > worst) {
        worst = dist;
        worstIndex = i;
      }
    }
    out[worstIndex] = worst;
    stack.push(lo, worstIndex, worstIndex, hi);
  }
  return out;
}

/**
 * Douglas-Peucker simplification down to a vertex budget, for drawing.
 *
 * `maxVertices` is the maximum number of coordinates over the whole route, not per segment.
 * Every segment keeps its first and last point, so the result is never smaller than two points
 * per segment even if the budget is lower. The points that stay are the ones with the largest
 * Douglas-Peucker deviation, ranked across all segments at once, so a long straight stretch
 * gives up its points before a twisty one does. Points that lie exactly on the line between
 * their neighbours are dropped even when the budget would allow them.
 *
 * Segments are never joined. Heights and times of the kept points come along. The original
 * document is not changed; if it already fits, an equal copy is returned.
 */
export function simplifyRoute(route: RouteDocument, maxVertices: number): RouteDocument {
  if (!Number.isInteger(maxVertices) || maxVertices < 1) {
    throw new RangeError(`The vertex budget must be a positive integer, got ${String(maxVertices)}.`);
  }

  let total = 0;
  for (const s of route.segments) total += s.coords.length;

  // Which points stay.
  const keep = route.segments.map((s) => new Uint8Array(s.coords.length));
  const ranks = total <= maxVertices ? [] : route.segments.map((s) => importance(s.coords));
  if (total <= maxVertices) {
    for (const k of keep) k.fill(1);
  } else {
    const candidates: Array<[segment: number, index: number]> = [];
    let fixed = 0;
    route.segments.forEach((s, si) => {
      const k = keep[si] as Uint8Array;
      const r = ranks[si] as Float64Array;
      if (s.coords.length > 0) {
        k[0] = 1;
        fixed++;
      }
      if (s.coords.length > 1) {
        k[s.coords.length - 1] = 1;
        fixed++;
      }
      for (let i = 1; i < s.coords.length - 1; i++) {
        if ((r[i] as number) > 0) candidates.push([si, i]);
      }
    });
    const room = Math.max(0, maxVertices - fixed);
    if (candidates.length > room) {
      candidates.sort(
        (a, b) =>
          ((ranks[b[0]] as Float64Array)[b[1]] as number) - ((ranks[a[0]] as Float64Array)[a[1]] as number),
      );
      candidates.length = room;
    }
    for (const [si, i] of candidates) (keep[si] as Uint8Array)[i] = 1;
  }

  const segments = route.segments.map((s, si): RouteSegment => {
    const k = keep[si] as Uint8Array;
    const coords: Coord[] = [];
    const times: Array<number | null> | undefined = s.times ? [] : undefined;
    for (let i = 0; i < s.coords.length; i++) {
      if (k[i] !== 1) continue;
      coords.push(copyCoord(s.coords[i] as Coord));
      if (times && s.times) times.push(s.times[i] ?? null);
    }
    return times ? { coords, times } : { coords };
  });
  return { ...route, segments };
}

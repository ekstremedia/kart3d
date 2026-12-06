/**
 * Cuts metres off the two ends of a route: the start of the first segment and the end of the
 * last, and whole short segments when the cut is longer than they are. Used to hide where a
 * track begins and ends (a front door) before it is published.
 *
 * Distances are along the line, in metres, the way `geometry.ts` measures them. The gap between
 * two segments counts for nothing, so it is never part of a cut. The new end points are
 * interpolated on the line (height and time with them), never snapped to a vertex.
 */

import { cumulativeLengths, segmentLength } from './geometry.js';
import type { Coord, RouteDocument, RouteSegment } from './route.js';

export interface TrimOptions {
  /** Metres to cut from the start of the route. */
  startM: number;
  /** Metres to cut from the end of the route. */
  endM: number;
}

/** Less than this is left of the route (in total, or in one segment) and it counts as nothing. */
export const MIN_REMAINDER_M = 1;

function leavesNothing(startM: number, endM: number, total: number): RangeError {
  return new RangeError(
    `Trimming ${startM} m from the start and ${endM} m from the end leaves nothing (less than ${MIN_REMAINDER_M} m): the route is ${Math.round(total)} m long.`,
  );
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpNullable = (a: number | null, b: number | null, t: number): number | null => (a === null || b === null ? null : lerp(a, b, t));

/** The point `d` metres along the segment, with its time. */
function pointAt(segment: RouteSegment, cum: number[], d: number): { coord: Coord; time: number | null } {
  const { coords, times } = segment;
  const last = coords.length - 1;
  let i = 0;
  while (i < last && (cum[i + 1] as number) <= d) i++;
  const a = coords[i] as Coord;
  if (i === last || (cum[i] as number) >= d) return { coord: [a[0], a[1], a[2]], time: times ? (times[i] ?? null) : null };
  const b = coords[i + 1] as Coord;
  const t = (d - (cum[i] as number)) / ((cum[i + 1] as number) - (cum[i] as number));
  return {
    coord: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerpNullable(a[2], b[2], t)],
    time: times ? lerpNullable(times[i] ?? null, times[i + 1] ?? null, t) : null,
  };
}

/** The part of a segment between `from` and `to` metres. */
function slice(segment: RouteSegment, from: number, to: number): RouteSegment {
  const cum = cumulativeLengths(segment.coords);
  const { times } = segment;
  const first = pointAt(segment, cum, from);
  const coords: Coord[] = [first.coord];
  const outTimes: Array<number | null> = [first.time];
  for (let i = 0; i < segment.coords.length; i++) {
    const c = cum[i] as number;
    if (c <= from || c >= to) continue;
    const v = segment.coords[i] as Coord;
    coords.push([v[0], v[1], v[2]]);
    outTimes.push(times ? (times[i] ?? null) : null);
  }
  const last = pointAt(segment, cum, to);
  coords.push(last.coord);
  outTimes.push(last.time);
  return times ? { coords, times: outTimes } : { coords };
}

/**
 * Returns a copy of the route without the first `startM` and the last `endM` metres.
 *
 * Throws a RangeError for an amount that is negative or not a number, and when the two cuts
 * together are as long as the route (nothing would remain). The input is never changed.
 */
export function trimRoute(route: RouteDocument, { startM, endM }: TrimOptions): RouteDocument {
  for (const [name, value] of [['start', startM], ['end', endM]] as const) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`The ${name} trim must be a number of metres, 0 or more, got ${String(value)}.`);
    }
  }
  const lengths = route.segments.map((s) => segmentLength(s.coords));
  const total = lengths.reduce((sum, l) => sum + l, 0);
  if (total - startM - endM < MIN_REMAINDER_M && (startM > 0 || endM > 0)) throw leavesNothing(startM, endM, total);

  const segments: RouteSegment[] = [];
  let offset = 0;
  route.segments.forEach((segment, index) => {
    const length = lengths[index] as number;
    const end = offset + length;
    const from = startM <= offset ? 0 : startM - offset;
    const to = total - endM >= end ? length : total - endM - offset;
    offset = end;
    if (startM === 0 && endM === 0) {
      segments.push(slice(segment, 0, length));
      return;
    }
    // A piece shorter than a metre is a sliver left by the cut, not a stretch of route: it is dropped.
    if (to - from < MIN_REMAINDER_M || from >= length || to <= 0) return;
    const cut = slice(segment, from, to);
    if (cut.coords.length >= 2) segments.push(cut);
  });
  if (segments.length === 0) throw leavesNothing(startM, endM, total);
  return { ...route, segments };
}

/**
 * The host's cursor on a route, as pure functions: no DOM, no MapLibre. A cursor is a place on the route that the host points at
 * (the pointer over its own graph); `RouteViewer.setCursor` draws it and never moves the camera.
 *
 * It is found on the same rig the flyover's marker rides (the route resampled every 10 m, wider on a very long route), so a cursor
 * at a distance is exactly where the position marker is at that distance. A `[lon, lat]` is snapped to the nearest place on the
 * route, along the resampled line, and means nothing when that place is further away than `CURSOR_MAX_OFFSET_M`.
 */

import { buildRig } from './cameraPath.js';
import type { Rig } from './cameraPath.js';
import { EARTH_RADIUS_M } from './geometry.js';
import type { RouteDocument } from './route.js';

/**
 * A `[lon, lat]` further than this (metres) from the nearest place on the route is not on the route: nothing is drawn for it and a
 * cursor that was there is cleared (the host's pointer is somewhere the route is not). 200 m is more than a GPS track and a host's own
 * resampling of it ever differ by, and less than a coordinate that belongs to another route.
 */
export const CURSOR_MAX_OFFSET_M = 200;

/** The heading window the rig is built with: the cursor has no use for headings, and this is the cheapest one. */
const NO_HEADING_WINDOW_M = 1;

const RAD = Math.PI / 180;
const METRES_PER_DEGREE = (EARTH_RADIUS_M * Math.PI) / 180;

/** Where a host points: a distance in metres along the route (clamped to the route), or a `[lon, lat]` (snapped to the nearest place on it). */
export type CursorTarget = { distance: number } | readonly [lon: number, lat: number];

/** The cursor as drawn: the distance along the route and the place on the map. */
export interface RouteCursor {
  /** Metres along the route, as `seek` and `progress_m` count them (a gap in the route has no length). */
  distance: number;
  /** [lon, lat] on the route. */
  position: [lon: number, lat: number];
}

/** Finds places on one route. Made once per route. */
export interface CursorIndex {
  /** The cursor `distance` metres along the route (clamped to 0 and the length). */
  at(distance: number): RouteCursor;
  /** The cursor at the nearest place on the route to `[lon, lat]`, or null when that is more than `CURSOR_MAX_OFFSET_M` away. */
  snap(lon: number, lat: number): RouteCursor | null;
}

/** An index for a validated route, or null when the route has no length (nothing to point at). */
export function buildCursorIndex(route: RouteDocument): CursorIndex | null {
  const rig = buildRig(route, { headingWindow_m: NO_HEADING_WINDOW_M });
  if (!(rig.length_m > 0)) return null;
  return {
    at: (distance) => cursorAt(rig, distance),
    snap: (lon, lat) => snapTo(rig, lon, lat),
  };
}

function cursorAt(rig: Rig, distance: number): RouteCursor {
  const clamped = Math.min(rig.length_m, Math.max(0, distance));
  const p = rig.at(clamped);
  return { distance: clamped, position: [p.lon, p.lat] };
}

function snapTo(rig: Rig, lon: number, lat: number): RouteCursor | null {
  // A flat view in metres around the point asked for: exact enough over 200 m, and the same on every edge.
  const kx = METRES_PER_DEGREE * Math.cos(lat * RAD);
  const ky = METRES_PER_DEGREE;
  let best = Infinity;
  let bestDistance = 0;
  let bestSegment = 0;
  rig.segments.forEach((seg, si) => {
    const n = seg.lon.length;
    for (let i = 0; i < n - 1; i++) {
      const ax = ((seg.lon[i] as number) - lon) * kx;
      const ay = ((seg.lat[i] as number) - lat) * ky;
      const dx = ((seg.lon[i + 1] as number) - lon) * kx - ax;
      const dy = ((seg.lat[i + 1] as number) - lat) * ky - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d2 = px * px + py * py;
      if (d2 >= best) continue;
      best = d2;
      // The last interval of a segment is shorter than the spacing: the same span `Rig.at` uses.
      const span = i === n - 2 ? Math.max(0, seg.length_m - i * seg.step_m) : seg.step_m;
      bestDistance = seg.start_m + Math.min(seg.length_m, i * seg.step_m + t * span);
      bestSegment = si;
    }
  });
  if (!(Math.sqrt(best) <= CURSOR_MAX_OFFSET_M)) return null;
  const p = rig.at(bestDistance, bestSegment);
  return { distance: bestDistance, position: [p.lon, p.lat] };
}

/** Throws a `TypeError` for anything but `null`, `{ distance: number }` or `[lon, lat]` (numbers). A non-finite number is a valid shape: it means no place. */
export function assertCursorTarget(target: unknown): void {
  if (target === null) return;
  if (Array.isArray(target) && target.length === 2 && target.every((n) => typeof n === 'number')) return;
  if (target !== undefined && typeof target === 'object' && !Array.isArray(target) && typeof (target as { distance?: unknown }).distance === 'number') return;
  throw new TypeError('kart3d: setCursor takes { distance } in metres, [lon, lat] or null.');
}

/**
 * Where a target is on the route: `null` for no place (no route to point at, a NaN, a coordinate that is not a number or not on the
 * route). A distance beyond the route is the nearest end of it.
 */
export function resolveCursor(index: CursorIndex | null, target: CursorTarget): RouteCursor | null {
  if (!index) return null;
  if (Array.isArray(target)) {
    const [lon, lat] = target as readonly [number, number];
    return Number.isFinite(lon) && Number.isFinite(lat) ? index.snap(lon, lat) : null;
  }
  const { distance } = target as { distance: number };
  return Number.isNaN(distance) ? null : index.at(distance);
}

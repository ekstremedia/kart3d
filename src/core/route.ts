/**
 * The route model: the one shape every other part of kart3d reads.
 *
 * Coordinates are [lon, lat, ele] everywhere inside the package. GPX has separate lat and lon
 * attributes; that order is swapped once, in gpx.ts, and nowhere else.
 */

/**
 * The kind of trip. The flyover picks its camera from it: `drive` and `transit` fly higher and
 * further back and grow with speed, everything else (and no activity) flies like a foot trip.
 */
export type Activity = 'walk' | 'run' | 'bike' | 'ski' | 'drive' | 'transit' | 'other';

/** Where the heights of a route came from. Informational: the viewer does not act on it. */
export type EleSource = 'gps' | 'barometer' | 'terrain' | 'unknown';

/** [lon, lat, ele]. `ele` is metres above sea level, or null when the source has no height. */
export type Coord = [lon: number, lat: number, ele: number | null];

/** One continuous stretch of a route. */
export interface RouteSegment {
  coords: Coord[];
  /**
   * Epoch milliseconds, same length as `coords`. Carried for a host that shows a clock; the viewer
   * does not draw or use it. A host that hides the clock leaves this out.
   */
  times?: Array<number | null>;
}

/**
 * Numbers about a route, as whoever made the document measured them (`kart3d prepare` fills them
 * in; `parseGpx` does not). The viewer does not compute or show them: they are for the host's own page.
 */
export interface RouteStats {
  distance_m?: number;
  ascent_m?: number;
  descent_m?: number;
  max_alt_m?: number;
  duration_s?: number;
}

export type RoutePointKind = 'start' | 'end' | 'poi' | 'photo';

/** A place of interest on the route. Carried, not drawn: see `RouteDocument.points`. */
export interface RoutePoint {
  lon: number;
  lat: number;
  kind: RoutePointKind;
  title?: string;
  image?: { thumb: string; full: string };
}

/**
 * A route: plain JSON, with positions as `[lon, lat, ele]`. This is what the viewer draws and
 * flies, what `parseGpx` returns and what `kart3d prepare` prints.
 *
 * The viewer uses `segments` (the line, the flyover and the elevation profile), `activity` (the
 * camera preset) and nothing else. `title`, `stats`, `eleSource`, `points`, `startedAt` and each
 * segment's `times` are carried for the host's own page: they are validated and kept, but the
 * viewer draws only the start and end of the line, never `points`, and does not show times.
 * The format is documented in docs/api.md.
 */
export interface RouteDocument {
  version: 1;
  title?: string;
  /** The kind of trip; chooses the flyover's camera. */
  activity?: Activity;
  /** A gap never joins two segments: no straight line is drawn or flown across one. */
  segments: RouteSegment[];
  eleSource?: EleSource;
  stats?: RouteStats;
  /** Places of interest. Carried for the host; not drawn by the viewer. */
  points?: RoutePoint[];
  /** When the trip started, ISO 8601. Carried for the host; not used by the viewer. */
  startedAt?: string;
}

/** [minLon, minLat, maxLon, maxLat] */
export type Bounds = [minLon: number, minLat: number, maxLon: number, maxLat: number];

export type RouteErrorCode =
  | 'unsupported_version'
  | 'invalid_structure'
  | 'invalid_coordinate'
  | 'times_mismatch'
  | 'invalid_time'
  | 'no_segments';

/** Thrown when a RouteDocument is not valid. `code` is stable; `message` is for humans. */
export class RouteError extends Error {
  readonly code: RouteErrorCode;

  constructor(code: RouteErrorCode, message: string) {
    super(message);
    this.name = 'RouteError';
    this.code = code;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** How a bad value is named in a message: "'1' (a string)", "null", "NaN". */
function describe(value: unknown): string {
  if (typeof value === 'string') return `${JSON.stringify(value.length > 20 ? `${value.slice(0, 20)}\u2026` : value)} (a string)`;
  if (typeof value === 'number') return String(value);
  if (value === null) return 'null';
  return typeof value;
}

function checkLonLat(lon: unknown, lat: unknown, where: string): void {
  if (typeof lon !== 'number') {
    throw new RouteError('invalid_coordinate', `Longitude ${describe(lon)} is not a number at ${where}.`);
  }
  if (typeof lat !== 'number') {
    throw new RouteError('invalid_coordinate', `Latitude ${describe(lat)} is not a number at ${where}.`);
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new RouteError('invalid_coordinate', `Longitude ${String(lon)} is out of range (-180 to 180) at ${where}.`);
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new RouteError('invalid_coordinate', `Latitude ${String(lat)} is out of range (-90 to 90) at ${where}.`);
  }
}

/**
 * Checks a document and returns a cleaned copy. The input is never changed.
 *
 * - The shape must be right: `segments` a list, each segment an object with a `coords` list,
 *   each coordinate a list, `times` a list. Otherwise it throws `invalid_structure`, so a
 *   document from JSON or from untyped code never causes a TypeError.
 * - Longitude and latitude must be numbers (`invalid_coordinate`, "is not a number" for a
 *   string or null), finite, with longitude in -180..180 and latitude in -90..90. Height must be
 *   a finite number or null. A bad coordinate names the segment and point.
 * - `times`, when present, must have the same length as `coords` (`times_mismatch`), and each
 *   entry is a finite number or null (`invalid_time`).
 * - Segments with fewer than two points are dropped: they cannot be drawn or flown.
 * - If no segment is left, it throws `no_segments`.
 */
export function validateRoute(route: RouteDocument): RouteDocument {
  const input: unknown = route;
  if (!isObject(input)) {
    throw new RouteError('invalid_structure', 'The route must be an object.');
  }
  if (input.version !== 1) {
    throw new RouteError('unsupported_version', `Route version ${String(input.version)} is not supported (expected 1).`);
  }
  if (!Array.isArray(input.segments)) {
    throw new RouteError('invalid_structure', 'The route needs a "segments" list.');
  }

  const segments: RouteSegment[] = [];
  (input.segments as unknown[]).forEach((segment, segmentIndex) => {
    if (!isObject(segment) || !Array.isArray(segment.coords)) {
      throw new RouteError('invalid_structure', `Segment ${segmentIndex} must be an object with a "coords" list.`);
    }
    const coords = segment.coords as unknown[];
    const times = segment.times as unknown;
    // Validate before dropping: a bad point in a short segment is still a bad file.
    for (let i = 0; i < coords.length; i++) {
      const coord = coords[i];
      const where = `segment ${segmentIndex}, point ${i}`;
      if (!Array.isArray(coord)) {
        throw new RouteError('invalid_structure', `A coordinate must be a [lon, lat, ele] list at ${where}.`);
      }
      checkLonLat(coord[0], coord[1], where);
      const ele = coord[2];
      if (ele !== null && ele !== undefined && !isFiniteNumber(ele)) {
        throw new RouteError('invalid_coordinate', `Height ${describe(ele)} is not a number or null at ${where}.`);
      }
    }
    if (times !== undefined) {
      if (!Array.isArray(times)) {
        throw new RouteError('invalid_structure', `The "times" of segment ${segmentIndex} must be a list.`);
      }
      if (times.length !== coords.length) {
        throw new RouteError(
          'times_mismatch',
          `Segment ${segmentIndex} has ${coords.length} coordinates but ${times.length} times.`,
        );
      }
      for (let i = 0; i < times.length; i++) {
        const t: unknown = times[i];
        if (t !== null && !isFiniteNumber(t)) {
          throw new RouteError('invalid_time', `Time ${describe(t)} is not a number or null at segment ${segmentIndex}, point ${i}.`);
        }
      }
    }
    if (coords.length < 2) return;
    const copy: RouteSegment = {
      coords: coords.map((c) => {
        const k = c as unknown[];
        return [k[0], k[1], k[2] ?? null] as Coord;
      }),
    };
    if (times !== undefined) copy.times = [...(times as Array<number | null>)];
    segments.push(copy);
  });

  if (input.points !== undefined) {
    if (!Array.isArray(input.points)) {
      throw new RouteError('invalid_structure', 'The "points" of the route must be a list.');
    }
    (input.points as unknown[]).forEach((point, i) => {
      if (!isObject(point)) {
        throw new RouteError('invalid_structure', `Point ${i} in points must be an object.`);
      }
      checkLonLat(point.lon, point.lat, `point ${i} in points`);
    });
  }

  if (segments.length === 0) {
    throw new RouteError('no_segments', 'The route has no segment with at least two valid points.');
  }

  const out: RouteDocument = { ...route, segments };
  if (route.points) out.points = route.points.map((p) => ({ ...p }));
  if (route.stats) out.stats = { ...route.stats };
  return out;
}

/**
 * Bounding box over every segment coordinate: [minLon, minLat, maxLon, maxLat].
 *
 * It is plain min/max. A route that crosses the antimeridian (lon 180/-180) gets a box that
 * spans the whole world; kart3d does not special-case that. `points` are not included.
 * Throws `no_segments` when there are no coordinates.
 */
export function routeBounds(route: RouteDocument): Bounds {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const segment of route.segments) {
    for (const coord of segment.coords) {
      if (coord[0] < minLon) minLon = coord[0];
      if (coord[0] > maxLon) maxLon = coord[0];
      if (coord[1] < minLat) minLat = coord[1];
      if (coord[1] > maxLat) maxLat = coord[1];
    }
  }
  if (minLon === Infinity) {
    throw new RouteError('no_segments', 'The route has no coordinates, so it has no bounds.');
  }
  return [minLon, minLat, maxLon, maxLat];
}

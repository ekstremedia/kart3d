/**
 * GPX text to RouteDocument. Pure JavaScript, no DOM: it runs in a worker as well as on the main thread.
 *
 * What it reads:
 * - every `<trkseg>` of every `<trk>` becomes one segment, in file order. A gap between
 *   segments is kept as a gap; nothing ever joins two segments.
 * - `<trkpt lat lon>` becomes [lon, lat, ele]. The swap from GPX's lat/lon happens here and
 *   nowhere else. `<ele>` and `<time>` are optional: a missing or unreadable one is null.
 *   `times` is in a segment only if at least one point has a time.
 * - `<wpt>` becomes a point of kind 'poi', with `<name>` as title.
 * - `<metadata><name>` (or else the first `<trk><name>`) becomes the title.
 * - `<extensions>` (for example gpxtpx:hr) are skipped whole. `<rte>` routes are ignored:
 *   kart3d shows recorded tracks, and a planned route is a different thing.
 * - namespace prefixes are ignored when matching element names.
 *
 * What it refuses, each with a GpxError and a stable `code`:
 * - `too_large`: more than MAX_GPX_SIZE (20 MiB) of text. Checked before parsing.
 * - `invalid_xml`: not well-formed XML. The message has a line number.
 * - `unsupported_doctype`: the file declares an XML entity. Entity expansion is off and such
 *   a file is rejected, not parsed (see xml.ts).
 * - `not_gpx`: well-formed XML whose root element is not `gpx`.
 * - `invalid_coordinate`: a `<trkpt>` or `<wpt>` with a missing or non-numeric lat or lon.
 * - `no_track`: the file has no track points. A file with only waypoints ends up here, with a
 *   message that says so: a route needs a track to draw and fly.
 *
 * After reading, the result goes through validateRoute, so coordinates out of range, and a
 * file where no segment has two points, throw a RouteError.
 */

import { validateRoute } from './route.js';
import type { Coord, RouteDocument, RoutePoint, RouteSegment } from './route.js';
import { XmlError, clipText, localName, parseXml } from './xml.js';
import type { XmlHandler } from './xml.js';

/**
 * 20 MiB (20 * 1024 * 1024). It is a limit on the length of the text in UTF-16 units, which for
 * GPX is about its size in bytes.
 *
 * `parseGpx` takes text that is already in memory, so the limit cannot stop a huge file from
 * being read. Callers that read a File or a Response must check `file.size` (or
 * `Content-Length`) against this constant BEFORE calling `file.text()`.
 */
export const MAX_GPX_SIZE = 20 * 1024 * 1024;

/** Throws a `too_large` GpxError if `text` is over MAX_GPX_SIZE. `parseGpx` calls it before it parses anything. */
export function checkGpxSize(text: string): void {
  if (text.length > MAX_GPX_SIZE) {
    const mib = (text.length / (1024 * 1024)).toFixed(1);
    throw new GpxError('too_large', `The GPX file is ${mib} MiB; the limit is ${MAX_GPX_SIZE / (1024 * 1024)} MiB.`);
  }
}

export type GpxErrorCode =
  | 'too_large'
  | 'invalid_xml'
  | 'unsupported_doctype'
  | 'not_gpx'
  | 'invalid_coordinate'
  | 'no_track';

export class GpxError extends Error {
  readonly code: GpxErrorCode;

  constructor(code: GpxErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'GpxError';
    this.code = code;
  }
}

const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** A plain decimal number: optional sign, digits, optional fraction, optional exponent. Hex, Infinity, NaN and empty text are null. */
function parseNumber(value: string | undefined): number | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

// YYYY-MM-DDTHH:MM[:SS[.fraction]] and then Z, no zone, or an offset as +HH, +HHMM or +HH:MM.
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/**
 * ISO 8601 date-time to epoch milliseconds. No zone means UTC, so the result never depends on
 * the machine. Offsets +HH, +HHMM and +HH:MM are rewritten to the +HH:MM form that the
 * ECMAScript date format defines, and the fraction is cut to milliseconds, before Date.parse
 * sees the text, so no engine-specific fallback parser is involved. Anything else is null.
 */
function parseTime(value: string): number | null {
  const m = DATETIME.exec(value.trim().toUpperCase());
  if (m === null) return null;
  const [, year, month, day, hour, minute, second = '00', fraction = '', zone = 'Z'] = m;
  let offset = 'Z';
  if (zone !== 'Z') {
    const digits = zone.slice(1).replace(':', '');
    const hh = digits.slice(0, 2);
    const mm = digits.length > 2 ? digits.slice(2) : '00';
    if (Number(hh) > 23 || Number(mm) > 59) return null;
    offset = `${zone[0]}${hh}:${mm}`;
  }
  const ms = fraction === '' ? '000' : fraction.slice(0, 3).padEnd(3, '0');
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}.${ms}${offset}`;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

function coordinate(attrs: ReadonlyMap<string, string>, element: string, index: number): { lat: number; lon: number } {
  const lat = parseNumber(attrs.get('lat'));
  const lon = parseNumber(attrs.get('lon'));
  if (lat === null) {
    throw new GpxError('invalid_coordinate', `<${element}> number ${index + 1} has a missing or invalid lat attribute.`);
  }
  if (lon === null) {
    throw new GpxError('invalid_coordinate', `<${element}> number ${index + 1} has a missing or invalid lon attribute.`);
  }
  return { lat, lon };
}

interface OpenSegment {
  coords: Coord[];
  times: Array<number | null>;
  anyTime: boolean;
}

type Capture = 'ele' | 'time' | 'metaName' | 'trkName' | 'wptName';

/** Parses GPX text into a validated RouteDocument. See the file comment for what it accepts and throws. */
export function parseGpx(text: string): RouteDocument {
  checkGpxSize(text);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const segments: RouteSegment[] = [];
  const points: RoutePoint[] = [];
  let metaName: string | undefined;
  let trkName: string | undefined;
  let startedAtMs: number | null = null;

  // Names of the open elements. Elements inside <extensions> never get here.
  const stack: string[] = [];
  let skip = 0;
  // The thing being built, and the stack depth of the element that opened it. It is finished
  // only when that same element closes, never by a look-alike nested somewhere inside it.
  let seg: OpenSegment | null = null;
  let segDepth = 0;
  let pt: { lat: number; lon: number; ele: number | null; time: number | null } | null = null;
  let ptDepth = 0;
  let wpt: RoutePoint | null = null;
  let wptDepth = 0;
  let rtePoints = 0;
  let capture: Capture | null = null;
  let captureDepth = 0;
  let buffer = '';
  let trkptCount = 0;
  let wptCount = 0;

  const handler: XmlHandler = {
    open(qname, attrs) {
      if (skip > 0) {
        skip++;
        return;
      }
      const name = localName(qname);
      const parent = stack[stack.length - 1];
      if (stack.length === 0 && name !== 'gpx') {
        throw new GpxError('not_gpx', `This is not a GPX file: the root element is <${clipText(name)}>, expected <gpx>.`);
      }
      if (name === 'extensions') {
        skip = 1;
        return;
      }
      stack.push(name);

      switch (name) {
        case 'trkseg':
          if (parent === 'trk' && seg === null) {
            seg = { coords: [], times: [], anyTime: false };
            segDepth = stack.length;
          }
          break;
        case 'trkpt':
          // Only a direct child of the open segment is a track point.
          if (seg && pt === null && parent === 'trkseg' && stack.length - 1 === segDepth) {
            const { lat, lon } = coordinate(attrs, 'trkpt', trkptCount++);
            pt = { lat, lon, ele: null, time: null };
            ptDepth = stack.length;
          }
          break;
        case 'wpt':
          if (parent === 'gpx' && wpt === null) {
            const { lat, lon } = coordinate(attrs, 'wpt', wptCount++);
            wpt = { lon, lat, kind: 'poi' };
            wptDepth = stack.length;
          }
          break;
        case 'rtept':
          if (parent === 'rte') rtePoints++;
          break;
        case 'ele':
        case 'time':
          if (pt && capture === null && stack.length - 1 === ptDepth) {
            capture = name;
            buffer = '';
          }
          break;
        case 'name':
          if (wpt && capture === null && stack.length - 1 === wptDepth) capture = 'wptName';
          else if (parent === 'trk' && trkName === undefined) capture = 'trkName';
          else if (parent === 'metadata' && stack[stack.length - 3] === 'gpx' && metaName === undefined) capture = 'metaName';
          if (capture) buffer = '';
          break;
        default:
          break;
      }
      if (capture !== null && captureDepth === 0) captureDepth = stack.length;
    },

    close(qname) {
      if (skip > 0) {
        skip--;
        return;
      }
      const name = localName(qname);

      // The element that started a capture ends it (stack is still at its depth here).
      if (capture !== null && stack.length === captureDepth) {
        const done = capture;
        capture = null;
        captureDepth = 0;
        const value = buffer;
        const title = value.trim();
        if (done === 'ele' && pt) pt.ele = parseNumber(value);
        else if (done === 'time' && pt) pt.time = parseTime(value);
        else if (done === 'wptName' && wpt && title !== '') wpt.title = title;
        else if (done === 'trkName' && title !== '') trkName = title;
        else if (done === 'metaName' && title !== '') metaName = title;
      }
      const depth = stack.length;
      stack.pop();

      switch (name) {
        case 'trkpt':
          if (pt && seg && depth === ptDepth) {
            seg.coords.push([pt.lon, pt.lat, pt.ele]);
            seg.times.push(pt.time);
            if (pt.time !== null) {
              seg.anyTime = true;
              if (startedAtMs === null) startedAtMs = pt.time;
            }
            pt = null;
          }
          break;
        case 'trkseg':
          if (seg && depth === segDepth) {
            if (seg.coords.length > 0) {
              segments.push(seg.anyTime ? { coords: seg.coords, times: seg.times } : { coords: seg.coords });
            }
            seg = null;
          }
          break;
        case 'wpt':
          if (wpt && depth === wptDepth) {
            points.push(wpt);
            wpt = null;
          }
          break;
        default:
          break;
      }
    },

    text(value) {
      if (capture !== null) buffer += value;
    },
  };

  try {
    parseXml(text, handler);
  } catch (error) {
    if (error instanceof XmlError) {
      throw new GpxError(
        error.code === 'entity_declaration' ? 'unsupported_doctype' : 'invalid_xml',
        error.code === 'entity_declaration' ? error.message : `The file is not valid XML: ${error.message}.`,
        { cause: error },
      );
    }
    throw error;
  }

  if (segments.length === 0) {
    const found: string[] = [];
    if (points.length > 0) found.push(`${points.length} waypoint${points.length === 1 ? '' : 's'}`);
    if (rtePoints > 0) found.push(`${rtePoints} route point${rtePoints === 1 ? '' : 's'} (<rte>)`);
    let message = 'The file has no track points, so there is no route to show.';
    if (found.length > 0) {
      message = `The file has ${found.join(' and ')} but no track (<trk> with track points), so there is no route to show.`;
      if (rtePoints > 0) {
        message += ' Route points in <rte> are planned routes, not recorded tracks; they are found but not shown.';
      }
    }
    throw new GpxError('no_track', message);
  }

  const route: RouteDocument = { version: 1, segments };
  if (metaName ?? trkName) route.title = (metaName ?? trkName) as string;
  if (points.length > 0) route.points = points;
  if (startedAtMs !== null) route.startedAt = new Date(startedAtMs).toISOString();
  return validateRoute(route);
}

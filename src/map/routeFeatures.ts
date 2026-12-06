/**
 * Turns a RouteDocument into the GeoJSON the route layers draw. Plain data in, plain data out:
 * no MapLibre, no DOM.
 *
 * Drawing uses a simplified copy (`simplifyRoute`) so a very dense track does not cost the map
 * more than it can show. The document itself is never changed, and the bounds are those of the
 * original, so «Vis hele ruta» fits the real route.
 */

import { routeBounds } from '../core/route.js';
import type { Bounds, RouteDocument } from '../core/route.js';
import { simplifyRoute } from '../core/geometry.js';

/** How many vertices are drawn at most, over the whole route. An ordinary day walk is drawn whole. */
export const DEFAULT_DRAW_BUDGET = 20_000;

type Position = [lon: number, lat: number];

export interface LineFeature {
  type: 'Feature';
  properties: Record<string, never>;
  /** One line per segment: a gap between segments is never bridged. */
  geometry: { type: 'MultiLineString'; coordinates: Position[][] };
}

export interface EndFeature {
  type: 'Feature';
  /** `start` and `end` are filtered by the end-point layers; `cursor` and the position marker's point have a source of their own. */
  properties: { kind: 'start' | 'end' | 'cursor' };
  geometry: { type: 'Point'; coordinates: Position };
}

export interface LineCollection {
  type: 'FeatureCollection';
  features: LineFeature[];
}

export interface PointCollection {
  type: 'FeatureCollection';
  features: EndFeature[];
}

export const EMPTY_LINES: LineCollection = { type: 'FeatureCollection', features: [] };
export const EMPTY_POINTS: PointCollection = { type: 'FeatureCollection', features: [] };

export interface RouteFeatures {
  line: LineCollection;
  ends: PointCollection;
  /** Of the original route, or null when there is no route. */
  bounds: Bounds | null;
}

export function buildRouteFeatures(route: RouteDocument | null, drawBudget = DEFAULT_DRAW_BUDGET): RouteFeatures {
  if (!Number.isInteger(drawBudget) || drawBudget < 1) {
    throw new RangeError(`The draw budget must be a positive integer, got ${String(drawBudget)}.`);
  }
  if (!route || route.segments.length === 0) return { line: EMPTY_LINES, ends: EMPTY_POINTS, bounds: null };

  const drawn = simplifyRoute(route, drawBudget);
  const lines: Position[][] = drawn.segments.map((s) => s.coords.map((c): Position => [c[0], c[1]]));

  const first = route.segments[0]?.coords[0];
  const lastSegment = route.segments[route.segments.length - 1];
  const last = lastSegment?.coords[lastSegment.coords.length - 1];
  const ends: EndFeature[] = [];
  if (first) ends.push({ type: 'Feature', properties: { kind: 'start' }, geometry: { type: 'Point', coordinates: [first[0], first[1]] } });
  if (last) ends.push({ type: 'Feature', properties: { kind: 'end' }, geometry: { type: 'Point', coordinates: [last[0], last[1]] } });

  return {
    line: {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } }],
    },
    ends: { type: 'FeatureCollection', features: ends },
    bounds: routeBounds(route),
  };
}

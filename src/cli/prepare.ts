/**
 * `kart3d prepare`, without the command line: a GPX text in, a clean RouteDocument and its honest
 * numbers out.
 *
 * It uses the browser's own parts, one implementation: the GPX parser, the geometry, the
 * trimming and `stats` from `core/`, and the terrain sampler from `terrain/`. Only fetching and
 * decoding tiles is injected (`deps.fetchTile`, see `nodeTiles.ts`), so the tests give it terrain
 * of known heights, and a provider other than HTTP (a local file) could plug in at the same place.
 *
 * What comes out keeps positions and heights, nothing else: times, the start time, waypoints and
 * every extension (heart rate, cadence, device) are dropped, because the terrain, not the
 * recording, is the source of the heights (`eleSource: 'terrain'`).
 *
 * How the ascent is made (docs/architecture.md has the reasoning):
 *   1. the route (after trimming) is resampled every SPACING metres, each segment on its own;
 *   2. the terrain height is read there (bilinear, from the same tiles the viewer drapes the line on);
 *   3. ascent and descent are the sums of the changes that exceed THRESHOLD metres, measured from
 *      the last height that counted (`core/stats.ts`).
 * Small bumps in a model with 1 m cells add up to a false climb if every step counts; the spacing
 * and the threshold are what stop that.
 */

import { DEFAULT_ASCENT_THRESHOLD_M, computeStats } from '../core/stats.js';
import { resampleRoute, routeLength } from '../core/geometry.js';
import { parseGpx } from '../core/gpx.js';
import { validateRoute } from '../core/route.js';
import type { Coord, RouteDocument, RouteSegment } from '../core/route.js';
import { trimRoute } from '../core/trim.js';
import type { TileId, TileImage } from '../core/terrain.js';
import { tilesForPoints } from '../core/terrain.js';
import { TERRAIN } from '../map/sources.js';
import type { TerrainSource } from '../map/sources.js';
import { DEFAULT_SAMPLER_ZOOM, TerrainSampler, chooseSamplerZoom } from '../terrain/sampler.js';

/** Metres between the terrain samples the ascent is summed over. */
export const DEFAULT_SPACING_M = 20;
/** The smallest change in height, in metres, that counts as climbing or descending. */
export const DEFAULT_THRESHOLD_M = DEFAULT_ASCENT_THRESHOLD_M;
/** A command line fetching more tiles than this at once is almost certainly a mistake (100 tiles are 10 to 20 MiB). (The profile in the browser has its own, `PROFILE_MAX_TILES`.) */
export const PREPARE_MAX_TILES = 100;

export interface PrepareOptions {
  /** Metres to cut from the start and from the end of the route. Default 0. */
  trimStartM?: number;
  trimEndM?: number;
  /** Metres between samples (default 20). */
  spacingM?: number;
  /** Hysteresis in metres (default 3). */
  thresholdM?: number;
  /** The tile zoom. Default 12, stepping down for a long route; given explicitly it is used as it is. */
  zoom?: number;
  /** The terrain source; default is the same one the viewer uses. */
  terrain?: TerrainSource;
  /** The most tiles to fetch (default 100). */
  maxTiles?: number;
}

export interface PrepareDeps {
  fetchTile(tile: TileId, url: string, signal?: AbortSignal): Promise<TileImage | null>;
  signal?: AbortSignal;
}

/** The numbers the command reports on stderr; the first four are the route's `stats`. */
export interface PrepareSummary {
  distance_m: number;
  ascent_m: number;
  descent_m: number;
  max_alt_m: number;
  /** Points in the output, and segments. */
  points: number;
  segments: number;
  zoom: number;
  tiles: { needed: number; loaded: number };
}

export interface PrepareResult {
  route: RouteDocument;
  summary: PrepareSummary;
}

export type PrepareErrorCode = 'invalid_option' | 'terrain_unavailable';

/** A problem the person running the command can understand: a wrong option, or terrain that could not be had. */
export class PrepareError extends Error {
  readonly code: PrepareErrorCode;

  constructor(code: PrepareErrorCode, message: string) {
    super(message);
    this.name = 'PrepareError';
    this.code = code;
  }
}

const round = (value: number, decimals: number): number => {
  const k = 10 ** decimals;
  return Math.round(value * k) / k;
};

function positive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) throw new PrepareError('invalid_option', `${name} must be a number above 0, got ${String(value)}.`);
}

export async function prepare(gpxText: string, options: PrepareOptions, deps: PrepareDeps): Promise<PrepareResult> {
  const spacing = options.spacingM ?? DEFAULT_SPACING_M;
  const threshold = options.thresholdM ?? DEFAULT_THRESHOLD_M;
  const terrain = options.terrain ?? TERRAIN;
  const maxTiles = options.maxTiles ?? PREPARE_MAX_TILES;
  positive('The spacing', spacing);
  if (!Number.isFinite(threshold) || threshold < 0) throw new PrepareError('invalid_option', `The threshold must be a number of 0 or more, got ${String(threshold)}.`);
  if (options.zoom !== undefined && (!Number.isInteger(options.zoom) || options.zoom < 0 || options.zoom > terrain.maxzoom)) {
    throw new PrepareError('invalid_option', `The zoom must be a whole number from 0 to ${terrain.maxzoom} for this terrain source, got ${String(options.zoom)}.`);
  }

  // Only the positions of the GPX are kept. validateRoute (inside parseGpx) has run: coordinates are sane.
  const parsed = parseGpx(gpxText);
  let route: RouteDocument = {
    version: 1,
    segments: parsed.segments.map((s): RouteSegment => ({ coords: s.coords.map((c): Coord => [c[0], c[1], null]) })),
  };
  if (parsed.title) route.title = parsed.title;

  try {
    route = trimRoute(route, { startM: options.trimStartM ?? 0, endM: options.trimEndM ?? 0 });
  } catch (error) {
    if (error instanceof RangeError) throw new PrepareError('invalid_option', error.message);
    throw error;
  }

  let resampled: RouteDocument;
  try {
    resampled = resampleRoute(route, spacing);
  } catch (error) {
    if (error instanceof RangeError) throw new PrepareError('invalid_option', error.message);
    throw error;
  }

  // The tiles: for the samples and for the vertices that are written out (a corner may sit just across a tile edge).
  const points: Array<[number, number]> = [];
  for (const doc of [resampled, route]) for (const s of doc.segments) for (const c of s.coords) points.push([c[0], c[1]]);
  const explicit = options.zoom !== undefined;
  const zoom = options.zoom ?? chooseSamplerZoom(points, { preferred: Math.min(DEFAULT_SAMPLER_ZOOM, terrain.maxzoom), maxTiles });
  // The cap holds for a chosen zoom too: the step-down stops at a lowest zoom, and a route wider than that can still be over it.
  const needed = tilesForPoints(points, zoom).length;
  if (needed > maxTiles) {
    throw new PrepareError(
      'invalid_option',
      explicit
        ? `At zoom ${zoom} this route needs ${needed} tiles, more than the ${maxTiles} allowed. Use a lower zoom.`
        : `This route needs ${needed} tiles even at zoom ${zoom}, more than the ${maxTiles} allowed. Use a shorter route.`,
    );
  }

  const sampler = new TerrainSampler({ tilesUrl: terrain.tiles, encoding: terrain.encoding, zoom, fetchTile: deps.fetchTile });
  const load = await sampler.load(points, deps.signal);
  if (load.failed > 0) {
    throw new PrepareError('terrain_unavailable', `${load.failed} of ${load.tiles} terrain tiles could not be fetched, so there are no honest heights.`);
  }

  const heightAt = (c: Coord): number => {
    const h = sampler.heightAt(c[0], c[1]);
    if (h === null) throw new PrepareError('terrain_unavailable', 'A terrain height could not be read.');
    return h;
  };

  // The ascent, from the samples.
  const sampledSegments = resampled.segments.map((s): RouteSegment => ({ coords: s.coords.map((c): Coord => [c[0], c[1], heightAt(c)]) }));
  const sampledStats = computeStats({ version: 1, segments: sampledSegments }, { threshold });

  // The route that is written: the original vertices, 7 decimals (about a centimetre), heights to 0.1 m.
  let maxAlt = sampledStats.max_alt_m ?? -Infinity;
  const segments = route.segments.map((s): RouteSegment => ({
    coords: s.coords.map((c): Coord => {
      const h = heightAt(c);
      if (h > maxAlt) maxAlt = h;
      return [round(c[0], 7), round(c[1], 7), round(h, 1)];
    }),
  }));
  const distance = routeLength(route);
  const stats = {
    distance_m: round(distance, 1),
    ascent_m: round(sampledStats.ascent_m ?? 0, 1),
    descent_m: round(sampledStats.descent_m ?? 0, 1),
    max_alt_m: round(maxAlt, 1),
  };

  const out = validateRoute({ version: 1, ...(route.title ? { title: route.title } : {}), segments, eleSource: 'terrain', stats });

  return {
    route: out,
    summary: {
      distance_m: stats.distance_m,
      ascent_m: stats.ascent_m,
      descent_m: stats.descent_m,
      max_alt_m: stats.max_alt_m,
      points: segments.reduce((n, s) => n + s.coords.length, 0),
      segments: segments.length,
      zoom,
      tiles: { needed: load.tiles, loaded: load.loaded },
    },
  };
}

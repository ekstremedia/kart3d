/**
 * Reads terrain heights straight from the elevation tiles, for the elevation profile.
 *
 * The camera takes its heights from the map (`queryTerrainElevation`, which only knows tiles the
 * map has loaded). The profile cannot wait for that: it covers the whole route at once, so it
 * fetches the tiles the route crosses itself, one zoom for all of them, each tile once, and reads
 * heights from them by bilinear sampling. Only the points the caller gives are looked at: a gap
 * between two segments pulls in no tile.
 *
 * Fetching and image decoding are injected (`fetchTile` returns RGBA pixels or null), so this
 * runs in plain Node against fixture tiles of known heights. The browser's version is in
 * `browserTiles.ts`, the command line's in `cli/nodeTiles.ts`.
 *
 * Why z12: a z12 tile is about 5 km wide at 59 N (about 10 m per pixel). z13 costs about twice
 * the tiles for a 5 m pixel the profile cannot show: it has about 1200 samples across the screen
 * at most. A route that would need more than `maxTiles` steps down to z11, z10, ... How many
 * tiles and bytes a route costs is in docs/performance.md ("Terrain tiles for a route").
 */

import { bilinear, heightsFromRgba, lonLatToTile, tileKey, tilesForPoints } from '../core/terrain.js';
import type { TerrainEncoding, TileId, TileImage } from '../core/terrain.js';

/** The zoom the sampler reads at unless a caller asks for another. */
export const DEFAULT_SAMPLER_ZOOM = 12;
/** The elevation profile steps down to a lower zoom when the route would need more tiles than this. (The command's limit is `PREPARE_MAX_TILES`.) */
export const PROFILE_MAX_TILES = 30;
const DEFAULT_MIN_ZOOM = 8;
const CONCURRENCY = 6;

export interface SamplerOptions {
  /** A tile URL template with {z}, {x} and {y}. */
  tilesUrl: string;
  encoding?: TerrainEncoding;
  zoom?: number;
  /** Returns the tile's pixels exactly as stored, or null when it cannot be had. May also reject: both count as a failed tile. */
  fetchTile(tile: TileId, url: string, signal?: AbortSignal): Promise<TileImage | null>;
}

export interface LoadResult {
  /** How many distinct tiles the points need. */
  tiles: number;
  /** Of them, how many are now readable, and how many failed (now or earlier). */
  loaded: number;
  failed: number;
}

/** The zoom for these points: `preferred` (z12), or lower until the tiles needed fit `maxTiles`. */
export function chooseSamplerZoom(
  points: Iterable<readonly [number, number]>,
  options: { preferred?: number; maxTiles?: number; minZoom?: number } = {},
): number {
  const { preferred = DEFAULT_SAMPLER_ZOOM, maxTiles = PROFILE_MAX_TILES, minZoom = DEFAULT_MIN_ZOOM } = options;
  const list = [...points];
  let z = preferred;
  while (z > minZoom && tilesForPoints(list, z).length > maxTiles) z--;
  return z;
}

function abortError(): Error {
  const error = new Error('The terrain sampling was aborted.');
  error.name = 'AbortError';
  return error;
}

export class TerrainSampler {
  readonly zoom: number;
  private readonly options: SamplerOptions;
  private readonly encoding: TerrainEncoding;
  /** One entry per tile ever asked for: the pending fetch is shared, so a tile is fetched once. */
  private readonly tiles = new Map<string, Promise<void>>();
  private readonly heights = new Map<string, { size: number; heights: Float32Array } | null>();

  constructor(options: SamplerOptions) {
    this.options = options;
    this.zoom = options.zoom ?? DEFAULT_SAMPLER_ZOOM;
    this.encoding = options.encoding ?? 'terrarium';
  }

  /** Fetches the tiles these points are in (those not already asked for). Never rejects because a tile failed; rejects with an AbortError when aborted. */
  async load(points: Iterable<readonly [number, number]>, signal?: AbortSignal): Promise<LoadResult> {
    if (signal?.aborted) throw abortError();
    const needed = tilesForPoints(points, this.zoom);
    // Every tile not yet asked for is registered at once, before anything is awaited, so a second
    // load() (even one started in the same tick) finds it and waits for the same fetch.
    const jobs: Array<{ tile: TileId; done: () => void }> = [];
    for (const tile of needed) {
      const key = tileKey(tile);
      if (this.tiles.has(key)) continue;
      let done!: () => void;
      this.tiles.set(key, new Promise<void>((resolve) => (done = resolve)));
      jobs.push({ tile, done });
    }
    // A small pool, so a 30-tile route is not 30 sockets at once.
    let cursor = 0;
    const run = async (): Promise<void> => {
      while (cursor < jobs.length) {
        const job = jobs[cursor++] as { tile: TileId; done: () => void };
        await this.fetchOne(job.tile, signal);
        job.done();
      }
    };
    const pool = Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, run);
    const others = needed.map((t) => this.tiles.get(tileKey(t)) as Promise<void>);
    await Promise.all([...pool, ...others]);
    if (signal?.aborted) throw abortError();

    let loaded = 0;
    for (const tile of needed) if (this.heights.get(tileKey(tile))) loaded++;
    return { tiles: needed.length, loaded, failed: needed.length - loaded };
  }

  private async fetchOne(tile: TileId, signal?: AbortSignal): Promise<void> {
    const key = tileKey(tile);
    const url = this.options.tilesUrl.replace('{z}', String(tile.z)).replace('{x}', String(tile.x)).replace('{y}', String(tile.y));
    try {
      const image = await this.options.fetchTile(tile, url, signal);
      if (image && image.width === image.height && image.width > 0 && image.data.length >= image.width * image.height * 4) {
        this.heights.set(key, { size: image.width, heights: heightsFromRgba(image.data, this.encoding) });
      } else {
        this.heights.set(key, null);
      }
    } catch {
      this.heights.set(key, null);
    }
  }

  /** The height in metres at a point, or null if its tile was not asked for or failed. Never throws. */
  heightAt(lon: number, lat: number): number | null {
    const n = 2 ** this.zoom;
    const t = lonLatToTile(lon, lat, this.zoom);
    const tx = Math.min(n - 1, Math.max(0, Math.floor(t.x)));
    const ty = Math.min(n - 1, Math.max(0, Math.floor(t.y)));
    const tile = this.heights.get(tileKey({ z: this.zoom, x: tx, y: ty }));
    if (!tile) return null;
    const value = bilinear(tile.heights, tile.size, (t.x - tx) * tile.size, (t.y - ty) * tile.size);
    return Number.isFinite(value) ? value : null;
  }

  /** How many tiles have been asked for. For tests and the performance notes. */
  get tileCount(): number {
    return this.tiles.size;
  }
}

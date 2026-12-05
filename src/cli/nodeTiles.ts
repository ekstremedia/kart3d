/**
 * The command line's way of getting an elevation tile: fetch it, decode it, hand the sampler the
 * pixels. The same seam the browser fills with `browserTiles.ts` (`fetchTile`); a local file
 * provider could fill it too.
 *
 * Manners towards a free service without an SLA: the client says what it is (`kart3d-cli/<version>`,
 * nothing personal), the sampler fetches each tile once and with at most six requests at a time,
 * and a transient failure (a lost connection, a timeout, 429, 5xx) is retried a couple of times
 * with a longer wait each time (with jitter), honouring `Retry-After` within reason. A tile the
 * server says is not there (404 and other 4xx) is not asked for again. The body of an answer that
 * is not used is cancelled, so the connection is not held.
 *
 * Bounds on what a tile server may send, because `--terrain-url` can name any host: a tile over
 * 8 MiB is refused (by Content-Length, or while it is read), and so is an image over 1024 x 1024
 * (real tiles are 512 x 512). Neither is retried.
 */

import type { TileId, TileImage } from '../core/terrain.js';

export interface NodeTileFetcherOptions {
  userAgent: string;
  decode(bytes: Uint8Array): Promise<TileImage>;
  /** Default: the global fetch. */
  fetch?: typeof fetch;
  /** Extra attempts after the first one. Default 2. */
  retries?: number;
  /** Per attempt. Default 20 s. */
  timeoutMs?: number;
  /** First wait before a retry, doubled each time, with jitter of a quarter either way. Default 500 ms. */
  backoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** For the jitter: a number from 0 to 1. Default `Math.random`. */
  random?: () => number;
  /** The most bytes a tile may have. Default 8 MiB. */
  maxBytes?: number;
  /** The most pixels along either side of a decoded tile. Default 1024. */
  maxSide?: number;
}

export interface TileFetchStats {
  /** Requests answered with a tile body. */
  readonly requests: number;
  readonly bytes: number;
  readonly retries: number;
  /** Why the most recent tile that is still failing failed (a tile that was fetched in the end is not counted). */
  readonly lastError?: string;
}

export interface NodeTileFetcher {
  fetchTile(tile: TileId, url: string, signal?: AbortSignal): Promise<TileImage | null>;
  readonly stats: TileFetchStats;
}

export const DEFAULT_MAX_TILE_BYTES = 8 * 1024 * 1024;
/** The largest side, in pixels, of a tile the command accepts: real tiles are 512, and a header claiming 16383 x 16383 would be a gigabyte of pixels. */
export const MAX_TILE_SIDE = 1024;
const MAX_RETRY_AFTER_MS = 10_000;

class Transient extends Error {
  readonly retryAfterMs?: number;
  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

function retryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : undefined;
}

/** Drops the body of an answer that is not used, so the connection can be reused or closed. */
function discard(response: Response): void {
  response.body?.cancel().catch(() => undefined);
}

function tooBig(maxBytes: number): Error {
  const size = maxBytes % (1024 * 1024) === 0 ? `${maxBytes / (1024 * 1024)} MiB` : `${maxBytes} bytes`;
  return new Error(`The terrain tile is larger than ${size}; it is refused.`);
}

/** Reads a body, giving up as soon as it is over `maxBytes`. */
async function readBody(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    discard(response);
    throw tooBig(maxBytes);
  }
  if (!response.body) {
    const all = new Uint8Array(await response.arrayBuffer());
    if (all.length > maxBytes) throw tooBig(maxBytes);
    return all;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooBig(maxBytes);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export function createNodeTileFetcher(options: NodeTileFetcherOptions): NodeTileFetcher {
  const doFetch = options.fetch ?? fetch;
  const retries = options.retries ?? 2;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const backoffMs = options.backoffMs ?? 500;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_TILE_BYTES;
  const maxSide = options.maxSide ?? MAX_TILE_SIDE;
  /** One entry per address that is failing now, in the order the failures happened. */
  const failing = new Map<string, string>();
  const counts = { requests: 0, bytes: 0, retries: 0 };
  const stats: TileFetchStats = {
    get requests() {
      return counts.requests;
    },
    get bytes() {
      return counts.bytes;
    },
    get retries() {
      return counts.retries;
    },
    get lastError() {
      let last: string | undefined;
      for (const message of failing.values()) last = message;
      return last;
    },
  };
  const fail = (url: string, message: string): void => {
    failing.delete(url);
    failing.set(url, message);
  };

  async function attempt(tile: TileId, url: string, signal?: AbortSignal): Promise<Uint8Array | null> {
    const limit = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await doFetch(url, { headers: { 'user-agent': options.userAgent, accept: 'image/webp,*/*' }, signal: signal ? AbortSignal.any([signal, limit]) : limit });
    } catch (error) {
      if (signal?.aborted) throw error;
      const reason = (error as Error).name === 'TimeoutError' ? `no answer in ${Math.round(timeoutMs / 1000)} s` : ((error as Error).cause as Error | undefined)?.message ?? (error as Error).message;
      throw new Transient(`Could not fetch ${url}: ${reason}.`);
    }
    if (response.status === 429 || response.status >= 500) {
      const wait = retryAfter(response);
      discard(response);
      throw new Transient(`The terrain server answered ${response.status} for ${url}.`, wait);
    }
    if (!response.ok) {
      discard(response);
      fail(url, response.status === 404 ? `tile ${tile.z}/${tile.x}/${tile.y} not found (404): ${url}` : `The terrain server answered ${response.status} for ${url}.`);
      return null;
    }
    let body: Uint8Array;
    try {
      body = await readBody(response, maxBytes);
    } catch (error) {
      if (signal?.aborted || !(error instanceof TypeError || (error as Error).name === 'TimeoutError' || (error as Error).name === 'AbortError')) throw error;
      throw new Transient(`Could not read ${url}: ${(error as Error).message}.`);
    }
    counts.requests++;
    counts.bytes += body.length;
    return body;
  }

  return {
    stats,
    async fetchTile(tile, url, signal) {
      let wait = backoffMs;
      for (let n = 0; ; n++) {
        try {
          const body = await attempt(tile, url, signal);
          if (body === null) return null;
          const image = await options.decode(body);
          if (image.width > maxSide || image.height > maxSide) {
            throw new Error(`The terrain tile is ${image.width} x ${image.height}; the largest accepted is ${maxSide} x ${maxSide}.`);
          }
          failing.delete(url);
          return image;
        } catch (error) {
          if (signal?.aborted) throw error;
          fail(url, (error as Error).message);
          if (!(error instanceof Transient) || n >= retries) throw error;
          counts.retries++;
          // Jitter: a quarter either way, so a crowd of clients does not come back in step. A server's own Retry-After is taken as it is.
          await sleep(error.retryAfterMs ?? wait * (0.75 + 0.5 * random()));
          wait *= 2;
        }
      }
    },
  };
}

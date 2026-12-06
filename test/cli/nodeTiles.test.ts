import { describe, expect, it, vi } from 'vitest';
import { createNodeTileFetcher } from '../../src/cli/nodeTiles.js';
import type { TileImage } from '../../src/core/terrain.js';

const tile = { z: 12, x: 1, y: 2 };
const URL_1 = 'https://tiles.example/12/1/2.webp';
const image: TileImage = { width: 2, height: 2, data: new Uint8ClampedArray(16) };
const bytes = (n: number): Uint8Array<ArrayBuffer> => new Uint8Array(new ArrayBuffer(n));

const ok = (n = 10): Response => new Response(bytes(n), { status: 200 });
function setup(responses: Array<Response | Error>, options: Partial<Parameters<typeof createNodeTileFetcher>[0]> = {}) {
  const queue = [...responses];
  const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
    const next = queue.shift();
    if (next === undefined) throw new Error('unexpected extra request');
    if (next instanceof Error) throw next;
    return next;
  });
  const decode = vi.fn(async (_bytes: Uint8Array): Promise<TileImage> => image);
  const sleeps: number[] = [];
  const fetcher = createNodeTileFetcher({
    userAgent: 'kart3d-cli/9.9.9',
    decode,
    fetch: fetchMock as unknown as typeof fetch,
    sleep: async (ms) => void sleeps.push(ms),
    random: () => 0.5,
    ...options,
  });
  return { fetcher, fetchMock, decode, sleeps };
}

describe('createNodeTileFetcher', () => {
  it('fetches the tile, says who is asking and returns the decoded pixels', async () => {
    const { fetcher, fetchMock, decode } = setup([ok(1234)]);
    expect(await fetcher.fetchTile(tile, URL_1)).toBe(image);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(URL_1);
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get('user-agent')).toBe('kart3d-cli/9.9.9');
    expect((decode.mock.calls[0]?.[0] as Uint8Array).length).toBe(1234);
  });

  it('counts the requests and the bytes it has fetched', async () => {
    const { fetcher } = setup([ok(1000), ok(500)]);
    await fetcher.fetchTile(tile, URL_1);
    await fetcher.fetchTile(tile, URL_1);
    expect(fetcher.stats).toEqual({ requests: 2, bytes: 1500, retries: 0 });
  });

  it('answers null for a tile that is not there and does not ask again', async () => {
    const { fetcher, fetchMock } = setup([new Response('', { status: 404 })]);
    expect(await fetcher.fetchTile(tile, URL_1)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries a server error and a lost connection, with a longer wait each time, and then succeeds', async () => {
    const { fetcher, fetchMock, sleeps } = setup([new Response('', { status: 503 }), new TypeError('fetch failed'), ok()]);
    expect(await fetcher.fetchTile(tile, URL_1)).toBe(image);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleeps).toHaveLength(2);
    expect(sleeps[1]).toBeGreaterThan(sleeps[0] as number);
    expect(fetcher.stats.retries).toBe(2);
  });

  it('gives up after the retries (a couple) and says why', async () => {
    const { fetcher, fetchMock } = setup([new Response('', { status: 500 }), new Response('', { status: 502 }), new Response('', { status: 503 }), ok()]);
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow(/503/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetcher.stats.lastError).toMatch(/503/);
  });

  it('waits as long as the server asks on 429, within reason', async () => {
    const { fetcher, sleeps } = setup([new Response('', { status: 429, headers: { 'retry-after': '2' } }), ok()]);
    await fetcher.fetchTile(tile, URL_1);
    expect(sleeps).toEqual([2000]);
    const slow = setup([new Response('', { status: 429, headers: { 'retry-after': '3600' } }), ok()]);
    await slow.fetcher.fetchTile(tile, URL_1);
    expect(slow.sleeps[0]).toBeLessThanOrEqual(10_000);
  });

  it('does not retry a client error other than 429 (the request is wrong, asking again will not help)', async () => {
    const { fetcher, fetchMock } = setup([new Response('', { status: 403 })]);
    expect(await fetcher.fetchTile(tile, URL_1)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry a tile that cannot be decoded', async () => {
    const { fetcher, fetchMock, decode } = setup([ok()]);
    decode.mockRejectedValueOnce(new Error('The terrain tile is not a WebP image.'));
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow(/WebP/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops at once when it is aborted, without retrying', async () => {
    const controller = new AbortController();
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const { fetcher, fetchMock } = setup([abort]);
    controller.abort();
    await expect(fetcher.fetchTile(tile, URL_1, controller.signal)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives each request a time limit', async () => {
    const { fetcher, fetchMock } = setup([ok()]);
    await fetcher.fetchTile(tile, URL_1);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('createNodeTileFetcher: the last error', () => {
  it('names a missing tile and why: 404 is a reason, not silence', async () => {
    const { fetcher } = setup([new Response('', { status: 404 })]);
    expect(await fetcher.fetchTile(tile, URL_1)).toBeNull();
    expect(fetcher.stats.lastError).toBe('tile 12/1/2 not found (404): https://tiles.example/12/1/2.webp');
  });

  it('names another refusal too', async () => {
    const { fetcher } = setup([new Response('', { status: 403 })]);
    await fetcher.fetchTile(tile, URL_1);
    expect(fetcher.stats.lastError).toMatch(/403/);
  });

  it('forgets an error of a tile that was fetched in the end', async () => {
    const { fetcher } = setup([new Response('', { status: 503 }), ok()]);
    await fetcher.fetchTile(tile, URL_1);
    expect(fetcher.stats.lastError).toBeUndefined();
  });

  it('keeps the error of the tile that failed when another tile succeeds afterwards', async () => {
    const { fetcher } = setup([new Response('', { status: 404 }), ok()]);
    await fetcher.fetchTile({ z: 12, x: 5, y: 5 }, 'https://tiles.example/12/5/5.webp');
    await fetcher.fetchTile(tile, URL_1);
    expect(fetcher.stats.lastError).toMatch(/12\/5\/5/);
  });
});

describe('createNodeTileFetcher: bounds on what a tile server may send', () => {
  it('refuses a tile whose Content-Length is over the cap, without reading it', async () => {
    const big = new Response(bytes(10), { status: 200, headers: { 'content-length': String(9 * 1024 * 1024) } });
    const { fetcher, decode } = setup([big]);
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow(/larger than 8 MiB/);
    expect(decode).not.toHaveBeenCalled();
  });

  it('refuses a tile that turns out to be over the cap while it is being read, and stops reading', async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024 * 1024));
        if (pulled > 100) controller.close();
      },
    });
    const { fetcher, decode } = setup([new Response(stream, { status: 200 })]);
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow(/larger than 8 MiB/);
    expect(decode).not.toHaveBeenCalled();
    expect(pulled).toBeLessThan(20);
  });

  it('the cap can be set', async () => {
    const { fetcher } = setup([ok(2000)], { maxBytes: 1000 });
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow(/larger than 1000 bytes|larger than/);
  });

  it('refuses a decoded image bigger than 1024 x 1024', async () => {
    const { fetcher, decode } = setup([ok()]);
    decode.mockResolvedValueOnce({ width: 2048, height: 2048, data: new Uint8ClampedArray(4) });
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow(/2048 x 2048.*1024 x 1024/);
  });

  it('does not retry a refused tile', async () => {
    const { fetcher, fetchMock } = setup([new Response(bytes(10), { status: 200, headers: { 'content-length': String(99 * 1024 * 1024) } })]);
    await expect(fetcher.fetchTile(tile, URL_1)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('createNodeTileFetcher: network hygiene', () => {
  it('cancels the body of an answer it does not use', async () => {
    for (const status of [404, 403, 503]) {
      let cancelled = false;
      const body = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(10)), cancel: () => void (cancelled = true) });
      const { fetcher } = setup([new Response(body, { status }), ok(), ok()], { retries: 1 });
      await fetcher.fetchTile(tile, URL_1).catch(() => undefined);
      expect(cancelled, String(status)).toBe(true);
    }
  });

  it('waits a little differently each time: the wait has jitter of a quarter either way', async () => {
    const waits = async (random: number): Promise<number[]> => {
      const { fetcher, sleeps } = setup([new Response('', { status: 503 }), new Response('', { status: 503 }), ok()], { random: () => random });
      await fetcher.fetchTile(tile, URL_1);
      return sleeps;
    };
    expect(await waits(0)).toEqual([375, 750]);
    expect(await waits(0.5)).toEqual([500, 1000]);
    expect(await waits(1)).toEqual([625, 1250]);
  });
});

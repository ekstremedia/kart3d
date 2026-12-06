import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GpxError, MAX_GPX_SIZE } from '../../src/core/gpx.js';
import { RouteError } from '../../src/core/route.js';
import { GPX_WORKER_THRESHOLD, parseGpxInWorker } from '../../src/worker/parseGpxInWorker.js';

// Node has no Worker. This file stands in a fake one that runs the real worker entry
// (src/worker/gpxWorker.ts) in this thread, so the message plumbing, the error rebuild and the
// fallbacks are all exercised.

type Mode = 'normal' | 'error-event' | 'messageerror-event' | 'throws' | 'late-reply' | 'raw-reply';

let mode: Mode = 'normal';
let rawReply: unknown;
const instances: FakeWorker[] = [];

class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { preventDefault?: () => void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  posted: unknown[] = [];

  constructor(
    readonly url: URL,
    readonly options: unknown,
  ) {
    if (mode === 'throws') throw new Error('Worker construction blocked');
    instances.push(this);
  }

  postMessage(data: unknown): void {
    this.posted.push(data);
    queueMicrotask(() => {
      if (this.terminated) return;
      if (mode === 'error-event') this.onerror?.({ preventDefault() {} });
      else if (mode === 'messageerror-event') this.onmessageerror?.();
      else if (mode === 'raw-reply') this.onmessage?.({ data: rawReply });
      else {
        // Run the real worker entry. It answers through globalThis.postMessage.
        current = this;
        (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
        if (mode === 'late-reply') this.onerror?.({ preventDefault() {} });
      }
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

let current: FakeWorker | undefined;

beforeAll(async () => {
  vi.stubGlobal('postMessage', (message: unknown) => current?.onmessage?.({ data: message }));
  // Importing the entry installs its onmessage on globalThis, like a worker scope.
  await import('../../src/worker/gpxWorker.js');
});

afterAll(() => {
  vi.unstubAllGlobals();
  delete (globalThis as { onmessage?: unknown }).onmessage;
});

afterEach(() => {
  mode = 'normal';
  instances.length = 0;
  vi.unstubAllGlobals();
  vi.stubGlobal('postMessage', (message: unknown) => current?.onmessage?.({ data: message }));
});

const TRACK = '<trk><trkseg><trkpt lat="59" lon="10"><ele>5</ele></trkpt><trkpt lat="59.1" lon="10.1"/></trkseg></trk>';
const gpx = (body: string): string => `<gpx>${body}</gpx>`;
/** Pads valid GPX with trailing whitespace so it is over the worker threshold. */
const big = (text: string): string => text + ' '.repeat(GPX_WORKER_THRESHOLD + 1);

function useWorker(m: Mode = 'normal'): void {
  mode = m;
  vi.stubGlobal('Worker', FakeWorker);
}

describe('parseGpxInWorker with a Worker', () => {
  it('uses the worker for text over 2 MiB and resolves with the route', async () => {
    useWorker();
    const route = await parseGpxInWorker(big(gpx(TRACK)));
    expect(instances).toHaveLength(1);
    expect(instances[0]?.posted).toHaveLength(1);
    expect(instances[0]?.options).toEqual({ type: 'module' });
    expect(instances[0]?.terminated).toBe(true);
    expect(route.segments[0]?.coords).toEqual([
      [10, 59, 5],
      [10.1, 59.1, null],
    ]);
  });

  it('does not start a worker for small text', async () => {
    useWorker();
    const route = await parseGpxInWorker(gpx(TRACK));
    expect(instances).toHaveLength(0);
    expect(route.segments).toHaveLength(1);
  });

  it('rejects with a real GpxError, with the right code and message, when the worker reports one', async () => {
    useWorker();
    const error = await parseGpxInWorker(big('<gpx><trk><trkseg></trk>')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GpxError);
    expect((error as GpxError).code).toBe('invalid_xml');
    expect((error as GpxError).name).toBe('GpxError');
    expect((error as GpxError).message).toMatch(/line 1/);
    // The cause (the XML error) crosses too, as a plain Error with its name.
    expect(((error as GpxError).cause as Error).name).toBe('XmlError');
    expect(instances[0]?.terminated).toBe(true);
  });

  it('rejects with a real RouteError and its code when the worker reports one', async () => {
    useWorker();
    const text = big(gpx('<trk><trkseg><trkpt lat="59" lon="10"/><trkpt lat="95" lon="10"/></trkseg></trk>'));
    const error = await parseGpxInWorker(text).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RouteError);
    expect((error as RouteError).code).toBe('invalid_coordinate');
    expect((error as RouteError).message).toMatch(/segment 0, point 1/);
  });

  it('carries the other GpxError codes across unchanged', async () => {
    useWorker();
    const notGpx = await parseGpxInWorker(big('<kml/>')).catch((e: unknown) => e);
    expect((notGpx as GpxError).code).toBe('not_gpx');
    const noTrack = await parseGpxInWorker(big(gpx(''))).catch((e: unknown) => e);
    expect((noTrack as GpxError).code).toBe('no_track');
  });

  it('an error the worker names something else keeps its name and cause, and is not flattened', async () => {
    useWorker('raw-reply');
    rawReply = { ok: false, error: { name: 'RangeError', code: undefined, message: 'boom', cause: { name: 'TypeError', message: 'inner' } } };
    const error = (await parseGpxInWorker(big(gpx(TRACK))).catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GpxError);
    expect(error.name).toBe('RangeError');
    expect(error.message).toBe('boom');
    expect((error.cause as Error).name).toBe('TypeError');
    expect((error.cause as Error).message).toBe('inner');
  });

  it('falls back to the main thread when the worker fires an error event', async () => {
    useWorker('error-event');
    const route = await parseGpxInWorker(big(gpx(TRACK)));
    expect(instances).toHaveLength(1);
    expect(instances[0]?.terminated).toBe(true);
    expect(route.segments[0]?.coords).toHaveLength(2);
  });

  it('falls back to the main thread when the worker fires a messageerror event', async () => {
    useWorker('messageerror-event');
    const route = await parseGpxInWorker(big(gpx(TRACK)));
    expect(instances[0]?.terminated).toBe(true);
    expect(route.segments[0]?.coords).toHaveLength(2);
  });

  it('the fallback still reports a bad file as the same typed error', async () => {
    useWorker('error-event');
    const error = await parseGpxInWorker(big('<gpx><trk>')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GpxError);
    expect((error as GpxError).code).toBe('invalid_xml');
  });

  it('falls back to the main thread when the Worker cannot be constructed', async () => {
    useWorker('throws');
    const route = await parseGpxInWorker(big(gpx(TRACK)));
    expect(instances).toHaveLength(0);
    expect(route.segments).toHaveLength(1);
  });

  it('settles once: a late error event after the answer changes nothing', async () => {
    useWorker('late-reply');
    const route = await parseGpxInWorker(big(gpx(TRACK)));
    expect(route.segments[0]?.coords).toHaveLength(2);
    await new Promise((r) => setTimeout(r, 0));
    expect(instances).toHaveLength(1);
  });

  it('rejects text over 20 MiB with too_large before it is posted to any worker', async () => {
    useWorker();
    const error = await parseGpxInWorker(' '.repeat(MAX_GPX_SIZE + 1)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GpxError);
    expect((error as GpxError).code).toBe('too_large');
    expect((error as GpxError).message).toMatch(/20 MiB/);
    expect(instances).toHaveLength(0);
  });
});

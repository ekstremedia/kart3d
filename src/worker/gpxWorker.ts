/**
 * The Web Worker entry: parses GPX text off the main thread. It runs the same pure parser as
 * everything else (`core/gpx.ts`); this file is only the message plumbing.
 *
 * Protocol: the page posts a string (the GPX text). The worker answers with
 * `{ ok: true, route }` or `{ ok: false, error: { name, code, message, cause? } }`.
 */

import { parseGpx } from '../core/gpx.js';
import type { GpxWorkerResponse, SerializedError } from './protocol.js';

interface WorkerScope {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(message: GpxWorkerResponse): void;
}

const scope = globalThis as unknown as WorkerScope;

function serialize(error: unknown): SerializedError {
  const e = (error ?? {}) as { name?: unknown; code?: unknown; message?: unknown; cause?: unknown };
  const out: SerializedError = {
    name: typeof e.name === 'string' ? e.name : 'Error',
    code: typeof e.code === 'string' ? e.code : undefined,
    message: typeof e.message === 'string' ? e.message : String(error),
  };
  if (e.cause !== undefined && e.cause !== null) {
    const c = e.cause as { name?: unknown; message?: unknown };
    out.cause = {
      name: typeof c.name === 'string' ? c.name : 'Error',
      message: typeof c.message === 'string' ? c.message : String(e.cause),
    };
  }
  return out;
}

scope.onmessage = (event) => {
  try {
    scope.postMessage({ ok: true, route: parseGpx(event.data as string) });
  } catch (error) {
    scope.postMessage({ ok: false, error: serialize(error) });
  }
};

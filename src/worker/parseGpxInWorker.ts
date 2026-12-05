/**
 * Parses GPX in a Web Worker when the text is large, on the main thread otherwise.
 *
 * This file is the only place that touches `Worker`. The parser itself is the pure one in
 * `core/gpx.ts`, so the result and the errors are the same on both paths.
 */

import { GpxError, checkGpxSize, parseGpx } from '../core/gpx.js';
import type { GpxErrorCode } from '../core/gpx.js';
import { RouteError } from '../core/route.js';
import type { RouteDocument, RouteErrorCode } from '../core/route.js';
import type { GpxWorkerResponse, SerializedError } from './protocol.js';

/** Text longer than this (2 MiB) is parsed in a worker. Smaller files are quicker to parse in place than to hand over. */
export const GPX_WORKER_THRESHOLD = 2 * 1024 * 1024;

/**
 * Whether to use a worker: only for text over the threshold, and only if `Worker` exists.
 * `size` is the length of the GPX text.
 */
export function shouldParseInWorker(size: number, workerAvailable: boolean): boolean {
  return workerAvailable && size > GPX_WORKER_THRESHOLD;
}

/** Rebuilds the error a worker described: the same class and `code` for ours, and the original `name` and cause for anything else. */
function rebuildError(error: SerializedError): Error {
  const cause = error.cause ? Object.assign(new Error(error.cause.message), { name: error.cause.name }) : undefined;
  const options = cause ? { cause } : undefined;
  if (error.name === 'GpxError') return new GpxError(error.code as GpxErrorCode, error.message, options);
  if (error.name === 'RouteError') {
    const rebuilt = new RouteError(error.code as RouteErrorCode, error.message);
    if (cause) rebuilt.cause = cause;
    return rebuilt;
  }
  const rebuilt = new Error(error.message, options);
  rebuilt.name = error.name;
  return rebuilt;
}

function parseHere(text: string): Promise<RouteDocument> {
  return new Promise((resolve, reject) => {
    try {
      resolve(parseGpx(text));
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Parses GPX text into a RouteDocument. Over 2 MiB it runs in a module worker when the
 * environment has `Worker`, so the page stays responsive. It falls back to the main thread if
 * the worker cannot start, fails to load (`error` event) or cannot return its answer
 * (`messageerror` event). Rejects with the same GpxError or RouteError as `parseGpx`.
 *
 * Text over MAX_GPX_SIZE is rejected here with `too_large`, before anything is sent to a worker.
 * As with `parseGpx`, check `file.size` before reading a file into text.
 */
export function parseGpxInWorker(text: string): Promise<RouteDocument> {
  try {
    checkGpxSize(text);
  } catch (error) {
    return Promise.reject(error);
  }
  if (!shouldParseInWorker(text.length, typeof Worker !== 'undefined')) return parseHere(text);

  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./gpxWorker.js', import.meta.url), { type: 'module' });
    } catch {
      // The worker could not be created (a bundler setup that does not emit it, a CSP): parse here.
      parseHere(text).then(resolve, reject);
      return;
    }

    let settled = false;
    const finish = (): boolean => {
      if (settled) return false;
      settled = true;
      worker.terminate();
      return true;
    };
    // A worker that fails to load or to answer is not a bad file: try again on the main thread.
    const fallBack = (): void => {
      if (finish()) parseHere(text).then(resolve, reject);
    };

    worker.onmessage = (event: MessageEvent<GpxWorkerResponse>) => {
      if (!finish()) return;
      if (event.data.ok) resolve(event.data.route);
      else reject(rebuildError(event.data.error));
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      fallBack();
    };
    worker.onmessageerror = fallBack;
    worker.postMessage(text);
  });
}

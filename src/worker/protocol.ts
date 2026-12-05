import type { RouteDocument } from '../core/route.js';

/** An error as plain data, so it can cross the worker boundary. `cause` is one level deep. */
export interface SerializedError {
  name: string;
  code: string | undefined;
  message: string;
  cause?: { name: string; message: string };
}

/** What the GPX worker sends back. Errors cross as plain data and are rebuilt on the page. */
export type GpxWorkerResponse = { ok: true; route: RouteDocument } | { ok: false; error: SerializedError };

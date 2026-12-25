// The strict server of runs 18 and 19, and what they read of the requests made to it.
import { preview } from 'vite';
import { demoDir, closers } from './env.mjs';
// The run's ordinary server first, all of it: both load demo/vite.config.ts, and only this one may see DEMO_STRICT set below.
import './server.mjs';
import { isTileUrl } from './report.mjs';

/** The built demo served the way a host with a strict policy serves a page (DEMO_STRICT, see demo/vite.config.ts), on a port of its own. */
async function startStrictServer() {
  const saved = process.env.DEMO_STRICT;
  process.env.DEMO_STRICT = '1';
  try {
    return await preview({ root: demoDir, base: process.env.DEMO_BASE ?? '/kart3d/', preview: { port: 4175, strictPort: false, open: false } });
  } finally {
    if (saved === undefined) delete process.env.DEMO_STRICT;
    else process.env.DEMO_STRICT = saved;
  }
}
const strictServer = await startStrictServer();
closers.push(() => strictServer.close());
export const STRICT_URL = strictServer.resolvedUrls.local[0];
export const STRICT_ORIGIN = new URL(STRICT_URL).origin;
// Counts what the page's own thread fetches (the requests of a worker do not pass here), with the credentials mode of each.
export const countFetches = () => {
  window.__fetches = [];
  const original = window.fetch;
  window.fetch = function (input, init) {
    window.__fetches.push({ url: String(input?.url ?? input), credentials: init?.credentials ?? null });
    return original.apply(this, arguments);
  };
};
export const tilesIn = (log) => log.referers.filter((r) => isTileUrl(r.url) && !r.url.includes('probe='));
/** The tile requests the browser made (the probes of this run's own are not tiles), whether or not their headers could be read. */
export const tileRequestsOf = (log) => log.requests.filter((u) => isTileUrl(u) && !u.includes('probe='));
/** Every tile request has its Referer read, or is one the browser cancelled (which has no headers to read): nothing was left out of a count. */
export const allTilesRead = (log) => tilesIn(log).length + log.unread.filter((u) => isTileUrl(u) && !u.includes('probe=')).length === tileRequestsOf(log).length && log.unread.filter((u) => isTileUrl(u) && !log.aborted.has(u)).length === 0;
export const tileCounts = (list) => {
  const hosts = new Map();
  for (const r of list) hosts.set(new URL(r.url).host, (hosts.get(new URL(r.url).host) ?? 0) + 1);
  return [...hosts].map(([host, n]) => `${n} to ${host}`).join(', ');
};
// A fetch made inside MapLibre's own worker, of a tile host's address that only this check asks for; what Referer came with it.
export const probeFromWorker = async (page, log, name) => {
  const worker = page.workers().find((w) => /maplibre-gl-worker/.test(w.url()));
  const url = `https://tiles.mapterhorn.com/0/0/0.webp?probe=${name}`;
  if (!worker) return { found: false };
  const status = await worker.evaluate(async (u) => (await fetch(u, { mode: 'cors', credentials: 'omit' })).status, url).catch((e) => String(e));
  await new Promise((done) => setTimeout(done, 300));
  await log.headersRead();
  const seen = log.referers.find((r) => r.url === url);
  return { found: true, status, seen: !!seen, referer: seen?.referer ?? null };
};

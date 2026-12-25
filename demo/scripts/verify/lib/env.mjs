// The settings from the environment (see the header of ../../verify.mjs) and the names every run uses.
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const here = join(dirname(fileURLToPath(import.meta.url)), '..', '..'); // demo/scripts
export const demoDir = join(here, '..');
// Unset (or empty): no executablePath, so Playwright uses its own browser (npx playwright install chromium).
export const CHROME = process.env.CHROME || undefined;
export const OUT = process.env.OUT ?? join(tmpdir(), 'kart3d-verify');
export const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 800), DPR = Number(process.env.DPR ?? 1);
mkdirSync(OUT, { recursive: true });
export const V = 'window.kart3dDemo.viewer';
export const MAP = `${V}.map`;
// The tile hosts (the basemaps and the elevation model): only a failed request to one of these can be excused, see `launch`.
export const TILE_HOSTS = ['https://cache.kartverket.no/', 'https://tiles.mapterhorn.com/'];

// DEMO_STRICT=1 npm --prefix demo run verify serves the built demo with a Content-Security-Policy header and a no-referrer meta (see
// demo/vite.config.ts) and runs every run under it; run 18 and 19 use a strict server of their own whatever this is.
export const STRICT = !process.env.BASE && !!process.env.DEMO_STRICT && process.env.DEMO_STRICT !== '0';

// The example's address: the built file (assets/besseggen-<hash>.gpx) or the dev server's (src/besseggen.gpx). The dev server's
// module import of that file has a query and is left alone.
export const isExample = (url) => /\/besseggen(-[\w-]+)?\.gpx$/.test(url.pathname) && !url.search;
export const WALK = join(here, '../../test/fixtures/synthetic-walk-5km.gpx');

// What a run started that has to be closed when it is done (the servers); lib/child.mjs does it, the last one first.
export const closers = [];

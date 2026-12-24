// Browser checks for the kart3d demo, in headless Chrome (playwright-core: the Chrome or Chromium that CHROME names, or Playwright's
// own browser when it is unset). Prints PASS or FAIL per check and exits 1 if any failed.
//
//   npm run build               (at the repository root: builds the library)
//   npm --prefix demo run build (builds the demo)
//   npm --prefix demo run verify
//
// It serves demo/dist itself (vite preview), so nothing else needs to run. To check the dev
// server instead (Vite's dev mode resolves the GPX worker and MapLibre's worker differently):
//   npm --prefix demo run dev &
//   BASE=http://localhost:5174/kart3d/ npm --prefix demo run verify
//
// It needs network access to cache.kartverket.no and tiles.mapterhorn.com for the real-map runs.
//
// The demo opens on Besseggen. Run 0 sees it that way; every other run answers the example's address with the synthetic 5 km walk,
// whose title and figures the checks expect (see `launch`).
//
// Runs: (0) the demo opens on Besseggen; (1) the demo as a user sees it; (2) with the terrain host blocked; (3) with WebGL off;
// (4) controls: false, with a file dropped while the example is still loading; (5) the terrain host
// answering 404; (6) the flyover and the elevation profile; (7) a gap in the route is a cut;
// (8) destroy, and ten opens and closes, leak nothing; (9) the flyover with the terrain host blocked
// (flat); (10) a lost WebGL context, and what is drawn after the restore in both themes; (11) the drive preset, chosen with the «Type tur» selector in the dialog of «Åpne rute»;
// (12) a phone-sized screen (390 x 844 at DPR 3); (13) ?hud=1, the frame-time readout, on a desktop
// and a phone screen; (14) the shell (rail, dock, status line, «Følg»): at six sizes (four screens and
// two boxes) nothing overlaps or leaves the viewer, targets are 44 px on touch, the lists stay inside, and
// every vertex of the route is clear of the interface in the untouched opening view (while the profile
// loads and when it is ready) and after «Vis hele ruta»; then the lists (Escape, a press outside, a
// choice, arrow keys), the compass (needle, north up keeping the tilt, also during a flyover), and zoom,
// compass and «Vis hele ruta» letting go of a 3D flyover's camera, the compass of a 2D flyover switching north up instead (the map turns
// north over a short ease, the marker keeps moving, another press turns it with the route again, the choice lasts), and the profile's button (one slider whether it is shown or
// hidden, the dock's height following it, «Vis hele ruta» measuring the dock as it is then). Run 6 also covers the readout and the
// scrub bar; run 9 the scrub bar with no heights; (15) the route card: the example's title and distance, a route with totals, a long
// title, setRoute(null), the theme, English words and numbers, and nothing time-shaped anywhere in the interface for a route with
// times, a duration and a start; (16) the help and the keyboard: «?» opens a modal dialog inside the viewer at five sizes (focus
// in, Tab kept inside, Escape, the close button and a press outside close it and give focus back, a flyover under way goes on, the
// credits stay on screen, the legend's swatches are the colours the map draws, also with a host's oklch() colours and after a
// theme change), the shortcuts on the real map (Space, K, S, F, 3, H, L, `,` `.`, `?`; deaf from the page, with Ctrl, Meta or Alt,
// and while the help is open; each of Ctrl+K, Meta+S, Alt+F and Ctrl+3 by its own effect; `?` as a Nordic key event, Shift and
// keyCode 187, opening the help without the map zooming), the rest of the viewer inert while the help is open (Tab and Escape from a
// credit link), a wheel, a finger and the scroll keys on the open help not scrolling the host's page, MapLibre's own keys still
// working, and every gesture the help describes tried with real input
// (mouse drag, wheel, right-drag and Ctrl-drag; one finger, a pinch, a twist and two fingers up or down on a touch screen, which
// in 2D does not tilt); (17) the demo's own chrome: the page opens on the map with no dialog, the bar and the viewer below it
// overlap nothing and nothing overflows at 320 to 1440 px, «Åpne rute» opens the dialog (focus, Escape, focus back, a press outside,
// the viewer's keys silent meanwhile), a route shown closes it, an error is shown in the dialog while it is open and in the page's
// box otherwise, it opens by itself only when the example did not load, a file dropped on the page with the dialog closed shows
// the overlay and then the route, the theme switch goes round Auto, Lys and Mørk (the viewer's theme, the page's colours and
// colour-scheme follow, it survives a reload, ?theme= forces one and is not stored), and the demo's colours in both themes;
// (18) a strict policy and no referrer: the demo served with the smallest Content-Security-Policy that lets it run (a strict server
// of its own, see demo/vite.config.ts and docs/hosting.md) and `<meta name="referrer" content="no-referrer">`: the page plays,
// changes basemap, mode and theme, opens the help and parses a big file in a worker with no violation; every request goes to the
// page or a tile host; no tile request carries a Referer (the page's own and the profile sampler's); what a fetch made inside
// MapLibre's worker carries with and without a Referrer-Policy header on the worker script; and what the tile requests carry when
// the meta is missing (the whole address then goes to the page's own origin and the origin to the tile hosts), the header in its place,
// and a looser policy of the page's own; the server-rendered container's style attribute under style-src 'self'; the policy's header on
// every kind of file; (19) a host-shaped route (2000 vertices, two segments, a drive, no times, some heights missing, four totals) in
// a host-shaped page: the card, the profile's break, the host's colours, a full flyover with its one cut, nothing time-shaped, and
// twenty theme flips while it plays; (20) full screen: the rail's button, in and out with the button, with Escape (the CSS one) and with the
// E key, in light and dark, on a desktop and on a phone, with the browser's Fullscreen API as it is and with it taken away (iPhone Safari's
// case: the CSS fallback), the element and the canvas filling the window at once and the size they were afterwards, a flyover carrying on,
// the host's --kart3d-accent still applying, the page not scrolling behind and put back, and destroy() while in full screen; and on a page
// that scrolls (on <html>, or on <body>) the CSS full screen not moving it and leaving it exactly where it was (scrollY before == after).
// In the case that has the API the browser's own path must run (or a NOTE says it was refused and was not exercised).
// (21) a marker of the page's own (?marker=arrow); (22) a cursor the host moves (?cursor=1, `setCursor`): the second marker and the profile's
// tick (and the scrub bar's) in both themes, a distance, a snapped coordinate, a far one, a clamped one, 2D and 3D, while the flyover plays and
// with its camera let go (the camera exactly where it was), `stop()` and `setRoute()` clearing it, and with a host marker set; (23) a route
// whose every `<ele>` is the same number (a file dropped in the picker): its profile is the terrain's (not a flat line at the constant), the
// route card shows ascent, descent and highest point from it, and a route with real heights keeps its own profile; (24) a 3D marker the
// page draws in the map's own WebGL pass (?marker=layer, `marker: { layer }`, and ?antialias=1): the layer between the route's circles and the
// cursor's, `render` at every draw, the pose's origin on the line and on the terrain (< 2 px from `map.project`), its forward axis on the course
// at four bearings, `metersPerPixel`, `groundAt` in 3D and null in 2D, no `redraw` of the map for it, free look with no frame coming, the
// arrow hidden behind a ridge the run finds from the map's own heights (and there from straight above), 2D, a change of basemap and of
// theme keeping the one layer, a forced context loss and restore (`remove` once with the lost context, `add` again) and play on after it,
// `stop()` with `showAtStart`, the context's `antialias` with and without the option, and no layer with no marker; (25) a map viewer the page
// draws its own live layers on (?hostMap=1, `createMapViewer` with `hostCamera`): `getMap`, `onStyleLoad` (first and reloaded), `poseAt` from the
// page's own custom layer (the arrow on the page's camera centre, < 2 px), `setMode` leaving the page's tilt and its limit alone, and
// `onContextChange` with a forced context loss and restore and the page putting its layers back.
//
// DEMO_STRICT=1 serves the demo of the first 17 runs with that policy and meta too (the runs then poll what they wait for, string or
// function, from here, because a policy without 'unsafe-eval' stops Playwright polling in the page). Any other value is a policy to
// try. In every run under a policy, each browser context checks, when the run closes it, that no Content-Security-Policy violation was
// reported in the page or in a worker (see `launch`), and that the headers of every request that was not cancelled could be read.
//
// The tile servers are not ours. A tile request that fails in transport (net::ERR_FAILED, ERR_HTTP2_*, ERR_CONNECTION_*, a
// CORS-less error answer) or that is answered with 429 or 5xx is printed as a WARN with its URL and cause, and does not fail the
// run while it is rare (at most max(2, 0.5 % of the run's tile requests)) and the viewer did not report tiles failing; each run
// prints its tile traffic. Everything else fails (see `judge`). Nothing is retried or cached.
//
// Env: CHROME (the path of the Chromium or Chrome to run; unset, Playwright's own browser is used:
//      `npx playwright install chromium`), OUT (screenshots dir, default <tmp>/kart3d-verify),
//      BASE (a running dev server to check instead of the built demo),
//      W, H, DPR (viewport, default 1280x800 @1). Screenshots never go in the repository.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const BIG_POINTS = 30000; // about 2.9 MiB of text: over the 2 MiB worker threshold with room to spare

/** GPX text built in memory: one track, one segment, `points` track points near Larvik, title "Generated". */
function generateGpx(points) {
  const parts = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="kart3d verify" xmlns="http://www.topografix.com/GPX/1/1">\n',
    '<metadata><name>Generated</name></metadata>\n<trk><name>Generated</name><trkseg>\n',
  ];
  const start = Date.UTC(2026, 5, 20, 8, 0, 0);
  for (let i = 0; i < points; i++) {
    const lat = 59.05 + i * 0.00002 + Math.sin(i / 300) * 0.01;
    const lon = 10.03 + i * 0.00003 + Math.cos(i / 500) * 0.01;
    const ele = 40 + Math.sin(i / 200) * 30;
    parts.push(`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>${new Date(start + i * 1000).toISOString()}</time></trkpt>\n`);
  }
  parts.push('</trkseg></trk></gpx>\n');
  return parts.join('');
}

const here = dirname(fileURLToPath(import.meta.url));
const demoDir = join(here, '..');
// Unset (or empty): no executablePath, so Playwright uses its own browser (npx playwright install chromium).
const CHROME = process.env.CHROME || undefined;
const OUT = process.env.OUT ?? join(tmpdir(), 'kart3d-verify');
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 800), DPR = Number(process.env.DPR ?? 1);
mkdirSync(OUT, { recursive: true });

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

// BASE=http://localhost:5174/kart3d/ checks a running dev server instead (npm --prefix demo run dev).
const server = process.env.BASE ? null : await preview({ root: demoDir, base: process.env.DEMO_BASE ?? '/kart3d/', preview: { port: 4174, strictPort: false, open: false } });
const URL_ = process.env.BASE ?? server.resolvedUrls.local[0];
console.log(`${server ? 'serving demo/dist at' : 'using'} ${URL_}`);

const V = 'window.kart3dDemo.viewer';
const MAP = `${V}.map`;
// The tile hosts (the basemaps and the elevation model): only a failed request to one of these can be excused, see `launch`.
const TILE_HOSTS = ['https://cache.kartverket.no/', 'https://tiles.mapterhorn.com/'];

// DEMO_STRICT=1 npm --prefix demo run verify serves the built demo with a Content-Security-Policy header and a no-referrer meta (see
// demo/vite.config.ts) and runs every run under it; run 18 and 19 use a strict server of their own whatever this is.
const STRICT = !process.env.BASE && !!process.env.DEMO_STRICT && process.env.DEMO_STRICT !== '0';

/**
 * Under a policy without 'unsafe-eval', Playwright cannot poll in the page, neither a string expression nor a function (it passes
 * both to the page's own `eval`, which the policy refuses), but `page.evaluate` runs either through the debugger. This polls
 * from here, every 100 ms, the way `waitForFunction(predicate, arg, { timeout })` waits.
 */
async function pollExpression(page, predicate, arg, { timeout = 30000 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await (arg == null ? page.evaluate(predicate) : page.evaluate(predicate, arg))) return;
    if (Date.now() > end) throw new Error(`Timeout ${timeout}ms exceeded waiting for: ${String(predicate).slice(0, 120)}`);
    await new Promise((done) => setTimeout(done, 100));
  }
}

// The example's address: the built file (assets/besseggen-<hash>.gpx) or the dev server's (src/besseggen.gpx). The dev server's
// module import of that file has a query and is left alone.
const isExample = (url) => /\/besseggen(-[\w-]+)?\.gpx$/.test(url.pathname) && !url.search;
const WALK = join(here, '../../test/fixtures/synthetic-walk-5km.gpx');

// `walk: false` leaves the example as it is (run 0).
async function launch({ args = [], init, block = null, delay = null, size = { width: W, height: H }, dpr = DPR, mobile = false, strict = STRICT, walk = true } = {}) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', ...args] });
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: dpr, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  // Registered before any other route, so it is tried last: a run that blocks or delays the example gets the request first.
  if (walk) await ctx.route(isExample, (r) => r.fulfill({ path: WALK, contentType: 'application/gpx+xml' }));
  if (block) await ctx.route(block, (r) => r.abort());
  // `delay`: the requests that match are answered 6 s late, so what waits for them (the profile's heights) is still loading.
  if (delay) await ctx.route(delay, async (r) => { await new Promise((done) => setTimeout(done, 6000)); await r.continue().catch(() => {}); });
  const page = await ctx.newPage();
  // What a run saw on the network and in the console is recorded here; `judge` decides what it means (see below).
  const log = {
    errors: [], pageErrors: [], workers: [], requests: [], writes: [], aborted: new Set(),
    netFailures: [], httpFailures: [], served: 0,
    /**
     * Content-Security-Policy violations (a strict run only), `<directive> <blocked address>`: the page's own, from the event on
     * `document`, and a worker's, from a listener that is put inside each worker as soon as Playwright reports it (a worker's
     * violations do not reach the page, and Playwright does not forward a worker's log entries). A violation in the first moments of
     * a worker, before the listener is in, is not seen this way: what it blocks is a request, and a blocked request is a failure `judge` fails on.
     */
    violations: [],
    /** The Referer of every request, as the browser sent it (a strict run only): [{ url, referer }], `referer` is null when there was none. */
    referers: [],
    /** The requests whose headers could not be read (a strict run only), by URL: a request the browser cancelled has none to read. */
    unread: [],
    /** Chrome's own account of why a request failed (Network.loadingFailed), by URL: the blocked reason and the CORS error. */
    causes: new Map(),
  };
  page.on('console', (m) => {
    // What the listener inside a worker says (see `log.violations`).
    if (m.text().startsWith(WORKER_VIOLATION)) log.violations.push(`${m.text().slice(WORKER_VIOLATION.length)} (in a worker)`);
    else if (m.type() === 'error') log.errors.push({ text: m.text(), url: m.location().url });
  });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('worker', (w) => log.workers.push(w.url()));
  page.on('request', (r) => {
    log.requests.push(r.url());
    if (r.method() !== 'GET' && r.method() !== 'HEAD' && r.method() !== 'OPTIONS') log.writes.push(`${r.method()} ${r.url()}`);
    if (r.postData()) log.writes.push(`body ${r.url()}`);
  });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    // MapLibre cancels tile requests that the camera has moved away from: Chrome logs them, but they are not errors.
    if (why === 'net::ERR_ABORTED') log.aborted.add(r.url());
    else log.netFailures.push({ url: r.url(), why });
  });
  page.on('response', (r) => {
    if (r.status() >= 400) log.httpFailures.push({ status: r.status(), url: r.url() });
    else log.served++;
  });
  // The reason Chrome gives for a failed request (a CORS error says more than net::ERR_FAILED does).
  const cdp = await ctx.newCDPSession(page);
  const urls = new Map();
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFailed', (e) => {
    const url = urls.get(e.requestId);
    if (url && !e.canceled) log.causes.set(url, [e.blockedReason && `blocked: ${e.blockedReason}`, e.corsErrorStatus && `CORS: ${e.corsErrorStatus.corsError}`].filter(Boolean).join(', '));
  });
  await cdp.send('Network.enable');
  if (strict) {
    // The context's request event includes the requests of workers; the headers are read from the browser's own account of them.
    const pending = new Set();
    ctx.on('request', (r) => {
      const read = r.allHeaders().then((h) => log.referers.push({ url: r.url(), referer: h.referer || null }), () => log.unread.push(r.url()));
      pending.add(read);
      read.finally(() => pending.delete(read));
    });
    log.headersRead = () => Promise.all([...pending]);
    await page.exposeFunction('__kart3dViolation', (v) => log.violations.push(v));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.__kart3dViolation(`${e.effectiveDirective} ${e.blockedURI}`)));
    // A worker's violation is an event on the worker's own global scope; it tells the page by a console error with a marker.
    page.on('worker', (w) => w.evaluate((marker) => self.addEventListener('securitypolicyviolation', (e) => console.error(`${marker}${e.effectiveDirective} ${e.blockedURI}`)), WORKER_VIOLATION).catch(() => {}));
    page.waitForFunction = (predicate, arg, options) => pollExpression(page, predicate, arg, options);
    // Closing the context is where a strict run says what it saw: no violation anywhere in it, in the page or in a worker, whichever
    // check looked at the run, and no request whose headers could not be read (but one the browser cancelled, which has none).
    const number = ++strictContexts;
    const close = browser.close.bind(browser);
    browser.close = async () => {
      await log.headersRead().catch(() => {});
      const unread = log.unread.filter((u) => !log.aborted.has(u) && !log.netFailures.some((f) => f.url === u));
      check(`strict, context ${number} (${size.width} x ${size.height}): no Content-Security-Policy violation, in the page or in a worker, and the headers of every request that was not cancelled were read`, log.violations.length === 0 && unread.length === 0, JSON.stringify({ violations: log.violations.slice(0, 3), unread: unread.slice(0, 3), requests: log.requests.length }));
      await close();
    };
  }
  if (init) await page.addInitScript(init);
  return { browser, page, log };
}
/** For `.catch`: a wait that ran out of time gives `value` (the check after it says what that means); any other error is thrown again. */
const onTimeout = (value) => (error) => {
  if (/Timeout \d+ms exceeded/.test(String(error?.message))) return value;
  throw error;
};
const WORKER_VIOLATION = '__kart3d_csp ';
let strictContexts = 0;

const isTileUrl = (url) => TILE_HOSTS.some((h) => (url ?? '').startsWith(h));
/** The tile URL a console error is about: the one Chrome gives as its source, or the one in a CORS message («Access to fetch at '<url>' ...»). */
const tileUrlOf = (e) => (isTileUrl(e.url) ? e.url : (e.text.match(/(?:at|from) '([^']+)'/g) ?? []).map((m) => m.slice(m.indexOf("'") + 1, -1)).find(isTileUrl));
/** How a tile request failed in transport: the network dropped it or the server answered with something the browser refused (a CORS-less error response). */
const TRANSPORT = /^net::ERR_(FAILED|HTTP2_\w+|CONNECTION_\w+)$/;
/** The share of a run's tile requests that may fail in transport, and still count as the tile server's trouble, not ours (never fewer than two). */
const TILE_FAILURE_SHARE = 0.005;

/**
 * What a run's errors mean. Hard failures, always: a page error, a console error that is not about a tile request, a failed or
 * 4xx (other than 429) request to any other host or to a tile host with a wrong URL, and the viewer itself saying `tiles_failed`.
 * A tile request to a tile host that failed in transport (ERR_FAILED, ERR_HTTP2_*, ERR_CONNECTION_*, a CORS-less error answer) or
 * that the server answered with 429 or 5xx is the tile server's trouble, not the viewer's: it is a WARN naming the URL and the cause,
 * and only while it is rare (at most max(2, 0.5 % of the run's tile requests), counted by URL) and the viewer did not report
 * tiles failing. More than that fails the run. Nothing is retried and nothing is cached: a failed tile stays failed.
 * `requests: false` leaves out the failed requests of other hosts (a run that blocks or delays a host on purpose).
 */
async function judge(page, log, { requests = true } = {}) {
  const hard = [...log.pageErrors, ...log.violations.map((v) => `Content-Security-Policy violation: ${v}`)];
  const failures = new Map(); // tile URL -> why
  const addFailure = (url, why) => { if (!failures.has(url)) failures.set(url, why); };
  const cause = (url, what) => [what, log.causes.get(url)].filter(Boolean).join(', ');
  for (const f of log.netFailures) {
    if (isTileUrl(f.url) && TRANSPORT.test(f.why)) addFailure(f.url, cause(f.url, f.why));
    else if (requests || isTileUrl(f.url)) hard.push(`FAILED ${f.why} ${f.url}`);
  }
  for (const f of log.httpFailures) {
    if (isTileUrl(f.url) && (f.status === 429 || f.status >= 500)) addFailure(f.url, `HTTP ${f.status}`);
    else if (requests || isTileUrl(f.url)) hard.push(`${f.status} ${f.url}`);
  }
  for (const e of log.errors) {
    const url = tileUrlOf(e);
    if (/ERR_ABORTED/.test(e.text) && log.aborted.has(e.url)) continue; // a request MapLibre cancelled
    if (!url) hard.push(e.url ? `${e.text} (${e.url})` : e.text);
    else if (failures.has(url)) continue; // the console line of a failure counted above
    else if (/net::ERR_(FAILED|HTTP2_\w+|CONNECTION_\w+)|Access-Control-Allow-Origin|status of (429|5\d\d)/.test(e.text)) addFailure(url, cause(url, /Access-Control/.test(e.text) ? 'console: CORS, no Access-Control-Allow-Origin' : `console: ${e.text}`));
    else hard.push(`${e.text} (${url})`);
  }
  const tileRequests = log.requests.filter(isTileUrl).length;
  const bound = Math.max(2, Math.floor(TILE_FAILURE_SHARE * tileRequests));
  const code = await page.evaluate(`${V}.getState().error?.code ?? null`).catch(() => null);
  const warn = [...failures].map(([url, why]) => `tile host failure: ${why}  ${url}`);
  if (code === 'tiles_failed') hard.push('the viewer itself reported tiles_failed');
  if (failures.size > bound) hard.push(`${failures.size} tile-host failures: more than the ${bound} that count as the tile server's trouble (0.5 % of ${tileRequests} tile requests, at least 2)`);
  const reasons = new Map();
  for (const why of failures.values()) reasons.set(why, (reasons.get(why) ?? 0) + 1);
  const summary = `tiles: ${tileRequests} requested, ${log.served} answered ok, ${log.aborted.size} cancelled, ${failures.size} failed${[...reasons].map(([why, n]) => `; ${n} x ${why}`).join('')}`;
  return { hard, warn, summary };
}

let warnings = 0;
/** A check that the run had no errors that matter, with the run's tile traffic and any WARN lines (see `judge`) printed under it. */
async function noErrors(name, page, log, options) {
  const { hard, warn, summary } = await judge(page, log, options);
  check(name, hard.length === 0, hard.slice(0, 3).join(' | '));
  console.log(`      ${summary}`);
  for (const w of warn) console.log(`WARN  ${w}`);
  if (hard.length === 0) warnings += warn.length; // over the bound they are part of the failure, not a warning
}

const state = (page) => page.evaluate(`${V}.getState()`);
const waitState = (page, predicate, timeout = 45000) =>
  page.waitForFunction(`(${predicate})(${V}.getState())`, null, { timeout });
// Camera at rest and tiles for the view loaded.
const settle = async (page) => {
  await page.waitForFunction(`!${MAP}.isMoving() && ${MAP}.areTilesLoaded()`, null, { timeout: 45000 });
  await page.waitForTimeout(400);
};
// The built-in interface, the way a user works it: the one 2D/3D toggle, the list of basemaps and the list of speeds.
// They are found the way a user (or a screen reader) finds them, by their accessible names: the demo's words are the Norwegian
// defaults (src/ui/strings.ts: modeLabel + mode3d, basemapLabel, basemap_<id>, speedLabel).
const BASEMAP_NAMES = { topo: 'Kart', toporaster: 'Turkart', topograatone: 'Gråtone' };
const modeToggle = (page) => page.getByRole('button', { name: 'Visning: 3D', exact: true });
const layersButton = (page) => page.getByRole('button', { name: 'Kartlag', exact: true });
const speedButton = (page) => page.getByRole('button', { name: /^Hastighet: / });
const toggleMode = (page) => modeToggle(page).click();
const chooseBasemap = async (page, id) => {
  await layersButton(page).click();
  await page.getByRole('menuitemradio', { name: BASEMAP_NAMES[id], exact: true }).click();
};
const chooseSpeed = async (page, speed) => {
  await speedButton(page).click();
  // The demo's words are Norwegian: the decimal separator is a comma («0,5×»).
  await page.getByRole('menuitemradio', { name: `${String(speed).replace('.', ',')}×`, exact: true }).click();
};
// Where the built-in interface's parts are, as the page lays them out: the boxes of the rail, the dock, the status line, the credits,
// the route card and «Følg»; every pair of those that overlaps; every button or list item smaller than 44 x 44 px; every part
// outside the viewer's box; every control something else is on top of; the rail's columns; and the height of the dock's three buttons.
const layoutProbe = (page) =>
  page.evaluate(() => {
    const area = document.querySelector('.kart3d-root').getBoundingClientRect();
    const shown = (e) => {
      if (!e || e.hidden || e.closest('[hidden]')) return false;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0;
    };
    const box = (sel) => {
      const e = document.querySelector(sel);
      if (!shown(e)) return null;
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom };
    };
    const hit = (e) => {
      const b = e.getBoundingClientRect();
      // The middle and four points near the middle of each side: the corners of a pill or a round button are not part of it.
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      return [[cx, cy], [b.x + 8, cy], [b.right - 8, cy], [cx, b.y + 8], [cx, b.bottom - 8]].every(([x, y]) => {
        const t = document.elementFromPoint(x, y);
        return !!t && (t === e || e.contains(t));
      });
    };
    const rects = {};
    for (const [name, sel] of Object.entries({ rail: '.kart3d-rail', dock: '.kart3d-dock', status: '.kart3d-status', credits: '.kart3d-credits', card: '.kart3d-card', follow: '.kart3d-follow', profile: '.kart3d-profile' })) {
      const b = box(sel);
      if (b) rects[name] = b;
    }
    const zones = ['rail', 'dock', 'status', 'credits', 'card', 'follow'].filter((n) => rects[n]);
    const overlaps = [];
    for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
      const a = rects[zones[i]], b = rects[zones[j]];
      if (a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5) overlaps.push(`${zones[i]} x ${zones[j]}`);
    }
    const buttons = [...document.querySelectorAll('.kart3d-ui button')].filter(shown);
    const small = buttons.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map((b) => `${b.className} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`);
    const outside = Object.entries(rects).filter(([, r]) => r.x < area.x - 0.5 || r.y < area.y - 0.5 || r.r > area.right + 0.5 || r.b > area.bottom + 0.5).map(([n]) => n);
    const railButtons = [...document.querySelectorAll('.kart3d-rail button')].filter(shown);
    const dockRow = ['.kart3d-play', '.kart3d-stop', '.kart3d-speed'].map((s) => document.querySelector(s)).filter(shown).map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.y + b.height / 2); });
    const status = document.querySelector('.kart3d-status');
    const profile = document.querySelector('.kart3d-profile');
    return {
      rects, overlaps, small, outside, dockRow,
      railColumns: new Set(railButtons.map((b) => Math.round(b.getBoundingClientRect().x))).size,
      coveredControls: [...document.querySelectorAll('.kart3d-rail button, .kart3d-dock button, .kart3d-follow')].filter(shown).filter((b) => !hit(b)).map((b) => b.className),
      // The status line takes no pointer event: a press or a drag on it reaches whatever is under it (the map).
      statusInert: shown(status) ? getComputedStyle(status).pointerEvents === 'none' && (() => { const b = status.getBoundingClientRect(); const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!t && !status.contains(t); })() : null,
      profileFree: shown(profile) ? hit(profile) : null,
      zoomShown: !!rects.rail && shown(document.querySelector('.kart3d-zoom-in')),
      popovers: [...document.querySelectorAll('.kart3d-popover')].filter(shown).map((p) => { const b = p.getBoundingClientRect(); return b.x >= area.x - 0.5 && b.y >= area.y - 0.5 && b.right <= area.right + 0.5 && b.bottom <= area.bottom + 0.5; }),
    };
  });
const introspect = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    const style = m.getStyle();
    let listeners = 0;
    for (const k of Object.keys(m._listeners ?? {})) listeners += m._listeners[k].length;
    for (const k of Object.keys(m._oneTimeListeners ?? {})) listeners += m._oneTimeListeners[k].length;
    return { layers: style.layers.length, sources: Object.keys(style.sources).length, listeners, terrain: !!m.getTerrain(), pitch: m.getPitch(), maxPitch: m.getMaxPitch(), bearing: m.getBearing() };
  })()`);

// Whether the first, middle and last point of every segment project inside the canvas.
const routeInView = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP}; const r = ${V}.getRoute(); const rect = m.getCanvas().getBoundingClientRect();
    const pts = r.segments.flatMap((s) => [s.coords[0], s.coords[s.coords.length - 1], s.coords[Math.floor(s.coords.length / 2)]]);
    return pts.every((p) => { const q = m.project([p[0], p[1]]); return q.x >= 0 && q.y >= 0 && q.x <= rect.width && q.y <= rect.height; });
  })()`);
// The route's own data is in the map: the line source has vertices, and the layers exist.
const routeDrawn = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    const f = m.getSource('kart3d-route').serialize().data.features[0];
    const vertices = f ? f.geometry.coordinates.reduce((n, l) => n + l.length, 0) : 0;
    const layers = ['kart3d-route-casing','kart3d-route-line','kart3d-route-start','kart3d-route-end'].every((id) => !!m.getLayer(id));
    return { vertices, layers, ok: vertices > 100 && layers };
  })()`);
const creditsOk = async (page, size = { width: W, height: H }) => {
  const text = (await page.locator('.kart3d-credits').innerText()).replace(/\s+/g, ' ');
  const box = await page.locator('.kart3d-credits').boundingBox();
  const inView = !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height && box.width > 20 && box.height > 8;
  // Nothing may sit on top of it: the element at its centre and just inside each corner is the credits (or inside them).
  const onTop = box
    ? await page.evaluate(
        ({ x, y, w, h }) => [[x + w / 2, y + h / 2], [x + 3, y + 3], [x + w - 3, y + 3], [x + 3, y + h - 3], [x + w - 3, y + h - 3]].every(([px, py]) => !!document.elementFromPoint(px, py)?.closest('.kart3d-credits')),
        { x: box.x, y: box.y, w: box.width, h: box.height },
      )
    : false;
  const ok = text.includes('© Kartverket') && text.includes('Mapterhorn') && inView && onTop && (await page.locator('.kart3d-credits').isVisible());
  return { ok, text };
};

async function dropFile(page, name, text) {
  await page.evaluate(({ name, text }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: 'application/gpx+xml' }));
    window.__prevRoute = window.kart3dDemo.viewer.getRoute();
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { name, text });
}
const waitNewRoute = (page) => page.waitForFunction(`${V}.getRoute() !== window.__prevRoute`, null, { timeout: 30000 });
// The demo's dialog (the file picker, the example, «Type tur»), opened the way a visitor opens it: with «Åpne rute» in the app bar.
const openRouteDialog = async (page) => {
  await page.getByRole('button', { name: 'Åpne rute', exact: true }).click();
  await page.locator('#demo-dialog').waitFor({ state: 'visible' });
};
// The viewer in a box of its own, in a large window, like a host's card: the container queries follow the box, not the window. The
// box is a fixed one under the demo's app bar, so nothing of the demo is on it. (The viewer is made first: its view is made again
// with «Vis hele ruta» where that matters.)
const boxViewer = (page, [w, h], { left = 40, top = 80 } = {}) =>
  page.evaluate(([w, h, left, top]) => {
    const m = document.getElementById('map');
    m.style.position = 'fixed'; m.style.flex = 'none'; m.style.left = `${left}px`; m.style.top = `${top}px`; m.style.width = `${w}px`; m.style.height = `${h}px`;
  }, [w, h, left, top]);

// ------------------------------------------------------------------------------------------- run 0
console.log('\n== 0. The demo as it is built: the example is Besseggen ==');
{
  const { browser, page } = await launch({ walk: false });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(`window.kart3dDemo?.viewer?.getFlyover()?.hasRoute`, null, { timeout: 30000 });
  const example = await page.evaluate(`(() => { const r = ${V}.getRoute(); const c = r.segments.flatMap((s) => s.coords); return { title: r.title, length: Math.round(${V}.getFlyover().length_m), from: c[0].slice(0, 2), to: c.at(-1).slice(0, 2) }; })()`);
  check('the demo opens on Besseggen, 13.5 km, from Memurubu in the west to Gjendesheim in the east', example.title === 'Besseggen' && Math.abs(example.length - 13536) < 100 && example.from[0] < 8.64 && example.to[0] > 8.8, JSON.stringify(example));
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 1
console.log('\n== 1. The demo as a user sees it ==');
{
  const { browser, page, log } = await launch();
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready && s.terrain === 'ok');
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  await settle(page);
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    const e = g && g.getExtension('WEBGL_debug_renderer_info');
    return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  console.log(`WebGL renderer: ${gl}`);

  // Criterion 1 and 3: map on terrain, route drawn.
  let s = await state(page);
  let i = await introspect(page);
  check('state: topo, 3d, terrain ok, ready', s.basemap === 'topo' && s.mode === '3d' && s.terrain === 'ok' && s.ready && !s.error, JSON.stringify(s));
  check('3D: terrain is on, pitch about 60, maxPitch 85', i.terrain && Math.abs(i.pitch - 60) < 1.5 && i.maxPitch === 85, `terrain=${i.terrain} pitch=${i.pitch.toFixed(1)} maxPitch=${i.maxPitch}`);
  const routeInfo = await routeDrawn(page);
  check('route is drawn: casing, line, start and end layers with data', routeInfo.ok, JSON.stringify(routeInfo));
  check('the view opens on the whole route', await routeInView(page));
  await page.screenshot({ path: join(OUT, '1-3d-route.png') });

  // Criterion 7: credits.
  let credits = await creditsOk(page);
  check('credits in 3D: «© Kartverket» and Mapterhorn, visible, in the viewport, not covered', credits.ok, credits.text);
  const links = await page.$$eval('.kart3d-credits a', (as) => as.map((a) => a.href));
  check('credit links go to kartverket.no and mapterhorn.com/attribution', links.includes('https://www.kartverket.no/') && links.includes('https://mapterhorn.com/attribution'), links.join(' '));

  // Criterion 2: 2D / 3D toggle.
  await toggleMode(page);
  await settle(page);
  i = await introspect(page);
  s = await state(page);
  check('2D: terrain off, pitch 0, tilting disabled, bearing kept', !i.terrain && i.pitch === 0 && i.maxPitch === 0 && s.mode === '2d', JSON.stringify({ terrain: i.terrain, pitch: i.pitch, maxPitch: i.maxPitch, mode: s.mode }));
  check('2D: the route is still in view', await routeInView(page));
  credits = await creditsOk(page);
  check('credits in 2D: «© Kartverket» and Mapterhorn, visible, in the viewport, not covered', credits.ok, credits.text);
  await page.screenshot({ path: join(OUT, '2-2d-route.png') });
  await toggleMode(page);
  await settle(page);
  i = await introspect(page);
  check('back to 3D: terrain on, pitch about 60, maxPitch 85', i.terrain && Math.abs(i.pitch - 60) < 1.5 && i.maxPitch === 85, `pitch=${i.pitch.toFixed(1)}`);

  // Theming: a --kart3d-* variable set on an ancestor must reach the interface (the defaults are fallbacks at each use,
  // not declarations on the element, which would shadow the ancestor). Same element and removal work too.
  // The buttons ease their background over 120 ms, so the colour is read once that is over.
  const pressedBg = async () => (await page.waitForTimeout(250), page.evaluate(() => getComputedStyle(document.querySelector('.kart3d-button[aria-pressed="true"]')).backgroundColor));
  const defaultBg = await pressedBg();
  await page.evaluate(() => document.body.style.setProperty('--kart3d-accent', 'rgb(1, 2, 3)'));
  const ancestorBg = await pressedBg();
  await page.evaluate(() => document.getElementById('map').style.setProperty('--kart3d-accent', 'rgb(4, 5, 6)'));
  const elementBg = await pressedBg();
  await page.evaluate(() => { document.body.style.removeProperty('--kart3d-accent'); document.getElementById('map').style.removeProperty('--kart3d-accent'); });
  const resetBg = await pressedBg();
  check('theming: default accent, then an ancestor variable, then the element\'s own, then back', defaultBg === 'rgb(29, 78, 216)' && ancestorBg === 'rgb(1, 2, 3)' && elementBg === 'rgb(4, 5, 6)' && resetBg === defaultBg, [defaultBg, ancestorBg, elementBg, resetBg].join(' | '));

  // The dark twin. The theme is the host's to set (`theme`, `setTheme`); the defaults change with it, a host variable still wins,
  // and the map follows: night sky, dark background, dimmed basemap, without a new style or a new tile.
  // Counted from the request log (page.on('request'), which sees the workers' requests too), not from the page's resource timing:
  // that buffer holds 250 entries and the workers' requests never reach it.
  const tileRequests = () => log.requests.filter((u) => /cache\.kartverket\.no|tiles\.mapterhorn\.com/.test(u)).length;
  const mapLook = () =>
    page.evaluate(`(() => {
      const m = ${MAP}; const style = m.getStyle();
      const rasters = style.layers.filter((l) => l.type === 'raster').map((l) => m.getPaintProperty(l.id, 'raster-brightness-max'));
      return { bg: m.getPaintProperty('kart3d-background', 'background-color'), sky: m.getSky()['sky-color'], rasters, layers: style.layers.length, sources: Object.keys(style.sources).length };
    })()`);
  // What is really drawn, not just what was set: the average brightness of a patch of the map away from the interface.
  const brightness = async () => {
    const { width, height } = page.viewportSize();
    const buf = await page.screenshot({ clip: { x: Math.round(width * 0.45), y: Math.round(height * 0.4), width: 60, height: 40 } });
    return page.evaluate(async (url) => {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
      return sum / (d.length / 4);
    }, `data:image/png;base64,${buf.toString('base64')}`);
  };
  await settle(page);
  const lightLook = await mapLook();
  const lightBrightness = await brightness();
  const tilesBefore = tileRequests();
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.waitForTimeout(600);
  const darkLook = await mapLook();
  const darkBrightness = await brightness();
  check('dark: the map on screen is dimmed at once, in 3D on terrain (not only set: drawn)', darkBrightness < lightBrightness * 0.8, `${lightBrightness.toFixed(0)} -> ${darkBrightness.toFixed(0)}`);
  await page.evaluate(`${V}.setTheme('light'); ${V}.setTheme('dark'); ${V}.setTheme('auto'); ${V}.setTheme('dark')`);
  await page.waitForTimeout(600);
  const tilesAfter = tileRequests();
  check('switching theme asks for no tile (counted from the request log; the view did not move)', tilesBefore > 20 && tilesAfter === tilesBefore, `${tilesBefore} -> ${tilesAfter}`);
  check('dark: the state and the element say dark', (await state(page)).theme === 'dark' && (await page.evaluate(() => document.getElementById('map').dataset.kart3dTheme)) === 'dark');
  check('dark: night sky, dark background and a dimmed basemap on every basemap, and the style is the same style', darkLook.bg === '#141a26' && darkLook.sky === '#0b1220' && darkLook.rasters.length === 3 && darkLook.rasters.every((b) => b === 0.62) && darkLook.layers === lightLook.layers && darkLook.sources === lightLook.sources, JSON.stringify(darkLook));
  check('light: the map was the original look', lightLook.bg === '#dfe6ea' && lightLook.sky === '#9ec8f0' && lightLook.rasters.every((b) => b === 1), JSON.stringify(lightLook));
  const darkDefaultBg = await pressedBg();
  await page.evaluate(() => document.body.style.setProperty('--kart3d-accent', 'rgb(1, 2, 3)'));
  const darkAncestorBg = await pressedBg();
  await page.evaluate(() => document.getElementById('map').style.setProperty('--kart3d-accent', 'rgb(4, 5, 6)'));
  const darkElementBg = await pressedBg();
  await page.evaluate(() => { document.body.style.removeProperty('--kart3d-accent'); document.getElementById('map').style.removeProperty('--kart3d-accent'); });
  const darkResetBg = await pressedBg();
  check('theming in dark: the dark default accent, then an ancestor variable, then the element\'s own, then back', darkDefaultBg === 'rgb(122, 162, 255)' && darkAncestorBg === 'rgb(1, 2, 3)' && darkElementBg === 'rgb(4, 5, 6)' && darkResetBg === darkDefaultBg, [darkDefaultBg, darkAncestorBg, darkElementBg, darkResetBg].join(' | '));
  const surface = () => page.evaluate(() => { const cs = (s) => getComputedStyle(document.querySelector(s)); return { fg: cs('.kart3d-ui').color, credits: cs('.kart3d-credits').backgroundColor, button: cs('.kart3d-rail').backgroundColor }; });
  const darkSurface = await surface();
  check('dark: a dark interface (light text on a dark translucent surface)', /rgba?\(2[0-9]{2}, 2[0-9]{2}, 2[0-9]{2}\)/.test(darkSurface.fg) && /rgba\(27, 32, 44, 0\.82\)/.test(darkSurface.button), JSON.stringify(darkSurface));
  await chooseBasemap(page, 'toporaster');
  await settle(page);
  const darkOther = await mapLook();
  await toggleMode(page);
  await settle(page);
  const dark2d = await mapLook();
  const dark2dBrightness = await brightness();
  await page.evaluate(`${V}.setTheme('light')`);
  await page.waitForTimeout(600);
  const light2dBrightness = await brightness();
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.waitForTimeout(600);
  check('dark: the map on screen follows the theme in 2D too, on another basemap', dark2dBrightness < light2dBrightness * 0.8 && Math.abs((await brightness()) - dark2dBrightness) < 3, `${light2dBrightness.toFixed(0)} -> ${dark2dBrightness.toFixed(0)}`);
  await toggleMode(page);
  await settle(page);
  await chooseBasemap(page, 'topo');
  await settle(page);
  const dark3d = await mapLook();
  check('dark: survives a basemap switch and a 2D/3D switch', [darkOther, dark2d, dark3d].every((l) => l.bg === '#141a26' && l.sky === '#0b1220' && l.rasters.every((b) => b === 0.62)), JSON.stringify([darkOther.rasters, dark2d.rasters, dark3d.rasters]));
  await page.screenshot({ path: join(OUT, '2b-dark.png') });
  // A host that themes the viewer with colours from its own tokens (oklch(), color-mix()): the buttons, the canvas marker and the walked line.
  await page.evaluate(() => { document.body.style.setProperty('--kart3d-accent', 'oklch(0.8 0.09 288)'); document.body.style.setProperty('--kart3d-bg', 'color-mix(in oklab, #1f2430 86%, transparent)'); });
  await page.evaluate(`${V}.setTheme('dark')`); // the same value again: the palette changed, so the colours are read again
  await page.waitForTimeout(300);
  // The browser's own reading of a colour, as rgb: a computed style keeps oklch() as oklch(), so both sides go through a canvas.
  const asRgb = (css) => page.evaluate((css) => { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.fillStyle = css; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, css);
  const expectedRgb = await asRgb('oklch(0.8 0.09 288)');
  const tokenButtonBg = await asRgb(await pressedBg());
  const tokenSurface = await page.evaluate(() => getComputedStyle(document.querySelector('.kart3d-rail')).backgroundColor);
  const walked = await page.evaluate(`${MAP}.getPaintProperty('kart3d-route-walked-line', 'line-color')`);
  const inkedAccent = await page.evaluate((want) => {
    const c = document.querySelector('.kart3d-profile canvas'); if (!c) return -1;
    const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; const [r, gg, b] = want.match(/\d+/g).map(Number);
    let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) <= 2 && Math.abs(d[i + 1] - gg) <= 2 && Math.abs(d[i + 2] - b) <= 2 && d[i + 3] > 250) n++;
    return n;
  }, expectedRgb);
  check('oklch() accent: the buttons, the walked line (converted to rgb for MapLibre) and the canvas marker take it', tokenButtonBg === expectedRgb && walked === expectedRgb && inkedAccent > 0, `${expectedRgb} | button ${tokenButtonBg} | walked ${walked} | marker pixels ${inkedAccent}`);
  check('color-mix() surface: the rail takes it (a translucent colour, not the default)', tokenSurface !== darkSurface.button && /^(rgba|color|oklab)\(/.test(tokenSurface), tokenSurface);
  await page.evaluate(() => { document.body.style.removeProperty('--kart3d-accent'); document.body.style.removeProperty('--kart3d-bg'); });
  await page.evaluate(`${V}.setTheme('light')`);
  await page.waitForTimeout(400);
  const backLook = await mapLook();
  const lightAgain = await pressedBg();
  check('light again: the original map look and the light accent, exactly', JSON.stringify(backLook) === JSON.stringify(lightLook) && lightAgain === defaultBg, `${JSON.stringify(backLook)} | ${lightAgain}`);
  // `auto` follows the visitor's system setting, live; a fixed theme does not.
  await page.evaluate(`${V}.setTheme('auto')`);
  await page.emulateMedia({ colorScheme: 'dark' });
  await waitState(page, (s) => s.theme === 'dark', 5000).catch(() => {});
  const autoDark = { state: (await state(page)).theme, attr: await page.evaluate(() => document.getElementById('map').dataset.kart3dTheme), map: (await mapLook()).bg };
  await page.emulateMedia({ colorScheme: 'light' });
  await waitState(page, (s) => s.theme === 'light', 5000).catch(() => {});
  const autoLight = (await state(page)).theme;
  await page.evaluate(`${V}.setTheme('light')`);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(500);
  const fixedLight = (await state(page)).theme;
  await page.emulateMedia({ colorScheme: null });
  check('auto follows the system setting live (state, element and map), and a fixed theme does not', autoDark.state === 'dark' && autoDark.attr === 'dark' && autoDark.map === '#141a26' && autoLight === 'light' && fixedLight === 'light', JSON.stringify({ autoDark, autoLight, fixedLight }));
  // The control for the tile check above: the same counter does see new tiles when the view moves, so a theme switch that
  // asked for tiles would have failed it. (The map is put back where it was.)
  const beforePan = tileRequests();
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 11 })`);
  await settle(page);
  const afterPan = tileRequests();
  check('control: the tile counter sees the requests for tiles of a view that moved', afterPan - beforePan > 10, `${beforePan} -> ${afterPan}`);
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await settle(page);

  // Basemap switch.
  await chooseBasemap(page, 'toporaster');
  await settle(page);
  s = await state(page);
  const visible = await page.evaluate(`${MAP}.getStyle().layers.filter((l) => l.type === 'raster' && l.layout.visibility === 'visible').map((l) => l.id)`);
  check('basemap switch: Turkart shown, only that raster layer visible', s.basemap === 'toporaster' && visible.join() === 'kart3d-basemap-toporaster', visible.join());
  await page.screenshot({ path: join(OUT, '3-3d-toporaster.png') });
  await chooseBasemap(page, 'topo');

  // Criterion 3: «Vis hele ruta».
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page);
  check('panned away: the route is out of view', !(await routeInView(page)));
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await settle(page);
  check('«Vis hele ruta» brings the whole route back into view', await routeInView(page));
  await page.screenshot({ path: join(OUT, '4-after-fit.png') });

  // Criterion 6: drop a GPX. First a big one (over 2 MiB: the worker path), then a small one, then the picker.
  const big = generateGpx(BIG_POINTS);
  console.log(`generated GPX: ${(big.length / 1048576).toFixed(1)} MiB`);
  const before = await introspect(page);
  const workersBefore = log.workers.length;
  await dropFile(page, 'big.gpx', big);
  await waitNewRoute(page);
  await settle(page);
  const afterFirst = await introspect(page);
  const gpxWorkers = log.workers.slice(workersBefore).filter((u) => u.includes('gpxWorker'));
  check('drop #1 (>2 MiB): the route is shown', (await page.evaluate(`${V}.getRoute().segments[0].coords.length`)) === BIG_POINTS);
  check('drop #1 (>2 MiB): parsed in the Web Worker', gpxWorkers.length === 1, gpxWorkers.length ? gpxWorkers[0] : 'NO gpxWorker started: main-thread fallback ran');
  check('drop #1: the camera went to the new route', await routeInView(page));
  await page.screenshot({ path: join(OUT, '5-dropped-big.png') });

  const small = readFileSync(join(here, '../../test/fixtures/synthetic-bike-20km.gpx'), 'utf8');
  const workersMid = log.workers.length;
  await dropFile(page, 'bike.gpx', small);
  await waitNewRoute(page);
  await settle(page);
  const afterSecond = await introspect(page);
  check('drop #2 (small): replaces the route', (await page.evaluate(`${V}.getRoute().title`)) === 'Synthetic bike 20 km', await page.evaluate(`${V}.getRoute().title`));
  check('drop #2 (small): parsed on the main thread, no gpx worker', log.workers.slice(workersMid).filter((u) => u.includes('gpxWorker')).length === 0);
  check('drop #2: layers and sources unchanged (no leak)', afterSecond.layers === afterFirst.layers && afterSecond.sources === afterFirst.sources, `layers ${afterFirst.layers} -> ${afterSecond.layers}, sources ${afterFirst.sources} -> ${afterSecond.sources}`);
  check('drop #2: map listeners unchanged (no leak), and there are some to compare', afterFirst.listeners > 0 && afterSecond.listeners === afterFirst.listeners, `${afterFirst.listeners} -> ${afterSecond.listeners}`);
  check('drop #1 over the example route: layers and sources unchanged (no leak)', afterFirst.layers === before.layers && afterFirst.sources === before.sources, `before ${before.layers}/${before.sources}, after ${afterFirst.layers}/${afterFirst.sources}`);
  await page.screenshot({ path: join(OUT, '6-dropped-bike.png') });

  // Then through the file picker, a third time.
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await openRouteDialog(page);
  await page.locator('#file').setInputFiles(join(here, '../../test/fixtures/synthetic-walk-5km.gpx'));
  await waitNewRoute(page);
  await settle(page);
  check('file picker: the route shown closes the dialog', !(await page.locator('#demo-dialog').isVisible()));
  const afterThird = await introspect(page);
  check('file picker (#3): replaces the route; layers, sources, listeners unchanged', afterThird.layers === afterFirst.layers && afterFirst.listeners > 0 && afterThird.sources === afterFirst.sources && afterThird.listeners === afterFirst.listeners, `${afterThird.layers}/${afterThird.sources}/${afterThird.listeners}`);

  // Errors: a file that is not GPX, and one over the size limit (checked before it is read).
  const errBox = page.locator('#demo-error');
  const keep = await page.evaluate(`${V}.getRoute()`);
  await dropFile(page, 'notes.gpx', 'this is not xml');
  await errBox.waitFor({ state: 'visible', timeout: 10000 });
  const errText = (await errBox.innerText()).replace(/\s+/g, ' ');
  check('a bad file shows «Kunne ikke vise filen» and the reason, and keeps the route', errText.includes('Kunne ikke vise filen') && errText.length > 40 && (await page.evaluate(`${V}.getRoute()`)).segments.length === keep.segments.length, errText);
  await page.evaluate(() => {
    window.__textCalls = 0;
    const orig = File.prototype.text;
    File.prototype.text = function () { window.__textCalls++; return orig.call(this); };
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(21 * 1024 * 1024)], 'huge.gpx'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(`document.getElementById('demo-error-detail').textContent.includes('huge.gpx')`, null, { timeout: 10000 });
  const textCalls = await page.evaluate('window.__textCalls');
  check('a 21 MB file is refused by size and never read (file.text() not called)', textCalls === 0, `text() calls: ${textCalls}`);
  await page.screenshot({ path: join(OUT, '7-error.png') });

  // Nothing is uploaded: no request of any kind but a GET (or HEAD/OPTIONS), and none with a body.
  check('nothing is uploaded: no POST/PUT or other writes, no request with a body', log.writes.length === 0, log.writes.slice(0, 3).join(' | '));
  const uploads = log.requests.filter((u) => !u.startsWith(URL_) && !/cache\.kartverket\.no|tiles\.mapterhorn\.com|^blob:|^data:/.test(u));
  check('no requests to hosts other than the demo, Kartverket and Mapterhorn', uploads.length === 0, uploads.slice(0, 3).join(' '));

  await noErrors('no console errors, no page errors, no failed requests (cancelled tile requests excepted; a tile server hiccup is a WARN)', page, log);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 2
console.log('\n== 2. Terrain host blocked ==');
{
  const { browser, page, log } = await launch({ block: '**://tiles.mapterhorn.com/**' });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.terrain === 'unavailable', 45000).catch(() => {});
  let s = await state(page);
  check('terrain: unavailable, and the viewer is in 2D (not a flat tilted map shown as 3D)', s.terrain === 'unavailable' && s.mode === '2d' && !s.error, JSON.stringify(s));
  const status = (await page.locator('.kart3d-status').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('a plain «terrain unavailable» message is visible', (await page.locator('.kart3d-status').isVisible()) && status.includes('Terrenget er utilgjengelig'), status);
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  let i = await introspect(page);
  const drawn = await routeDrawn(page);
  check('2D is usable: terrain off, pitch 0, the route source and layers have data', !i.terrain && i.pitch === 0 && drawn.ok, JSON.stringify({ terrain: i.terrain, pitch: i.pitch, drawn }));
  await chooseBasemap(page, 'topograatone');
  const zoomBefore = await page.evaluate(`${MAP}.getZoom()`);
  await page.evaluate(`${MAP}.jumpTo({ zoom: ${MAP}.getZoom() + 1.5 })`);
  await settle(page).catch(() => {});
  s = await state(page);
  const zoomAfter = await page.evaluate(`${MAP}.getZoom()`);
  const visibleRaster = await page.evaluate(`${MAP}.getStyle().layers.filter((l) => l.type === 'raster' && l.layout.visibility === 'visible').map((l) => l.id).join()`);
  check('2D still works: the basemap switched and the zoom changed', s.basemap === 'topograatone' && visibleRaster === 'kart3d-basemap-topograatone' && Math.abs(zoomAfter - zoomBefore - 1.5) < 0.01, `zoom ${zoomBefore.toFixed(2)} -> ${zoomAfter.toFixed(2)}, ${visibleRaster}`);
  check('2D still works: panned away, the route is out of view', !(await routeInView(page)));
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await settle(page).catch(() => {});
  check('2D still works: «Vis hele ruta» brings the whole route into the visible map', await routeInView(page));
  const credits = await creditsOk(page);
  check('credits still shown: «© Kartverket» and Mapterhorn, not covered', credits.ok, credits.text);
  await page.screenshot({ path: join(OUT, '8-terrain-blocked.png') });
  // Asking for 3D again is a retry: record every state from now on, to see that 3D really was entered.
  await page.evaluate(`window.__states = []; ${V}.on('state', (st) => window.__states.push(st))`);
  await toggleMode(page);
  await waitState(page, (st) => st.mode === '2d' && st.terrain === 'unavailable', 45000).catch(() => {});
  s = await state(page);
  const seen = await page.evaluate('window.__states');
  const entered3d = seen.some((st) => st.mode === '3d' && st.terrain === 'loading');
  check('asking for 3D again enters 3D (loading), then fails again and is back in 2D with the message, never announcing 3D with unavailable terrain', entered3d && !seen.some((st) => st.mode === '3d' && st.terrain === 'unavailable') && s.mode === '2d' && s.terrain === 'unavailable', JSON.stringify({ entered3d, final: s, states: seen.map((st) => `${st.mode}/${st.terrain}`) }));
  check('no page errors (failed requests are expected in this run)', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 3
console.log('\n== 3. WebGL disabled ==');
{
  // First try Chrome's own switches; if this Chrome still gives a context (software GL), make the page's getContext refuse.
  let method = 'chrome flags (--disable-gpu --disable-webgl --disable-3d-apis --disable-software-rasterizer)';
  let { browser, page, log } = await launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis', '--disable-software-rasterizer'] });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  let hasGl = await page.evaluate(() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
  if (hasGl) {
    await browser.close();
    method = 'page init script: HTMLCanvasElement.getContext returns null for webgl (Chrome still offered WebGL with the flags)';
    ({ browser, page, log } = await launch({
      init: () => {
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
          return /webgl/i.test(kind) ? null : orig.call(this, kind, ...rest);
        };
      },
    }));
    await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  }
  console.log(`WebGL disabled by: ${method}`);
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  const s = await state(page);
  check('state: webgl_missing, mode 2d, terrain unavailable', s.error?.code === 'webgl_missing' && s.mode === '2d' && s.terrain === 'unavailable', JSON.stringify(s));
  const alertText = (await page.locator('.kart3d-alert').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('a plain message is shown instead of a map', (await page.locator('.kart3d-alert').isVisible()) && alertText.includes('WebGL'), alertText);
  check('no map canvas, so nothing flat and tilted is shown as 3D', (await page.locator('canvas.maplibregl-canvas').count()) === 0);
  const ct = (await page.locator('.kart3d-credits').innerText()).replace(/\s+/g, ' ');
  const box = await page.locator('.kart3d-credits').boundingBox();
  const onTop = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.kart3d-credits'), { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  check('credits still shown, on top of the panel', ct.includes('© Kartverket') && ct.includes('Mapterhorn') && onTop, ct);
  // The demo loaded its example route into a viewer that has no map: the route is kept, nothing crashes,
  // the demo shows no error, and the state still says why there is no map.
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await openRouteDialog(page);
  await page.getByRole('button', { name: 'Eksempelrute' }).click();
  await page.waitForFunction(`${V}.getRoute() !== window.__prevRoute`, null, { timeout: 15000 });
  const after = await state(page);
  check('loading a route without WebGL: the route is kept, no page error, no demo error box (not in the dialog either), state unchanged', log.pageErrors.length === 0 && !(await page.locator('#demo-error').isVisible()) && !(await page.locator('#demo-dialog-error').isVisible()) && after.error?.code === 'webgl_missing',`${log.pageErrors.join(' | ')} ${JSON.stringify(after)}`);
  await page.screenshot({ path: join(OUT, '9-no-webgl.png') });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 4
console.log('\n== 4. controls: false (?controls=0), and a file dropped while the example is still loading ==');
{
  // The example takes 4 s to arrive. A file dropped meanwhile must win: it is queued behind the example, never overwritten by it.
  const { browser, page, log } = await launch();
  await page.route(isExample, async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.fallback(); // on to the context's answer, the walk
  });
  await page.goto(`${URL_}?controls=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  check('the example has not arrived yet when the file is dropped', (await page.evaluate(`${V}.getRoute()`)) === null);
  await dropFile(page, 'early.gpx', generateGpx(3000));
  await waitState(page, (st) => st.ready && st.terrain === 'ok');
  // Wait until the delayed example has certainly been served and processed.
  await page.waitForTimeout(6000);
  await settle(page);
  const title = await page.evaluate(`${V}.getRoute().title`);
  check('a file dropped during start-up wins over the example (queued, not overwritten)', title === 'Generated', String(title));
  check('controls: false has no rail, no dock, no popover, no buttons at all', (await page.locator('.kart3d-rail, .kart3d-dock, .kart3d-popover, .kart3d-ui button').count()) === 0);
  const credits = await creditsOk(page);
  check('controls: false draws no route card (the example has a title and a distance)', (await page.locator('.kart3d-card, .kart3d-card-slot > *').count()) === 0);
  check('controls: false still shows the credits (criterion 7), in the viewport, not covered', credits.ok, credits.text);
  const s = await state(page);
  check('controls: false still has the state, in 3D with terrain ok', s.mode === '3d' && s.terrain === 'ok' && !s.error, JSON.stringify(s));
  check('controls: false: no zoom/compass control either (neither ours nor MapLibre\'s)', (await page.locator('.kart3d-zoom, .kart3d-compass, .maplibregl-ctrl-zoom-in, .maplibregl-ctrl-compass').count()) === 0);
  await noErrors('controls: false: no console errors, no page errors, no failed requests (cancelled tile requests excepted)', page, log);
  await page.screenshot({ path: join(OUT, '10-controls-false.png') });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 5
console.log('\n== 5. Terrain host answers 404 for every tile ==');
{
  // MapLibre ignores 404 tiles but still fires their tile event, in state "errored". That must not count as a
  // loaded tile (terrain "ok"), and it is not a failure either: the state stays "loading". See docs/architecture.md.
  const { browser, page, log } = await launch({ block: null });
  await page.route('**://tiles.mapterhorn.com/**', (r) => r.fulfill({ status: 404, body: 'not found' }));
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await page.evaluate(`window.__states = []; ${V}.on('state', (st) => window.__states.push(st))`);
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  await page.waitForTimeout(8000);
  const s5 = await state(page);
  const seen5 = await page.evaluate('window.__states');
  check('404 terrain tiles: the state never says terrain ok', s5.terrain !== 'ok' && !seen5.some((st) => st.terrain === 'ok'), JSON.stringify(s5));
  check('404 terrain tiles: not a failure either, the state stays 3D / loading', s5.mode === '3d' && s5.terrain === 'loading' && !s5.error, JSON.stringify(s5));
  check('404 terrain tiles: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}


// ------------------------------------------------------------------------------------------- shared by runs 6 to 10
const sleep = (page, ms) => page.waitForTimeout(ms);
const flyoverOf = (page) => page.evaluate(`${V}.getFlyover()`);
const PROFILE_PAD = { left: 44, right: 10 }; // src/ui/profile.ts: the room round the plot in the canvas (the left one is the least, see plotLeft)
const SCRUB_PAD = 14; // src/ui/scrubBar.ts: where the scrub bar's track starts and ends inside the element
const startPage = async (opts = {}, url = URL_) => {
  const r = await launch(opts);
  await r.page.goto(url, { waitUntil: 'domcontentloaded' });
  await r.page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  return r;
};
const readyWithRoute = async (page, { terrain = true } = {}) => {
  await waitState(page, terrain ? (s) => s.ready && s.terrain === 'ok' : (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
};
// Metres per second the playhead moved over `ms` of wall time.
const measureRate = (page, ms) =>
  page.evaluate(`new Promise((resolve) => { const a = ${V}.getFlyover().progress_m, t0 = performance.now(); setTimeout(() => resolve((${V}.getFlyover().progress_m - a) / ((performance.now() - t0) / 1000)), ${ms}); })`);
// Where the plot starts in the canvas: src/ui/profile.ts keeps room for the height labels at the left, measured in the canvas's font
// (a label of four digits is wider than the least room). The same measurement is made here, in the page, for the route's lowest and
// highest height, so a seek by position stays right for any height and any font; the seeks themselves are what checks it.
const plotLeft = (page, canvasWidth) =>
  page.evaluate(`(() => {
    const data = ${V}.getProfile().data;
    const font = getComputedStyle(document.querySelector('.kart3d-profile')).getPropertyValue('--kart3d-font').trim() || 'system-ui, sans-serif';
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '11px ' + font;
    const widest = Math.max(...[data.min_m, data.max_m].map((h) => ctx.measureText(Math.round(h) + ' m').width));
    return Math.max(${PROFILE_PAD.left}, Math.min(96, Math.floor(${canvasWidth} * 0.4), Math.ceil(widest) + 10));
  })()`);
const profileBox = async (page) => {
  const box = await page.locator('.kart3d-profile canvas').boundingBox();
  const length = (await flyoverOf(page)).length_m;
  const left = await plotLeft(page, box.width);
  const xAt = (metres) => box.x + left + (metres / length) * (box.width - left - PROFILE_PAD.right);
  return { box, length, left, xAt, y: box.y + box.height / 2 };
};
const metresFromTap = (page) => page.evaluate(`${V}.getFlyover().progress_m`);
const distanceToRoute = (page, [lon, lat]) =>
  page.evaluate(`(() => { const r = ${V}.getRoute(); let best = Infinity;
    const k = 111195, cl = Math.cos(${lat} * Math.PI / 180);
    for (const s of r.segments) for (const c of s.coords) best = Math.min(best, Math.hypot((c[0] - ${lon}) * k * cl, (c[1] - ${lat}) * k));
    return best; })()`);

// A sampler that runs DURING the flight: ten times a second it works out where the map's camera really is (from the map's own
// centre, centre height, pitch, bearing and zoom, not from what the flyover says it asked for) and what the map says the ground is
// under that point at that moment. Samples go to window.__cam; stop it with stopCamSampler.
const startCamSampler = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    window.__cam = [];
    const FOV = 0.6435011087932844; // MapLibre's vertical field of view
    window.__camTimer = setInterval(() => {
      const c = m.getCenter();
      const pitch = (m.getPitch() * Math.PI) / 180, bearing = (m.getBearing() * Math.PI) / 180;
      const distancePx = (0.5 * m.getContainer().clientHeight) / Math.tan(FOV / 2);
      const metresPerPx = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** m.getZoom());
      const d = distancePx * metresPerPx;
      const alt = m.getCenterElevation() + d * Math.cos(pitch);
      const back = d * Math.sin(pitch);
      const lat = c.lat - (Math.cos(bearing) * back) / 111195;
      const lon = c.lng - (Math.sin(bearing) * back) / (111195 * Math.cos((c.lat * Math.PI) / 180));
      const g = m.queryTerrainElevation([lon, lat]);
      const f = ${V}.getFlyover();
      window.__cam.push({ alt, back, ground: g, claimed: f.altitude, playing: f.playing });
    }, 100);
  })()`);
const stopCamSampler = (page) => page.evaluate('clearInterval(window.__camTimer)');

// ------------------------------------------------------------------------------------------- run 6
console.log('\n== 6. The flyover and the elevation profile (real tiles) ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  await page.evaluate(`window.__prog = []; ${V}.on('progress', (p) => window.__prog.push(p))`);
  const fly = await flyoverOf(page);
  check('the viewer opens still, on the whole route: not playing, progress 0, 5 km that take 80 s at 1x, foot preset', !fly.playing && fly.progress_m === 0 && Math.abs(fly.length_m - 5000) < 80 && Math.abs(fly.duration_s - 80) < 1 && fly.preset === 'foot' && fly.following === true, JSON.stringify(fly));
  check('opening still: the whole route is in view and the camera is at the 3D start tilt', (await routeInView(page)) && Math.abs((await introspect(page)).pitch - 60) < 1.5);

  // The profile: ONE height source. The example route has no heights, so it comes from the terrain tiles.
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  const prof = await page.evaluate(`(() => { const p = ${V}.getProfile(); const r = ${V}.getRoute();
    const all = r.segments.every((s) => s.coords.every((c) => typeof c[2] === 'number'));
    return { status: p.status, source: p.data.source, expected: all ? 'route' : 'terrain', n: p.data.distances_m.length, min: p.data.min_m, max: p.data.max_m, breaks: p.data.heights_m.filter((h) => h === null).length }; })()`);
  check('profile: ready, from ONE source (the route\'s own heights if every point has one, else the terrain tiles), no break on one segment', prof.status === 'ready' && prof.source === prof.expected && prof.breaks === 0 && prof.n > 100, JSON.stringify(prof));
  const pbox = await page.locator('.kart3d-profile canvas').boundingBox();
  const drawn = await page.evaluate(() => { const c = document.querySelector('.kart3d-profile canvas'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++; return ink; });
  check('profile: a canvas under the map with a line drawn on it, and the slider role with a value', !!pbox && pbox.width > 300 && pbox.height > 40 && drawn > 500 && (await page.locator('.kart3d-profile[role=slider][aria-valuemax]').count()) === 1, `box ${pbox && Math.round(pbox.width)}x${pbox && Math.round(pbox.height)}, ${drawn} inked pixels`);
  const credits0 = await creditsOk(page);
  check('credits still visible and not covered with the profile and the flyover buttons on screen', credits0.ok, credits0.text);

  // The terrain tiles the profile reads agree with the heights the map itself shows (the Terrarium decode is right).
  const agree = await page.evaluate(`(async () => {
    const v = ${V}; const p = v.getProfile().data; const diffs = [];
    for (const f of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) {
      const d = f * p.length_m; v.seek(d);
      await new Promise((r) => setTimeout(r, 700));
      const pos = v.getFlyover().position; const g = v.map.queryTerrainElevation(pos);
      let i = 0; while (i < p.distances_m.length - 1 && p.distances_m[i] < d) i++;
      if (g != null && p.heights_m[i] != null) diffs.push(Math.abs(g - p.heights_m[i]));
    }
    v.stop(); return diffs;
  })()`);
  const maxDiff = Math.max(0, ...agree);
  check('profile heights (read from the tiles) match the map\'s own terrain heights within 12 m at 6 places', agree.length >= 5 && maxDiff < 12, `max ${maxDiff.toFixed(1)} m over ${agree.length}: ${agree.map((x) => x.toFixed(1)).join(' ')}`);
  await settle(page).catch(() => {});

  await startCamSampler(page);

  // Play.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await page.waitForFunction(`${V}.getFlyover().playing`, null, { timeout: 5000 });
  check('«Spill av» plays, and the same button now says «Pause»', (await page.getByRole('button', { name: 'Pause', exact: true }).count()) === 1);
  await sleep(page, 2500);
  await page.screenshot({ path: join(OUT, '11-flyover-2s.png') });
  await page.evaluate('window.__prog.length = 0');
  const m1 = (await flyoverOf(page)).progress_m;
  await sleep(page, 4500);
  const f2 = await flyoverOf(page);
  check('play moves the camera along the route: progress grows at about 62 m/s (5 km in 80 s)', f2.progress_m - m1 > 200 && f2.progress_m - m1 < 350, `${m1.toFixed(0)} -> ${f2.progress_m.toFixed(0)} m in 4.5 s`);
  const near = await distanceToRoute(page, f2.position);
  check('the playhead is on the route line (nearest route vertex within 25 m)', near < 25, `${near.toFixed(1)} m`);
  const cam = await page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); const f = ${V}.getFlyover(); return { centreOff: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), pitch: m.getPitch(), terrain: !!m.getTerrain() }; })()`);
  check('the camera looks at the playhead, tilted, over terrain', cam.centreOff < 40 && cam.pitch > 50 && cam.pitch < 75 && cam.terrain, JSON.stringify(cam));
  const cams = await page.evaluate('window.__cam.filter((s) => s.playing)');
  // A reading of 0 or null is the map saying "not loaded" (MapLibre answers 0 for a tile it does not have): no evidence either way.
  const real = cams.filter((s) => s.ground != null && s.ground !== 0);
  const clearances = real.map((s) => s.alt - s.ground);
  const agreement = cams.filter((s) => s.claimed != null).map((s) => Math.abs(s.alt - s.claimed)).sort((a, b) => a - b);
  const medianAgreement = agreement.length ? agreement[Math.floor(agreement.length / 2)] : Infinity;
  check('the sampler is trustworthy: the camera height it works out from the map\'s own state agrees with the height the flyover asked for (median within 30 m)', agreement.length >= 20 && medianAgreement < 30, `median ${medianAgreement.toFixed(1)} m over ${agreement.length} samples`);
  check('the camera is never under the terrain: sampled during the flight, at least 25 m above the map\'s own height under the camera (the foot preset asks for 30)', real.length >= 20 && Math.min(...clearances) >= 25, `min ${Math.min(...clearances).toFixed(1)} m over ${real.length} real readings (of ${cams.length} samples; zero and null readings skipped)`);
  check('the camera sits about 350 m behind the playhead (the foot preset), seen from the map\'s own state', cams.length >= 20 && cams.filter((s) => Math.abs(s.back - 350) < 60).length >= cams.length * 0.8, `median back ${cams.map((s) => s.back).sort((a, b) => a - b)[Math.floor(cams.length / 2)]?.toFixed(0)} m`);
  await stopCamSampler(page);
  const v1 = Number(await page.locator('.kart3d-profile').getAttribute('aria-valuenow'));
  await sleep(page, 1500);
  const v2 = Number(await page.locator('.kart3d-profile').getAttribute('aria-valuenow'));
  check('the profile marker follows the flyover (the slider value grows)', v2 > v1 + 50, `${v1} -> ${v2}`);

  // Pause and resume.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pa = await flyoverOf(page);
  await sleep(page, 1200);
  const pb = await flyoverOf(page);
  check('pause keeps the progress (does not move for 1.2 s), and the button says «Spill av» again', !pa.playing && Math.abs(pb.progress_m - pa.progress_m) < 0.5 && (await page.getByRole('button', { name: 'Spill av', exact: true }).count()) === 1, `${pa.progress_m.toFixed(1)} -> ${pb.progress_m.toFixed(1)}`);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2500);
  const pc = await flyoverOf(page);
  check('resume continues from the same metre, not from zero', pc.playing && pc.progress_m > pa.progress_m + 75 && pc.progress_m < pa.progress_m + 250, `${pa.progress_m.toFixed(0)} -> ${pc.progress_m.toFixed(0)}`);

  // Speeds.
  const rates = {};
  for (const speed of [0.5, 1, 2, 4, 8]) {
    await chooseSpeed(page, speed);
    await page.evaluate(`${V}.seek(300)`);
    await sleep(page, 400);
    rates[speed] = await measureRate(page, 2000);
  }
  const base = 5000 / 80;
  check('each speed changes the rate: 0.5x, 1x, 2x, 4x and 8x are 31, 62, 125, 250 and 500 m/s within 20 %', [0.5, 1, 2, 4, 8].every((sp) => Math.abs(rates[sp] / (base * sp) - 1) < 0.2), Object.entries(rates).map(([k, r]) => `${k}x=${r.toFixed(0)}`).join(' '));
  check('speed ratios: 8x is about 16 times 0.5x', rates[8] / rates[0.5] > 12.8 && rates[8] / rates[0.5] < 19.2, (rates[8] / rates[0.5]).toFixed(2));
  await chooseSpeed(page, 1);
  const cont = await page.evaluate(`(() => { const v = ${V}; v.seek(1000); const a = v.getFlyover().progress_m; v.setSpeed(4); const b = v.getFlyover().progress_m; v.setSpeed(1); return [a, b, v.getFlyover().progress_m]; })()`);
  check('changing speed mid-flight keeps the position (no jump)', Math.abs(cont[1] - cont[0]) < 1 && Math.abs(cont[2] - cont[1]) < 1, `${cont.join(' ')} (a change of rate would show as a jump of metres; the 0.1 m is the frame's own time)`);

  // Stop.
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();
  await settle(page).catch(() => {});
  const st = await flyoverOf(page);
  const stCam = await introspect(page);
  const markers = await page.evaluate(`({ pos: ${MAP}.getSource('kart3d-route-position').serialize().data.features.length, walked: ${MAP}.getSource('kart3d-route-walked').serialize().data.features.length })`);
  check('stop returns to 0, not playing, the marker and the walked line cleared', st.progress_m === 0 && !st.playing && markers.pos === 0 && markers.walked === 0, JSON.stringify({ st: st.progress_m, ...markers }));
  check('stop returns to the whole-route view: route in view, north up, 3D tilt', (await routeInView(page)) && Math.abs(stCam.bearing) < 2 && Math.abs(stCam.pitch - 60) < 1.5, `bearing ${stCam.bearing.toFixed(1)} pitch ${stCam.pitch.toFixed(1)}`);

  // Free look: a mouse drag on the map lets go of the camera and the flyover plays on; «Følg» brings the camera back, with no stop.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 3000);
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 300);
  const mp = await flyoverOf(page);
  const followBtn = page.getByRole('button', { name: 'Følg', exact: true });
  check('a drag on the map does not pause the flyover: it plays on with the camera let go, and shows «Følg»', mp.playing && mp.following === false && (await followBtn.isVisible()), JSON.stringify({ playing: mp.playing, following: mp.following }));
  const centreAt = () => page.evaluate(`(() => { const c = ${MAP}.getCenter(); return [c.lng, c.lat]; })()`);
  const metresBetween = (a, b) => Math.hypot((a[0] - b[0]) * 111195 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111195);
  const detachedCentre = await centreAt();
  await sleep(page, 1500);
  const mq = await flyoverOf(page);
  check('while the camera is let go the playhead keeps its rate (about 62 m/s at 1x) and the marker moves', mq.playing && mq.progress_m > mp.progress_m + 60 && mq.position[1] !== mp.position[1], `${mp.progress_m.toFixed(0)} -> ${mq.progress_m.toFixed(0)}`);
  check('and the flyover does not touch the camera: the centre is where the drag left it', metresBetween(detachedCentre, await centreAt()) < 1, `${metresBetween(detachedCentre, await centreAt()).toFixed(2)} m`);
  await page.screenshot({ path: join(OUT, '12-after-manual.png') });

  // «Følg»: the camera comes back to the marker in about a second while the playhead goes on, and no frame jumps.
  const markerFromCentre = async () => metresBetween(await centreAt(), (await flyoverOf(page)).position);
  const away = await markerFromCentre();
  const trackP = page.evaluate(`new Promise((resolve) => { const out = []; const t0 = performance.now(); const m = ${MAP}; const tick = () => { const c = m.getCenter(); out.push([performance.now(), c.lng, c.lat]); if (performance.now() - t0 < 2200) requestAnimationFrame(tick); else resolve(out); }; requestAnimationFrame(tick); })`);
  const beforeFollow = await flyoverOf(page);
  await followBtn.click();
  await sleep(page, 350);
  const fp = await flyoverOf(page);
  check('«Følg» does not hold the playhead: it has moved on 350 ms later, and the flyover is following', fp.playing && fp.following === true && fp.progress_m > beforeFollow.progress_m + 10, `${beforeFollow.progress_m.toFixed(1)} -> ${fp.progress_m.toFixed(1)}`);
  const track = await trackP;
  const steps = track.slice(1).map((t, i) => metresBetween([track[i][1], track[i][2]], [t[1], t[2]]));
  const stepLimit = away * 0.1 + 8; // a smoothstep blend moves at most about 3 % of the way a frame; the marker itself, a metre or two
  check(`the camera is back on the marker after the blend (${away.toFixed(0)} m away to ${(await markerFromCentre()).toFixed(0)} m)`, (await markerFromCentre()) < 25 && !(await followBtn.isVisible()), `${(await markerFromCentre()).toFixed(1)} m`);
  check(`no frame of the way back jumps: the largest step is ${Math.max(...steps).toFixed(1)} m, under ${stepLimit.toFixed(0)} m`, Math.max(...steps) < stepLimit, `frames ${steps.length}`);
  check('the flyover went on all through it', (await flyoverOf(page)).progress_m > fp.progress_m + 60);

  // A wheel zoom while the camera follows is the follow distance: the camera is not let go, there is no «Følg», the rail has a reset.
  const resetBtn = page.getByRole('button', { name: 'Tilbakestill kameraavstand', exact: true });
  check('before any zoom the reset of the camera distance is not shown', (await flyoverOf(page)).zoomOffset === 0 && !(await resetBtn.isVisible()));
  await page.mouse.move(640, 330);
  await page.mouse.wheel(0, -300);
  await sleep(page, 1500);
  const wheeled = await flyoverOf(page);
  check('a mouse wheel zoom on the map keeps the camera on the flyover: it plays on, follows, shows no «Følg», and the distance is closer', wheeled.playing && wheeled.following === true && wheeled.zoomOffset > 0.2 && !(await followBtn.isVisible()), JSON.stringify({ playing: wheeled.playing, following: wheeled.following, zoomOffset: wheeled.zoomOffset }));
  check('the rail shows the reset while the distance is not the preset\'s', await resetBtn.isVisible());
  // A drag lets go as ever, and «Følg» comes back at the distance that was chosen.
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 360, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 400);
  const dragged = await flyoverOf(page);
  check('a drag after a zoom lets go of the camera, and the chosen distance is kept', dragged.following === false && dragged.zoomOffset === wheeled.zoomOffset && (await followBtn.isVisible()), JSON.stringify({ following: dragged.following, zoomOffset: dragged.zoomOffset }));
  await followBtn.click();
  await sleep(page, 2500);
  const refollowed = await flyoverOf(page);
  check('«Følg» again: following at the chosen distance, and the pill is gone', refollowed.following === true && refollowed.zoomOffset === wheeled.zoomOffset && !(await followBtn.isVisible()), JSON.stringify({ zoomOffset: refollowed.zoomOffset }));
  await resetBtn.click();
  await sleep(page, 1200);
  check('the reset puts the distance back to the preset\'s own, and goes away', (await flyoverOf(page)).zoomOffset === 0 && (await flyoverOf(page)).following === true && !(await resetBtn.isVisible()));

  // Pause, move the map, play: nothing plays on the move, and the next play eases back to the rig (the playhead held for the ease) and follows.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 300);
  const pm = await flyoverOf(page);
  check('a drag while paused plays nothing and detaches the camera, with no «Følg» (nothing is playing)', !pm.playing && pm.following === false && !(await followBtn.isVisible()), JSON.stringify({ playing: pm.playing, following: pm.following }));
  const pausedAway = await markerFromCentre();
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 350);
  const pe = await flyoverOf(page);
  check('play after it eases back first: following again, the playhead still at the same metre 350 ms later', pe.playing && pe.following === true && Math.abs(pe.progress_m - pm.progress_m) < 1, `${pm.progress_m.toFixed(1)} -> ${pe.progress_m.toFixed(1)}`);
  await sleep(page, 1800);
  const pf = await flyoverOf(page);
  check(`then it plays on with the camera on the marker again (${pausedAway.toFixed(0)} m away to ${(await markerFromCentre()).toFixed(0)} m)`, pf.playing && pf.progress_m > pm.progress_m + 50 && (await markerFromCentre()) < 25, `${pm.progress_m.toFixed(0)} -> ${pf.progress_m.toFixed(0)}`);

  // The profile is the timeline: a tap seeks, a drag scrubs, the keys step.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  let pb2 = await profileBox(page);
  await page.mouse.click(pb2.xAt(pb2.length * 0.5), pb2.y);
  await sleep(page, 400);
  const tap = await flyoverOf(page);
  const tapCentre = await page.evaluate(`(() => { const c = ${MAP}.getCenter(); const f = ${V}.getFlyover(); return Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195); })()`);
  check('a click on the profile at 50 % moves the playhead there, and the camera with it', Math.abs(tap.progress_m - pb2.length * 0.5) < pb2.length * 0.012 && tapCentre < 60 && !tap.playing, `${tap.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m, camera ${tapCentre.toFixed(0)} m off`);
  await page.screenshot({ path: join(OUT, '13-profile-seek.png') });
  await page.mouse.move(pb2.xAt(pb2.length * 0.2), pb2.y);
  await page.mouse.down();
  await page.mouse.move(pb2.xAt(pb2.length * 0.45), pb2.y, { steps: 8 });
  await page.mouse.move(pb2.xAt(pb2.length * 0.7), pb2.y, { steps: 8 });
  await page.mouse.up();
  await sleep(page, 300);
  const drag = await flyoverOf(page);
  check('a drag on the profile from 20 % to 70 % ends at 70 %, and stays paused if it was paused', Math.abs(drag.progress_m - pb2.length * 0.7) < pb2.length * 0.012 && !drag.playing, `${drag.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m`);
  // While playing: the drag pauses, then it plays on from where the pointer was lifted.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1200);
  await page.mouse.move(pb2.xAt(pb2.length * 0.3), pb2.y);
  await page.mouse.down();
  const during = await (async () => { await page.mouse.move(pb2.xAt(pb2.length * 0.35), pb2.y, { steps: 5 }); const a = (await flyoverOf(page)); await sleep(page, 500); const b = await flyoverOf(page); return { a, b }; })();
  await page.mouse.up();
  await sleep(page, 1200);
  const after = await flyoverOf(page);
  check('while dragging the flyover is paused (the playhead sits under the finger), and after the drag it plays on from there', !during.a.playing && Math.abs(during.b.progress_m - during.a.progress_m) < 0.5 && Math.abs(during.a.progress_m - pb2.length * 0.35) < pb2.length * 0.012 && after.playing && after.progress_m > during.a.progress_m + 50, `${during.a.progress_m.toFixed(0)} -> ${after.progress_m.toFixed(0)}`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.locator('.kart3d-profile').focus();
  const k0 = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('ArrowRight');
  await sleep(page, 150);
  const k1 = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('Home');
  await sleep(page, 150);
  const k2 = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('End');
  await sleep(page, 150);
  const k3 = await flyoverOf(page);
  check('keyboard on the profile: ArrowRight steps 1 %, Home goes to the start, End to the end', Math.abs(k1 - k0 - pb2.length * 0.01) < 1 && k2 === 0 && Math.abs(k3.progress_m - pb2.length) < 1 && !k3.playing, `${k0.toFixed(0)} +> ${k1.toFixed(0)}, Home ${k2}, End ${k3.progress_m.toFixed(0)}`);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // The readout: a mouse over the profile says the distance and the height there, and does not seek.
  const hoverFrom = (await flyoverOf(page)).progress_m;
  await page.mouse.move(pb2.xAt(pb2.length * 0.3), pb2.y);
  await sleep(page, 200);
  const readoutBox = page.locator('.kart3d-profile-readout');
  const readoutText = (await readoutBox.isVisible()) ? (await readoutBox.innerText()).trim() : '';
  check('hovering the profile with a mouse shows a readout of the distance and the height there (a comma, no time), and does not move the playhead', /^\d+(,\d)? km · -?\d+ m$/.test(readoutText) && (await flyoverOf(page)).progress_m === hoverFrom, JSON.stringify(readoutText));
  await page.mouse.move(5, 5);
  await sleep(page, 200);
  check('...and the readout goes when the pointer leaves', !(await readoutBox.isVisible()));
  const valueText = (await page.locator('.kart3d-profile').getAttribute('aria-valuetext')) ?? '';
  check('the slider\'s value text carries the height, with the Norwegian decimal comma', /^\d+(,\d)? km \/ \d+(,\d)? km, høyde -?\d+ m$/.test(valueText), valueText);

  // The toggle: the graph goes, the scrub bar stays, and it seeks like the graph. Exactly one slider all along.
  const hideButton = page.getByRole('button', { name: 'Skjul høydeprofil', exact: true });
  check('the profile is shown by default: its button says so (aria-expanded true) and there is one slider', (await hideButton.getAttribute('aria-expanded')) === 'true' && (await page.getByRole('slider').count()) === 1 && (await page.locator('.kart3d-profile canvas').isVisible()));
  const dockShown = (await page.locator('.kart3d-dock').boundingBox()).height;
  await hideButton.click();
  const showButton = page.getByRole('button', { name: 'Vis høydeprofil', exact: true });
  await sleep(page, 200);
  const dockHidden = (await page.locator('.kart3d-dock').boundingBox()).height;
  check('hidden: the button says so (aria-expanded false), the graph is gone, one slider (the scrub bar) is left, and the dock is lower', (await showButton.getAttribute('aria-expanded')) === 'false' && !(await page.locator('.kart3d-profile canvas').isVisible()) && (await page.getByRole('slider').count()) === 1 && (await page.getByRole('slider', { name: 'Posisjon langs ruta' }).count()) === 1 && dockHidden < dockShown - 20, JSON.stringify({ dockShown, dockHidden }));
  const bar = await page.locator('.kart3d-profile').boundingBox();
  const barX = (fraction) => bar.x + SCRUB_PAD + (bar.width - 2 * SCRUB_PAD) * fraction;
  const barY = bar.y + bar.height / 2;
  // The bar itself (not the slider element round it) is what a finger hits; and it is part of the one slider, which carries the
  // route's range and the playhead's value.
  const scrubBox = await page.locator('.kart3d-scrub').boundingBox();
  const slider = page.getByRole('slider');
  const now = await flyoverOf(page);
  const sliderNow = { min: await slider.getAttribute('aria-valuemin'), max: await slider.getAttribute('aria-valuemax'), value: await slider.getAttribute('aria-valuenow') };
  const sliderHoldsBar = await slider.evaluate((e) => e.classList.contains('kart3d-profile') && e.querySelector('.kart3d-scrub') !== null);
  check('the scrub bar is at least 44 px high, for a finger, and is part of the one slider, whose range is the route\'s length and whose value is the playhead', !!scrubBox && scrubBox.height >= 44 && sliderHoldsBar && sliderNow.min === '0' && sliderNow.max === String(Math.round(now.length_m)) && sliderNow.value === String(Math.round(now.progress_m)), JSON.stringify({ bar: scrubBox?.height, ...sliderNow, length: now.length_m, progress: now.progress_m }));
  await page.mouse.click(barX(0.25), barY);
  await sleep(page, 300);
  const barTap = await flyoverOf(page);
  check('hidden: a click on the scrub bar at 25 % moves the playhead there, and the camera with it', Math.abs(barTap.progress_m - pb2.length * 0.25) < pb2.length * 0.015 && !barTap.playing, `${barTap.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m`);
  await page.mouse.move(barX(0.2), barY);
  await page.mouse.down();
  await page.mouse.move(barX(0.5), barY, { steps: 8 });
  await page.mouse.move(barX(0.8), barY, { steps: 8 });
  const barReadout = (await readoutBox.isVisible()) ? (await readoutBox.innerText()).trim() : '';
  await page.mouse.up();
  await sleep(page, 300);
  const barDrag = await flyoverOf(page);
  check('hidden: a drag on the scrub bar from 20 % to 80 % ends at 80 % (with the readout over it while dragging)', Math.abs(barDrag.progress_m - pb2.length * 0.8) < pb2.length * 0.015 && /km/.test(barReadout), `${barDrag.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m, readout "${barReadout}"`);
  await page.locator('.kart3d-profile').focus();
  await page.keyboard.press('Home');
  await sleep(page, 150);
  const barHome = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('ArrowRight');
  await sleep(page, 150);
  const barStep = (await flyoverOf(page)).progress_m;
  check('hidden: the keyboard steps the scrub bar (Home to the start, ArrowRight 1 %)', barHome === 0 && Math.abs(barStep - pb2.length * 0.01) < 1, `${barHome} -> ${barStep.toFixed(0)}`);
  await page.screenshot({ path: join(OUT, '13b-profile-hidden.png') });
  await showButton.click();
  await sleep(page, 200);
  check('shown again: the graph is back, one slider, aria-expanded true', (await hideButton.getAttribute('aria-expanded')) === 'true' && (await page.locator('.kart3d-profile canvas').isVisible()) && (await page.getByRole('slider').count()) === 1);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // Hidden tab.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1500);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(page, 200);
  const hid = await flyoverOf(page);
  await sleep(page, 800);
  const hid2 = await flyoverOf(page);
  check('a hidden tab pauses the flyover, and it stays paused when the tab comes back', !hid.playing && hid2.progress_m === hid.progress_m, JSON.stringify({ playing: hid.playing }));
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(page, 500);
  check('...and it still stays paused until asked', !(await flyoverOf(page)).playing);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // End: the playhead reaches the end and stops.
  await page.evaluate(`${V}.setSpeed(8); ${V}.seek(${V}.getFlyover().length_m - 300); ${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: 15000 });
  const end = await flyoverOf(page);
  check('playing to the end stops there: ended, not playing, progress = length', end.ended && !end.playing && Math.abs(end.progress_m - end.length_m) < 1, JSON.stringify({ ended: end.ended, p: end.progress_m }));
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // «Vis hele ruta» while the flyover plays: it is the user moving the camera, so the camera is let go (the flyover plays on) and the whole route is shown.
  await page.evaluate(`${V}.setSpeed(1); ${V}.seek(1500); ${V}.play()`);
  await sleep(page, 1200);
  check('before «Vis hele ruta»: the flyover is playing', (await flyoverOf(page)).playing);
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await sleep(page, 300);
  const fitted = await flyoverOf(page);
  const fitAt = fitted.progress_m;
  await settle(page).catch(() => {});
  const afterFit = await flyoverOf(page);
  check('«Vis hele ruta» during playback lets go of the camera and the flyover plays on: playing, not following, the playhead moves, the marker moves', fitted.playing && fitted.following === false && afterFit.progress_m > fitAt + 20, JSON.stringify({ playing: fitted.playing, following: fitted.following, moved: afterFit.progress_m - fitAt }));
  check('...and the camera is at the whole-route view (the flyover did not pull it back)', await routeInView(page));
  check('...and «Følg» shows while the button says «Pause» (it is still playing)', (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 1 && (await page.getByRole('button', { name: 'Pause', exact: true }).count()) === 1);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();
  check('stop leaves the flyover following, and «Følg» gone', (await flyoverOf(page)).following === true && !(await page.getByRole('button', { name: 'Følg', exact: true }).isVisible()));

  // A second GPX dropped while the flyover plays: a clean start on the new route, nothing left over from the old one.
  await page.evaluate(`(() => {
    window.__raf = { scheduled: 0, ran: 0, cancelled: new Set(), live: new Set() };
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { window.__raf.scheduled++; const id = raf((t) => { window.__raf.live.delete(id); window.__raf.ran++; cb(t); }); window.__raf.live.add(id); return id; };
    window.cancelAnimationFrame = (id) => { window.__raf.live.delete(id); caf(id); };
  })()`);
  await page.evaluate(`${V}.setSpeed(1); ${V}.seek(800); ${V}.play()`);
  await sleep(page, 1500);
  const rafRate = async () => {
    const a = await page.evaluate('window.__raf.scheduled');
    await sleep(page, 2000);
    return ((await page.evaluate('window.__raf.scheduled')) - a) / 2;
  };
  const rateBefore = await rafRate();
  const introBefore = await introspect(page);
  const second = readFileSync(join(here, '../../test/fixtures/synthetic-bike-20km.gpx'), 'utf8');
  check('before the second drop: playing', (await flyoverOf(page)).playing);
  await dropFile(page, 'second.gpx', second);
  await waitNewRoute(page);
  await sleep(page, 150);
  const fresh = await flyoverOf(page);
  check('a second GPX dropped during playback: the flyover starts again from 0 on the new route, not playing', fresh.progress_m === 0 && !fresh.playing && fresh.hasRoute, JSON.stringify({ p: fresh.progress_m, playing: fresh.playing }));
  await settle(page).catch(() => {});
  check('...and the camera is at the whole-route view of the new route', await routeInView(page));
  const introAfter = await introspect(page);
  check('...and no layer, source or map listener was left behind or added', introAfter.layers === introBefore.layers && introAfter.sources === introBefore.sources && introAfter.listeners <= introBefore.listeners, JSON.stringify({ before: introBefore, after: introAfter }));
  await page.evaluate(`${V}.setSpeed(1); ${V}.play()`);
  await sleep(page, 1500);
  const rateAfter = await rafRate();
  const pending = await page.evaluate('window.__raf.live.size');
  check('...and playing the new route runs ONE frame loop: the frame callbacks per second are not more than 1.5 times those with the old route playing', rateAfter <= rateBefore * 1.5 + 2 && pending <= 3, `${rateBefore.toFixed(0)}/s before, ${rateAfter.toFixed(0)}/s after, ${pending} pending`);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  await noErrors('flyover run: no console errors, no page errors, no failed requests (cancelled tile requests excepted)', page, log);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 7
console.log('\n== 7. A gap in the route is a cut, never a flight across it ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  // Two straight stretches 1.7 km and 2.2 km, 5 km apart, with no height at any point (so the profile reads the terrain).
  const A = { lon: 10.15, lat0: 59.28, lat1: 59.295 }, B = { lon: 10.23, lat0: 59.335, lat1: 59.355 };
  await page.evaluate(({ A, B }) => {
    const line = (lon, a, b) => Array.from({ length: 41 }, (_, i) => [lon, a + ((b - a) * i) / 40, null]);
    window.kart3dDemo.viewer.setRoute({ version: 1, title: 'Two segments', segments: [{ coords: line(A.lon, A.lat0, A.lat1) }, { coords: line(B.lon, B.lat0, B.lat1) }] });
    window.__cuts = []; window.__samples = []; window.__fade = 0; window.__states = [];
    window.kart3dDemo.viewer.on('cut', (c) => window.__cuts.push(c));
    window.kart3dDemo.viewer.on('progress', (p) => { if (p.position) window.__samples.push(p.position); });
    window.kart3dDemo.viewer.on('state', (s) => window.__states.push(s.flyover));
    setInterval(() => { if (document.querySelector('.kart3d-fade.kart3d-fading')) window.__fade++; }, 25);
  }, { A, B });
  await settle(page).catch(() => {});
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  const prof = await page.evaluate(`(() => { const d = ${V}.getProfile().data; return { source: d.source, breaks: d.heights_m.filter((h) => h === null).length, length: d.length_m }; })()`);
  check('the profile has a break at the gap (one segment ends, the next begins) and its heights come from the terrain', prof.breaks === 1 && prof.source === 'terrain', JSON.stringify(prof));
  const flyLen = (await flyoverOf(page)).length_m;
  check('the route length is the two stretches added: the gap has no length', Math.abs(flyLen - (1668 + 2224)) < 40, `${flyLen.toFixed(0)} m`);
  await page.evaluate(`${V}.setSpeed(8); ${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: 40000 });
  const r = await page.evaluate(() => ({ cuts: window.__cuts, samples: window.__samples, fade: window.__fade, flyover: window.kart3dDemo.viewer.getFlyover() }));
  const onA = (p) => Math.abs(p[0] - A.lon) < 2e-4 && p[1] >= A.lat0 - 1e-4 && p[1] <= A.lat1 + 1e-4;
  const onB = (p) => Math.abs(p[0] - B.lon) < 2e-4 && p[1] >= B.lat0 - 1e-4 && p[1] <= B.lat1 + 1e-4;
  const offLine = r.samples.filter((p) => !onA(p) && !onB(p));
  check('one cut event, at the end of the first stretch, with a fade time', r.cuts.length === 1 && Math.abs(r.cuts[0].at_m - 1668) < 40 && r.cuts[0].duration_ms > 0, JSON.stringify(r.cuts));
  check('the playhead was never between the stretches: every one of the progress positions is on one of the two lines', r.samples.length > 30 && offLine.length === 0 && r.samples.some(onA) && r.samples.some(onB), `${r.samples.length} samples, ${offLine.length} off the lines`);
  check('the fade was shown during the cut', r.fade >= 5, `${r.fade} polls (25 ms each)`);
  check('the walked line is two lines, one per segment, when it is over', await page.evaluate(`${MAP}.getSource('kart3d-route-walked').serialize().data.features[0].geometry.coordinates.length`) === 2);
  check('it played on after the cut to the end of the second stretch', r.flyover.ended && Math.abs(r.flyover.progress_m - flyLen) < 1);
  await noErrors('cut run: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 8
console.log('\n== 8. Destroy leaves nothing behind; opening and closing the viewer ten times does not leak ==');
{
  const init = () => {
    // Live event listeners (add minus remove, per target, type, capture and function), pending frame callbacks, and every WebGL context.
    // Listeners still registered on something that is still alive: the window, the document, other non-node
    // targets, and nodes that are in the page. Listeners on an element that was taken out of the page go with it.
    const registry = new WeakMap();
    const targets = new Set();
    const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
    const key = (type, opts) => `${type}|${typeof opts === 'boolean' ? opts : !!(opts && opts.capture)}`;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (fn) { let m = registry.get(this); if (!m) { registry.set(this, (m = new Map())); targets.add(this); } const k = key(type, opts); let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(fn); }
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      registry.get(this)?.get(key(type, opts))?.delete(fn);
      return remove.call(this, type, fn, opts);
    };
    window.__live = () => { let n = 0; for (const t of targets) if (!(t instanceof Node) || t.isConnected) for (const set of registry.get(t).values()) n += set.size; return n; };
    const pending = new Set(); let calls = 0;
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { calls++; const id = raf((t) => { pending.delete(id); cb(t); }); pending.add(id); return id; };
    window.cancelAnimationFrame = (id) => { pending.delete(id); caf(id); };
    window.__raf = { pending: () => pending.size, calls: () => calls };
    window.__gl = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const c = getContext.call(this, kind, ...rest); if (c && /webgl/.test(kind) && !window.__gl.some((g) => g.gl === c)) window.__gl.push({ canvas: this, gl: c }); return c; };
  };
  const { browser, page, log } = await launch({ init });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await readyWithRoute(page);
  await sleep(page, 1500);
  const snapshot = () => page.evaluate(() => ({
    live: window.__live(), pendingRaf: window.__raf.pending(),
    canvases: document.querySelectorAll('canvas.maplibregl-canvas').length, maps: document.querySelectorAll('.maplibregl-map').length,
    ui: document.querySelectorAll('.kart3d-ui').length, profiles: document.querySelectorAll('.kart3d-profile').length,
    glLive: window.__gl.filter((g) => !g.gl.isContextLost()).length, glAll: window.__gl.length,
  }));
  const base = await snapshot();
  const rafBefore = await page.evaluate(() => window.__raf.calls());
  await sleep(page, 1000);
  const idleRate = (await page.evaluate(() => window.__raf.calls())) - rafBefore;

  // One destroy while playing, looked at closely.
  const one = await page.evaluate(async () => {
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:400px;z-index:1'; document.body.append(host);
    const v = window.kart3dDemo.createRouteViewer(host, { route: window.kart3dDemo.viewer.getRoute() });
    await new Promise((r) => (v.getState().ready ? r() : v.on('state', (s) => s.ready && r())));
    v.play(); await new Promise((r) => setTimeout(r, 1500));
    const playing = v.getFlyover().playing;
    v.destroy(); host.remove();
    const calls0 = window.__raf.calls();
    await new Promise((r) => setTimeout(r, 1200));
    let threw = null;
    try { v.destroy(); v.play(); v.pause(); v.seek(10); v.stop(); v.setSpeed(2); v.setRoute(null); v.setBasemap('topo'); v.fit([10, 59, 11, 60]); } catch (e) { threw = String(e); }
    return { playing, rafAfter: window.__raf.calls() - calls0, pending: window.__raf.pending(), threw };
  });
  check('destroy while playing: it was playing, the loop is gone (no pending frame, no frame requested by it afterwards), and calls on the dead viewer do not throw', one.playing && one.threw === null && one.rafAfter <= Math.max(2, Math.round(idleRate * 1.2)), JSON.stringify({ ...one, idleRate }));

  const cycles = await page.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 10; i++) {
      const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:400px;z-index:1'; document.body.append(host);
      const v = window.kart3dDemo.createRouteViewer(host, { route: window.kart3dDemo.viewer.getRoute() });
      await new Promise((r) => (v.getState().ready ? r() : v.on('state', (s) => s.ready && r())));
      v.play(); await new Promise((r) => setTimeout(r, 500));
      v.destroy(); host.remove();
      out.push(i);
    }
    return out.length;
  });
  await sleep(page, 1500);
  const end = await snapshot();
  check('ten viewers opened (playing) and closed', cycles === 10);
  check('ten open/close cycles leave no map, canvas, interface or profile behind', end.canvases === base.canvases && end.maps === base.maps && end.ui === base.ui && end.profiles === base.profiles, JSON.stringify({ base, end }));
  check('ten open/close cycles: the number of live event listeners on the page is the same as before', end.live === base.live, `${base.live} -> ${end.live}`);
  check('ten open/close cycles: no frame callback is left pending', end.pendingRaf <= base.pendingRaf, `${base.pendingRaf} -> ${end.pendingRaf}`);
  check('ten open/close cycles: every WebGL context the ten viewers made has been released (lost), so no contexts pile up', end.glLive === base.glLive, `live ${base.glLive} -> ${end.glLive}, made ${end.glAll - base.glAll}`);
  await noErrors('open/close run: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 9
console.log('\n== 9. Terrain host blocked: the flyover still plays, flat ==');
{
  const { browser, page, log } = await startPage({ block: '**://tiles.mapterhorn.com/**' });
  await waitState(page, (s) => s.terrain === 'unavailable', 45000).catch(() => {});
  await readyWithRoute(page, { terrain: false });
  await page.waitForFunction(`${V}.getProfile().status === 'unavailable'`, null, { timeout: 30000 }).catch(() => {});
  const prof = await page.evaluate(`${V}.getProfile()`);
  const note = (await page.locator('.kart3d-profile-note').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('no terrain tiles for the profile: «unavailable», no data, one small note, no canvas, no error box', prof.status === 'unavailable' && prof.data === null && note.includes('Høydeprofilen er ikke tilgjengelig') && !(await page.locator('.kart3d-profile canvas').isVisible()) && !(await page.locator('#demo-error').isVisible()), `${prof.status} "${note}"`);
  // Seeking does not depend on the profile: the scrub bar stands in, with the same slider role, keys and drag.
  const blocked = page.locator('.kart3d-profile');
  check('no heights: the scrub bar stands in: one slider, with the route\'s length as its range, not disabled', (await page.getByRole('slider').count()) === 1 && (await blocked.getAttribute('aria-valuemax')) === String(Math.round((await flyoverOf(page)).length_m)) && (await blocked.getAttribute('aria-disabled')) === 'false');
  const blockedBar = await blocked.boundingBox();
  await page.mouse.click(blockedBar.x + SCRUB_PAD + (blockedBar.width - 2 * SCRUB_PAD) * 0.5, blockedBar.y + blockedBar.height / 2);
  await sleep(page, 300);
  const blockedSeek = await flyoverOf(page);
  check('no heights, terrain host blocked: a click on the scrub bar at 50 % seeks there', Math.abs(blockedSeek.progress_m / blockedSeek.length_m - 0.5) < 0.02, `${(blockedSeek.progress_m / blockedSeek.length_m).toFixed(3)}`);
  await blocked.focus();
  await page.keyboard.press('Home');
  await sleep(page, 200);
  check('...and the keyboard steps it (Home goes to the start)', (await flyoverOf(page)).progress_m === 0);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 3500);
  const fly = await flyoverOf(page);
  const cam = await page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); const f = ${V}.getFlyover(); return { off: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), pitch: m.getPitch(), zoom: m.getZoom(), mode: ${V}.getState().mode }; })()`);
  check('flat flight: it plays (progress grows), the map is in 2D at pitch 0 centred on the playhead', fly.playing && fly.progress_m > 50 && cam.mode === '2d' && cam.pitch === 0 && cam.off < 40, JSON.stringify({ p: fly.progress_m, ...cam }));
  await page.screenshot({ path: join(OUT, '14-flat-flight.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  // A route that has heights gets its profile from them, even with the terrain host blocked.
  await page.evaluate(`${V}.setRoute({ version: 1, title: 'With heights', segments: [{ coords: Array.from({ length: 200 }, (_, i) => [10.15 + i * 0.0003, 59.28 + Math.sin(i / 20) * 0.003, 2000 + 469 * Math.sin(i / 15)]) }] })`);
  await settle(page).catch(() => {});
  const own = await page.evaluate(`({ status: ${V}.getProfile().status, source: ${V}.getProfile().data && ${V}.getProfile().data.source })`);
  check('with the host blocked, a route whose points all have heights still shows its profile, from those heights', own.status === 'ready' && own.source === 'route' && (await page.locator('.kart3d-profile canvas').isVisible()), JSON.stringify(own));
  // The heights are above 1000 m: «2469 m» is wider than the least room at the left, so the plot starts further in, and the label is
  // whole (no ink in the canvas's first pixel column, where a label that began left of the canvas would show).
  const wide = await profileBox(page);
  const inkAtEdge = await page.evaluate(() => {
    const c = document.querySelector('.kart3d-profile canvas');
    const px = c.getContext('2d').getImageData(0, 0, 1, c.height).data;
    return Array.from({ length: c.height }, (_, i) => px[i * 4 + 3]).filter((a) => a > 0).length;
  });
  check('heights above 1000 m: the plot starts further in than the least room, and no height label is cut off at the left edge', wide.left > PROFILE_PAD.left && inkAtEdge === 0, `plot at ${wide.left} px, ${inkAtEdge} inked pixels in the first column`);
  await page.mouse.click(wide.xAt(wide.length * 0.5), wide.y);
  await sleep(page, 300);
  const seeked = await flyoverOf(page);
  check('flat: a click on the profile still seeks, and the camera goes there', Math.abs(seeked.progress_m / seeked.length_m - 0.5) < 0.02, `${(seeked.progress_m / seeked.length_m).toFixed(3)}`);
  check('blocked run: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 10
console.log('\n== 10. WebGL context lost ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2000);
  const lost = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.maplibregl-canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const ext = gl.getExtension('WEBGL_lose_context');
    window.__ext = ext;
    ext.loseContext();
    return !!ext;
  });
  check('the browser lets the page lose the context on purpose (WEBGL_lose_context)', lost);
  await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
  await sleep(page, 400);
  const s = await state(page);
  const msg = (await page.locator('.kart3d-status').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('a lost context shows a plain message in the interface (error code webgl_lost), and the flyover is paused', s.error?.code === 'webgl_lost' && (await page.locator('.kart3d-status').isVisible()) && msg.includes('Kartet mistet kontakten') && !(await flyoverOf(page)).playing, `${msg} | ${JSON.stringify(s.error)}`);
  const playLost = page.getByRole('button', { name: 'Spill av', exact: true });
  check('while the context is lost «Spill av» is disabled (it cannot play), and so is a click on the profile', (await playLost.isDisabled()) && (await playLost.count()) === 1);
  const lostAt = (await flyoverOf(page)).progress_m;
  const pbl = await profileBox(page).catch(() => null);
  if (pbl) await page.mouse.click(pbl.xAt(pbl.length * 0.8), pbl.y);
  await sleep(page, 300);
  check('...a click on the profile while lost does not move the playhead', Math.abs((await flyoverOf(page)).progress_m - lostAt) < 0.5, `${lostAt.toFixed(0)}`);
  const credits = await creditsOk(page);
  check('credits are still shown while the context is lost', credits.ok, credits.text);
  await page.screenshot({ path: join(OUT, '15-webgl_lost.png') });
  await page.evaluate(`${V}.play(); ${V}.pause(); ${V}.seek(500); ${V}.stop()`);
  check('asking the viewer for things while the context is lost does not throw', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await page.evaluate(() => window.__ext.restoreContext());
  await waitState(page, (st) => !st.error, 15000).catch(() => {});
  const back = await state(page);
  check('when the browser gives the context back the message goes', !back.error, JSON.stringify(back.error));
  await sleep(page, 1500);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2500);
  const again = await flyoverOf(page);
  check('and the flyover plays again after the restore', again.playing && again.progress_m > 50, `progress ${again.progress_m.toFixed(0)}`);
  await page.screenshot({ path: join(OUT, '16-webgl-restored.png') });
  check('lost-context run: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// What is DRAWN after a restore, in 3D on terrain, in both themes. The state, the style and the paint values can all be right while
// the map is not: MapLibre drapes a restored terrain with the lost context's textures unless the viewer makes the terrain anew.
for (const [theme, want] of [['dark', { bg: '#141a26', sky: '#0b1220', raster: 0.62 }], ['light', { bg: '#dfe6ea', sky: '#9ec8f0', raster: 1 }]]) {
  const { browser, page, log } = await startPage({}, `${URL_}?theme=${theme}`);
  await readyWithRoute(page);
  const shoot = async () => `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
  // Two screenshots: the share of pixels that differ, and how many are of the route's red in each.
  const compare = (a, b) =>
    page.evaluate(async (urls) => {
      const [x, y] = await Promise.all(urls.map(async (url) => {
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      }));
      const red = (d, i) => d[i] > 180 && d[i + 1] < 100 && d[i + 2] < 110;
      let differ = 0, redBefore = 0, redAfter = 0;
      for (let i = 0; i < x.length; i += 4) {
        if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 32) differ++;
        if (red(x, i)) redBefore++;
        if (red(y, i)) redAfter++;
      }
      return { share: differ / (x.length / 4), redBefore, redAfter };
    }, [a, b]);
  // The walk has no heights: the profile's graph and the card's figures come from the elevation tiles, and may arrive last.
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  await settle(page);
  const before = await shoot();
  await page.evaluate(`${MAP}.once('style.load', () => { window.__restyled = true; });
    window.__ext = ${MAP}.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context'); window.__ext.loseContext();`);
  await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
  await page.evaluate(() => window.__ext.restoreContext());
  await page.waitForFunction('window.__restyled === true', null, { timeout: 15000 }).catch(onTimeout());
  await settle(page).catch(() => {});
  // The tiles come back one by one: look until the picture is the one from before, for at most 15 s.
  const same = (d) => d.share < 0.02 && d.redBefore > 100 && d.redAfter > d.redBefore * 0.8;
  let drawn = await compare(before, await shoot());
  for (let i = 0; i < 30 && !same(drawn); i++) {
    await sleep(page, 500);
    drawn = await compare(before, await shoot());
  }
  await page.screenshot({ path: join(OUT, `16b-webgl-restored-${theme}.png`) });
  check(`${theme}, 3D: after a restored context the basemap and the route lines are drawn as before (pixels)`, same(drawn), `${(drawn.share * 100).toFixed(1)} % of the pixels differ, route red ${drawn.redBefore} -> ${drawn.redAfter}`);
  const look = await page.evaluate(`(() => {
    const m = ${MAP};
    return { bg: m.getPaintProperty('kart3d-background', 'background-color'), sky: m.getSky()['sky-color'], raster: m.getPaintProperty('kart3d-basemap-topo', 'raster-brightness-max'), basemap: m.getLayoutProperty('kart3d-basemap-topo', 'visibility'), terrain: m.getTerrain()?.source ?? null };
  })()`);
  const route = await routeDrawn(page);
  const after = await state(page);
  check(`${theme}, 3D: ...and the style has the basemap, the route lines, the terrain and the theme's paint`, !after.error && after.mode === '3d' && after.theme === theme && route.ok && look.basemap === 'visible' && look.terrain === 'kart3d-terrain' && look.bg === want.bg && look.sky === want.sky && look.raster === want.raster, JSON.stringify({ look, route, state: after }));
  await noErrors(`${theme}, 3D, a restored context: no page errors and no console errors`, page, log);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 11
console.log('\n== 11. The drive preset, chosen with the demo\'s «Type tur» selector ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  const medianBack = async () => {
    const cams = (await page.evaluate('window.__cam.filter((s) => s.playing)')).map((s) => s.back).sort((a, b) => a - b);
    return { n: cams.length, median: cams[Math.floor(cams.length / 2)] ?? NaN };
  };
  const flyFor = async (ms) => {
    await page.evaluate(`${V}.seek(300); ${V}.setSpeed(1)`);
    await startCamSampler(page);
    await page.evaluate(`${V}.play()`);
    await sleep(page, ms);
    await page.evaluate(`${V}.pause()`);
    await stopCamSampler(page);
    return medianBack();
  };
  const foot = await flyFor(4000);
  check('with «Som i filen» the route has no activity and the camera is the foot preset: about 350 m behind', (await page.evaluate(`${V}.getRoute().activity`)) === undefined && foot.n >= 20 && Math.abs(foot.median - 350) < 60, `${foot.median.toFixed(0)} m behind over ${foot.n} samples`);
  // «Type tur» is in the dialog: opened, set, and closed again with Escape (a change of trip type does not close it by itself).
  await openRouteDialog(page);
  await page.locator('#activity').selectOption('drive');
  await page.waitForFunction(`${V}.getRoute().activity === 'drive'`, null, { timeout: 10000 });
  check('choosing a trip type leaves the dialog open (no new route was shown)', await page.locator('#demo-dialog').isVisible());
  await page.keyboard.press('Escape');
  await settle(page).catch(() => {});
  const drive = await flyFor(4000);
  check('choosing «Bil» sets route.activity = drive, and the drive preset is applied: the camera is clearly further back (about 900 m and more) than the foot preset\'s 350 m', drive.n >= 20 && drive.median > 700 && drive.median > foot.median * 2, `${drive.median.toFixed(0)} m behind (foot ${foot.median.toFixed(0)}) over ${drive.n} samples`);
  await openRouteDialog(page);
  await page.locator('#activity').selectOption('');
  await page.keyboard.press('Escape');
  await settle(page).catch(() => {});
  const foot2 = await flyFor(3000);
  check('...and back on «Som i filen» it is the foot preset again', foot2.n >= 15 && Math.abs(foot2.median - 350) < 60, `${foot2.median.toFixed(0)} m behind`);
  await noErrors('drive preset run: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 12
console.log('\n== 12. A phone: 390 x 844 at DPR 3, terrain host blocked so the status line shows ==');
{
  const size = { width: 390, height: 844 };
  const { browser, page, log } = await startPage({ size, dpr: 3, mobile: true, block: '**://tiles.mapterhorn.com/**' });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 }).catch(() => {});
  const probe = await layoutProbe(page);
  const rects = probe.rects;
  const credits = await creditsOk(page, size);
  check('phone: the credits are in view, readable, and nothing is on top of them (centre and corners)', credits.ok, credits.text);
  check('phone: the rail is one column (every button above the next, one x) and all of it is inside the screen width', !!rects.rail && probe.railColumns === 1 && rects.rail.r <= 390 + 0.5, JSON.stringify({ rail: rects.rail, columns: probe.railColumns }));
  check('phone: the dock is one row of controls under the profile (play, stop and speed at one height)', !!rects.dock && probe.dockRow.length === 3 && Math.max(...probe.dockRow) - Math.min(...probe.dockRow) < 2, JSON.stringify(probe.dockRow));
  check('phone: the status line is shown, and does not overlap the rail, the dock or the credits', !!rects.status && probe.overlaps.length === 0, JSON.stringify({ status: rects.status, overlaps: probe.overlaps }));
  check('phone: the rail buttons and the dock buttons are not covered by anything else, and the status line takes no pointer event', probe.coveredControls.length === 0 && probe.statusInert === true, JSON.stringify({ covered: probe.coveredControls, statusInert: probe.statusInert }));
  check('phone: the profile is shown, in the dock above the credits (its bottom is not below the credits\' top)', !!rects.profile && !!rects.credits && rects.profile.b <= rects.credits.y + 0.5 && rects.profile.y >= rects.dock.y, JSON.stringify({ profileBottom: rects.profile && rects.profile.b, creditsTop: rects.credits && rects.credits.y }));
  check('phone: the profile is not covered by the demo\'s own panel, and fits the width', probe.profileFree === true && !!rects.profile && rects.profile.r <= 390 + 0.5, JSON.stringify({ free: probe.profileFree, profile: rects.profile, panel: rects.panel }));
  // Target size is for what a thumb presses: the buttons. The credit links are inline text in a line of credits, which the
  // 44 px rule excepts; that is a decision (they stay as small as the credits' text), not an oversight.
  check('phone: no zoom buttons on a touch screen (a pinch zooms), and no target under 44 x 44 px', !probe.zoomShown && probe.small.length === 0, JSON.stringify({ zoom: probe.zoomShown, small: probe.small }));
  // A drag that starts on the status line moves the map (it has nothing to press, so it is not in the way).
  if (rects.status) {
    const from = { x: rects.status.x + rects.status.w / 2, y: rects.status.y + rects.status.h / 2 };
    const before = await page.evaluate(`${MAP}.getCenter().toArray()`);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 60, from.y + 120, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.evaluate(`${MAP}.getCenter().toArray()`);
    check('phone: a drag that starts on the status line moves the map', Math.abs(after[0] - before[0]) + Math.abs(after[1] - before[1]) > 1e-4, JSON.stringify({ before, after }));
    await page.evaluate(`${V}.fitRoute()`);
    await settle(page).catch(() => {});
  }
  await page.screenshot({ path: join(OUT, '17-phone-390x844.png') });
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2500);
  check('phone: the flyover plays, and the profile marker follows it', (await flyoverOf(page)).playing && Number(await page.locator('.kart3d-profile').getAttribute('aria-valuenow')) > 50);
  await page.screenshot({ path: join(OUT, '18-phone-flyover.png') });
  check('phone run: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 13
console.log('\n== 13. ?hud=1 shows rolling frame times and covers nothing ==');
for (const [label, size, mobile] of [['desktop', { width: W, height: H }, false], ['phone 390 x 844', { width: 390, height: 844 }, true]]) {
  const { browser, page, log } = await launch({ size, mobile, dpr: mobile ? 3 : DPR });
  await page.goto(`${URL_}?hud=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  // Only a timeout is let through (the readout is checked below); any other failure of the wait is a failure of the run.
  await page.waitForFunction(() => /frame avg \d+\.\d ms · p95 \d+\.\d ms · >33 ms \d+\.\d %/.test(document.getElementById('demo-hud')?.textContent ?? ''), null, { timeout: 10000 }).catch(onTimeout(undefined));
  const hud = await page.evaluate(() => {
    const e = document.getElementById('demo-hud');
    if (!e) return null;
    const b = e.getBoundingClientRect();
    const overlaps = ['.kart3d-rail', '.kart3d-status', '.kart3d-dock', '.kart3d-follow', '.kart3d-credits', '.demo-bar', '#map'].flatMap((sel) =>
      [...document.querySelectorAll(sel)].filter((o) => !o.hidden && o.getBoundingClientRect().width > 0).filter((o) => {
        const r = o.getBoundingClientRect();
        return r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y;
      }).map(() => sel),
    );
    return { text: e.textContent, inView: b.x >= 0 && b.right <= innerWidth && b.y >= 0 && b.bottom <= innerHeight, overlaps };
  });
  check(`hud (${label}): shown with average, p95 and the share of slow frames`, !!hud && /frame avg [\d.]+ ms · p95 [\d.]+ ms · >33 ms [\d.]+ %/.test(hud.text), hud?.text);
  check(`hud (${label}): inside the screen, and not on top of the rail, status, dock, credits, the app bar or the viewer's box at all (it is a strip between them)`, !!hud && hud.inView && hud.overlaps.length === 0, JSON.stringify(hud));
  const credits = await creditsOk(page, size);
  check(`hud (${label}): the credits are still shown and not covered`, credits.ok, credits.text);
  check(`hud (${label}): no page errors`, log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}
// ------------------------------------------------------------------------------------------- run 14
console.log('\n== 14. The shell (rail, dock, status line, «Følg»): nothing overlaps, targets are 44 px on touch, popovers stay inside ==');
// Every vertex of the route, as the map projects it now: how many are off the viewer, how many are under the rail, the dock, the
// credits or the route card (`bad` is the sum, 0 when the whole route is on the map and clear of the interface), and how many there are.
const routeUnderShell = (page) =>
  page.evaluate(`(() => {
    const root = document.querySelector('.kart3d-root').getBoundingClientRect();
    const covers = ['.kart3d-rail', '.kart3d-dock', '.kart3d-credits', '.kart3d-card'].map((s) => document.querySelector(s)).filter((e) => e && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
    let total = 0, off = 0, under = 0;
    for (const s of ${V}.getRoute().segments) for (const p of s.coords) {
      total++;
      const q = ${MAP}.project([p[0], p[1]]);
      const x = root.x + q.x, y = root.y + q.y;
      if (!(x >= root.x && x <= root.right && y >= root.y && y <= root.bottom)) off++;
      else if (covers.some((c) => x > c.x && x < c.right && y > c.y && y < c.bottom)) under++;
    }
    return { total, off, under, bad: off + under };
  })()`);
const SHELL_SIZES = [
  { name: '360 x 640', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '390 x 844', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
  // The viewer's box is 844 x 390: the window is the demo's 48 px app bar taller. (In a window of 844 x 390 the viewer is 342 px high,
  // and with the profile shown the rail's two columns meet the dock's corner by 6 px: seen in the Chrome run of phase 6, a library
  // layout limit in a very short box that is reported, not hidden here. Run 17 covers that window for what the demo draws.)
  { name: '844 x 390 viewer (landscape phone, under the demo\'s app bar)', size: { width: 844, height: 438 }, mobile: true, dpr: 3 },
  { name: '1280 x 800 (mouse)', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'a 600 x 400 box in a large window', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [600, 400] },
  { name: 'a 320 x 480 box in a large window', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [320, 480] },
];
for (const { name, size, mobile, dpr, box } of SHELL_SIZES) {
  const tag = `shell at ${name}`;
  // On the screens the elevation tiles are held back for a few seconds, so the profile is still loading when the opening view is
  // made and for a while after: the view is looked at while it loads and again when it is ready, never touched in between.
  const { browser, page, log } = await launch({ size, mobile, dpr, delay: box ? null : '**://tiles.mapterhorn.com/**' });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  if (box) {
    // The viewer in a box of its own: the container queries follow the box, not the window.
    // The box is made after the viewer, so its view is made again with «Vis hele ruta» below.
    await boxViewer(page, box);
  }
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  if (!box) {
    // The example has heights of its own: its profile is ready at once. The view it opened on, untouched.
    await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
    const opened = await routeUnderShell(page);
    check(`${tag}: the untouched opening view (a route with its own heights) has the whole route clear of the interface (every vertex)`, opened.bad === 0, JSON.stringify(opened));
    // The same route without heights: its profile has to wait for the elevation tiles. `setRoute` fits the new route when it is
    // set, which is the moment the profile is loading; the view is looked at then and again once the profile is ready.
    await page.evaluate(`(() => { const r = ${V}.getRoute(); ${V}.setRoute({ ...r, eleSource: undefined, segments: r.segments.map((s) => ({ ...s, coords: s.coords.map((c) => [c[0], c[1], null]) })) }); })()`);
    await page.waitForFunction(`${V}.getProfile().status === 'loading'`, null, { timeout: 20000 }).catch(() => {});
    const loadingStatus = await page.evaluate(`${V}.getProfile().status`);
    const whileLoading = await layoutProbe(page);
    const routeLoading = await routeUnderShell(page);
    check(`${tag}: the untouched view of a route whose profile is still loading has the whole route clear of the interface (every vertex)`, loadingStatus === 'loading' && routeLoading.bad === 0, JSON.stringify({ profile: loadingStatus, ...routeLoading }));
    await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 60000 });
    await page.waitForTimeout(400);
    const whenReady = await layoutProbe(page);
    const routeReady = await routeUnderShell(page);
    check(`${tag}: the same untouched view, once the profile is ready, still has the whole route clear (every vertex)`, routeReady.bad === 0, JSON.stringify(routeReady));
    check(`${tag}: the dock is as tall while the profile loads as when it is ready (the canvas's place is kept), so nothing is refitted`, !!whileLoading.rects.dock && !!whenReady.rects.dock && Math.abs(whileLoading.rects.dock.h - whenReady.rects.dock.h) <= 1, JSON.stringify({ loading: whileLoading.rects.dock && whileLoading.rects.dock.h, ready: whenReady.rects.dock && whenReady.rects.dock.h }));
  }
  await page.evaluate(`${V}.fitRoute()`);
  await settle(page).catch(() => {});
  const still = await layoutProbe(page);
  check(`${tag}: no two of rail, dock, status, credits, card slot and «Følg» overlap, and none is outside the viewer`, still.overlaps.length === 0 && still.outside.length === 0, JSON.stringify({ overlaps: still.overlaps, outside: still.outside, rects: still.rects }));
  check(`${tag}: ${mobile ? 'every button is at least 44 x 44 px on touch' : 'the buttons are laid out'} and none is covered`, (!mobile || still.small.length === 0) && still.coveredControls.length === 0, JSON.stringify({ small: still.small, covered: still.coveredControls }));
  check(`${tag}: zoom buttons ${mobile ? 'are not there on touch (a pinch zooms)' : 'are there with a mouse'}`, still.zoomShown === !mobile, String(still.zoomShown));
  const afterFit = await routeUnderShell(page);
  check(`${tag}: «Vis hele ruta» puts the whole route (every vertex) in the part of the map the interface does not cover`, afterFit.bad === 0, JSON.stringify(afterFit));
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await settle(page).catch(() => {});
  const afterPan = await routeUnderShell(page);
  check(`${tag}: after panning away, «Vis hele ruta» again clears the interface`, afterPan.bad === 0, JSON.stringify(afterPan));
  await page.screenshot({ path: join(OUT, `19-shell-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });
  // The profile: shown by default, except in a short viewer (under 420 px high), where it starts hidden. The toggle changes the dock's
  // height, there is one slider either way, and «Vis hele ruta» measures the dock as it is then (it does not refit by itself).
  // (The boxes are made after the viewer, which opened in the whole window: it started shown. Short is judged at mount.)
  const startsHidden = !box && (await page.locator('#map').boundingBox()).height < 420; // the viewer's own height: the window less the demo's bar
  const profileToggle = page.getByRole('button', { name: /høydeprofil$/ });
  check(`${tag}: the profile starts ${startsHidden ? 'hidden (a short viewer)' : 'shown'}, with one slider and a button that says so`, (await profileToggle.getAttribute('aria-expanded')) === String(!startsHidden) && (await page.locator('.kart3d-profile canvas').isVisible()) === !startsHidden && (await page.getByRole('slider').count()) === 1);
  const dockBeforeToggle = still.rects.dock.h;
  await profileToggle.click();
  await page.evaluate(`${V}.fitRoute()`);
  await settle(page).catch(() => {});
  const toggled = await layoutProbe(page);
  const toggledFit = await routeUnderShell(page);
  check(`${tag}: after the profile is ${startsHidden ? 'shown' : 'hidden'} the dock is ${startsHidden ? 'taller' : 'lower'}, one slider is left, nothing overlaps, and «Vis hele ruta» clears the dock as it is now`, (startsHidden ? toggled.rects.dock.h > dockBeforeToggle + 20 : toggled.rects.dock.h < dockBeforeToggle - 20) && (await page.getByRole('slider').count()) === 1 && toggled.overlaps.length === 0 && toggled.outside.length === 0 && (!mobile || toggled.small.length === 0) && toggledFit.bad === 0, JSON.stringify({ before: dockBeforeToggle, after: toggled.rects.dock.h, overlaps: toggled.overlaps, small: toggled.small, route: toggledFit }));
  await profileToggle.click();
  await page.evaluate(`${V}.fitRoute()`);
  await settle(page).catch(() => {});
  for (const [button, popover] of [[layersButton(page), 'Kartlag'], [speedButton(page), 'Hastighet']]) {
    await button.click();
    const open = await layoutProbe(page);
    check(`${tag}: the ${popover} list opens, inside the viewer, and the shell still does not overlap`, open.popovers.length === 1 && open.popovers[0] === true && open.overlaps.length === 0 && (!mobile || open.small.length === 0), JSON.stringify({ popovers: open.popovers, overlaps: open.overlaps, small: open.small }));
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1800);
  const playing = await layoutProbe(page);
  check(`${tag}: while playing, still no overlap and no hidden control`, playing.overlaps.length === 0 && playing.outside.length === 0 && playing.coveredControls.length === 0, JSON.stringify({ overlaps: playing.overlaps, outside: playing.outside, covered: playing.coveredControls }));
  await page.getByRole('button', { name: 'Nord opp', exact: true }).click();
  await sleep(page, 300);
  const paused = await layoutProbe(page);
  check(`${tag}: camera let go by the user, «Følg» is shown and overlaps nothing`, !!paused.rects.follow && paused.overlaps.length === 0 && paused.outside.length === 0 && paused.coveredControls.length === 0, JSON.stringify({ follow: paused.rects.follow, overlaps: paused.overlaps, covered: paused.coveredControls }));
  await noErrors(`${tag}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}

// The behaviour of the rail's controls and the lists, once, at the phone size.
{
  const { browser, page, log } = await launch({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  const popoverOpen = () => page.evaluate(() => [...document.querySelectorAll('.kart3d-popover')].filter((p) => !p.hidden).length);
  const active = () => page.evaluate(() => `${document.activeElement?.className ?? ''} ${document.activeElement?.dataset?.value ?? ''}`.trim());
  // Lists: Escape closes and gives the focus back; a press outside closes; a choice closes; the arrow keys move.
  await layersButton(page).click();
  check('lists: «Kartlag» opens on a press, and the button says so (aria-expanded)', (await popoverOpen()) === 1 && (await layersButton(page).getAttribute('aria-expanded')) === 'true');
  const startFocus = await active();
  await page.keyboard.press('ArrowDown');
  const afterDown = await active();
  check('lists: the arrow keys move between the choices', /kart3d-menuitem/.test(startFocus) && afterDown !== startFocus && /kart3d-menuitem/.test(afterDown), `${startFocus} -> ${afterDown}`);
  await page.keyboard.press('Escape');
  check('lists: Escape closes the list and the focus is back on its button', (await popoverOpen()) === 0 && /kart3d-layers/.test(await active()), await active());
  await layersButton(page).click();
  await page.mouse.click(20, 400);
  check('lists: a press outside the list closes it', (await popoverOpen()) === 0);
  await layersButton(page).click();
  await page.getByRole('menuitemradio', { name: BASEMAP_NAMES.toporaster, exact: true }).click();
  await settle(page).catch(() => {});
  check('lists: a choice closes the list and takes effect', (await popoverOpen()) === 0 && (await state(page)).basemap === 'toporaster');
  await chooseBasemap(page, 'topo');
  // The compass needle shows the bearing at all times, a press turns north up and keeps the tilt.
  const needle = () => page.evaluate(() => document.querySelector('.kart3d-needle').style.transform);
  await page.evaluate(`${MAP}.jumpTo({ bearing: 40, pitch: 55 })`);
  await sleep(page, 200);
  check('compass: the needle turns against the bearing (rotate(-40deg) at bearing 40)', (await needle()) === 'rotate(-40deg)', await needle());
  await page.getByRole('button', { name: 'Nord opp', exact: true }).click();
  await settle(page).catch(() => {});
  const north = await introspect(page);
  check('compass: a press turns north up and keeps the tilt', Math.abs(north.bearing) < 0.5 && Math.abs(north.pitch - 55) < 1, `bearing ${north.bearing.toFixed(1)} pitch ${north.pitch.toFixed(1)}`);
  // The needle follows the bearing during a flyover too (the camera turns with the route).
  await page.evaluate(`${V}.setSpeed(8); ${V}.seek(0); ${V}.play()`); // 8x is the ground speed the old 4x had: the bearing turns as far in 4 s
  const samples = [];
  for (let i = 0; i < 8; i++) {
    await sleep(page, 500);
    const [shown, real] = await page.evaluate(`[document.querySelector('.kart3d-needle').style.transform, ${MAP}.getBearing()]`);
    samples.push({ shown: parseFloat(shown.replace(/[^0-9.-]/g, '')), real });
  }
  const bearings = samples.map((s) => s.real);
  check('compass: during a flyover the needle keeps showing the camera\'s bearing (and the bearing did change)', Math.max(...bearings) - Math.min(...bearings) > 3 && samples.every((s) => Math.abs(s.shown + s.real) < 2), samples.map((s) => `${s.real.toFixed(0)}:${s.shown.toFixed(0)}`).join(' '));
  await page.evaluate(`${V}.stop()`);
  await settle(page).catch(() => {});
  // Zoom, compass and «Vis hele ruta» during playback are the user's own move: the camera is let go and the flyover plays on.
  // (Zoom has no button on a touch screen: it is checked with a mouse below.)
  for (const name of ['Nord opp', 'Vis hele ruta']) {
    await page.evaluate(`${V}.setSpeed(1); ${V}.seek(800); ${V}.play()`);
    await sleep(page, 800);
    const before = await flyoverOf(page);
    await page.getByRole('button', { name, exact: true }).click();
    await sleep(page, 400);
    const after = await flyoverOf(page);
    const follow = await page.getByRole('button', { name: 'Følg', exact: true }).count();
    check(`«${name}» during playback lets go of the camera, the flyover plays on, and «Følg» appears`, before.playing && after.playing && after.following === false && after.progress_m > before.progress_m + 10 && follow === 1, JSON.stringify({ before: before.playing, playing: after.playing, following: after.following, follow }));
    if (name === 'Vis hele ruta') break;
    await page.evaluate(`${V}.stop()`);
    await settle(page).catch(() => {});
  }
  const metre = (await flyoverOf(page)).progress_m;
  await page.getByRole('button', { name: 'Følg', exact: true }).click();
  await sleep(page, 1500);
  const followed = await flyoverOf(page);
  check('«Følg» brings the camera back with the flyover still playing from where it was, and goes away', followed.playing && followed.following === true && followed.progress_m > metre + 50 && (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 0, `${metre.toFixed(0)} -> ${followed.progress_m.toFixed(0)}`);
  // North up in a 2D flyover: there the compass does not let go of the camera, it switches the map between turning with the route
  // and north up, over a short ease, while the camera keeps following the marker and the playhead never stops.
  await page.evaluate(`${V}.stop(); ${V}.setMode('2d'); window.__heading = null; window.__offHeading = ${V}.on('progress', (p) => { window.__heading = p.heading; })`);
  await waitState(page, (s) => s.mode === '2d', 15000);
  await settle(page).catch(() => {});
  const norm = (d) => ((((d % 360) + 540) % 360) - 180);
  const northButton = (name) => page.getByRole('button', { name, exact: true });
  const bearingOf = () => page.evaluate(`${MAP}.getBearing()`);
  // A place on the route where the heading is clearly not north, so that turning north up is something to see.
  const place = await page.evaluate(`(() => {
    const norm = (d) => ((((d % 360) + 540) % 360) - 180);
    const length = ${V}.getFlyover().length_m;
    for (let f = 0.05; f < 1; f += 0.05) { ${V}.seek(f * length); const b = norm(${MAP}.getBearing()); if (Math.abs(b) > 40 && Math.abs(b) < 150) return { metres: f * length, bearing: b }; }
    return null;
  })()`);
  check('north up: the example route has a stretch whose heading is not north (a 2D flyover turns the map with the route)', place !== null, JSON.stringify(place));
  if (place) {
    await page.evaluate(`${V}.setSpeed(1); ${V}.seek(${place.metres}); ${V}.play()`);
    await sleep(page, 1800); // past the ease to the rig
    const before = await flyoverOf(page);
    const b0 = norm(await bearingOf());
    check('north up: before the press the 2D flyover plays turned with the route, the button is not pressed and says «Nord opp»', before.playing && before.following && !before.northUp && Math.abs(b0) > 30 && (await northButton('Nord opp').getAttribute('aria-pressed')) === 'false', JSON.stringify({ b0, playing: before.playing, following: before.following }));
    await northButton('Nord opp').click();
    const turn = [];
    for (let i = 0; i < 30; i++) {
      turn.push(await page.evaluate(`({ b: ${MAP}.getBearing(), p: ${V}.getFlyover().progress_m, playing: ${V}.getFlyover().playing, following: ${V}.getFlyover().following })`));
      await sleep(page, 50);
    }
    const abs = turn.map((t) => Math.abs(norm(t.b)));
    const steps = abs.slice(1).map((v, i) => Math.abs(v - abs[i]));
    const between = abs.filter((v) => v > 1 && v < Math.abs(b0) - 1).length;
    check('north up: a press turns the map north up over a short ease (no snap), and never the long way round', abs.at(-1) < 0.5 && between >= 3 && Math.max(...steps) < Math.abs(b0) * 0.6 && abs.every((v, i) => i === 0 || v <= abs[i - 1] + 2), JSON.stringify({ b0: b0.toFixed(0), between, maxStep: Math.max(...steps).toFixed(1), last: abs.at(-1).toFixed(2) }));
    check('north up: the playhead never stops, the camera stays on the flyover (no «Følg»), and the flyover plays on', turn.every((t) => t.playing && t.following) && turn.at(-1).p > turn[0].p + 20 && (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 0, JSON.stringify({ from: turn[0].p.toFixed(0), to: turn.at(-1).p.toFixed(0) }));
    const pressed = await northButton('Snu kartet med ruta').getAttribute('aria-pressed');
    const needle0 = await page.evaluate(() => document.querySelector('.kart3d-needle').style.transform);
    check('north up: the button is pressed and its name says what a press does now; the needle points up', pressed === 'true' && Math.abs(parseFloat(/rotate\(([^d]+)deg\)/.exec(needle0)?.[1] ?? 'NaN')) < 1 && (await flyoverOf(page)).northUp === true, `${pressed} ${needle0}`);
    // The centre still follows the marker, and the marker's heading is the route's whatever the map's bearing.
    await sleep(page, 600);
    const follow2d = await page.evaluate(`(() => { const c = ${MAP}.getCenter(); const f = ${V}.getFlyover(); return { off: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), bearing: ${MAP}.getBearing(), heading: window.__heading }; })()`);
    check('north up: the map is centred on the marker, the bearing stays 0, and the marker\'s heading is still the route\'s', follow2d.off < 40 && Math.abs(norm(follow2d.bearing)) < 0.5 && follow2d.heading !== null && Math.abs(norm(follow2d.heading - b0)) < 40, JSON.stringify(follow2d));
    // A second press turns back to the route's heading.
    await northButton('Snu kartet med ruta').click();
    await sleep(page, 1800);
    const back = await page.evaluate(`({ bearing: ${MAP}.getBearing(), heading: window.__heading })`);
    check('north up: another press turns the map with the route again (the bearing is the heading), unpressed, named «Nord opp»', Math.abs(norm(back.bearing - back.heading)) < 3 && (await northButton('Nord opp').getAttribute('aria-pressed')) === 'false' && (await flyoverOf(page)).northUp === false, JSON.stringify(back));
    // The choice lasts: pause, 3D and back, a new route. In 3D the button is not pressed (it does nothing there).
    await northButton('Nord opp').click();
    await sleep(page, 1200);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const kept = [(await flyoverOf(page)).northUp];
    await page.evaluate(`${V}.setMode('3d')`);
    await waitState(page, (s) => s.mode === '3d', 45000);
    kept.push((await page.locator('.kart3d-compass').getAttribute('aria-pressed')) === 'false', (await flyoverOf(page)).northUp);
    await page.evaluate(`${V}.setMode('2d')`);
    await waitState(page, (s) => s.mode === '2d', 15000);
    kept.push((await page.locator('.kart3d-compass').getAttribute('aria-pressed')) === 'true');
    await page.evaluate(`${V}.setRoute(${V}.getRoute())`);
    kept.push((await flyoverOf(page)).northUp, (await page.locator('.kart3d-compass').getAttribute('aria-pressed')) === 'true');
    check('north up: the choice lasts through pause, 2D to 3D to 2D (not pressed in 3D) and a new route', kept.every(Boolean), JSON.stringify(kept));
    await page.evaluate(`${V}.setNorthUp(false); ${V}.stop()`);
    await settle(page).catch(() => {});
  }
  // Take the check's own listener and global off again, so the rest of the run (and a run that follows in the same page) never sees them.
  await page.evaluate(() => { window.__offHeading?.(); delete window.__offHeading; delete window.__heading; });
  await page.evaluate(`${V}.setMode('3d')`);
  await waitState(page, (s) => s.mode === '3d', 45000).catch(() => {});
  await noErrors('no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}
{
  // Zoom with a mouse: it moves the zoom by a step, and during playback it is the user's own move (the camera is let go).
  const { browser, page } = await launch();
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  const z0 = await page.evaluate(`${MAP}.getZoom()`);
  await page.getByRole('button', { name: 'Zoom inn', exact: true }).click();
  await settle(page).catch(() => {});
  const z1 = await page.evaluate(`${MAP}.getZoom()`);
  await page.getByRole('button', { name: 'Zoom ut', exact: true }).click();
  await settle(page).catch(() => {});
  const z2 = await page.evaluate(`${MAP}.getZoom()`);
  check('zoom with a mouse: «Zoom inn» is one step in, «Zoom ut» one step out', z1 - z0 > 0.5 && Math.abs(z2 - z0) < 0.05, `${z0.toFixed(2)} -> ${z1.toFixed(2)} -> ${z2.toFixed(2)}`);
  for (const [name, levels] of [['Zoom inn', 1], ['Zoom ut', -1]]) {
    await page.evaluate(`${V}.setSpeed(1); ${V}.seek(800); ${V}.play()`);
    await sleep(page, 1500);
    await page.getByRole('button', { name, exact: true }).click();
    await sleep(page, 400);
    const f = await flyoverOf(page);
    check(`«${name}» during playback changes the camera distance by a level: the flyover plays on, follows, and there is no «Følg»`, f.playing && f.following === true && f.zoomOffset === levels && (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 0, JSON.stringify({ playing: f.playing, following: f.following, zoomOffset: f.zoomOffset }));
    await page.getByRole('button', { name: 'Tilbakestill kameraavstand', exact: true }).click();
    check(`the reset after «${name}» puts the distance back`, (await flyoverOf(page)).zoomOffset === 0);
    await page.evaluate(`${V}.stop()`);
    await settle(page).catch(() => {});
  }
  await browser.close();
}
// ------------------------------------------------------------------------------------------- run 15
console.log('\n== 15. The route card: the title and the host\'s totals, numbers the way the language writes them, nothing time-shaped ==');
const cardOf = (page) => page.getByRole('group', { name: 'Rute', exact: true });
// [word, value] of each figure of the card (inside `root`, the viewer's element, or the whole page).
const cardFigures = (page, root = 'document') =>
  page.evaluate(`[...${root}.querySelectorAll('.kart3d-card-stat')].map((li) => [li.querySelector('.kart3d-card-label').textContent, li.querySelector('.kart3d-card-value').textContent])`);
// Everything the interface puts on the page that could be a time: every text, and every attribute value (titles, labels, data-*),
// of the viewer's element and below it. A date, a clock time, an epoch in milliseconds, the duration given below, a unit of time in words
// or as a letter after a number ("2 t", "3 h", "45 s", "1h20m", "5 min"), or an ISO duration ("PT1H"). A number and "m" or "km" is a length.
// (The geometry of an icon, `d="M3 12h18"` on a `path`, is a drawing and is left out: its «12h18» would look like a time.)
const TIME_SHAPED = String.raw`\d{4}-\d\d-\d\d|\d{1,2}:\d\d|\b1\d{12}\b|\b5423\b|\b(sek|sekund|sekunder|minutt|minutter|time|timer|seconds?|minutes?|hours?)\b|\d\s*(min|[hts])\b|\d[hH]\d|\bP(\d+[YMWD])*T?\d+[YMWDHS]`;
const timeShapedIn = (page, root = 'document.querySelector(".kart3d-root")') =>
  page.evaluate(`(() => {
    const re = new RegExp(${JSON.stringify(TIME_SHAPED)}, 'i');
    const bad = [];
    const walk = (n) => {
      for (const a of n.attributes ?? []) if (re.test(a.value) && !(a.name === 'd' && n.localName === 'path')) bad.push(a.name + '=' + a.value);
      for (const c of n.childNodes) { if (c.nodeType === 3) { if (re.test(c.textContent)) bad.push(c.textContent); } else walk(c); }
    };
    const root = ${root};
    walk(root);
    return bad;
  })()`);
// A route the host built: the example's line, a title, totals and every time-shaped field there is.
const hostRoute = (title) =>
  `(() => { const r = window.__exampleRoute ?? ${V}.getRoute(); return { ...r, title: ${JSON.stringify(title)}, startedAt: '2026-07-14T08:15:30.000Z', stats: { distance_m: 12345, ascent_m: 172.6, descent_m: 140, max_alt_m: 1234, duration_s: 5423 }, segments: r.segments.map((s) => ({ ...s, times: s.coords.map((_, i) => 1752480930000 + i * 1000) })) }; })()`;
const LUMA = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
for (const { name, size, mobile, dpr } of [
  { name: '360 x 640', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '1280 x 800', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
]) {
  const tag = `route card at ${name}`;
  const { browser, page, log } = await launch({ size, mobile, dpr });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});

  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 45000 }); // the card's height figures come from it
  await page.waitForFunction(`document.querySelectorAll('.kart3d-card-stat').length === 4`, null, { timeout: 10000 });
  await page.evaluate(`window.__exampleRoute = ${V}.getRoute()`); // the base of the routes below, which survives setRoute(null)
  // The example: a title and no totals, so the distance is the one along the route, and the three height figures are the elevation profile's.
  const example = await page.evaluate(() => ({ title: document.querySelector('.kart3d-card-title')?.textContent, titleAttr: document.querySelector('.kart3d-card-title')?.title }));
  const exampleFigures = await cardFigures(page);
  check(`${tag}: the example route (a title, no totals) shows its title, its own distance written with a comma, and ascent, descent and highest point from the profile`, (await cardOf(page).isVisible()) && example.title === 'Synthetic walk 5 km' && example.titleAttr === example.title && exampleFigures.map((f) => f[0]).join() === 'Distanse,Stigning,Nedstigning,Høyeste punkt' && /^\d,\d km$/.test(exampleFigures[0][1]) && exampleFigures.slice(1).every((f) => /^\d+ m$/.test(f[1])), JSON.stringify({ ...example, exampleFigures }));
  const opened = await layoutProbe(page);
  check(`${tag}: the card is beside the rail, and nothing overlaps (the rail, the card, the status line when it is shown, the dock, the credits)`, !!opened.rects.card && !!opened.rects.rail && opened.rects.card.r <= opened.rects.rail.x + 0.5 && opened.overlaps.length === 0 && opened.outside.length === 0, JSON.stringify({ rects: opened.rects, overlaps: opened.overlaps, outside: opened.outside }));
  check(`${tag}: the example's times and start (in its GPX) are nowhere in the interface`, (await timeShapedIn(page)).length === 0, JSON.stringify((await timeShapedIn(page)).slice(0, 3)));
  const openingRoute = await routeUnderShell(page);
  check(`${tag}: the opening view keeps the whole route clear of the card, the rail, the dock and the credits (every vertex)`, openingRoute.bad === 0, JSON.stringify(openingRoute));

  // A long title: one line, cut, whole in the tooltip and in the page's text.
  const LONG = 'Fra hytta over fjellet og ned til sjøen langs den gamle stien og tilbake igjen over de tre toppene, en lang tittel som må kuttes';
  await page.evaluate(`${V}.setRoute(${hostRoute(LONG)})`);
  await settle(page).catch(() => {});
  const long = await page.evaluate(() => { const t = document.querySelector('.kart3d-card-title'); return { cut: t.scrollWidth > t.clientWidth, oneLine: t.getBoundingClientRect().height < 30, text: t.textContent, tip: t.title }; });
  const longProbe = await layoutProbe(page);
  check(`${tag}: a long title is cut with an ellipsis on one line, whole in its tooltip and in the text a screen reader reads, and the card and the rail still overlap nothing`, long.cut && long.oneLine && long.text === LONG && long.tip === LONG && longProbe.overlaps.length === 0 && longProbe.outside.length === 0, JSON.stringify({ cut: long.cut, oneLine: long.oneLine, overlaps: longProbe.overlaps, outside: longProbe.outside, card: longProbe.rects.card }));

  // A route with every total, and the times, the duration and the start a host might leave in by mistake.
  await page.evaluate(`${V}.setRoute(${hostRoute('Rundtur til toppen')})`);
  await settle(page).catch(() => {});
  const full = await cardFigures(page);
  check(`${tag}: a route with totals shows distance, ascent, descent and highest point as supplied (whole metres, whole km from 10), and no duration`, JSON.stringify(full) === JSON.stringify([['Distanse', '12 km'], ['Stigning', '173 m'], ['Nedstigning', '140 m'], ['Høyeste punkt', '1234 m']]), JSON.stringify(full));
  const timeShaped = await timeShapedIn(page);
  check(`${tag}: a route with times, a duration (5423 s) and a start has none of them in any text, title, label or attribute of the interface`, timeShaped.length === 0, JSON.stringify(timeShaped.slice(0, 3)));
  const fullProbe = await layoutProbe(page);
  const fullRoute = await routeUnderShell(page);
  check(`${tag}: the card with four figures overlaps nothing, stays inside the viewer, beside the rail${mobile ? ', and wraps its figures to a second row when it must' : ''}, and a new route fits clear of it (every vertex)`, fullProbe.overlaps.length === 0 && fullProbe.outside.length === 0 && fullRoute.bad === 0 && fullProbe.rects.card.r <= fullProbe.rects.rail.x + 0.5, JSON.stringify({ overlaps: fullProbe.overlaps, outside: fullProbe.outside, card: fullProbe.rects.card, rail: fullProbe.rects.rail, route: fullRoute }));
  await page.screenshot({ path: join(OUT, `20-card-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });

  // setRoute(null) takes the card away; a route brings it back.
  await page.evaluate(`${V}.setRoute(null)`);
  await page.waitForTimeout(100);
  check(`${tag}: setRoute(null) removes the card`, (await cardOf(page).count()) === 0 && (await page.locator('.kart3d-card-title, .kart3d-card-stat').count()) === 0);
  await page.evaluate(`${V}.setRoute(${hostRoute('Tilbake')})`);
  await settle(page).catch(() => {});
  check(`${tag}: a route brings the card back with the new title`, (await cardOf(page).count()) === 1 && (await page.locator('.kart3d-card-title').textContent()) === 'Tilbake');

  // The card reads in both themes: dark text on a light card, light text on a dark one.
  const light = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.kart3d-card-title')); return { color: c.color, bg: getComputedStyle(document.querySelector('.kart3d-card')).backgroundColor }; });
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.waitForTimeout(150);
  const dark = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.kart3d-card-title')); return { color: c.color, bg: getComputedStyle(document.querySelector('.kart3d-card')).backgroundColor }; });
  check(`${tag}: the card follows the theme: dark text on a light card, light text on a dark one`, LUMA(light.color) < 100 && LUMA(light.bg) > 200 && LUMA(dark.color) > 180 && LUMA(dark.bg) < 80, JSON.stringify({ light, dark }));
  await page.screenshot({ path: join(OUT, `21-card-dark-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });
  await noErrors(`${tag}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}
{
  // The status line beside the card at 360 px: the terrain host is blocked, so the longest status text («Terrenget er utilgjengelig …»)
  // stays on show under the card, whether the card has a title and one figure or a long title and four figures in two rows.
  const { browser, page, log } = await startPage({ size: { width: 360, height: 640 }, dpr: 3, mobile: true, block: '**://tiles.mapterhorn.com/**' });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await waitState(page, (s) => s.terrain === 'unavailable', 45000).catch(() => {});
  const statusBelow = (probe) => !!probe.rects.status && !!probe.rects.card && probe.rects.status.y >= probe.rects.card.b - 0.5 && probe.rects.status.b <= 640 && probe.rects.status.x >= 0 && probe.rects.status.r <= 360 && probe.overlaps.length === 0 && probe.outside.length === 0;
  const small = await layoutProbe(page);
  check('route card at 360 x 640 with the status line: the status line is on screen under the card (a title and one figure), and nothing overlaps', statusBelow(small), JSON.stringify({ status: small.rects.status, card: small.rects.card, overlaps: small.overlaps, outside: small.outside }));
  await page.evaluate(`${V}.setRoute(${hostRoute('Fra hytta over fjellet og ned til sjøen langs den gamle stien og tilbake igjen over de tre toppene')})`);
  await settle(page).catch(() => {});
  const tall = await layoutProbe(page);
  const routeWithStatus = await routeUnderShell(page);
  check('route card at 360 x 640 with the status line: with a long title and four figures (two rows) the status line is still on screen under the card, nothing overlaps, and the route is clear of the card', statusBelow(tall) && !!tall.rects.card && tall.rects.card.h > small.rects.card.h + 10 && routeWithStatus.bad === 0, JSON.stringify({ status: tall.rects.status, card: tall.rects.card, overlaps: tall.overlaps, outside: tall.outside, route: routeWithStatus }));
  await page.screenshot({ path: join(OUT, '22-card-status-360x640.png') });
  // The blocked host's requests fail on purpose, so only page errors are judged here (as in the other blocked-host runs).
  check('route card at 360 x 640 with the status line: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}
{
  // The language is the host's: a viewer given English words and writes «5.0 km» with a point.
  const { browser, page, log } = await launch({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  const english = await page.evaluate(async () => {
    const host = document.createElement('div');
    host.id = 'english-host';
    host.style.cssText = 'position:fixed;left:0;top:0;width:390px;height:560px;z-index:1000';
    document.body.append(host);
    const route = { ...window.kart3dDemo.viewer.getRoute(), title: 'Round trip', stats: { distance_m: 5000, ascent_m: 80 } };
    const strings = { decimalSeparator: '.', routeCardLabel: 'Route', statDistance: 'Distance', statAscent: 'Ascent', play: 'Play' };
    const v = window.kart3dDemo.createRouteViewer(host, { route, strings });
    const until = performance.now() + 45000; // the two figures the host left out come from the profile: wait for the terrain's
    while (host.querySelectorAll('.kart3d-card-stat').length < 4 && performance.now() < until) await new Promise((done) => setTimeout(done, 100));
    const figures = [...host.querySelectorAll('.kart3d-card-stat')].map((li) => [li.querySelector('.kart3d-card-label').textContent, li.querySelector('.kart3d-card-value').textContent]);
    const group = host.querySelector('.kart3d-card')?.getAttribute('aria-label');
    const readout = host.querySelector('.kart3d-readout')?.textContent;
    v.destroy();
    host.remove();
    return { figures, group, readout };
  });
  check('route card in English: the words are the host\'s, the figures it gave are shown as given (the profile\'s fill in only the two it left out), and the numbers use a point («5.0 km», and «0.0 / 5.0 km» in the dock)', JSON.stringify(english.figures.slice(0, 2)) === JSON.stringify([['Distance', '5.0 km'], ['Ascent', '80 m']]) && english.figures.length === 4 && english.figures.slice(2).every((f) => /^\d+ m$/.test(f[1])) && english.group === 'Route' && /^\d\.\d \/ \d\.\d km$/.test(english.readout ?? ''), JSON.stringify(english));
  await noErrors('route card in English: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 16
console.log('\n== 16. The help and the keyboard shortcuts, and every gesture the help describes tried on the real map ==');
const helpButtonOf = (page) => page.getByRole('button', { name: 'Hjelp', exact: true });
const helpDialogOf = (page) => page.getByRole('dialog', { name: 'Slik bruker du kartet', exact: true });
// Where focus is: its accessible name or class, and whether it is inside the help.
const focusIn = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return { label: a?.getAttribute('aria-label') ?? '', cls: a?.className?.toString?.() ?? '', inHelp: !!a?.closest?.('.kart3d-help'), tag: a?.tagName ?? '' };
  });
const camera = (page) =>
  page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); return { b: m.getBearing(), p: m.getPitch(), z: m.getZoom(), lng: c.lng, lat: c.lat }; })()`);
// The colour the map draws each route layer with now, and the one the legend's swatch is painted in (both as the strings MapLibre and the code hold).
const mapAndSwatchColors = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    const swatch = (k) => document.querySelector('.kart3d-swatch-' + k)?.style.getPropertyValue('--k3d-swatch');
    const ring = (k) => document.querySelector('.kart3d-swatch-' + k)?.style.getPropertyValue('--k3d-swatch-ring');
    return {
      map: { route: m.getPaintProperty('kart3d-route-line', 'line-color'), walked: m.getPaintProperty('kart3d-route-walked-line', 'line-color'), casing: m.getPaintProperty('kart3d-route-casing', 'line-color'),
        start: m.getPaintProperty('kart3d-route-start', 'circle-color'), end: m.getPaintProperty('kart3d-route-end', 'circle-color'), position: m.getPaintProperty('kart3d-route-position-marker', 'circle-color'),
        startRing: m.getPaintProperty('kart3d-route-start', 'circle-stroke-color'), positionRing: m.getPaintProperty('kart3d-route-position-marker', 'circle-stroke-color') },
      swatch: { route: swatch('route'), walked: swatch('walked'), casing: ring('route'), start: swatch('start'), end: swatch('end'), position: swatch('position'), startRing: ring('start'), positionRing: ring('position') },
    };
  })()`);
const HELP_SIZES = [
  { name: '360 x 640 (touch)', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '844 x 390 (landscape phone)', size: { width: 844, height: 390 }, mobile: true, dpr: 3 },
  { name: '1280 x 800 (mouse)', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'a 600 x 400 box', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [600, 400] },
  { name: 'a 320 x 480 box', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [320, 480] },
];
for (const { name, size, mobile, dpr, box } of HELP_SIZES) {
  const tag = `help at ${name}`;
  const { browser, page, log } = await startPage({ size, mobile, dpr });
  if (box) await boxViewer(page, box);
  await readyWithRoute(page);
  const root = await page.locator('.kart3d-root').boundingBox();

  // Playing: opening the help must not touch the flyover.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await page.waitForFunction(`${V}.getFlyover().playing && ${V}.getFlyover().progress_m > 30`, null, { timeout: 30000 });
  const p0 = (await flyoverOf(page)).progress_m;
  await helpButtonOf(page).click();
  check(`${tag}: «?» opens a modal dialog named «Slik bruker du kartet», and focus is inside it`, (await helpDialogOf(page).isVisible()) && (await helpDialogOf(page).getAttribute('aria-modal')) === 'true' && (await focusIn(page)).inHelp, JSON.stringify(await focusIn(page)));
  await page.waitForTimeout(700);
  const during = await flyoverOf(page);
  check(`${tag}: opening it while playing does not pause or change the flyover (it went on: ${p0.toFixed(0)} -> ${during.progress_m.toFixed(0)} m)`, during.playing && during.following === true && during.progress_m > p0 + 20, JSON.stringify({ playing: during.playing, following: during.following }));

  const panel = await page.locator('.kart3d-help-panel').boundingBox();
  // A bottom sheet below 600 px wide (the width of the viewer's box, not the device's), a centred panel from 600 px: the label says what the next check asserts.
  const wide = (box ? box[0] : size.width) >= 600;
  check(`${tag}: the sheet is inside the viewer's box${wide ? ' (a centred panel)' : ' (a bottom sheet)'}`, !!panel && panel.x >= root.x - 0.5 && panel.y >= root.y - 0.5 && panel.x + panel.width <= root.x + root.width + 0.5 && panel.y + panel.height <= root.y + root.height + 0.5, JSON.stringify({ panel, root }));
  check(`${tag}: ${wide ? 'a centred panel (not as wide as the box)' : 'a bottom sheet as wide as the box, resting on the credits'}`, wide ? panel.width < root.width - 8 : panel.width >= root.width - 1 && Math.abs(panel.y + panel.height - (await page.locator('.kart3d-credits').boundingBox()).y) <= 1.5, JSON.stringify(panel));
  const headings = await page.locator('.kart3d-help-heading').allTextContents();
  const hasKeyboard = headings.includes('Tastatur');
  check(`${tag}: the sections are in order${mobile ? ', with no keyboard section on a phone' : ' and the keyboard is there'}`, JSON.stringify(headings) === JSON.stringify(mobile ? ['Kartet', 'Flyvningen', 'Høydeprofilen', 'Visning', 'Tegnforklaring', 'Kartdata'] : ['Kartet', 'Flyvningen', 'Høydeprofilen', 'Visning', 'Tegnforklaring', 'Tastatur', 'Kartdata']) && hasKeyboard === !mobile, JSON.stringify(headings));
  const groups = await page.locator('.kart3d-help-map h4').allTextContents();
  check(`${tag}: the gestures that fit the device come first (${mobile ? 'touch' : 'mouse'})`, JSON.stringify(groups) === JSON.stringify(mobile ? ['Berøring', 'Mus'] : ['Mus', 'Berøring']), JSON.stringify(groups));
  const colors = await mapAndSwatchColors(page);
  check(`${tag}: the legend's swatches are the colours the map draws (route, flown part, casing, start, end, position)`, JSON.stringify(colors.swatch) === JSON.stringify({ route: colors.map.route, walked: colors.map.walked, casing: colors.map.casing, start: colors.map.start, end: colors.map.end, position: colors.map.position, startRing: colors.map.startRing, positionRing: colors.map.positionRing }), JSON.stringify(colors));
  const credits = await creditsOk(page, { width: size.width, height: size.height });
  check(`${tag}: the credits line is still on screen and not covered while the help is open`, credits.ok, credits.text);

  // Scrolled to the end: the map data, as links that open safely.
  await page.evaluate(() => { const b = document.querySelector('.kart3d-help-body'); b.scrollTop = b.scrollHeight; });
  const links = await page.evaluate(() => [...document.querySelectorAll('.kart3d-help-data a')].map((a) => ({ href: a.href, rel: a.rel, target: a.target, shown: a.getBoundingClientRect().height > 0 && a.getBoundingClientRect().bottom <= document.querySelector('.kart3d-help-panel').getBoundingClientRect().bottom + 1 })));
  check(`${tag}: scrolled to the end the map data is there as links (rel noopener noreferrer, new tab), and the panel scrolls inside itself`, links.length === 2 && links.every((l) => l.rel === 'noopener noreferrer' && l.target === '_blank' && l.shown) && (await page.evaluate(() => { const b = document.querySelector('.kart3d-help-body'); return b.scrollHeight > b.clientHeight; })), JSON.stringify(links));
  await page.screenshot({ path: join(OUT, `20-help-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });

  // Tab stays inside, both ways.
  const seen = [];
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); seen.push((await focusIn(page)).inHelp); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); seen.push((await focusIn(page)).inHelp); }
  check(`${tag}: Tab and Shift+Tab never leave the help (18 presses)`, seen.every(Boolean), seen.join());
  // The rest of the viewer is inert while it is open; the credits line is not, and a click on a credit link leaves focus there.
  const inertNow = await page.evaluate(() => {
    const root = document.querySelector('.kart3d-root');
    return {
      top: document.querySelector('.kart3d-top').inert,
      dock: document.querySelector('.kart3d-dock').inert,
      canvas: [...root.children].filter((c) => !c.classList.contains('kart3d-ui')).every((c) => c.inert),
      credits: document.querySelector('.kart3d-credits').matches(':not([inert] *)') && !document.querySelector('.kart3d-credits').inert,
      layer: !document.querySelector('.kart3d-help').closest('[inert]'),
    };
  });
  check(`${tag}: while it is open the rail, the card, the dock and the map are inert, the credits line and the sheet are not`, Object.values(inertNow).every(Boolean), JSON.stringify(inertNow));
  await page.evaluate(() => document.querySelectorAll('.kart3d-credits a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()))); // no new tab in a test
  await page.locator('.kart3d-credits a').first().click();
  const onCredit = await focusIn(page);
  const strayed = [];
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); strayed.push(await page.evaluate(() => { const a = document.activeElement; return !!a?.closest?.('.kart3d-top, .kart3d-dock') || (!a?.closest?.('.kart3d-help') && !a?.closest?.('.kart3d-credits')); })); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); strayed.push(await page.evaluate(() => { const a = document.activeElement; return !!a?.closest?.('.kart3d-top, .kart3d-dock') || (!a?.closest?.('.kart3d-help') && !a?.closest?.('.kart3d-credits')); })); }
  check(`${tag}: after a click on a credit link, Tab and Shift+Tab (12 presses) never reach a rail or dock button hidden under the dim part`, onCredit.tag === 'A' && strayed.every((s) => !s), JSON.stringify({ onCredit, strayed }));
  await page.locator('.kart3d-credits a').first().focus();
  await page.keyboard.press('Escape');
  check(`${tag}: Escape closes it with focus on a credit link, and focus is back on «?»; nothing is inert after`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp' && (await page.evaluate(() => !document.querySelector('[inert]'))), JSON.stringify(await focusIn(page)));
  await helpButtonOf(page).click();
  // Escape, the close button and a press outside each close it and give focus back to «?»; none changes the flyover.
  await page.keyboard.press('Escape');
  check(`${tag}: Escape closes it and focus is back on «?»`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp', JSON.stringify(await focusIn(page)));
  await helpButtonOf(page).click();
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  check(`${tag}: the close button closes it and focus is back on «?»`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp', JSON.stringify(await focusIn(page)));
  await helpButtonOf(page).click();
  // A press on the dim part: the corner of the viewer, which no panel covers (a bottom sheet leaves a strip at the top, a centred panel the sides).
  await page.mouse.click(root.x + 4, root.y + 4);
  check(`${tag}: a press outside closes it and focus is back on «?»`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp', JSON.stringify(await focusIn(page)));
  const after = await flyoverOf(page);
  check(`${tag}: after three opens and closes the flyover is still playing, never paused`, after.playing && after.following === true && after.progress_m > during.progress_m, JSON.stringify({ playing: after.playing, following: after.following }));
  await noErrors(`${tag}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}

// The help's legend follows a host's colours and the theme, in a real browser.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  await page.evaluate(`(() => { document.body.style.setProperty('--kart3d-route', 'oklch(0.62 0.2 30)'); document.body.style.setProperty('--kart3d-walked', 'oklch(0.8 0.09 288)'); ${V}.setTheme(${V}.getState().theme); })()`);
  await helpButtonOf(page).click();
  const light = await mapAndSwatchColors(page);
  check('help: a host\'s --kart3d-route and --kart3d-walked (oklch) are in the swatches, in the rgb the map is given', /^rgb\(/.test(light.swatch.route) && light.swatch.route === light.map.route && light.swatch.walked === light.map.walked && light.swatch.route !== '#e63946', JSON.stringify(light));
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.waitForTimeout(300);
  const dark = await mapAndSwatchColors(page);
  check('help: switching to dark while it is open repaints the swatches to what the map draws now (the host\'s route colour kept)', JSON.stringify(dark.swatch) === JSON.stringify({ route: dark.map.route, walked: dark.map.walked, casing: dark.map.casing, start: dark.map.start, end: dark.map.end, position: dark.map.position, startRing: dark.map.startRing, positionRing: dark.map.positionRing }) && dark.swatch.route === light.swatch.route, JSON.stringify({ light: light.swatch, dark: dark.swatch }));
  await page.screenshot({ path: join(OUT, '20-help-dark-host-colours.png') });
  await page.keyboard.press('Escape');
  await page.evaluate(`(() => { document.body.style.removeProperty('--kart3d-route'); document.body.style.removeProperty('--kart3d-walked'); ${V}.setTheme('light'); })()`);
  await helpButtonOf(page).click();
  const back = await mapAndSwatchColors(page);
  check('help: without the host\'s variables the swatches are the theme\'s own colours again (the map\'s too)', back.swatch.route === '#e63946' && back.swatch.route === back.map.route && back.swatch.walked === back.map.walked, JSON.stringify(back.swatch));
  await noErrors('help colours: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// The keyboard shortcuts on the real map, and MapLibre's own keys still working beside them.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  const canvas = page.locator('canvas.maplibregl-canvas');
  const fl = () => flyoverOf(page);
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(250); };
  await canvas.focus();
  await key('Space');
  const a = await fl();
  await key('Space');
  const b = await fl();
  check('keyboard: Space on the map plays, and again pauses', a.playing && !b.playing, JSON.stringify({ a: a.playing, b: b.playing }));
  await key('k');
  const k1 = await fl();
  await key('k');
  const k2 = await fl();
  check('keyboard: K plays and pauses', k1.playing && !k2.playing);
  await key('.');
  const fast = (await fl()).speed;
  await key(',');
  await key(',');
  const slow = (await fl()).speed;
  await key(',');
  const clampLow = (await fl()).speed;
  for (let i = 0; i < 5; i++) await key('.');
  const clampHigh = (await fl()).speed;
  check('keyboard: `.` and `,` step the speeds 0.5, 1, 2, 4, 8 and stop at the ends', fast === 2 && slow === 0.5 && clampLow === 0.5 && clampHigh === 8, JSON.stringify({ fast, slow, clampLow, clampHigh }));
  await key(',');
  await key(',');
  await key(',');
  await key(',');
  await key('.');
  check('keyboard: back to 1× (8 down to 0.5 in four steps, then one up)', (await fl()).speed === 1);
  await key('k');
  await page.waitForTimeout(500);
  await key('s');
  const stopped = await fl();
  check('keyboard: S stops (not playing, back at the start)', !stopped.playing && stopped.progress_m === 0, JSON.stringify({ playing: stopped.playing, progress: stopped.progress_m }));
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  await canvas.focus();
  await key('f');
  await settle(page).catch(() => {});
  check('keyboard: F shows the whole route', await routeInView(page));
  await key('c');
  check('keyboard: C does nothing while there is nothing to follow (the flyover is not playing)', !(await fl()).playing);
  await key('k');
  await page.waitForTimeout(500);
  await key('f');
  const letGo = await fl();
  check('keyboard: F during playback lets go of the camera and the flyover plays on', letGo.playing && letGo.following === false, JSON.stringify({ playing: letGo.playing, following: letGo.following }));
  await key('c');
  await page.waitForTimeout(600);
  const brought = await fl();
  check('keyboard: C brings the camera back: following, still playing, «Følg» gone', brought.playing && brought.following === true && !(await page.getByRole('button', { name: 'Følg', exact: true }).isVisible()), JSON.stringify({ playing: brought.playing, following: brought.following }));
  await key('s');
  await key('3');
  const flat = await state(page);
  await key('3');
  const threeD = await state(page);
  check('keyboard: 3 switches to 2D and back to 3D', flat.mode === '2d' && threeD.mode === '3d', JSON.stringify({ flat: flat.mode, threeD: threeD.mode }));
  const toggle = page.getByRole('button', { name: /høydeprofil$/ });
  const was = await toggle.getAttribute('aria-expanded');
  await key('h');
  const flipped = await toggle.getAttribute('aria-expanded');
  await key('h');
  check('keyboard: H hides and shows the profile', flipped !== was && (await toggle.getAttribute('aria-expanded')) === was, `${was} -> ${flipped}`);
  await key('l');
  check('keyboard: L opens the map layers list, and Escape closes it with focus back on its button', (await page.getByRole('menu', { name: 'Kartlag' }).isVisible()) && (await page.keyboard.press('Escape'), true) && !(await page.getByRole('menu', { name: 'Kartlag' }).isVisible()) && (await focusIn(page)).label === 'Kartlag');
  await canvas.focus();
  await key('Shift+?');
  check('keyboard: ? opens the help, which keeps the keys while open (K does nothing in it), Escape closes it', (await helpDialogOf(page).isVisible()) && (await page.keyboard.press('k'), !(await fl()).playing) && (await page.keyboard.press('Escape'), !(await helpDialogOf(page).isVisible())) && (await focusIn(page)).label === 'Hjelp');
  // A button's own Space: «Vis hele ruta» pressed with Space shows the whole route (its own effect), and the flyover stays stopped:
  // a play-on-keydown would show here (the button's click comes on keyup, and does not play). From the page nothing is heard.
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  const away = await routeInView(page);
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).focus();
  await key('Space');
  await settle(page).catch(() => {});
  check('keyboard: Space on a button presses that button (the route comes into view) and does not play', !away && (await routeInView(page)) && !(await fl()).playing, JSON.stringify({ away, playing: (await fl()).playing }));
  await page.evaluate(() => { const o = document.createElement('button'); o.id = 'outside-viewer'; o.textContent = 'x'; document.body.append(o); o.focus(); });
  await key('k');
  await key('3');
  await key('Shift+?');
  check('keyboard: from the page (focus outside the viewer) K, 3 and ? do nothing', !(await fl()).playing && (await state(page)).mode === '3d' && !(await helpDialogOf(page).isVisible()));
  // With Ctrl, Meta or Alt held the viewer takes nothing: each combination by its own observable effect. S and K are tried while
  // the flyover plays (a stop would reset it, a pause would halt it); F and 3 while it is stopped, with the camera moved away.
  await canvas.focus();
  await page.evaluate(`${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().playing && ${V}.getFlyover().progress_m > 30`, null, { timeout: 30000 });
  const ctrl0 = await fl();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(400);
  const ctrl1 = await fl();
  check('keyboard: Ctrl+K does not pause the flyover', ctrl1.playing && ctrl1.following === true && ctrl1.progress_m > ctrl0.progress_m, JSON.stringify({ before: ctrl0.progress_m, after: ctrl1.progress_m, playing: ctrl1.playing }));
  await page.keyboard.press('Meta+s');
  await page.waitForTimeout(400);
  const meta = await fl();
  check('keyboard: Meta+S does not stop the flyover (it goes on, not back to the start)', meta.playing && meta.progress_m > ctrl1.progress_m, JSON.stringify({ before: ctrl1.progress_m, after: meta.progress_m, playing: meta.playing }));
  await page.evaluate(`${V}.stop()`);
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  await canvas.focus();
  const m0 = await camera(page);
  const mode0 = (await state(page)).mode;
  await page.keyboard.press('Alt+f');
  await page.waitForTimeout(1200);
  const m1 = await camera(page);
  check('keyboard: Alt+F does not show the whole route (the camera has not moved)', m1.lng === m0.lng && m1.lat === m0.lat && m1.z === m0.z && !(await routeInView(page)), JSON.stringify({ m0, m1 }));
  await page.keyboard.press('Control+3');
  await page.waitForTimeout(600);
  const m2 = await camera(page);
  check('keyboard: Ctrl+3 does not switch 2D / 3D (the mode and the pitch are the same)', (await state(page)).mode === mode0 && m2.p === m1.p, JSON.stringify({ mode0, mode: (await state(page)).mode, p: [m1.p, m2.p] }));
  // `?` on a Nordic layout is Shift and the key that is `+` elsewhere (keyCode 187): MapLibre zooms in on that key, so the press is kept from the map.
  // Sent as a real key event with the Nordic key's own code; a plain `+` on the same key is the control and does zoom.
  const nordic = await page.context().newCDPSession(page);
  const nordicKey = async (key, shift) => {
    const base = { key, code: 'Equal', windowsVirtualKeyCode: 187, nativeVirtualKeyCode: 187, modifiers: shift ? 8 : 0, text: key };
    await nordic.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
    await nordic.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await page.waitForTimeout(700);
  };
  await canvas.focus();
  const z0 = (await camera(page)).z;
  await nordicKey('+', false);
  const z1 = (await camera(page)).z;
  check('keyboard: a plain + on that key (keyCode 187) zooms the map in (the control)', z1 > z0 + 0.5, JSON.stringify({ z0, z1 }));
  await nordicKey('?', true);
  const z2 = (await camera(page)).z;
  check('keyboard: `?` on a Nordic layout (Shift, keyCode 187) opens the help and the map does not zoom', (await helpDialogOf(page).isVisible()) && Math.abs(z2 - z1) < 0.05, JSON.stringify({ z1, z2 }));
  await page.keyboard.press('Escape');
  // MapLibre's own keys still work on the same map: an arrow pans, + zooms in, Shift and an arrow turns.
  await canvas.focus();
  const c0 = await camera(page);
  await key('ArrowLeft');
  await page.waitForTimeout(500);
  const c1 = await camera(page);
  await key('+');
  await page.waitForTimeout(500);
  const c2 = await camera(page);
  await key('Shift+ArrowRight');
  await page.waitForTimeout(500);
  const c3 = await camera(page);
  check('keyboard: MapLibre\'s own keys still work (an arrow pans, + zooms in, Shift+arrow turns)', Math.abs(c1.lng - c0.lng) + Math.abs(c1.lat - c0.lat) > 1e-4 && c2.z > c1.z + 0.5 && Math.abs(c3.b - c2.b) > 5, JSON.stringify({ pan: [c0.lng, c1.lng], zoom: [c1.z, c2.z], bearing: [c2.b, c3.b] }));
  await noErrors('keyboard: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// The mouse gestures the help describes, with real (trusted) input on the real map: drag, wheel, right-drag and Ctrl-drag.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  await page.evaluate(`${V}.stop()`);
  const area = await page.evaluate(`(() => { const r = ${MAP}.getCanvas().getBoundingClientRect(); return { x: r.left + r.width / 2 - 150, y: r.top + r.height / 2 - 20 }; })()`);
  const drag = async (button, dx, dy, modifier) => {
    if (modifier) await page.keyboard.down(modifier);
    await page.mouse.move(area.x, area.y);
    await page.mouse.down({ button });
    for (let i = 1; i <= 12; i++) { await page.mouse.move(area.x + (dx * i) / 12, area.y + (dy * i) / 12); await page.waitForTimeout(16); }
    await page.mouse.up({ button });
    if (modifier) await page.keyboard.up(modifier);
    await page.waitForTimeout(800);
  };
  const delta = async (fn) => { const before = await camera(page); await fn(); const after = await camera(page); return { before, after }; };
  const moved = await delta(() => drag('left', 120, 0));
  check('mouse: a drag moves the map (and does not turn or tilt it)', Math.abs(moved.after.lng - moved.before.lng) > 1e-3 && Math.abs(moved.after.b - moved.before.b) < 1 && Math.abs(moved.after.p - moved.before.p) < 1, JSON.stringify(moved));
  const turned = await delta(() => drag('right', 100, 0));
  check('mouse: a right-drag across turns the map', Math.abs(turned.after.b - turned.before.b) > 20, JSON.stringify(turned));
  const tilted = await delta(() => drag('right', 0, 60));
  check('mouse: a right-drag up or down tilts it', Math.abs(tilted.after.p - tilted.before.p) > 5, JSON.stringify(tilted));
  const ctrlTurn = await delta(() => drag('left', 100, 0, 'Control'));
  check('mouse: Ctrl and a drag across turns the map', Math.abs(ctrlTurn.after.b - ctrlTurn.before.b) > 20, JSON.stringify(ctrlTurn));
  const ctrlTilt = await delta(() => drag('left', 0, -50, 'Control'));
  check('mouse: Ctrl and a drag up or down tilts it', Math.abs(ctrlTilt.after.p - ctrlTilt.before.p) > 5, JSON.stringify(ctrlTilt));
  const wheel = await delta(async () => { await page.mouse.move(area.x, area.y); await page.mouse.wheel(0, -400); await page.waitForTimeout(900); });
  check('mouse: the wheel zooms', wheel.after.z > wheel.before.z + 0.2, JSON.stringify(wheel));
  // In 2D the map cannot be tilted (maxPitch 0): the help says tilting is for 3D.
  await page.getByRole('button', { name: 'Visning: 3D', exact: true }).click();
  await settle(page).catch(() => {});
  const flat = await delta(() => drag('right', 0, -60));
  check('mouse: in 2D a right-drag cannot tilt the map (the help says tilting is for 3D)', flat.after.p === 0, JSON.stringify(flat));
  await noErrors('mouse gestures: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// The touch gestures, with real touch input sent to the browser (a phone-sized touch screen): the real device is still on the manual list.
{
  const { browser, page, log } = await startPage({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  await readyWithRoute(page);
  await page.evaluate(`${V}.stop()`);
  const cdp = await page.context().newCDPSession(page);
  const spot = await page.evaluate(`(() => { const r = ${MAP}.getCanvas().getBoundingClientRect(); return { x: r.left + r.width / 2 - 30, y: r.top + r.height / 2 }; })()`);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const gesture = async (start, end) => {
    const before = await camera(page);
    await touch('touchStart', start);
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      await touch('touchMove', start.map(([x, y], k) => [x + (end[k][0] - x) * t, y + (end[k][1] - y) * t]));
      await page.waitForTimeout(20);
    }
    await touch('touchEnd', []);
    await page.waitForTimeout(900);
    return { before, after: await camera(page) };
  };
  const { x, y } = spot;
  const one = await gesture([[x, y]], [[x + 90, y + 10]]);
  check('touch: one finger moves the map (and does not zoom, turn or tilt it)', Math.abs(one.after.lng - one.before.lng) > 1e-3 && Math.abs(one.after.z - one.before.z) < 0.3 && Math.abs(one.after.b - one.before.b) < 1, JSON.stringify(one));
  const pinch = await gesture([[x - 30, y], [x + 30, y]], [[x - 90, y], [x + 90, y]]);
  check('touch: two fingers moving apart zoom in', pinch.after.z > pinch.before.z + 0.5, JSON.stringify(pinch));
  const a = (deg) => (deg * Math.PI) / 180;
  const twist = await gesture([[x - 70, y], [x + 70, y]], [[x - 70 * Math.cos(a(40)), y - 70 * Math.sin(a(40))], [x + 70 * Math.cos(a(40)), y + 70 * Math.sin(a(40))]]);
  check('touch: twisting two fingers turns the map', Math.abs(twist.after.b - twist.before.b) > 10, JSON.stringify(twist));
  const up = await gesture([[x - 50, y + 60], [x + 50, y + 60]], [[x - 50, y - 60], [x + 50, y - 60]]);
  const down = await gesture([[x - 50, y - 60], [x + 50, y - 60]], [[x - 50, y + 60], [x + 50, y + 60]]);
  check('touch: two fingers dragged up or down tilt the map', Math.abs(up.after.p - up.before.p) > 5 && Math.abs(down.after.p - down.before.p) > 5, JSON.stringify({ up, down }));
  // In 2D the map is flat (maxPitch 0): the same two-finger drag does not tilt it, as the help says («i 3D»).
  await page.getByRole('button', { name: 'Visning: 3D', exact: true }).click();
  await settle(page).catch(() => {});
  const flatUp = await gesture([[x - 50, y + 60], [x + 50, y + 60]], [[x - 50, y - 60], [x + 50, y - 60]]);
  const flatDown = await gesture([[x - 50, y - 60], [x + 50, y - 60]], [[x - 50, y + 60], [x + 50, y + 60]]);
  check('touch: in 2D two fingers dragged up or down do not tilt the map (the pitch stays 0)', flatUp.before.p === 0 && flatUp.after.p === 0 && flatDown.after.p === 0, JSON.stringify({ flatUp, flatDown }));
  await noErrors('touch gestures: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}
// A finger or a wheel on the dim part or the header of the open help does not scroll the host's page behind it; only the body scrolls.
for (const { name, size, mobile, dpr } of [
  { name: 'a mouse wheel', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'a finger', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
]) {
  const { browser, page, log } = await startPage({ size, mobile, dpr });
  // The viewer is a box in a page that is much taller than the window (and scrolls): a host's page.
  await page.evaluate((mob) => {
    const m = document.getElementById('map');
    m.style.flex = 'none'; m.style.position = 'absolute'; m.style.left = '10px'; m.style.top = '300px'; m.style.width = mob ? '300px' : '600px'; m.style.height = mob ? '420px' : '400px';
    document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'; document.body.style.height = '4000px'; document.body.style.position = 'static';
  }, mobile);
  await readyWithRoute(page);
  const cdp = await page.context().newCDPSession(page);
  const scrollY = () => page.evaluate(() => window.scrollY);
  // One scroll gesture (a wheel, or a finger dragged up) starting at the middle of what `locate` finds, with the page at the top
  // each time, so that the positions are the ones measured. `locate` returns a point in the window.
  const scrollAt = async (locate) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const [x, y] = await locate();
    if (mobile) {
      const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([px, py], id) => ({ x: px, y: py, id })) });
      await touch('touchStart', [[x, y]]);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x, y - i * 12]]); await page.waitForTimeout(16); }
      await touch('touchEnd', []);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 500);
    }
    await page.waitForTimeout(800);
  };
  const centre = (selector) => async () => { const r = await page.locator(selector).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const rootBox = await page.locator('.kart3d-root').boundingBox();
  // Control: with the help closed a scroll on the page outside the viewer does scroll the page.
  await scrollAt(async () => [rootBox.x + rootBox.width + 30 > size.width ? size.width - 8 : rootBox.x + rootBox.width + 30, 150]);
  const control = await scrollY();
  check(`help, ${name}: the control, with the help closed a scroll on the page scrolls it`, control > 50, `scrollY ${control}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await helpButtonOf(page).click();
  await scrollAt(async () => [rootBox.x + 4, rootBox.y + 4]); // the corner of the viewer: the dim part, which no panel covers
  const onDim = await scrollY();
  await scrollAt(centre('.kart3d-help-head'));
  const onHead = await scrollY();
  check(`help, ${name}: on the dim part and on the header the page does not scroll`, onDim === 0 && onHead === 0, JSON.stringify({ onDim, onHead }));
  await page.evaluate(() => { document.querySelector('.kart3d-help-body').scrollTop = 0; });
  await scrollAt(centre('.kart3d-help-body'));
  const inBody = await page.evaluate(() => ({ y: window.scrollY, top: document.querySelector('.kart3d-help-body').scrollTop }));
  check(`help, ${name}: on the body the body scrolls and the page does not`, inBody.top > 20 && inBody.y === 0, JSON.stringify(inBody));
  await page.evaluate(() => { const b = document.querySelector('.kart3d-help-body'); b.scrollTop = b.scrollHeight; });
  await scrollAt(centre('.kart3d-help-body'));
  check(`help, ${name}: at the end of the body a further scroll does not carry on to the page`, (await scrollY()) === 0, `scrollY ${await scrollY()}`);
  if (!mobile) {
    // The keyboard: with focus on the panel (where it lands) PageDown and Space scroll the help, not the host's page.
    const keyScrolled = [];
    for (const k of ['PageDown', 'Space', 'End']) {
      await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.kart3d-help-body').scrollTop = 0; });
      await page.locator('.kart3d-help-panel').focus();
      await page.keyboard.press(k);
      await page.waitForTimeout(400);
      keyScrolled.push({ k, ...(await page.evaluate(() => ({ y: window.scrollY, top: document.querySelector('.kart3d-help-body').scrollTop }))) });
    }
    check(`help, ${name}: PageDown, Space and End with focus on the panel scroll the help and not the page`, keyScrolled.every((s) => s.y === 0 && s.top > 20), JSON.stringify(keyScrolled));
  }
  await noErrors(`help, ${name}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}
{
  const { browser, page } = await launch();
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  check('hud: not there without ?hud=1', (await page.locator('#demo-hud').count()) === 0);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 17
console.log('\n== 17. The demo\'s own chrome: the app bar, the dialog, errors, the drop overlay, the theme switch ==');
const demoLayout = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('.demo-bar'), map = document.getElementById('map');
    const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
    const shown = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]'); };
    const b = box(bar), m = box(map);
    const parts = ['.demo-name', '#demo-open', '#demo-theme', '#demo-source'].map((sel) => { const e = document.querySelector(sel); return { sel, shown: shown(e), ...box(e) }; });
    const meets = (a, c) => a.x < c.r - 0.5 && a.r > c.x + 0.5 && a.y < c.b - 0.5 && a.b > c.y + 0.5;
    // Every piece of the demo that is on screen in the quiet state (the bar, the frame-time strip) against the viewer's box.
    const over = ['.demo-bar', '#demo-hud', '#demo-error', '#demo-drop'].map((s) => document.querySelector(s)).filter((e) => e && shown(e)).filter((e) => meets(box(e), m)).map((e) => e.className || e.id);
    const at = document.elementFromPoint(m.x + m.w / 2, m.y + m.h / 2);
    return { bar: b, map: m, parts, over, innerWidth, innerHeight, scrollWidth: document.documentElement.scrollWidth, barScroll: bar.scrollWidth, barClient: bar.clientWidth, mapHit: !!at && !!at.closest('#map'), dialogOpen: !!document.querySelector('dialog[open]') };
  });
const countModals = () => { window.__modalCalls = 0; const orig = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { window.__modalCalls++; return orig.call(this); }; };
const dragEvent = (page, type) =>
  page.evaluate((type) => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.gpx')); window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true })); }, type);
const dialogOf = (page) => page.locator('#demo-dialog');
const activeId = (page) => page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName);
// Focus goes back to «Åpne rute» when the dialog's 'close' event runs, a moment after the dialog is hidden.
const focusBack = (page) => page.waitForFunction(() => document.activeElement?.id === 'demo-open', null, { timeout: 2000 }).then(() => true, onTimeout(false));
const focusInDialog = (page) => page.evaluate(() => !!document.activeElement?.closest('#demo-dialog'));

// A: the page opens on the map alone, at five phone and desktop sizes (and 320 px, the narrowest).
for (const { name, size, mobile, dpr } of [
  { name: '320 x 568', size: { width: 320, height: 568 }, mobile: true, dpr: 2 },
  { name: '360 x 640', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '390 x 844', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
  { name: '844 x 390 (landscape phone)', size: { width: 844, height: 390 }, mobile: true, dpr: 3 },
  { name: '768 x 1024', size: { width: 768, height: 1024 }, mobile: true, dpr: 2 },
  { name: '1440 x 900', size: { width: 1440, height: 900 }, mobile: false, dpr: 1 },
]) {
  const tag = `demo at ${name}`;
  const { browser, page, log } = await startPage({ size, mobile, dpr, init: countModals });
  await readyWithRoute(page);
  const lay = await demoLayout(page);
  check(`${tag}: it opens on the map alone: no dialog, the dialog was never opened, the example is shown, nothing covers the map`, !lay.dialogOpen && (await page.evaluate('window.__modalCalls')) === 0 && lay.mapHit && !(await page.locator('#demo-error').isVisible()));
  check(`${tag}: the bar is one slim row (at most 56 px) and the viewer is the rest of the window, below it`, lay.bar.h <= 56 && lay.bar.y === 0 && Math.abs(lay.map.y - lay.bar.b) < 0.5 && Math.abs(lay.map.b - lay.innerHeight) < 1 && lay.map.w === lay.innerWidth, JSON.stringify({ bar: lay.bar, map: lay.map }));
  check(`${tag}: the bar shows the name, «Åpne rute», the theme switch and the source link, inside the bar and the window`, lay.parts.every((p) => p.shown && p.x >= -0.5 && p.r <= lay.innerWidth + 0.5 && p.b <= lay.bar.b + 0.5), JSON.stringify(lay.parts.map((p) => [p.sel, p.shown, Math.round(p.x), Math.round(p.r)])));
  check(`${tag}: nothing overflows sideways, and no part of the demo overlaps the viewer's box`, lay.scrollWidth <= lay.innerWidth && lay.barScroll <= lay.barClient && lay.over.length === 0, JSON.stringify({ sw: lay.scrollWidth, w: lay.innerWidth, bar: [lay.barScroll, lay.barClient], over: lay.over }));
  if (mobile) check(`${tag}: the bar's buttons are 44 x 44 px or more on touch`, lay.parts.filter((p) => p.sel !== '.demo-name').every((p) => p.w >= 43.5 && p.h >= 43.5), JSON.stringify(lay.parts.map((p) => [p.sel, Math.round(p.w), Math.round(p.h)])));
  const probe = await layoutProbe(page);
  check(`${tag}: the viewer's own shell still overlaps nothing, with every button 44 px on touch`, probe.overlaps.length === 0 && probe.outside.length === 0 && (!mobile || probe.small.length === 0), JSON.stringify({ o: probe.overlaps, out: probe.outside, small: probe.small }));
  const credits = await creditsOk(page, size);
  check(`${tag}: the credits are shown and not covered`, credits.ok, credits.text);
  await page.screenshot({ path: join(OUT, `17-open-${size.width}x${size.height}.png`) });
  check(`${tag}: no page errors`, log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// B: the dialog, at a desktop size and as a sheet on a phone.
for (const { name, size, mobile, dpr } of [
  { name: 'desktop 1280 x 800', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'phone 390 x 844', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
]) {
  const tag = `dialog, ${name}`;
  const { browser, page, log } = await startPage({ size, mobile, dpr });
  await readyWithRoute(page);
  check(`${tag}: «Åpne rute» opens it: a modal dialog named «Åpne rute», focus inside, with the file picker, «Eksempelrute», «Type tur» and the privacy sentence`, await (async () => {
    await openRouteDialog(page);
    const named = await page.getByRole('dialog', { name: 'Åpne rute', exact: true }).isVisible();
    const text = (await dialogOf(page).innerText()).replace(/\s+/g, ' ');
    const parts = (await page.locator('#demo-dialog input[type=file]').count()) === 1 && (await page.getByRole('button', { name: 'Eksempelrute', exact: true }).isVisible()) && (await page.getByRole('combobox', { name: 'Type tur', exact: true }).isVisible());
    return named && (await focusInDialog(page)) && parts && text.includes('Filen leses i nettleseren og lastes ikke opp noe sted.');
  })());
  await page.waitForTimeout(400); // its opening animation (a few px of slide) is over
  const rect = await dialogOf(page).evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.x, r: b.right, y: b.y, b: b.bottom, w: b.width, h: b.height, iw: innerWidth, ih: innerHeight }; });
  if (mobile) check(`${tag}: a sheet from the bottom edge, as wide as the screen and inside it`, Math.abs(rect.x) < 1 && Math.abs(rect.r - rect.iw) < 1 && Math.abs(rect.b - rect.ih) < 1 && rect.y >= 0, JSON.stringify(rect));
  else check(`${tag}: a panel in the middle of the window, not wider than 440 px`, Math.abs((rect.x + rect.r) / 2 - rect.iw / 2) < 2 && Math.abs((rect.y + rect.b) / 2 - rect.ih / 2) < 2 && rect.w <= 441, JSON.stringify(rect));
  const targets = await page.evaluate(() => [...document.querySelectorAll('#demo-dialog button, #demo-dialog select, #demo-dialog .demo-dropzone')].map((e) => { const b = e.getBoundingClientRect(); return `${e.id || e.className} ${Math.round(b.width)}x${Math.round(b.height)}`; }).filter((s) => { const [w, h] = s.split(' ').pop().split('x').map(Number); return w < 43.5 || h < 43.5; }));
  if (mobile) check(`${tag}: every control in it is 44 px or more on touch`, targets.length === 0, targets.join(', '));
  await page.screenshot({ path: join(OUT, `17-dialog-${size.width}x${size.height}.png`) });
  // The page behind it takes nothing: a press where the map is lands on the dialog's backdrop. The viewer's keys are quiet.
  check(`${tag}: the page behind it is out of reach (the backdrop is on top of the viewer)`, await page.evaluate(() => document.elementFromPoint(innerWidth / 2, 100)?.id === 'demo-dialog' || !!document.elementFromPoint(innerWidth / 2, 100)?.closest('#demo-dialog')));
  await page.keyboard.press('3');
  await page.keyboard.press('?');
  await page.waitForTimeout(400);
  check(`${tag}: the viewer's keys (3, ?) do nothing while the dialog has focus`, (await state(page)).mode === '3d' && !(await helpDialogOf(page).isVisible()));
  await page.keyboard.press('Escape');
  await dialogOf(page).waitFor({ state: 'hidden' });
  check(`${tag}: Escape closes it and focus goes back to «Åpne rute»`, await focusBack(page), await activeId(page));
  // The same key does work in the viewer, so the check above can fail.
  const mid = await page.evaluate(() => { const r = document.querySelector('canvas.maplibregl-canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.3 }; });
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.press('3');
  await waitState(page, (s) => s.mode === '2d', 15000).catch(() => {});
  check(`${tag}: control: the same key with focus in the viewer does switch to 2D`, (await state(page)).mode === '2d');
  await page.keyboard.press('3');
  await waitState(page, (s) => s.mode === '3d', 30000).catch(() => {});
  await openRouteDialog(page);
  await page.mouse.click(2, 2); // the backdrop
  await dialogOf(page).waitFor({ state: 'hidden' });
  check(`${tag}: a press on the backdrop closes it, and focus goes back`, await focusBack(page));
  await openRouteDialog(page);
  await dialogOf(page).locator('h2').click(); // a press inside does not close it
  check(`${tag}: a press inside it does not close it`, await dialogOf(page).isVisible());
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  await dialogOf(page).waitFor({ state: 'hidden' });
  check(`${tag}: the close button closes it, and focus goes back`, await focusBack(page));
  await noErrors(`${tag}: no console errors, no page errors`, page, log, { requests: false });
  await browser.close();
}

// C: a route shown closes the dialog; an error is shown where the visitor is looking; dropping works with the dialog closed and open.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  const errorPlaces = async () => ({
    page: (await page.locator('#demo-error').isVisible()) ? (await page.locator('#demo-error').innerText()).replace(/\s+/g, ' ') : null,
    dialog: (await page.locator('#demo-dialog-error').isVisible()) ? (await page.locator('#demo-dialog-error').innerText()).replace(/\s+/g, ' ') : null,
  });
  await openRouteDialog(page);
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await page.locator('#file').setInputFiles(join(here, '../../test/fixtures/synthetic-bike-20km.gpx'));
  await waitNewRoute(page);
  await dialogOf(page).waitFor({ state: 'hidden', timeout: 5000 });
  check('a route shown from the dialog closes it, and focus is on «Åpne rute»', (await page.evaluate(`${V}.getRoute().title`)) === 'Synthetic bike 20 km' && (await focusBack(page)));
  await openRouteDialog(page);
  await page.locator('#file').setInputFiles({ name: 'notes.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('this is not xml') });
  await page.locator('#demo-dialog-error').waitFor({ state: 'visible', timeout: 10000 });
  let places = await errorPlaces();
  check('a bad file with the dialog open: the error is in the dialog, the dialog stays open, the page\'s box is empty', places.dialog?.includes('Kunne ikke vise filen') && places.page === null && (await dialogOf(page).isVisible()), JSON.stringify(places));
  await page.screenshot({ path: join(OUT, '17-dialog-error.png') });
  await page.keyboard.press('Escape');
  await dialogOf(page).waitFor({ state: 'hidden' });
  await page.locator('#demo-error').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  places = await errorPlaces();
  check('closing the dialog moves the error to the page\'s box (it was not read away), and not twice', places.page?.includes('Kunne ikke vise filen') && places.dialog === null, JSON.stringify(places));
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  check('the box closes with its button', (await errorPlaces()).page === null);
  await dropFile(page, 'notes.gpx', 'this is not xml');
  await page.locator('#demo-error').waitFor({ state: 'visible', timeout: 10000 });
  places = await errorPlaces();
  check('a bad file dropped on the page with the dialog closed: the error is in the page\'s box and the dialog stays closed', places.page?.includes('Kunne ikke vise filen') && places.dialog === null && !(await dialogOf(page).isVisible()), JSON.stringify(places));
  await openRouteDialog(page);
  places = await errorPlaces();
  check('opening the dialog moves that error into it', places.dialog?.includes('Kunne ikke vise filen') && places.page === null, JSON.stringify(places));
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await dropFile(page, 'again.gpx', generateGpx(500));
  await waitNewRoute(page);
  await dialogOf(page).waitFor({ state: 'hidden', timeout: 5000 });
  places = await errorPlaces();
  check('a file dropped while the dialog is open is shown, closes the dialog and clears the error', (await page.evaluate(`${V}.getRoute().title`)) === 'Generated' && places.page === null && places.dialog === null, JSON.stringify(places));
  // The drop overlay: shown while a file is dragged over the page with the dialog closed, never while it is open (the dialog's own
  // place to drop is lit instead), gone again at once when the drag leaves or the file is dropped, and it takes no press.
  await dragEvent(page, 'dragenter');
  const overlayShown = await page.locator('#demo-drop').isVisible();
  const overlayPassive = await page.evaluate(() => getComputedStyle(document.getElementById('demo-drop')).pointerEvents === 'none');
  await page.screenshot({ path: join(OUT, '17-drop-overlay.png') });
  await dragEvent(page, 'dragleave');
  check('dragging a file over the page shows the overlay (it takes no press), and leaving takes it away', overlayShown && overlayPassive && !(await page.locator('#demo-drop').isVisible()) && (await page.evaluate(() => document.documentElement.dataset.demoDragging)) === undefined);
  await dragEvent(page, 'dragenter');
  await dragEvent(page, 'drop');
  check('dropping hides the overlay at once', !(await page.locator('#demo-drop').isVisible()));
  await page.locator('#demo-error').waitFor({ state: 'visible', timeout: 10000 }); // the dropped file is not GPX: an error follows
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  await openRouteDialog(page);
  await dragEvent(page, 'dragenter');
  check('dragging a file over the open dialog lights its drop area and shows no overlay over it', !(await page.locator('#demo-drop').isVisible()) && (await page.evaluate(() => document.documentElement.dataset.demoDragging)) === '');
  await dragEvent(page, 'dragleave');
  check('...and leaving puts both away', (await page.evaluate(() => document.documentElement.dataset.demoDragging)) === undefined);
  await noErrors('dialog, errors and drops: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

// D: the dialog opens by itself only when there is nothing to show: the example did not load.
{
  const blocked = (url) => isExample(url); // its own function, so that unroute below takes away the block and not the walk
  const { browser, page, log } = await startPage({ size: { width: 390, height: 844 }, mobile: true, dpr: 3, block: blocked });
  await dialogOf(page).waitFor({ state: 'visible', timeout: 20000 });
  const errText = (await page.locator('#demo-dialog-error').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('the example did not load: the dialog opened by itself with the reason in it, focus inside, the page\'s box empty, nothing on the map', errText.includes('Kunne ikke laste eksempelruta') && (await focusInDialog(page)) && !(await page.locator('#demo-error').isVisible()) && (await page.evaluate(`${V}.getRoute()`)) === null, errText);
  await page.screenshot({ path: join(OUT, '17-example-failed.png') });
  await page.keyboard.press('Escape');
  await dialogOf(page).waitFor({ state: 'hidden' });
  await page.waitForTimeout(500);
  check('closing it leaves it closed, with the error in the page\'s box where the visitor looks now', !(await dialogOf(page).isVisible()) && (await page.locator('#demo-error').innerText()).includes('Kunne ikke laste eksempelruta'));
  await page.context().unroute(blocked);
  await openRouteDialog(page);
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await page.getByRole('button', { name: 'Eksempelrute', exact: true }).click();
  await waitNewRoute(page);
  await dialogOf(page).waitFor({ state: 'hidden', timeout: 5000 });
  check('«Eksempelrute» in the dialog loads the example (once the file is reachable), closes the dialog and clears the error', (await page.evaluate(`${V}.getRoute().title`)) === 'Synthetic walk 5 km' && !(await page.locator('#demo-error').isVisible()));
  check('no page errors (the blocked request is expected)', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// E: the theme switch. The demo's choice: Auto by default, remembered, forced by ?theme=, given to the viewer, and the demo's own colours follow.
{
  const KEY = 'kart3d-demo-theme';
  const { browser, page, log } = await startPage({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  const read = () => page.evaluate((key) => ({
    choice: document.documentElement.dataset.demoTheme, label: document.getElementById('demo-theme').getAttribute('aria-label'),
    viewer: window.kart3dDemo.viewer.getState().theme, attr: document.getElementById('map').dataset.kart3dTheme,
    scheme: getComputedStyle(document.documentElement).colorScheme, bar: getComputedStyle(document.querySelector('.demo-bar')).backgroundColor,
    page: getComputedStyle(document.body).backgroundColor, stored: localStorage.getItem(key),
  }), KEY);
  const themeButton = page.getByRole('button', { name: /^Tema: / });
  const LIGHT_BAR = 'rgb(255, 255, 255)', DARK_BAR = 'rgb(27, 32, 44)';
  await readyWithRoute(page);
  let t = await read();
  check('theme: Auto to begin with: the button says so, the viewer follows the system (light here), the page is light, nothing stored', t.choice === 'auto' && t.label === 'Tema: Auto' && t.viewer === 'light' && t.attr === 'light' && t.bar === LIGHT_BAR && t.stored === null, JSON.stringify(t));
  check('theme: the page\'s colour-scheme allows both, so native controls follow the system', t.scheme === 'light dark', t.scheme);
  await page.emulateMedia({ colorScheme: 'dark' });
  await waitState(page, (s) => s.theme === 'dark', 5000).catch(() => {});
  t = await read();
  check('theme: Auto follows the system live: the viewer, the element and the demo\'s own bar all go dark with no script of the demo', t.viewer === 'dark' && t.attr === 'dark' && t.bar === DARK_BAR && t.choice === 'auto', JSON.stringify(t));
  await page.screenshot({ path: join(OUT, '17-auto-dark.png') });
  await themeButton.click();
  t = await read();
  check('theme: the first press gives «Lys»: the viewer and the page are light although the system is dark, and it is stored', t.choice === 'light' && t.label === 'Tema: Lys' && t.viewer === 'light' && t.attr === 'light' && t.bar === LIGHT_BAR && t.scheme === 'light' && t.stored === 'light', JSON.stringify(t));
  await themeButton.click();
  t = await read();
  const look = await page.evaluate(`({ bg: ${MAP}.getPaintProperty('kart3d-background', 'background-color'), sky: ${MAP}.getSky()['sky-color'] })`);
  check('theme: the second press gives «Mørk»: the viewer (state, element, night sky and dark map) and the page are dark, native controls dark, stored', t.choice === 'dark' && t.label === 'Tema: Mørk' && t.viewer === 'dark' && t.attr === 'dark' && t.bar === DARK_BAR && t.scheme === 'dark' && t.stored === 'dark' && look.bg === '#141a26' && look.sky === '#0b1220', JSON.stringify({ ...t, look }));
  await page.emulateMedia({ colorScheme: 'light' }); // not null: that would hand the choice back to this machine's own setting
  await page.screenshot({ path: join(OUT, '17-theme-dark.png') });
  // The dialog, the error box and the overlay in dark: the demo's colours, and a native select that follows.
  await openRouteDialog(page);
  const dialogLook = await page.evaluate(() => ({ bg: getComputedStyle(document.getElementById('demo-dialog')).backgroundColor, select: getComputedStyle(document.getElementById('activity')).colorScheme, fg: getComputedStyle(document.getElementById('demo-dialog')).color }));
  check('theme dark: the dialog is dark with light text, and its select takes the dark colour-scheme', dialogLook.bg === DARK_BAR && dialogLook.select === 'dark' && /rgb\(2[0-9]{2}, 2[0-9]{2}, 2[0-9]{2}\)/.test(dialogLook.fg), JSON.stringify(dialogLook));
  await page.locator('#file').setInputFiles({ name: 'notes.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('this is not xml') });
  await page.locator('#demo-dialog-error').waitFor({ state: 'visible', timeout: 10000 });
  const errLook = await page.evaluate(() => getComputedStyle(document.getElementById('demo-dialog-error')).backgroundColor);
  await page.screenshot({ path: join(OUT, '17-theme-dark-dialog.png') });
  await page.keyboard.press('Escape');
  const boxLook = await page.evaluate(() => getComputedStyle(document.getElementById('demo-error')).backgroundColor);
  check('theme dark: the error (in the dialog and in the page\'s box) is a dark red, not the light pink', errLook === 'rgb(74, 35, 38)' && boxLook === 'rgb(74, 35, 38)', `${errLook} | ${boxLook}`);
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  await dragEvent(page, 'dragenter');
  const dropLook = await page.evaluate(() => getComputedStyle(document.querySelector('#demo-drop p')).backgroundColor);
  await dragEvent(page, 'dragleave');
  check('theme dark: the drop overlay\'s label is dark', dropLook === DARK_BAR, dropLook);
  // It lasts: a reload opens on the same choice, and the viewer is made with it (its state says so as soon as it exists).
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  t = await read();
  check('theme: «Mørk» survives a reload: the button, the page and the viewer (made with it)', t.choice === 'dark' && t.label === 'Tema: Mørk' && t.viewer === 'dark' && t.attr === 'dark' && t.bar === DARK_BAR && t.stored === 'dark', JSON.stringify(t));
  await themeButton.click();
  t = await read();
  check('theme: the third press is «Auto» again, and that is what is stored and what a reload gives', t.choice === 'auto' && t.stored === 'auto' && t.viewer === 'light', JSON.stringify(t));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  check('theme: «Auto» survives a reload', (await read()).choice === 'auto');
  await noErrors('theme switch: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}
{
  const KEY = 'kart3d-demo-theme';
  // ?theme= forces one for the visit, and is never written; a press is the visitor's own choice and is.
  const { browser, page, log } = await launch({ size: { width: 1280, height: 800 } });
  await page.goto(`${URL_}?theme=dark`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  const read = () => page.evaluate((key) => ({ choice: document.documentElement.dataset.demoTheme, viewer: window.kart3dDemo.viewer.getState().theme, stored: localStorage.getItem(key) }), KEY);
  let t = await read();
  check('?theme=dark: the page and the viewer are dark with the system light, and nothing is stored', t.choice === 'dark' && t.viewer === 'dark' && t.stored === null, JSON.stringify(t));
  await page.evaluate((key) => localStorage.setItem(key, 'dark'), KEY);
  await page.goto(`${URL_}?theme=light`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  t = await read();
  check('?theme=light wins over a stored «Mørk», which stays as it was', t.choice === 'light' && t.viewer === 'light' && t.stored === 'dark', JSON.stringify(t));
  await page.goto(`${URL_}?theme=sepia`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  t = await read();
  check('?theme=something else is ignored: the stored choice holds', t.choice === 'dark' && t.viewer === 'dark', JSON.stringify(t));
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  check('no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 18
console.log('\n== 18. A strict policy and no referrer: nothing refused, nothing sent but tile requests, and none of them carries a Referer ==');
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
const STRICT_URL = strictServer.resolvedUrls.local[0];
const STRICT_ORIGIN = new URL(STRICT_URL).origin;
// Counts what the page's own thread fetches (the requests of a worker do not pass here), with the credentials mode of each.
const countFetches = () => {
  window.__fetches = [];
  const original = window.fetch;
  window.fetch = function (input, init) {
    window.__fetches.push({ url: String(input?.url ?? input), credentials: init?.credentials ?? null });
    return original.apply(this, arguments);
  };
};
const tilesIn = (log) => log.referers.filter((r) => isTileUrl(r.url) && !r.url.includes('probe='));
/** The tile requests the browser made (the probes of this run's own are not tiles), whether or not their headers could be read. */
const tileRequestsOf = (log) => log.requests.filter((u) => isTileUrl(u) && !u.includes('probe='));
/** Every tile request has its Referer read, or is one the browser cancelled (which has no headers to read): nothing was left out of a count. */
const allTilesRead = (log) => tilesIn(log).length + log.unread.filter((u) => isTileUrl(u) && !u.includes('probe=')).length === tileRequestsOf(log).length && log.unread.filter((u) => isTileUrl(u) && !log.aborted.has(u)).length === 0;
const tileCounts = (list) => {
  const hosts = new Map();
  for (const r of list) hosts.set(new URL(r.url).host, (hosts.get(new URL(r.url).host) ?? 0) + 1);
  return [...hosts].map(([host, n]) => `${n} to ${host}`).join(', ');
};
// A fetch made inside MapLibre's own worker, of a tile host's address that only this check asks for; what Referer came with it.
const probeFromWorker = async (page, log, name) => {
  const worker = page.workers().find((w) => /maplibre-gl-worker/.test(w.url()));
  const url = `https://tiles.mapterhorn.com/0/0/0.webp?probe=${name}`;
  if (!worker) return { found: false };
  const status = await worker.evaluate(async (u) => (await fetch(u, { mode: 'cors', credentials: 'omit' })).status, url).catch((e) => String(e));
  await new Promise((done) => setTimeout(done, 300));
  await log.headersRead();
  const seen = log.referers.find((r) => r.url === url);
  return { found: true, status, seen: !!seen, referer: seen?.referer ?? null };
};
{
  // The strict server serves demo/dist, whatever BASE says about the server of the other runs: it must be the build of what is on disk now.
  const newest = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((t, e) => Math.max(t, statSync(join(e.parentPath ?? e.path, e.name)).mtimeMs), 0);
  const built = statSync(join(demoDir, 'dist', 'index.html')).mtimeMs;
  const sources = Math.max(newest(join(demoDir, 'src')), statSync(join(demoDir, 'index.html')).mtimeMs, newest(join(demoDir, '..', 'dist')));
  check('strict server: demo/dist is newer than the demo\'s sources and the library\'s dist (npm run build, then npm --prefix demo run build)', built >= sources, `${new Date(built).toISOString()} against ${new Date(sources).toISOString()}`);
}
{
  // The server first: the header on the page and on the script, no inline script, the meta.
  const response = await fetch(STRICT_URL);
  const html = await response.text();
  const policy = response.headers.get('content-security-policy') ?? '';
  const directive = (name) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';
  const script = html.match(/<script[^>]*\bsrc="([^"]+)"/)?.[1];
  const scriptPolicy = script ? ((await fetch(new URL(script, STRICT_URL))).headers.get('content-security-policy') ?? '') : '';
  check('strict server: the page and its script come with a Content-Security-Policy whose script-src is \'self\' alone', directive('script-src') === "script-src 'self'" && scriptPolicy === policy && !/unsafe-eval/.test(policy), policy);
  // And every other kind of file the demo is made of: a lazy script chunk, a stylesheet, MapLibre's worker, the GPX worker, the example route; a HEAD and the base without its slash.
  const assets = readdirSync(join(demoDir, 'dist', 'assets'));
  const sample = Object.fromEntries([['chunk', /^route-.*\.js$/], ['stylesheet', /\.css$/], ['MapLibre worker', /^maplibre-gl-worker-.*\.mjs$/], ['GPX worker', /^gpxWorker-.*\.js$/], ['example route', /\.gpx$/]].map(([kind, re]) => [kind, assets.find((a) => re.test(a))]));
  const policies = {};
  for (const [kind, file] of Object.entries(sample)) policies[kind] = file ? (await fetch(new URL(`assets/${file}`, STRICT_URL))).headers.get('content-security-policy') : 'no such file in dist/assets';
  policies.HEAD = (await fetch(STRICT_URL, { method: 'HEAD' })).headers.get('content-security-policy');
  policies['base without a slash'] = (await fetch(STRICT_URL.replace(/\/$/, ''))).headers.get('content-security-policy');
  const bare = await (await fetch(STRICT_URL.replace(/\/$/, ''))).text();
  check('strict server: the same header is on a script chunk, a stylesheet, MapLibre\'s worker, the GPX worker, the example route, a HEAD request and the base without its slash, and that last one has the meta too', Object.values(policies).every((p) => p === policy) && /<meta name="referrer" content="no-referrer"/.test(bare), JSON.stringify(Object.fromEntries(Object.entries(policies).map(([k, p]) => [k, p === policy]))));
  check('strict server: the page has <meta name="referrer" content="no-referrer"> and no inline script', /<meta name="referrer" content="no-referrer"/.test(html) && !/<script(?![^>]*\bsrc=)[^>]*>/.test(html), `${html.length} bytes`);
  check('strict server: connect-src allows the two tile hosts and the page itself, and nothing else', directive('connect-src') === "connect-src 'self' https://cache.kartverket.no https://tiles.mapterhorn.com", directive('connect-src'));
}
{
  // The token in the address: it must not reach any host, whatever else is true.
  const { browser, page, log } = await startPage({ strict: true, init: countFetches }, `${STRICT_URL}?token=SECRET123`);
  await readyWithRoute(page);
  check('strict: the policy and the meta are what the page runs under (the meta is in the document, the header was read for it)', await page.evaluate(() => document.querySelector('meta[name="referrer"]')?.content === 'no-referrer'));
  await page.evaluate(`${V}.setSpeed(2); ${V}.play()`);
  await sleep(page, 2500);
  await chooseBasemap(page, 'toporaster');
  await settle(page).catch(() => {});
  await toggleMode(page);
  await settle(page).catch(() => {});
  await toggleMode(page);
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.getByRole('button', { name: 'Hjelp', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.evaluate(`${V}.pause()`);
  await settle(page).catch(() => {});
  // A file over 2 MiB goes to the GPX worker, which the policy must also let start.
  await dropFile(page, 'big.gpx', generateGpx(BIG_POINTS));
  await waitNewRoute(page);
  await settle(page).catch(() => {});
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  await log.headersRead();
  const tiles = tilesIn(log);
  const fetches = await page.evaluate(() => window.__fetches);
  const tileFetches = fetches.filter((f) => isTileUrl(f.url));
  check('strict: the viewer opened, played, changed basemap, mode and theme, opened the help and parsed a big file in a worker, and the page reported no violation', log.violations.length === 0 && (await page.getByRole('button', { name: 'Hjelp', exact: true }).count()) === 1 && /maplibre-gl-worker/.test(log.workers.join(' ')) && /gpxWorker/.test(log.workers.join(' ')), JSON.stringify({ violations: log.violations, workers: log.workers.map((w) => w.split('/').pop()) }));
  check('strict: no console message about a policy, and no page error', !log.errors.some((e) => /Content Security Policy/i.test(e.text)) && log.pageErrors.length === 0, JSON.stringify([...log.errors.map((e) => e.text.slice(0, 120)), ...log.pageErrors]));
  const hosts = new Set(log.requests.filter((u) => /^https?:/.test(u)).map((u) => new URL(u).origin));
  check('strict: every request went to the page\'s own origin or to one of the two tile hosts', [...hosts].every((h) => h === STRICT_ORIGIN || isTileUrl(`${h}/`)), [...hosts].join(' '));
  check('strict: tile requests were made (basemap and elevation), more than a hundred', tiles.length > 100 && tiles.some((r) => r.url.includes('mapterhorn')) && tiles.some((r) => r.url.includes('kartverket')), tileCounts(tiles));
  check('strict, the page with the no-referrer meta: no tile request carries a Referer, and every tile request was counted (the Referer of each was read, but for the ones the browser cancelled)', tiles.every((r) => r.referer === null) && allTilesRead(log), `${tiles.length} tile requests read of ${tileRequestsOf(log).length} (${tileCounts(tiles)}); with a Referer: ${tiles.filter((r) => r.referer).length}; cancelled, no headers: ${log.unread.length}`);
  check('strict, with the meta: no request at all, to any host, carries a Referer', log.referers.length > 0 && log.referers.every((r) => r.referer === null), `${log.referers.length} requests read; with a Referer: ${log.referers.filter((r) => r.referer).length}`);
  check('strict: every tile request was made by the page\'s own thread, none by MapLibre\'s worker (the Referer rule of a worker is not the page\'s, see below)', tileFetches.length === log.requests.filter(isTileUrl).length, `${tileFetches.length} fetches, ${log.requests.filter(isTileUrl).length} requests`);
  check('strict: the token in the address (?token=SECRET123) was never sent anywhere, in a Referer or in any other request', log.referers.every((r) => !(r.referer ?? '').includes('SECRET123') && (r.url.startsWith(STRICT_ORIGIN) || !r.url.includes('SECRET123'))), `${log.referers.length} requests read`);
  // What a worker does. MapLibre's own worker is the one a viewer starts; a request made in it follows the policy of the worker's script, not the page's.
  const plain = await probeFromWorker(page, log, 'worker-under-meta');
  check('strict: a fetch made inside MapLibre\'s worker, whatever the page\'s meta says, carries the page\'s origin and nothing more as Referer (the worker has its own referrer policy)', plain.found && plain.seen && plain.referer === `${STRICT_ORIGIN}/`, JSON.stringify(plain));
  check('strict: the token is not in that one either', !(plain.referer ?? '').includes('SECRET123'));
  // The listener inside the worker works: a fetch made there to a host the policy does not allow is reported (and taken out again, so that it is not counted against the page).
  const before = log.violations.length;
  const refused = await page.workers().find((w) => /maplibre-gl-worker/.test(w.url()))?.evaluate((u) => fetch(u).then(() => 'answered', () => 'refused'), 'https://example.invalid/not-allowed').catch((e) => String(e));
  await sleep(page, 300);
  const reported = log.violations.splice(before);
  check('strict: a violation inside MapLibre\'s worker is seen (a fetch there to a host outside connect-src is refused and reported as a connect-src violation of the worker)', refused === 'refused' && reported.length === 1 && /^connect-src https:\/\/example\.invalid\/not-allowed \(in a worker\)$/.test(reported[0]), JSON.stringify({ refused, reported }));
  log.errors.splice(0, log.errors.length, ...log.errors.filter((e) => !/example\.invalid/.test(e.text + e.url)));
  await noErrors('strict: no console errors, no page errors, no failed request but the tile hosts\'', page, log);
  await browser.close();
}
{
  // A host that serves its worker script with Referrer-Policy: no-referrer is covered in the worker too.
  const { browser, page, log } = await launch({ strict: true });
  await page.context().route('**/maplibre-gl-worker-*.mjs', async (route) => {
    const upstream = await route.fetch();
    await route.fulfill({ response: upstream, headers: { ...upstream.headers(), 'referrer-policy': 'no-referrer' } });
  });
  await page.goto(`${STRICT_URL}?token=SECRET123`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await readyWithRoute(page);
  const covered = await probeFromWorker(page, log, 'worker-with-header');
  check('strict: with the worker script served with Referrer-Policy: no-referrer, a fetch made inside MapLibre\'s worker carries no Referer', covered.found && covered.seen && covered.referer === null, JSON.stringify(covered));
  await browser.close();
}
{
  // Without the meta (a host that forgot it): kart3d sends the browser's default, the page's origin and not its path, query or token.
  const { browser, page, log } = await launch({ strict: true });
  const pathname = new URL(STRICT_URL).pathname;
  await page.context().route((url) => url.pathname === pathname, async (route) => {
    const upstream = await route.fetch();
    await route.fulfill({ response: upstream, body: (await upstream.text()).replace(/<meta name="referrer"[^>]*>/, '') });
  });
  await page.goto(`${STRICT_URL}?token=SECRET123`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await readyWithRoute(page);
  await log.headersRead();
  const tiles = tilesIn(log);
  check('strict, a page without the meta: the tile requests carry the page\'s origin as Referer (the browser\'s default policy), never its path or the token', !(await page.evaluate(() => !!document.querySelector('meta[name="referrer"]'))) && tiles.length > 20 && tiles.every((r) => r.referer === `${STRICT_ORIGIN}/`) && allTilesRead(log), `${tiles.length} tile requests, Referers: ${[...new Set(tiles.map((r) => r.referer))].join(' ')}`);
  // The default policy sends the whole address to the page's OWN origin: so a token in the address reaches the host's own server (its logs) in the requests the page makes there.
  const leaks = log.referers.filter((r) => (r.referer ?? '').includes('SECRET123'));
  check('strict, a page without the meta: the requests to the page\'s own origin (script chunks, the workers\' files, the example route) carry the whole address, token included, and no request to another host does', leaks.length > 0 && leaks.every((r) => r.url.startsWith(STRICT_ORIGIN)) && log.referers.filter((r) => !r.url.startsWith(STRICT_ORIGIN)).every((r) => !(r.referer ?? '').includes('SECRET123')), `${leaks.length} requests to the page's origin carried it, for example ${[...new Set(leaks.map((r) => new URL(r.url).pathname.split('/').pop()))].slice(0, 4).join(', ')}`);
  await browser.close();
}
// The same page, served another way: what a host does instead of the meta, and what it does if it loosens the policy.
const asServed = async (page, { meta = '', headers = {} } = {}) => {
  const pathname = new URL(STRICT_URL).pathname;
  await page.context().route((url) => url.pathname === pathname, async (route) => {
    const upstream = await route.fetch();
    await route.fulfill({ response: upstream, headers: { ...upstream.headers(), ...headers }, body: (await upstream.text()).replace(/<meta name="referrer"[^>]*>/, meta) });
  });
  await page.goto(`${STRICT_URL}?token=SECRET123`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
};
{
  // The header instead of the meta: Referrer-Policy: no-referrer on the page, no meta in it.
  const { browser, page, log } = await launch({ strict: true });
  await asServed(page, { headers: { 'referrer-policy': 'no-referrer' } });
  await readyWithRoute(page);
  await log.headersRead();
  const tiles = tilesIn(log);
  check('strict, a page with the Referrer-Policy: no-referrer HEADER and no meta: no request at all carries a Referer', !(await page.evaluate(() => !!document.querySelector('meta[name="referrer"]'))) && tiles.length > 20 && log.referers.every((r) => r.referer === null) && allTilesRead(log), `${tiles.length} tile requests, ${log.referers.length} requests read, with a Referer: ${log.referers.filter((r) => r.referer).length}`);
  // The page's header does not reach a fetch made inside MapLibre's worker either: only the header of the worker's own script does.
  const inWorker = await probeFromWorker(page, log, 'worker-under-page-header');
  check('strict, with the HEADER on the page: a fetch made inside MapLibre\'s worker still carries the page\'s origin (the worker\'s policy is the one on its own script)', inWorker.found && inWorker.seen && inWorker.referer === `${STRICT_ORIGIN}/`, JSON.stringify(inWorker));
  await browser.close();
}
{
  // A host that sets a looser policy of its own gets what that says: kart3d does not override it.
  const { browser, page, log } = await launch({ strict: true });
  await asServed(page, { meta: '<meta name="referrer" content="unsafe-url" />' });
  await readyWithRoute(page);
  await log.headersRead();
  const tiles = tilesIn(log);
  check('strict, a page whose own policy is unsafe-url: the tile requests carry the whole address, token included (kart3d does not override the page\'s policy)', tiles.length > 20 && tiles.every((r) => (r.referer ?? '').includes('token=SECRET123')), `${tiles.length} tile requests, Referer of the first: ${tiles[0]?.referer}`);
  await browser.close();
}
{
  // The server-rendered container: a `style` attribute that is part of the parsed page is refused under style-src 'self'; the same style set from script is not.
  const { browser, page, log } = await launch({ strict: true });
  const policy = (await fetch(STRICT_URL)).headers.get('content-security-policy');
  await page.context().route(`${STRICT_ORIGIN}/ssr.html`, (route) => route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': policy }, body: '<!doctype html><meta charset="utf-8"><div id="a" class="kart3d-viewer" style="width:100%;height:300px"></div>' }));
  await page.goto(`${STRICT_ORIGIN}/ssr.html`, { waitUntil: 'load' });
  await page.evaluate(() => { const d = document.createElement('div'); d.style.width = '100%'; d.style.setProperty('--x', '1'); document.body.append(d); });
  await sleep(page, 300);
  const reported = log.violations.splice(0);
  check('strict, style-src \'self\': a style attribute in the server-rendered page is refused (style-src-attr), and styles set from script (element.style) are not', reported.length === 1 && /^style-src-attr /.test(reported[0]), JSON.stringify(reported));
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 19
console.log('\n== 19. A host-shaped route (2000 vertices, two segments, a drive, no times, some heights missing, four totals) in a host-shaped page, under the strict policy ==');
{
  const { browser, page, log } = await startPage({ strict: true, init: countFetches }, STRICT_URL);
  await readyWithRoute(page);
  // A host's page: a dark page colour and its own tokens (an oklch() accent, a color-mix() surface, its own font), with the theme passed and switched by the host.
  await page.evaluate(() => {
    const s = document.body.style;
    s.setProperty('background', '#202733');
    s.setProperty('--kart3d-accent', 'oklch(0.72 0.11 150)');
    s.setProperty('--kart3d-bg', 'color-mix(in oklab, #202733 85%, transparent)');
    s.setProperty('--kart3d-fg', '#dde3ea');
    s.setProperty('--kart3d-border', '#3b4453');
    s.setProperty('--kart3d-font', "'Inter Variable', system-ui, sans-serif");
    window.kart3dDemo.viewer.setTheme('dark');
  });
  // 1200 + 800 vertices, 5 km apart, no times, a height missing at every seventh vertex of the first segment (so the terrain is the profile's source).
  const A = { lon: 10.15, lat0: 59.28, lat1: 59.31 }, B = { lon: 10.23, lat0: 59.345, lat1: 59.365 };
  const hostRouteDoc = await page.evaluate(({ A, B }) => {
    const line = (lon, a, b, n, missing) => Array.from({ length: n }, (_, i) => [lon, a + ((b - a) * i) / (n - 1), missing(i) ? null : 40 + (i % 60)]);
    const route = {
      version: 1, title: 'Dagstur med bil', activity: 'drive',
      segments: [{ coords: line(A.lon, A.lat0, A.lat1, 1200, (i) => i % 7 === 3) }, { coords: line(B.lon, B.lat0, B.lat1, 800, () => false) }],
      stats: { distance_m: 9876, ascent_m: 321.4, descent_m: 300, max_alt_m: 1451 },
    };
    window.__cuts = []; window.__samples = [];
    window.kart3dDemo.viewer.on('cut', (c) => window.__cuts.push(c));
    window.kart3dDemo.viewer.on('progress', (p) => { if (p.position) window.__samples.push(p.position); });
    window.kart3dDemo.viewer.setRoute(route);
    return { vertices: route.segments.reduce((n, s) => n + s.coords.length, 0), segments: route.segments.length, times: route.segments.some((s) => 'times' in s) };
  }, { A, B });
  await settle(page).catch(() => {});
  check('the route is what a host has: 2000 vertices in two segments, a drive, no times', hostRouteDoc.vertices === 2000 && hostRouteDoc.segments === 2 && !hostRouteDoc.times, JSON.stringify(hostRouteDoc));
  const figures = await cardFigures(page);
  check('the card shows exactly the four figures the host supplied, in whole numbers (a duration is never one of them)', JSON.stringify(figures) === JSON.stringify([['Distanse', '9,9 km'], ['Stigning', '321 m'], ['Nedstigning', '300 m'], ['Høyeste punkt', '1451 m']]), JSON.stringify(figures));
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  const prof = await page.evaluate(`(() => { const d = ${V}.getProfile().data; return { source: d.source, breaks: d.heights_m.filter((h) => h === null).length, length: d.length_m, sliders: document.querySelectorAll('.kart3d-root [role="slider"]').length }; })()`);
  check('the profile breaks once, at the gap, takes the heights from the terrain (some were missing) and is one slider', prof.source === 'terrain' && prof.breaks === 1 && prof.sliders === 1, JSON.stringify(prof));
  await log.headersRead();
  const sampler = (await page.evaluate(() => window.__fetches)).filter((f) => isTileUrl(f.url) && f.credentials === 'omit');
  check('the profile sampler fetched terrain tiles of its own (credentials omitted)', sampler.length > 0 && sampler.every((f) => f.url.startsWith('https://tiles.mapterhorn.com/')), `${sampler.length} fetches`);
  check('and none of its requests, and none of the page\'s, carries a Referer', tilesIn(log).length > 0 && tilesIn(log).every((r) => r.referer === null) && sampler.every((f) => tilesIn(log).some((r) => r.url === f.url)), `${tilesIn(log).length} tile requests (${tileCounts(tilesIn(log))})`);
  // The host's tokens are what the viewer wears: the accent on the buttons and the walked line (as rgb, for MapLibre), the surface, the font.
  const asRgb = (css) => page.evaluate((css) => { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.fillStyle = css; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, css);
  await page.waitForTimeout(300);
  const wear = await page.evaluate(`(() => ({
    pressed: getComputedStyle(document.querySelector('.kart3d-button[aria-pressed="true"]')).backgroundColor,
    surface: getComputedStyle(document.querySelector('.kart3d-rail')).backgroundColor,
    font: getComputedStyle(document.querySelector('.kart3d-card')).fontFamily,
    walked: ${MAP}.getPaintProperty('kart3d-route-walked-line', 'line-color'),
    theme: ${V}.getState().theme,
  }))()`);
  const wantAccent = await asRgb('oklch(0.72 0.11 150)');
  check('the host\'s tokens are worn: the oklch() accent (buttons and walked line), the color-mix() surface and the font', (await asRgb(wear.pressed)) === wantAccent && wear.walked === wantAccent && /color-mix|oklab|color\(/.test(wear.surface) && /Inter Variable/.test(wear.font) && wear.theme === 'dark', JSON.stringify({ ...wear, wantAccent }));
  await page.screenshot({ path: join(OUT, '23-host-shaped.png') });
  // The whole flight: one cut at the gap, and the playhead never between the two segments.
  await page.evaluate(`${V}.setSpeed(8); ${V}.play()`);
  const midFlight = await timeShapedIn(page);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: 60000 });
  const r = await page.evaluate(() => ({ cuts: window.__cuts, samples: window.__samples, flyover: window.kart3dDemo.viewer.getFlyover() }));
  const onA = (p) => Math.abs(p[0] - A.lon) < 2e-4 && p[1] >= A.lat0 - 1e-4 && p[1] <= A.lat1 + 1e-4;
  const onB = (p) => Math.abs(p[0] - B.lon) < 2e-4 && p[1] >= B.lat0 - 1e-4 && p[1] <= B.lat1 + 1e-4;
  const offLine = r.samples.filter((p) => !onA(p) && !onB(p));
  check('a full flyover: one cut, and the playhead was never between the two segments', r.cuts.length === 1 && r.samples.length > 30 && offLine.length === 0 && r.samples.some(onA) && r.samples.some(onB) && r.flyover.ended, JSON.stringify({ cuts: r.cuts.length, samples: r.samples.length, offLine: offLine.length }));
  const timeShaped = [...midFlight, ...(await timeShapedIn(page))];
  check('no text and no attribute of the viewer holds anything time-shaped, before, during or after the flight', timeShaped.length === 0, JSON.stringify(timeShaped.slice(0, 3)));
  // Twenty theme changes in one go while it plays: nothing is rebuilt. What is asserted, exactly: (1) the listeners, layers and sources of the
  // map are the same numbers before and after, and it is still playing; (2) the flips themselves (one task, no frame between them) make
  // no `fetch`; (3) no basemap tile that was already loaded is asked for again afterwards (a dimmed basemap that reloaded would ask for
  // all of them), and not more than eight elevation tiles are (the same seven were asked for again at this point of the flight with no flip
  // at all, measured: it is the camera arriving at a finer elevation level, not the theme); (4) the tile requests of the 1.5 s that contain
  // the flips are not more than eight above those of the 1.5 s just before, the same flight without flips (a style that reloaded on a flip
  // would ask for the whole view, tens of tiles).
  const tileCount = () => log.requests.filter(isTileUrl).length;
  const sought = log.requests.length;
  await page.evaluate(`${V}.seek(300); ${V}.setSpeed(0.5); ${V}.play()`);
  await settle(page).catch(() => {});
  const before = await introspect(page);
  const quietFrom = tileCount();
  await sleep(page, 1500);
  const withoutFlips = tileCount() - quietFrom;
  const askedBefore = new Set(log.requests.slice(sought).filter(isTileUrl));
  const mark = log.requests.length;
  const flipsFrom = tileCount();
  const fetchesInFlips = await page.evaluate(() => {
    const n = window.__fetches.length;
    for (let i = 0; i < 20; i++) window.kart3dDemo.viewer.setTheme(i % 2 === 0 ? 'light' : 'dark');
    return window.__fetches.length - n;
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await sleep(page, 1450);
  const withFlips = tileCount() - flipsFrom;
  const after = await introspect(page);
  const playing = (await flyoverOf(page)).playing;
  const askedAgain = log.requests.slice(mark).filter((u) => isTileUrl(u) && askedBefore.has(u) && !log.aborted.has(u));
  const basemapAgain = askedAgain.filter((u) => u.startsWith('https://cache.kartverket.no/'));
  check('twenty setTheme flips while playing: the map\'s listeners, layers and sources stay as they were, it is still playing, the flips fetch nothing, no loaded basemap tile is asked for again (eight elevation tiles at most), and the tile requests around the flips are within eight of those of the 1.5 s before them', playing && after.listeners === before.listeners && after.layers === before.layers && after.sources === before.sources && fetchesInFlips === 0 && basemapAgain.length === 0 && askedAgain.length <= 8 && withFlips <= withoutFlips + 8, JSON.stringify({ before: [before.listeners, before.layers, before.sources], after: [after.listeners, after.layers, after.sources], playing, fetchesInFlips, askedAgain: { basemap: basemapAgain.length, elevation: askedAgain.length - basemapAgain.length }, tileRequests: { withoutFlips, withFlips } }));
  await noErrors('host-shaped: no violation, no console error, no page error', page, log);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 20
console.log('\n== 20. Full screen: the button, the browser\'s API where it is there and the CSS fallback where it is not, light and dark, a phone, a flyover under way ==');
// Where the browser has no element full screen (iPhone Safari): the page's own copy of the API, taken away before anything runs.
const HIDE_FULLSCREEN_API = () => {
  Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true });
  Element.prototype.requestFullscreen = undefined;
};
for (const { label, size, dpr, mobile, theme, hideApi } of [
  { label: 'desktop, dark, the browser\'s API as it is', size: { width: W, height: H }, dpr: DPR, mobile: false, theme: 'dark', hideApi: false },
  { label: 'desktop, light, no API', size: { width: W, height: H }, dpr: DPR, mobile: false, theme: 'light', hideApi: true },
  { label: 'phone 390 x 844 at DPR 3, light, no API', size: { width: 390, height: 844 }, dpr: 3, mobile: true, theme: 'light', hideApi: true },
  { label: 'phone 390 x 844 at DPR 3, dark, no API', size: { width: 390, height: 844 }, dpr: 3, mobile: true, theme: 'dark', hideApi: true },
]) {
  const { browser, page, log } = await startPage({ size, dpr, mobile, ...(hideApi ? { init: HIDE_FULLSCREEN_API } : {}) }, `${URL_}?theme=${theme}`);
  await readyWithRoute(page);
  const button = page.getByRole('button', { name: /^(Fullskjerm|Avslutt fullskjerm)$/ });
  const probe = () =>
    page.evaluate(() => {
      const el = document.getElementById('map');
      const root = el.classList.contains('kart3d-root') ? el : el.querySelector('.kart3d-root');
      const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
      const canvas = root.querySelector('canvas');
      const toggle = root.querySelector('.kart3d-fullscreen');
      return {
        native: document.fullscreenElement === root,
        fallback: root.classList.contains('kart3d-fullscreen-fallback'),
        pressed: toggle.getAttribute('aria-pressed'),
        name: toggle.getAttribute('aria-label'),
        icon: toggle.querySelector('svg').getAttribute('class'),
        root: rect(root), rail: rect(root.querySelector('.kart3d-rail')), dock: rect(root.querySelector('.kart3d-dock')),
        canvas: { w: canvas.clientWidth, h: canvas.clientHeight, bw: canvas.width, bh: canvas.height },
        inner: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
        theme: root.dataset.kart3dTheme, htmlStyle: document.documentElement.getAttribute('style'), htmlOverflow: getComputedStyle(document.documentElement).overflow,
        accent: getComputedStyle(toggle).backgroundColor, api: document.fullscreenEnabled === true && typeof root.requestFullscreen === 'function',
      };
    });
  const inFullScreen = (p) => p.native || p.fallback;
  const at = label;
  const before = await probe();
  check(`full screen (${at}): the rail has the button, named «Fullskjerm», not pressed, with the enter icon; the page's own style is clean`, before.pressed === 'false' && before.name === 'Fullskjerm' && /icon-fullscreen$/.test(before.icon) && !inFullScreen(before) && before.htmlStyle === null, JSON.stringify(before));
  check(`full screen (${at}): the page has the API only where it is meant to`, before.api === !hideApi, JSON.stringify({ api: before.api, hideApi }));
  // A host's own accent on an ancestor must still colour the pressed button inside full screen.
  await page.evaluate(() => document.body.style.setProperty('--kart3d-accent', '#0b6e4f'));
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 800);
  const progressBefore = (await flyoverOf(page)).progress_m;

  await button.click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(onTimeout(undefined));
  await sleep(page, 1200);
  const into = await probe();
  const sized = Math.abs(into.root.w - into.inner.w) < 1 && Math.abs(into.root.h - into.inner.h) < 1 && into.root.x === 0 && into.root.y === 0;
  const canvasFits = Math.abs(into.canvas.w - into.root.w) < 1 && Math.abs(into.canvas.h - into.root.h) < 1 && Math.abs(into.canvas.bw - Math.round(into.canvas.w * into.dpr)) <= 1 && Math.abs(into.canvas.bh - Math.round(into.canvas.h * into.dpr)) <= 1;
  console.log(`      ${at}: full screen is ${into.native ? 'the browser\'s (Fullscreen API)' : into.fallback ? `the CSS fallback${hideApi ? '' : ' (the browser refused the request)'}` : 'NOT ON'}`);
  check(`full screen (${at}): a press puts the viewer in full screen (the browser's or the CSS one), and the button, its name and its icon say so`, inFullScreen(into) && (hideApi ? into.fallback && !into.native : true) && into.pressed === 'true' && into.name === 'Avslutt fullskjerm' && /icon-fullscreenExit$/.test(into.icon), JSON.stringify(into));
  // Where the browser has the API, the point of that case is to run the browser's own path: say so, or say that it did not run.
  if (!hideApi) {
    if (into.native) check(`full screen (${at}): the browser's own Fullscreen API ran (document.fullscreenElement is the viewer's element), not the CSS fallback`, true);
    else console.log(`NOTE  full screen (${at}): the browser refused the request, so the CSS fallback ran and the browser's own path was NOT exercised in this run`);
  }
  check(`full screen (${at}): the element fills the window, and the canvas fills the element at its own pixel ratio (sharp, no stretching)`, sized && canvasFits, JSON.stringify({ root: into.root, inner: into.inner, canvas: into.canvas, dpr: into.dpr }));
  check(`full screen (${at}): the rail is inside the window at the top, the dock sits at the bottom inside it, and nothing of the interface is cut off`, into.rail.r <= into.inner.w + 0.5 && into.rail.y >= 0 && into.rail.b <= into.inner.h && into.dock.b <= into.inner.h + 0.5 && into.dock.x >= 0 && into.dock.r <= into.inner.w + 0.5, JSON.stringify({ rail: into.rail, dock: into.dock, inner: into.inner }));
  check(`full screen (${at}): the theme and the host's --kart3d-accent still apply (the pressed button is the host's green, the theme is ${theme})`, into.theme === theme && into.accent === 'rgb(11, 110, 79)', JSON.stringify({ theme: into.theme, accent: into.accent }));
  if (into.fallback) check(`full screen (${at}): the page behind does not scroll while it lasts (overflow hidden on the page)`, into.htmlOverflow === 'hidden', into.htmlOverflow);
  const flown = await flyoverOf(page);
  check(`full screen (${at}): the flyover carried on through the change (playing, and the playhead moved on)`, flown.playing && flown.progress_m > progressBefore, JSON.stringify({ progressBefore, now: flown.progress_m, playing: flown.playing }));
  await page.screenshot({ path: join(OUT, `20-fullscreen-${size.width}x${size.height}-${theme}${hideApi ? '-css' : ''}.png`) });

  // Out with the button.
  await button.click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 }).catch(onTimeout(undefined));
  await sleep(page, 1200);
  const out = await probe();
  check(`full screen (${at}): the button leaves it, the name and icon are back, and the element and the canvas are the size they were`, !inFullScreen(out) && out.pressed === 'false' && out.name === 'Fullskjerm' && /icon-fullscreen$/.test(out.icon) && Math.abs(out.root.w - before.root.w) < 1 && Math.abs(out.root.h - before.root.h) < 1 && Math.abs(out.canvas.w - out.root.w) < 1 && Math.abs(out.canvas.h - out.root.h) < 1, JSON.stringify({ before: before.root, out: out.root, canvas: out.canvas }));
  check(`full screen (${at}): the page is as it was (no inline style left, its scrolling back)`, out.htmlStyle === null && out.htmlOverflow === before.htmlOverflow, JSON.stringify({ style: out.htmlStyle, overflow: out.htmlOverflow, was: before.htmlOverflow }));

  // In again, out with Escape (a browser's own full screen is left by the browser on Escape; the CSS one by us).
  await button.click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(onTimeout(undefined));
  await sleep(page, 600);
  const again = await probe();
  if (again.fallback) {
    await page.keyboard.press('Escape');
    await sleep(page, 600);
    const escaped = await probe();
    check(`full screen (${at}): Escape leaves the CSS full screen, and puts the page back`, !inFullScreen(escaped) && escaped.pressed === 'false' && escaped.htmlStyle === null, JSON.stringify(escaped.htmlStyle));
    await button.click();
    await sleep(page, 400);
  }
  // The E key, from the map, leaves it too (and enters it): it presses the same button.
  await page.locator('canvas.maplibregl-canvas').focus();
  await page.keyboard.press('e');
  await sleep(page, 600);
  const afterKey = await probe();
  check(`full screen (${at}): the E key, with focus on the map, toggles it like the button (it was on, now it is off)`, !inFullScreen(afterKey) && afterKey.pressed === 'false', JSON.stringify({ native: afterKey.native, fallback: afterKey.fallback, pressed: afterKey.pressed }));

  // An exit the browser makes (Escape, its own control) and not the button: the page calls exitFullscreen() itself, which fires the same
  // fullscreenchange, and the button must follow.
  if (before.api) {
    await button.click();
    await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(onTimeout(undefined));
    const entered = await probe();
    if (entered.native) {
      await page.evaluate(() => document.exitFullscreen());
      await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 }).catch(onTimeout(undefined));
      const left = await probe();
      check(`full screen (${at}): an exit the page did not make through the button (exitFullscreen from outside, as Escape does) is seen: the button, its name and its icon follow`, !inFullScreen(left) && left.pressed === 'false' && left.name === 'Fullskjerm' && /icon-fullscreen$/.test(left.icon), JSON.stringify(left));
    } else {
      await button.click(); // the browser refused: the CSS one, left with the button
      await sleep(page, 300);
    }
  }

  // destroy() while in full screen.
  await button.click();
  await sleep(page, 600);
  const last = await probe();
  await page.evaluate(`${V}.destroy()`);
  await sleep(page, 400);
  const gone = await page.evaluate(() => {
    const el = document.getElementById('map');
    return { classes: el.className, button: !!document.querySelector('.kart3d-fullscreen'), native: document.fullscreenElement !== null, htmlStyle: document.documentElement.getAttribute('style'), rect: el.getBoundingClientRect().height };
  });
  check(`full screen (${at}): destroy() while in full screen leaves it: no button, no class, no browser full screen, the page's style back`, inFullScreen(last) && !gone.button && !gone.native && !/kart3d/.test(gone.classes) && gone.htmlStyle === null && gone.rect === before.root.h, JSON.stringify({ was: [last.native, last.fallback], gone }));
  await noErrors(`full screen (${at}): no page errors and no console errors`, page, log);
  await browser.close();
}

// The CSS full screen on a page that scrolls (on the document, and on the body): the page does not move while it lasts, and is where it was afterwards.
for (const { label, scrollOn } of [{ label: 'the page scrolls on <html>', scrollOn: 'html' }, { label: 'the page scrolls on <body>', scrollOn: 'body' }]) {
  const { browser, page, log } = await startPage({ size: { width: W, height: H }, init: HIDE_FULLSCREEN_API }, `${URL_}?theme=light`);
  await page.evaluate((scrollOn) => {
    const m = document.getElementById('map');
    m.style.flex = 'none'; m.style.position = 'absolute'; m.style.left = '10px'; m.style.top = '300px'; m.style.width = '600px'; m.style.height = '400px';
    document.body.style.position = 'static';
    if (scrollOn === 'body') {
      document.documentElement.style.overflow = 'hidden'; document.body.style.height = '100vh'; document.body.style.overflow = 'auto';
      const filler = document.createElement('div'); filler.style.height = '4000px'; filler.style.flex = 'none'; filler.id = 'verify-filler'; document.body.append(filler);
    } else {
      document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'; document.body.style.height = '4000px';
    }
  }, scrollOn);
  await readyWithRoute(page);
  const where = () => page.evaluate(() => ({ win: window.scrollY, body: document.body.scrollTop }));
  const styles = () => page.evaluate(() => ({ html: document.documentElement.getAttribute('style'), body: document.body.getAttribute('style') }));
  await page.evaluate((scrollOn) => { if (scrollOn === 'body') document.body.scrollTop = 200; else window.scrollTo(0, 200); }, scrollOn);
  await sleep(page, 300);
  const before = await where();
  const stylesBefore = await styles();
  check(`full screen scroll (${label}): the page is scrolled before the press (a scroll position to keep)`, (scrollOn === 'body' ? before.body : before.win) === 200, JSON.stringify(before));
  await page.getByRole('button', { name: 'Fullskjerm', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  await sleep(page, 500);
  const during = await where();
  // A wheel over the full-screen viewer must not move the page behind it.
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.wheel(0, 600);
  await sleep(page, 400);
  const afterWheel = await where();
  check(`full screen scroll (${label}): while it lasts a wheel does not move the page`, JSON.stringify(afterWheel) === JSON.stringify(during), JSON.stringify({ during, afterWheel }));
  await page.getByRole('button', { name: 'Avslutt fullskjerm', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  await sleep(page, 500);
  const after = await where();
  const stylesAfter = await styles();
  check(`full screen scroll (${label}): afterwards the page is scrolled exactly where it was (scrollY before == after)`, JSON.stringify(after) === JSON.stringify(before), JSON.stringify({ before, during, after }));
  check(`full screen scroll (${label}): and the page's own inline styles are exactly as they were`, JSON.stringify(stylesAfter) === JSON.stringify(stylesBefore), JSON.stringify({ stylesBefore, stylesAfter }));
  await noErrors(`full screen scroll (${label}): no page errors and no console errors`, page, log);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 21
console.log('\n== 21. A marker of the page\'s own: an arrow element on the ground at the playhead (real tiles) ==');
{
  // The demo's `?marker=arrow` hands the viewer a plain arrow element (demo/src/arrow.ts) as `marker`; `?markerStart=1` shows it at the start of the
  // route while nothing plays, `?markerTurn=0` leaves the turning to the page. `kart3dDemo.firstFrames` holds the frames the route in the options drew
  // while the viewer was made, which `on('frame')` could not have heard.
  const arrowState = (page) =>
    page.evaluate(() => {
      const v = window.kart3dDemo.viewer;
      const a = document.querySelector('[data-demo-arrow]');
      if (!a) return null;
      const t = a.style.transform;
      const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)(?: rotateX\(([-\d.e]+)deg\))?(?: rotateZ\(([-\d.e]+)deg\))?/.exec(t);
      const r = a.getBoundingClientRect();
      return {
        connected: a.isConnected,
        inCanvasContainer: a.parentElement?.classList.contains('maplibregl-canvas-container') === true,
        transform: t, x: m ? Number(m[1]) : null, y: m ? Number(m[2]) : null, rotateX: m && m[3] !== undefined ? Number(m[3]) : null, rotateZ: m && m[4] !== undefined ? Number(m[4]) : null,
        opacity: a.style.opacity, covered: a.classList.contains('maplibregl-marker-covered'),
        centre: [r.x + r.width / 2, r.y + r.height / 2], className: a.className,
        bearing: v.map.getBearing(), pitch: v.map.getPitch(), mode: v.getState().mode,
        round: v.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'),
        children: a.children.length,
        // The last frame the host was told, read in the same breath as the arrow, so the two belong together whatever the playhead is doing.
        frame: (window.__frames ?? []).filter((f) => f !== null).at(-1) ?? null,
      };
    });
  /** How far, in degrees, an arrow rotated by `rotateZ` is from where it should be: a direction (the route's `course`, say) less the map's `bearing`. */
  const turnError = (rotateZ, direction, bearing) => Math.abs((((rotateZ - (direction - bearing)) % 360) + 540) % 360 - 180);
  /** The smallest angle between two directions in degrees. */
  const angleBetween = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
  const startMarker = async (query) => {
    const r = await startPage({}, `${URL_}?theme=light&${query}`);
    await readyWithRoute(r.page);
    await r.page.evaluate(() => {
      const v = window.kart3dDemo.viewer;
      window.__frames = [];
      window.__order = [];
      let ts = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { ts = Math.round(t * 10); cb(t); });
      let last = null;
      v.on('frame', (f) => { last = f; window.__frames.push(f); window.__order.push(['f', ts]); });
      // At every draw: where the arrow is (its translate) and where the map puts the position of the frame that was just placed.
      window.__spots = [];
      v.map.on('render', () => {
        window.__order.push(['r', ts]);
        const a = document.querySelector('[data-demo-arrow]');
        const m = a && last && last.playing ? /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(a.style.transform) : null;
        if (!m) return;
        const p = v.map.project(last.position);
        window.__spots.push([Number(m[1]), Number(m[2]), p.x, p.y]);
      });
      window.__progress = 0;
      v.on('progress', () => window.__progress++);
    });
    return r;
  };
  const resetRecords = (page) => page.evaluate(() => { window.__frames.length = 0; window.__order.length = 0; window.__spots.length = 0; window.__progress = 0; });

  // ---- The arrow at the start of the route, the round marker not drawn, and a play in 3D.
  {
    const { browser, page, log } = await startMarker('marker=arrow&markerStart=1');
    const start = await arrowState(page);
    const first = await page.evaluate(() => window.kart3dDemo.viewer.getRoute().segments[0].coords[0]);
    const firstFrames = await page.evaluate(() => window.kart3dDemo.firstFrames);
    check('host marker: the page\'s arrow is on the map before anything plays (showAtStart), inside the map\'s canvas container, and the round marker is not drawn', !!start && start.connected && start.inCanvasContainer && start.round === 'none', JSON.stringify(start));
    check('host marker: the host is told, by the route in the options, that the flyover is not playing, with the marker at the route\'s first point', firstFrames.length >= 1 && firstFrames.every((f) => f !== null && f.playing === false && f.progress_m === 0 && f.fraction === 0 && Math.abs(f.position[0] - first[0]) < 1e-6 && Math.abs(f.position[1] - first[1]) < 1e-6), JSON.stringify({ firstFrames, first }));
    check('host marker: turned to the direction of the route\'s first stretch (the frame\'s course) before the first play', !!start && start.rotateZ !== null && turnError(start.rotateZ, firstFrames[0].course, start.bearing) < 2, JSON.stringify({ rotateZ: start?.rotateZ, course: firstFrames[0]?.course, heading: firstFrames[0]?.heading, bearing: start?.bearing }));
    check('host marker: flat on the map, tilted with it (rotateX is the map\'s pitch)', !!start && start.rotateX !== null && Math.abs(start.rotateX - start.pitch) < 1.5, JSON.stringify({ rotateX: start?.rotateX, pitch: start?.pitch }));
    await page.screenshot({ path: join(OUT, '21-marker-start.png') });

    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 3500); // the ease to the flyover's first camera takes 0.8 s
    await resetRecords(page);
    await page.evaluate(() => { window.__xs = []; window.__t = setInterval(() => window.__xs.push(document.querySelector('[data-demo-arrow]').style.transform), 16); });
    await sleep(page, 2000);
    const run = await page.evaluate(() => { clearInterval(window.__t); return { frames: window.__frames.slice(), order: window.__order.slice(), progress: window.__progress, xs: window.__xs.slice(), spots: window.__spots.slice() }; });
    const drawn = run.frames.filter((f) => f !== null);
    const perSecond = drawn.length / 2;
    check('host marker: the host is told about every drawn frame, at the frame rate (not the 10 Hz of progress)', perSecond >= 45 && run.progress / 2 <= 12 && perSecond > 3 * (run.progress / 2), `${perSecond.toFixed(0)} frames/s, ${(run.progress / 2).toFixed(0)} progress/s`);
    const last = drawn.at(-1);
    const fly = await flyoverOf(page);
    const basePace = fly.length_m / fly.duration_s;
    check('host marker: every frame carries the metres, fraction, position, heading, course, the speed over the ground (2x the base pace) and that it plays', drawn.length > 0 && drawn.every((f) => typeof f.progress_m === 'number' && f.fraction >= 0 && f.fraction <= 1 && Array.isArray(f.position) && typeof f.heading === 'number' && typeof f.course === 'number' && f.course >= 0 && f.course < 360 && f.speed_mps > 0 && f.playing === true) && Math.abs(last.speed_mps - 2 * basePace) < 0.01, JSON.stringify({ last, basePace }));
    const during = await arrowState(page);
    check('host marker: while it plays the arrow is on the map and the round marker is not; the arrow keeps its own class and its one child', !!during && during.connected && during.round === 'none' && during.className.startsWith('demo-arrow') && during.children === 1, JSON.stringify(during));
    const centre = await page.evaluate(() => { const r = document.querySelector('.maplibregl-canvas').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    check('host marker: following, it stays about where the camera looks (near the middle of the map)', !!during && Math.hypot(during.centre[0] - centre[0], during.centre[1] - centre[1]) < 120, JSON.stringify({ arrow: during?.centre, centre }));
    // While the camera follows, the arrow is held near the middle of the map by the camera itself, so its place is not what moves; what is checked is that
    // at every draw it is exactly where the map puts the playhead of the frame just placed (the arrow and the canvas agree), and that it does not jump
    // between draws. That it is not rounded to whole pixels is checked with the camera let go, below, where its place does change by fractions.
    const agree = run.spots.filter(([tx, ty, px, py]) => Math.hypot(tx - px, ty - py) <= 0.05).length;
    const jumps = run.spots.slice(1).filter(([tx, ty], i) => Math.hypot(tx - run.spots[i][0], ty - run.spots[i][1]) < 1).length;
    check('host marker: following, at every draw the arrow is where the map puts the playhead (within 0.05 px, in 95 % of the draws or more) and moves under 1 px between draws (off-whole-pixel placing is the detached twin below)', run.spots.length > 50 && agree >= run.spots.length * 0.95 && jumps >= (run.spots.length - 1) * 0.95, `${agree} of ${run.spots.length} agree, ${jumps} of ${run.spots.length - 1} steps under 1 px, first ${JSON.stringify(run.spots[0])}`);
    check('host marker: in 3D the arrow\'s rotation is the route\'s course less the map\'s bearing', turnError(during.rotateZ, during.frame.course, during.bearing) < 3, JSON.stringify({ rotateZ: during.rotateZ, course: during.frame.course, heading: during.frame.heading, bearing: during.bearing }));
    // On a straight stretch the course and the camera's heading are the same line, so the arrow points up the screen while the map turns with the route.
    // The demo route is a real walk: look for a stretch where they agree to within 2 degrees (a bend is checked on a route made for it, below).
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    const straight = await page.evaluate(async () => {
      const v = window.kart3dDemo.viewer;
      const length = v.getFlyover().length_m;
      let best = null;
      for (let m = 120; m < length - 120; m += 30) {
        v.seek(m);
        const f = window.__frames.filter((x) => x !== null).at(-1);
        const d = Math.abs((((f.course - f.heading) % 360) + 540) % 360 - 180);
        if (best === null || d < best.d) best = { m, d, course: f.course, heading: f.heading };
        if (d < 0.5) break;
      }
      v.seek(best.m);
      return best;
    });
    const upScreen = await arrowState(page);
    check('host marker: on a straight stretch it points up the screen while the map turns with the route (the arrow\'s rotation is the map\'s bearing, so on screen it is 0)', straight.d < 2 && angleBetween(upScreen.rotateZ, 0) < 3 && angleBetween(upScreen.bearing, straight.heading) < 1, JSON.stringify({ straight, rotateZ: upScreen.rotateZ, bearing: upScreen.bearing }));
    // Back to playing (from where the search left it) for what follows: the camera let go, a hill, stop().
    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 3000);
    // The element and the canvas reach the screen together: in each animation frame the map draws once, after the flyover has placed the arrow
    // (so with the same camera). A map that draws first shows the frame before, and the arrow is a frame ahead of the line (about 12 px at 8x).
    const perFrame = new Map();
    for (const [kind, ts] of run.order) {
      const e = perFrame.get(ts) ?? { sawFrame: false, drawsAfter: 0, drawsBefore: 0 };
      if (kind === 'f') e.sawFrame = true;
      else if (e.sawFrame) e.drawsAfter++;
      else e.drawsBefore++;
      perFrame.set(ts, e);
    }
    const frames = [...perFrame.values()].filter((e) => e.sawFrame);
    const drawnBefore = frames.filter((e) => e.drawsBefore > 0).length;
    const notDrawnAfter = frames.filter((e) => e.drawsAfter === 0).length;
    const drawnTwice = frames.filter((e) => e.drawsAfter + e.drawsBefore > 1).length;
    check('host marker: the map is drawn after the arrow is placed, in the same animation frame, once (no frame ahead of the canvas, no second draw)', frames.length > 50 && drawnBefore <= 2 && notDrawnAfter <= 2 && drawnTwice <= 2, JSON.stringify({ frames: frames.length, drawnBeforeTheArrow: drawnBefore, notDrawnAfter, drawnTwice }));
    await page.screenshot({ path: join(OUT, '21-marker-3d-play.png') });

    // ---- The camera let go: the arrow goes on with the playhead.
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1500);
    const d1 = await page.evaluate(() => ({ f: window.kart3dDemo.viewer.getState().flyover, p: window.kart3dDemo.viewer.getFlyover().progress_m }));
    const a1 = await arrowState(page);
    // The camera is still now, so the arrow's place on the screen is its own: it moves by fractions of a pixel, a little in every frame.
    await page.evaluate(() => { window.__xs = []; window.__t = setInterval(() => window.__xs.push(document.querySelector('[data-demo-arrow]').style.transform), 16); });
    await sleep(page, 1200);
    const detachedXs = await page.evaluate(() => { clearInterval(window.__t); return window.__xs.slice(); });
    const spots = detachedXs.map((t) => /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(t)).filter(Boolean).map((m) => [Number(m[1]), Number(m[2])]);
    const subpixel = spots.filter(([x, y]) => x % 1 !== 0 || y % 1 !== 0).length;
    check('host marker: with the camera let go it moves smoothly: its place changes in nearly every frame and is not rounded to whole pixels', new Set(detachedXs).size > 40 && spots.length > 40 && subpixel > spots.length * 0.8, `${new Set(detachedXs).size} distinct of ${detachedXs.length}, fractional in ${subpixel} of ${spots.length}`);
    const d2 = await page.evaluate(() => ({ p: window.kart3dDemo.viewer.getFlyover().progress_m }));
    const a2 = await arrowState(page);
    check('host marker: with the camera let go (the fit) the flyover goes on and so does the arrow', d1.f.following === false && d1.f.playing && d2.p > d1.p + 50 && a1.transform !== a2.transform && a2.connected, JSON.stringify({ d1: d1.p, d2: d2.p, a1: a1.transform, a2: a2.transform }));
    await page.screenshot({ path: join(OUT, '21-marker-detached.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 300);

    // ---- Behind a hill the map dims it. Look at the playhead from low over the ground, on one side and another, until a hill is between.
    await page.evaluate(() => window.kart3dDemo.viewer.seek(1800));
    await sleep(page, 1000);
    const hill = await page.evaluate(async () => {
      const v = window.kart3dDemo.viewer;
      const a = document.querySelector('[data-demo-arrow]');
      const m = v.map;
      const pos = v.getFlyover().position;
      const g = m.queryTerrainElevation(pos);
      for (const d of [600, 1200, 2000]) {
        for (let b = 0; b < 360; b += 30) {
          const dx = (d * Math.sin((b * Math.PI) / 180)) / (111195 * Math.cos((pos[1] * Math.PI) / 180));
          const dy = (d * Math.cos((b * Math.PI) / 180)) / 111195;
          const from = [pos[0] + dx, pos[1] + dy];
          const gf = m.queryTerrainElevation(from) ?? g;
          m.jumpTo(m.calculateCameraOptionsFromTo(from, gf + 15, pos, g));
          await new Promise((done) => setTimeout(done, 700));
          if (a.classList.contains('maplibregl-marker-covered')) return { b, d, opacity: a.style.opacity, covered: true };
        }
      }
      return { covered: false };
    });
    check('host marker: behind a hill the map dims it (MapLibre\'s covered class and a lower opacity)', hill.covered && Number(hill.opacity) < 1, JSON.stringify(hill));
    await page.screenshot({ path: join(OUT, '21-marker-behind-hill.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.seek(1800));
    await sleep(page, 500);

    // ---- stop(): back at the start and shown there; the host is told that it does not play.
    await resetRecords(page);
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 1500);
    const stopped = await arrowState(page);
    const afterStop = await page.evaluate(() => window.__frames.slice());
    check('host marker: after stop() it is shown at the start of the route again, and the host is told it does not play', !!stopped && stopped.connected && afterStop.length >= 1 && afterStop.at(-1) !== null && afterStop.at(-1).playing === false && afterStop.at(-1).progress_m === 0, JSON.stringify(afterStop.slice(-1)));
    // ---- setRoute(): the same.
    await page.evaluate(() => window.kart3dDemo.viewer.play());
    await sleep(page, 2500);
    await resetRecords(page);
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.setRoute(v.getRoute()); });
    await sleep(page, 800);
    const afterRoute = await page.evaluate(() => window.__frames.slice());
    const routed = await arrowState(page);
    check('host marker: after setRoute() it is at the start too, and the host is told it does not play', !!routed && routed.connected && afterRoute.at(-1) !== null && afterRoute.at(-1)?.playing === false && afterRoute.at(-1)?.progress_m === 0, JSON.stringify(afterRoute.slice(-1)));

    // ---- The arrow lies along the LINE, not along the camera: on routes made up for it (the flyover looks 200 m ahead, so at the ends of a
    // route and in a bend its heading is the mean of two directions, and the map's bearing is that heading while the camera follows).
    // The expected directions below come from how the routes are built here, not from kart3d.
    const setLegs = (legs) =>
      page.evaluate((legs) => {
        const c = [[10.15, 59.28, 100]];
        let [lon, lat] = [10.15, 59.28];
        for (const [b, m] of legs) {
          for (let i = 0; i < m / 10; i++) {
            lat += (10 * Math.cos((b * Math.PI) / 180)) / 111195;
            lon += (10 * Math.sin((b * Math.PI) / 180)) / (111195 * Math.cos((lat * Math.PI) / 180));
            c.push([lon, lat, 100]);
          }
        }
        window.kart3dDemo.viewer.setRoute({ version: 1, title: 'Made-up route', segments: [{ coords: c }] });
      }, legs);
    /** The arrow's rotation with the map's bearing added back: the direction on the ground it lies along. */
    const alongOf = (a) => (a.rotateZ + a.bearing + 720) % 360;
    const exampleRoute = await page.evaluate(() => window.kart3dDemo.viewer.getRoute());
    for (const mode of ['3d', '2d']) {
      await page.evaluate((m) => window.kart3dDemo.viewer.setMode(m), mode);
      // Both ends point east, and the 200 m mean there is 45 degrees.
      await setLegs([[90, 100], [0, 600], [90, 100]]);
      await sleep(page, 1200);
      const atStart = await arrowState(page);
      check(`host marker (${mode}): parked at the start it lies along the first stretch of line (east, 90 degrees), where the camera's heading is the 45 degree mean`, !!atStart && atStart.connected && angleBetween(alongOf(atStart), 90) < 3 && angleBetween(atStart.frame.course, 90) < 1 && angleBetween(atStart.frame.heading, 45) < 5, JSON.stringify({ along: alongOf(atStart), course: atStart?.frame?.course, heading: atStart?.frame?.heading, rotateZ: atStart?.rotateZ, bearing: atStart?.bearing }));
      await page.screenshot({ path: join(OUT, `21-course-${mode}-start.png`) });
      await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.seek(v.getFlyover().length_m); });
      await sleep(page, 800);
      const atEnd = await arrowState(page);
      check(`host marker (${mode}): parked at the end it lies along the last stretch of line (east, 90 degrees)`, !!atEnd && atEnd.connected && angleBetween(alongOf(atEnd), 90) < 3 && angleBetween(atEnd.frame.course, 90) < 1, JSON.stringify({ along: alongOf(atEnd), course: atEnd?.frame?.course, rotateZ: atEnd?.rotateZ, bearing: atEnd?.bearing }));
      await page.screenshot({ path: join(OUT, `21-course-${mode}-end.png`) });

      // A right-angle bend at 600 m: north, then east. Straight first (the arrow points up the screen), then in the bend.
      await setLegs([[0, 600], [90, 600]]);
      await sleep(page, 1200);
      await page.evaluate(() => window.kart3dDemo.viewer.seek(200));
      await sleep(page, 600);
      const before = await arrowState(page);
      check(`host marker (${mode}): on the straight stretch before the bend it points up the screen (rotation less bearing is 0) and lies along the line (north)`, !!before && angleBetween(alongOf(before), 0) < 3 && angleBetween(before.rotateZ, 0) < 3 && angleBetween(before.bearing, 0) < 3 && angleBetween(before.frame.heading, before.frame.course) < 1, JSON.stringify({ along: alongOf(before), rotateZ: before?.rotateZ, bearing: before?.bearing, frame: before?.frame }));
      await page.evaluate(() => window.kart3dDemo.viewer.seek(500));
      await sleep(page, 600);
      const inBend = await arrowState(page);
      // 100 m before the corner the camera looks half north, half east (a bearing of about 45 degrees), the line still runs north: on screen the
      // arrow is turned about 45 degrees to the left of up.
      const onScreen = inBend ? ((inBend.rotateZ + 540) % 360) - 180 : null;
      check(`host marker (${mode}): in the bend, 100 m before the corner, it lies along the line (north) while the map's bearing is the camera's heading (about 45): on screen it is turned against the map`, !!inBend && angleBetween(alongOf(inBend), 0) < 3 && angleBetween(inBend.bearing, inBend.frame.heading) < 1 && angleBetween(inBend.frame.heading, 45) < 6 && onScreen < -30 && onScreen > -60, JSON.stringify({ along: alongOf(inBend), onScreen, bearing: inBend?.bearing, frame: inBend?.frame }));
      await page.screenshot({ path: join(OUT, `21-course-${mode}-bend.png`) });
      if (mode === '2d') {
        // On a flat map the arrow's turn on the screen can be checked against the line itself: the way two points of the line, 30 m apart, lie
        // on the screen (taken from where the playhead is at 470 and 498 m, both on the north leg).
        const screen = await page.evaluate(() => {
          const v = window.kart3dDemo.viewer;
          v.seek(470);
          const a = window.__frames.filter((f) => f !== null).at(-1).position;
          v.seek(498);
          const b = window.__frames.filter((f) => f !== null).at(-1).position;
          v.seek(500);
          const pa = v.map.project(a);
          const pb = v.map.project(b);
          return { angle: (Math.atan2(pb.x - pa.x, -(pb.y - pa.y)) * 180) / Math.PI, bearing: v.map.getBearing() };
        });
        const arrowNow = await arrowState(page);
        check('host marker (2D): the arrow lies along the line on the screen: the line\'s direction on the screen (from two of its points) and the arrow\'s rotation are the same to within 3 degrees', !!arrowNow && angleBetween(arrowNow.rotateZ, screen.angle) < 3, JSON.stringify({ lineOnScreen: screen.angle, rotateZ: arrowNow?.rotateZ, bearing: screen.bearing }));
      }
      await page.evaluate(() => window.kart3dDemo.viewer.seek(750));
      await sleep(page, 600);
      const after = await arrowState(page);
      check(`host marker (${mode}): after the bend it lies along the east leg and points up the screen again`, !!after && angleBetween(alongOf(after), 90) < 3 && angleBetween(after.bearing, 90) < 3 && angleBetween(after.rotateZ, 0) < 3, JSON.stringify({ along: alongOf(after), rotateZ: after?.rotateZ, bearing: after?.bearing }));
      await page.evaluate(() => window.kart3dDemo.viewer.seek(100));
      await sleep(page, 600);
      const back = await arrowState(page);
      check(`host marker (${mode}): after a seek back it lies along the north leg again`, !!back && angleBetween(alongOf(back), 0) < 3, JSON.stringify({ along: alongOf(back), rotateZ: back?.rotateZ, bearing: back?.bearing }));
    }
    // The example route and the 3D view back for what follows.
    await page.evaluate((route) => { const v = window.kart3dDemo.viewer; v.setMode('3d'); v.setRoute(route); }, exampleRoute);
    await sleep(page, 1200);

    // ---- The end of a flyover: it stays at the end.
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.seek(v.getFlyover().length_m - 30); v.setSpeed(8); v.play(); });
    await sleep(page, 5000);
    const ended = await page.evaluate(() => ({ f: window.kart3dDemo.viewer.getFlyover(), last: window.__frames.at(-1) }));
    const atEnd = await arrowState(page);
    check('host marker: at the end of a flyover it stays at the end, and the last frame says it no longer plays', ended.f.ended && !!atEnd && atEnd.connected && ended.last !== null && ended.last.playing === false && ended.last.fraction > 0.99, JSON.stringify(ended));

    // ---- Cleared: the round marker is back, the arrow is off the map.
    await page.evaluate(() => window.kart3dDemo.viewer.setMarker(null));
    await sleep(page, 300);
    const cleared = await arrowState(page);
    check('host marker: clearing it brings the round marker back', await page.evaluate(() => window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility') === 'visible'), String(cleared?.round));
    check('host marker: and takes the arrow off the map', cleared === null || !cleared.connected, JSON.stringify(cleared));
    await noErrors('host marker (3D, start shown): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- A steady scene: the same stretch played twice (the second time its tiles are cached), in 3D and in 2D, at 1x and 8x. In every animation
  // frame the flyover places the arrow in, the map must draw once after it. MapLibre asks for its next draw inside a frame callback once a draw
  // has ended clean, so left to itself it can skip a frame, and the arrow would stand a frame ahead of a canvas that did not change.
  {
    const { browser, page, log } = await startMarker('marker=arrow');
    await page.evaluate(() => {
      window.__ev = [];
      let ts = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { ts = Math.round(t * 10); cb(t); });
      window.kart3dDemo.viewer.on('frame', (f) => { if (f && f.playing) window.__ev.push(['f', ts]); });
      window.kart3dDemo.viewer.map.on('render', () => window.__ev.push(['r', ts]));
    });
    for (const mode of ['3d', '2d']) {
      for (const speed of [1, 8]) {
        await page.evaluate(([m, s]) => { const v = window.kart3dDemo.viewer; v.setMode(m); v.setSpeed(s); }, [mode, speed]);
        await sleep(page, 2500);
        for (const pass of [1, 2]) {
          await page.evaluate(() => { window.kart3dDemo.viewer.seek(1200); });
          await sleep(page, 1500);
          await page.evaluate(() => window.kart3dDemo.viewer.play());
          await sleep(page, speed === 8 ? 3500 : 5500); // past the ease to the flyover's camera
          await page.evaluate(() => { window.__ev.length = 0; });
          await sleep(page, 3000);
          const ev = await page.evaluate(() => { const e = window.__ev.slice(); window.kart3dDemo.viewer.pause(); return e; });
          const per = new Map();
          for (const [kind, ts] of ev) {
            const e = per.get(ts) ?? { sawFrame: false, after: 0, before: 0 };
            if (kind === 'f') e.sawFrame = true;
            else if (e.sawFrame) e.after++;
            else e.before++;
            per.set(ts, e);
          }
          const fs = [...per.values()].filter((e) => e.sawFrame);
          const noDrawAfter = fs.filter((e) => e.after === 0).length;
          const before = fs.filter((e) => e.before > 0).length;
          const twice = fs.filter((e) => e.after + e.before > 1).length;
          // Pass 2 is the steady one: nothing is loading, the case MapLibre skips frames in. Pass 1 may be loading tiles, so one draw before is excused there.
          check(`host marker (${mode}, ${speed}x, pass ${pass}${pass === 2 ? ', cached' : ''}): one map draw after the arrow's placing in every flyover frame`, fs.length > 100 && noDrawAfter === 0 && before <= 2 && twice <= 2, JSON.stringify({ frames: fs.length, noDrawAfter, drawnBeforeTheArrow: before, moreThanOnce: twice }));
        }
      }
    }
    await noErrors('host marker (steady scene, 2D and 3D, 1x and 8x): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- The element the host keeps: given, cleared, given again, destroyed. What placing added is taken off each time.
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light`);
    await readyWithRoute(page);
    const r = await page.evaluate(async () => {
      const k = window.kart3dDemo;
      const v = k.viewer;
      const el = k.createArrow();
      el.classList.add('hosts-own');
      el.style.width = '30px';
      const before = { cls: el.className, style: el.getAttribute('style'), html: el.innerHTML };
      // MapLibre's marker puts a mousedown listener (and one for dragstart) on its element for good: how many times it is asked for one.
      let mousedownListeners = 0;
      const add = el.addEventListener.bind(el);
      el.addEventListener = (type, ...rest) => { if (type === 'mousedown') mousedownListeners++; return add(type, ...rest); };
      v.setMarker({ element: el, showAtStart: true });
      await new Promise((done) => setTimeout(done, 600));
      const during = { cls: el.className, style: el.getAttribute('style'), connected: el.isConnected, round: v.map.getLayoutProperty('kart3d-route-position-marker', 'visibility') };
      v.setMarker(null);
      await new Promise((done) => setTimeout(done, 300));
      const cleared = { cls: el.className, style: el.getAttribute('style'), html: el.innerHTML, connected: el.isConnected, round: v.map.getLayoutProperty('kart3d-route-position-marker', 'visibility') };
      v.setMarker({ element: el });
      v.seek(500);
      await new Promise((done) => setTimeout(done, 600));
      const again = { connected: el.isConnected };
      const count = document.querySelectorAll('.maplibregl-marker').length;
      v.destroy();
      await new Promise((done) => setTimeout(done, 300));
      return { before, during, cleared, again, count, mousedownListeners, destroyed: { connected: el.isConnected, cls: el.className, style: el.getAttribute('style'), html: el.innerHTML } };
    });
    check('host marker: placed, the element has MapLibre\'s marker classes and a transform, is on the map, and the round marker is not drawn', r.during.connected && /maplibregl-marker/.test(r.during.cls) && /transform/.test(r.during.style) && r.during.round === 'none', JSON.stringify(r.during));
    check('host marker: cleared, the element is off the map and exactly as the host made it (its classes, its own style, its content), and the round marker is back', !r.cleared.connected && r.cleared.cls === r.before.cls && r.cleared.style === r.before.style && r.cleared.html === r.before.html && r.cleared.round === 'visible', JSON.stringify({ before: r.before, cleared: r.cleared }));
    check('host marker: the same element can be given again, and there is one marker on the map', r.again.connected && r.count === 1, JSON.stringify({ again: r.again, count: r.count }));
    check('host marker: one MapLibre marker per element: given twice, it got one mousedown listener, not two (they would pile up for good)', r.mousedownListeners === 1, String(r.mousedownListeners));
    check('host marker: destroy() takes it off the map and gives it back as it was', !r.destroyed.connected && r.destroyed.cls === r.before.cls && r.destroyed.style === r.before.style && r.destroyed.html === r.before.html, JSON.stringify(r.destroyed));
    await noErrors('host marker (cleared, given again, destroyed): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- Without showAtStart: hidden before the first play and after stop(); in 2D, and with north up, the rotation is the course less the bearing.
  {
    const { browser, page, log } = await startMarker('marker=arrow');
    const pre = await arrowState(page);
    const told = await page.evaluate(() => window.kart3dDemo.firstFrames);
    check('host marker (no showAtStart): hidden before the first play, the round marker not drawn, and the host is told it is hidden', !!pre === false && told.length >= 1 && told.every((f) => f === null) && (await page.evaluate(() => window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'))) === 'none', JSON.stringify({ arrow: pre, told }));
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.setMode('2d'); v.seek(1200); v.setSpeed(2); v.play(); });
    await sleep(page, 4500);
    const flat = await arrowState(page);
    check('host marker: in 2D it is on the map, flat (no tilt) and turned to the course less the bearing', !!flat && flat.connected && flat.mode === '2d' && Math.abs(flat.rotateX ?? 0) < 0.5 && turnError(flat.rotateZ, flat.frame.course, flat.bearing) < 3, JSON.stringify({ rotateX: flat?.rotateX, rotateZ: flat?.rotateZ, course: flat?.frame?.course, heading: flat?.frame?.heading, bearing: flat?.bearing }));
    await page.screenshot({ path: join(OUT, '21-marker-2d.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.setNorthUp(true));
    await sleep(page, 3000);
    const nu = await arrowState(page);
    check('host marker: in 2D with north up the map stays north and the arrow turns to the route\'s course (rotation = course, bearing 0)', !!nu && Math.abs(nu.bearing) < 0.5 && turnError(nu.rotateZ, nu.frame.course, 0) < 3, JSON.stringify({ rotateZ: nu?.rotateZ, course: nu?.frame?.course, bearing: nu?.bearing }));
    await page.screenshot({ path: join(OUT, '21-marker-2d-north-up.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 1500);
    const post = await arrowState(page);
    check('host marker (no showAtStart): hidden after stop(), too', post === null || !post.connected, JSON.stringify(post));
    await noErrors('host marker (2D, north up, no showAtStart): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- The page turns it itself (turn: false): the viewer never rotates it.
  {
    const { browser, page, log } = await startMarker('marker=arrow&markerTurn=0');
    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 4000);
    const s = await arrowState(page);
    const f = await page.evaluate(() => window.__frames.filter((x) => x !== null).at(-1));
    check('host marker (turn: false): the viewer does not turn it (its rotation is the map\'s alone: minus the bearing), and the frames still carry the course and the heading', !!s && s.connected && turnError(s.rotateZ, 0, s.bearing) < 1.5 && typeof f.heading === 'number' && typeof f.course === 'number', JSON.stringify({ rotateZ: s?.rotateZ, bearing: s?.bearing, heading: f?.heading }));
    await noErrors('host marker (turn: false): no page errors and no console errors', page, log);
    await browser.close();
  }
}

// ------------------------------------------------------------------------------------------- run 22
console.log('\n== 22. A cursor the host moves: a second marker on the route and a tick on the profile, the camera and the playback untouched (real tiles) ==');
{
  // The demo's `?cursor=1` adds a strip with a slider under the map, outside the viewer: a host's own graph in miniature. The slider calls `setCursor`.
  const LIGHT_CURSOR = [124, 58, 237]; // #7c3aed
  const DARK_CURSOR = [183, 156, 255]; // #b79cff
  const CURSOR_LAYER = 'kart3d-route-cursor-marker';
  const CURSOR_SOURCE = 'kart3d-route-cursor';
  const cameraOf = (page) =>
    page.evaluate(() => { const m = window.kart3dDemo.viewer.map; const c = m.getCenter(); return JSON.stringify([c.lng, c.lat, m.getZoom(), m.getBearing(), m.getPitch(), m.getCenterElevation()]); });
  const cursorSource = (page) => page.evaluate((id) => window.kart3dDemo.viewer.map.getSource(id).serialize().data?.features?.map((f) => f.geometry.coordinates) ?? null, CURSOR_SOURCE);
  // How many pixels of the profile's canvas are in the cursor's colour, and where (their mean x, in CSS px from the canvas's left edge).
  const tickOf = (page, [r, g, b]) =>
    page.evaluate(([r, g, b]) => {
      const c = document.querySelector('.kart3d-profile canvas');
      if (!c || c.hidden) return { n: -1, x: null };
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const dpr = c.width / c.clientWidth;
      let n = 0, sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 200 && Math.abs(d[i] - r) < 14 && Math.abs(d[i + 1] - g) < 14 && Math.abs(d[i + 2] - b) < 14) { n++; sum += ((i / 4) % c.width) / dpr; }
      }
      return { n, x: n ? sum / n : null };
    }, [r, g, b]);
  /** Rendered features of the cursor layer at the projected place (so: drawn by the map, in view). */
  const renderedAt = (page, [lon, lat]) =>
    page.evaluate(([lon, lat, layer]) => { const m = window.kart3dDemo.viewer.map; const p = m.project([lon, lat]); return m.queryRenderedFeatures([[p.x - 12, p.y - 12], [p.x + 12, p.y + 12]], { layers: [layer] }).length; }, [lon, lat, CURSOR_LAYER]);
  const paintOf = (page, name) => page.evaluate(([layer, name]) => window.kart3dDemo.viewer.map.getPaintProperty(layer, name), [CURSOR_LAYER, name]);

  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light&cursor=1`);
    await readyWithRoute(page);
    const fly = await flyoverOf(page);
    const L = fly.length_m;
    const barShown = await page.evaluate(() => !document.getElementById('demo-cursor-bar').hidden);
    check('cursor: the demo\'s cursor strip (?cursor=1) is there, outside the viewer, with its slider', barShown && (await page.evaluate(() => !document.getElementById('map').contains(document.getElementById('demo-cursor')))), '');
    check('cursor: nothing is drawn before one is set (an empty layer and no tick)', ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, JSON.stringify(await cursorSource(page)));

    // ---- 3D, the flyover idle: a distance puts the marker on the route and a tick on the profile; the camera and the playhead stay.
    await settle(page);
    await page.evaluate(() => { window.__moves = 0; window.kart3dDemo.viewer.map.on('movestart', () => window.__moves++); window.__prog = 0; window.kart3dDemo.viewer.on('progress', () => window.__prog++); });
    const camBefore = await cameraOf(page);
    const progBefore = await page.evaluate(() => window.__prog);
    await page.evaluate((d) => window.kart3dDemo.viewer.setCursor({ distance: d }), L * 0.4);
    await sleep(page, 700);
    const c1 = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    const src1 = await cursorSource(page);
    check('cursor: a distance draws the marker at that distance on the route (a point of the cursor layer\'s source, on the route)', c1 !== null && Math.abs(c1.distance - L * 0.4) < 0.5 && src1?.length === 1 && Math.abs(src1[0][0] - c1.position[0]) < 1e-9 && (await distanceToRoute(page, c1.position)) < 15, JSON.stringify({ c1, src1 }));
    check('cursor: the map draws it (a rendered feature of its layer at its place) in the light theme\'s violet with a white ring', (await renderedAt(page, c1.position)) >= 1 && (await paintOf(page, 'circle-color')) === '#7c3aed' && (await paintOf(page, 'circle-stroke-color')) === '#ffffff', `${await renderedAt(page, c1.position)} ${await paintOf(page, 'circle-color')}`);
    const box = await profileBox(page);
    const tick = await tickOf(page, LIGHT_CURSOR);
    check('cursor: the profile has a tick in the same violet at that distance', tick.n > 10 && tick.x !== null && Math.abs(tick.x - (box.xAt(c1.distance) - box.box.x)) < 2.5, JSON.stringify({ tick, expected: box.xAt(c1.distance) - box.box.x }));
    const after1 = { cam: await cameraOf(page), moves: await page.evaluate(() => window.__moves), fly: await flyoverOf(page), prog: await page.evaluate(() => window.__prog) };
    check('cursor: the camera did not move (no movestart, the same centre, zoom, bearing, pitch and height) and the playhead and playback are as they were', after1.cam === camBefore && after1.moves === 0 && after1.fly.progress_m === fly.progress_m && after1.fly.playing === false && after1.prog === progBefore, JSON.stringify({ camBefore, cam: after1.cam, moves: after1.moves, progress: after1.fly.progress_m, events: after1.prog - progBefore }));
    await page.screenshot({ path: join(OUT, '22-cursor-3d-light.png') });

    // ---- It is different from the position marker: seek puts the playhead's marker elsewhere, and both are on the map.
    await page.evaluate((d) => window.kart3dDemo.viewer.seek(d), c1.distance - 120); // 120 m behind the cursor, so both are in view
    await sleep(page, 1500);
    const both = await page.evaluate(() => {
      const m = window.kart3dDemo.viewer.map;
      const f = window.kart3dDemo.viewer.getFlyover();
      const cursor = window.kart3dDemo.viewer.getCursor().position;
      const apart = Math.hypot((f.position[0] - cursor[0]) * 111195 * Math.cos((cursor[1] * Math.PI) / 180), (f.position[1] - cursor[1]) * 111195);
      return { apart, positionColour: m.getPaintProperty('kart3d-route-position-marker', 'circle-color'), cursorColour: m.getPaintProperty('kart3d-route-cursor-marker', 'circle-color'), cursor };
    });
    check('cursor: with the playhead 120 m away there are two markers, in different colours, and the cursor is still where the host put it', (await renderedAt(page, c1.position)) >= 1 && both.positionColour !== both.cursorColour && Math.abs(both.cursor[0] - c1.position[0]) < 1e-12 && both.apart > 90 && both.apart < 150, JSON.stringify(both));
    await page.screenshot({ path: join(OUT, '22-cursor-and-playhead.png') });

    // ---- The dark theme recolours both, and keeps the cursor.
    await page.evaluate(() => window.kart3dDemo.viewer.setTheme('dark'));
    await sleep(page, 900);
    const dark = await tickOf(page, DARK_CURSOR);
    check('cursor: in the dark theme the marker and the tick are the dark theme\'s violet, and the light one is gone', (await paintOf(page, 'circle-color')) === '#b79cff' && dark.n > 10 && (await tickOf(page, LIGHT_CURSOR)).n === 0 && (await page.evaluate(() => window.kart3dDemo.viewer.getCursor().distance)) === c1.distance, JSON.stringify({ dark, paint: await paintOf(page, 'circle-color') }));
    await page.screenshot({ path: join(OUT, '22-cursor-3d-dark.png') });

    // ---- The slim scrub bar has the tick where the graph is hidden.
    await page.locator('.kart3d-profile-toggle').click();
    await sleep(page, 500);
    const bar = await page.evaluate(() => { const t = document.querySelector('.kart3d-scrub-cursor'); const track = document.querySelector('.kart3d-scrub-track'); const a = t.getBoundingClientRect(), b = track.getBoundingClientRect(); return { hidden: t.hidden, shown: a.width > 0, x: (a.x + a.width / 2 - b.x) / b.width, bg: getComputedStyle(t).backgroundColor, ariaHidden: t.getAttribute('aria-hidden') }; });
    check('cursor: with the graph hidden the scrub bar has the tick at the same fraction, in the same colour, and it is not read out', !bar.hidden && bar.shown && Math.abs(bar.x - c1.distance / L) < 0.01 && bar.bg === 'rgb(183, 156, 255)' && bar.ariaHidden === 'true', JSON.stringify(bar));
    await page.screenshot({ path: join(OUT, '22-cursor-scrub-bar.png') });
    await page.locator('.kart3d-profile-toggle').click();
    await sleep(page, 400);
    await page.evaluate(() => window.kart3dDemo.viewer.setTheme('light'));
    await sleep(page, 600);

    // ---- The host's slider: a drag of it moves the cursor and nothing else.
    await page.evaluate(() => { window.kart3dDemo.viewer.seek(0); });
    await sleep(page, 700);
    await settle(page);
    const camSlider = await cameraOf(page);
    await page.locator('#demo-cursor').fill('750');
    await sleep(page, 700);
    const sc = await page.evaluate(() => ({ c: window.kart3dDemo.viewer.getCursor(), out: document.getElementById('demo-cursor-out').textContent, moves: window.__moves }));
    check('cursor: the host\'s slider moves it (75 % of the route), says where in its own readout, and the camera does not move', !!sc.c && Math.abs(sc.c.distance - L * 0.75) < 1 && sc.out === `${Math.round(sc.c.distance)} m` && (await cameraOf(page)) === camSlider, JSON.stringify({ c: sc.c, out: sc.out }));
    await page.locator('#demo-cursor-clear').click();
    await sleep(page, 400);
    check('cursor: the host\'s «Fjern» removes it from the map and the profile', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, JSON.stringify(await cursorSource(page)));

    // ---- A coordinate beside the route is snapped to it; one far away draws nothing and clears. (The whole route in view first: stop() fits it.)
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 2000);
    await settle(page);
    const near = await page.evaluate(() => { const r = window.kart3dDemo.viewer.getRoute(); const c = r.segments[0].coords[Math.floor(r.segments[0].coords.length / 2)]; return [c[0] + 40 / (111195 * Math.cos((c[1] * Math.PI) / 180)), c[1]]; });
    await page.evaluate((p) => window.kart3dDemo.viewer.setCursor(p), near);
    await sleep(page, 400);
    const snapped = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    check('cursor: a [lon, lat] 40 m beside the route is snapped onto it', !!snapped && (await distanceToRoute(page, snapped.position)) < 12 && (await renderedAt(page, snapped.position)) >= 1, JSON.stringify({ near, snapped }));
    await page.evaluate(([lon, lat]) => window.kart3dDemo.viewer.setCursor([lon + 0.05, lat + 0.05]), near);
    await sleep(page, 400);
    check('cursor: a coordinate far from the route draws nothing and clears the cursor that was there', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0, JSON.stringify(await cursorSource(page)));
    const beyond = await page.evaluate((l) => { const v = window.kart3dDemo.viewer; v.setCursor({ distance: l * 5 }); const a = v.getCursor().distance; v.setCursor({ distance: -100 }); return [a, v.getCursor().distance]; }, L);
    check('cursor: a distance beyond the route clamps to its end, a negative one to its start', Math.abs(beyond[0] - L) < 1 && beyond[1] === 0, JSON.stringify(beyond));

    // ---- 2D.
    await page.evaluate((d) => { const v = window.kart3dDemo.viewer; v.setMode('2d'); v.setCursor({ distance: d }); }, L * 0.6);
    await sleep(page, 2500);
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1800);
    const c2 = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    check('cursor: in 2D it is drawn too', (await renderedAt(page, c2.position)) >= 1 && (await tickOf(page, LIGHT_CURSOR)).n > 10, JSON.stringify(c2));
    await page.screenshot({ path: join(OUT, '22-cursor-2d.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.setMode('3d'));
    await sleep(page, 2500);
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1800);
    check('cursor: and survives 2D to 3D', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor()))?.distance === c2.distance && (await renderedAt(page, c2.position)) >= 1, '');

    // ---- While it plays.
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.seek(0); v.setSpeed(2); v.play(); });
    await sleep(page, 3000); // past the ease to the flyover's first camera
    const p0 = (await flyoverOf(page)).progress_m;
    await page.evaluate((d) => { let n = 0; window.__t = setInterval(() => { window.kart3dDemo.viewer.setCursor({ distance: d + (n++ % 40) * 5 }); }, 16); }, L * 0.5);
    await sleep(page, 1500);
    await page.evaluate(() => clearInterval(window.__t));
    const f1 = await flyoverOf(page);
    const cp = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    check('cursor: moved 60 times a second while the flyover plays, the playback goes on (still playing, still following, the playhead advancing) and the cursor is where it was last put', f1.playing && f1.following && f1.progress_m > p0 + 20 && !!cp && cp.distance >= L * 0.5 && ((await cursorSource(page))?.length ?? 0) === 1, JSON.stringify({ p0, p1: f1.progress_m, cp }));
    await page.screenshot({ path: join(OUT, '22-cursor-during-play.png') });
    // Held still while the flyover plays and the playhead runs past.
    await page.evaluate((d) => window.kart3dDemo.viewer.setCursor({ distance: d }), L * 0.8);
    const held = await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()));
    await sleep(page, 1500);
    check('cursor: while it plays the cursor stays where the host put it, not at the playhead', (await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()))) === held && ((await cursorSource(page))?.length ?? 0) === 1, held);

    // ---- The camera let go: the flyover plays on, the cursor moves, and nothing touches the camera.
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 2500);
    await settle(page);
    await page.evaluate(() => { window.__moves = 0; });
    const camDetached = await cameraOf(page);
    const fd = await flyoverOf(page);
    await page.evaluate((d) => { let n = 0; window.__t = setInterval(() => { window.kart3dDemo.viewer.setCursor({ distance: d + (n++ % 60) * 10 }); }, 16); }, L * 0.3);
    await sleep(page, 1500);
    await page.evaluate(() => clearInterval(window.__t));
    const fd2 = await flyoverOf(page);
    check('cursor: with the camera let go the flyover plays on, the cursor moves, and the camera is exactly where it was (no movestart, the same centre, zoom, bearing, pitch and height)', fd.following === false && fd2.following === false && fd2.playing && fd2.progress_m > fd.progress_m + 20 && (await cameraOf(page)) === camDetached && (await page.evaluate(() => window.__moves)) === 0, JSON.stringify({ following: fd2.following, moves: await page.evaluate(() => window.__moves) }));
    await page.screenshot({ path: join(OUT, '22-cursor-detached.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 400);
    const camPaused = await cameraOf(page);
    const cpaused = await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()));
    await sleep(page, 600);
    check('cursor: pausing leaves it where it is', (await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()))) === cpaused && (await cameraOf(page)) === camPaused, cpaused);

    // ---- stop() and setRoute() clear it.
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 1200);
    check('cursor: stop() clears it from the map and the profile', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, '');
    await page.evaluate(() => window.kart3dDemo.viewer.setCursor({ distance: 500 }));
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.setRoute(v.getRoute()); });
    await sleep(page, 1200);
    check('cursor: setRoute() clears it, too', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, '');
    check('cursor: a wrong value is a TypeError and the viewer goes on', await page.evaluate(() => { try { window.kart3dDemo.viewer.setCursor('5'); return false; } catch (e) { return e instanceof TypeError; } }), '');
    await noErrors('cursor (3D, 2D, light, dark, playing, detached): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- With a host marker of the page's own set: the cursor is a layer of the map and is drawn regardless.
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light&cursor=1&marker=arrow&markerStart=1`);
    await readyWithRoute(page);
    const L = (await flyoverOf(page)).length_m;
    await page.evaluate((d) => window.kart3dDemo.viewer.setCursor({ distance: d }), L * 0.5);
    await sleep(page, 800);
    const c = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    const s = await page.evaluate(() => ({ arrow: !!document.querySelector('[data-demo-arrow]')?.isConnected, round: window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'), cursorVisibility: window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-cursor-marker', 'visibility') }));
    check('cursor: with the page\'s own arrow as the marker (the round one hidden) the cursor is still drawn, and the arrow is still on the map', !!c && s.arrow && s.round === 'none' && s.cursorVisibility !== 'none' && (await renderedAt(page, c.position)) >= 1 && (await tickOf(page, LIGHT_CURSOR)).n > 10, JSON.stringify(s));
    await page.screenshot({ path: join(OUT, '22-cursor-with-arrow.png') });
    await noErrors('cursor (with a host marker): no page errors and no console errors', page, log);
    await browser.close();
  }
}

console.log('\n== 23. A route whose every <ele> is the same number: the terrain\'s profile, and the card\'s three height figures from it (real tiles) ==');
{
  const walk = readFileSync(join(here, '../../test/fixtures/synthetic-walk-5km.gpx'), 'utf8');
  const withEle = (ele) => walk.replace(/(<trkpt [^>]*>)/g, (_m, open) => `${open}<ele>${ele(open)}</ele>`);
  const flat = withEle(() => '-30');
  let n = 0;
  const climbing = withEle(() => String(100 + 2 * n++)); // 2 m higher at every point: real heights, a distinct value on each
  const open = async (page, name, text) => {
    await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
    await openRouteDialog(page);
    await page.locator('#file').setInputFiles({ name, mimeType: 'application/gpx+xml', buffer: Buffer.from(text) });
    await waitNewRoute(page);
    await settle(page).catch(() => {});
  };
  const { browser, page, log } = await startPage({});
  await readyWithRoute(page);
  await open(page, 'flat.gpx', flat);
  const route = await page.evaluate(`(() => { const r = ${V}.getRoute(); const c = r.segments.flatMap((s) => s.coords); return { points: c.length, heights: [...new Set(c.map((p) => p[2]))] }; })()`);
  check('the file has one height on every point: -30', route.points > 3 && route.heights.length === 1 && route.heights[0] === -30, JSON.stringify(route));
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 45000 });
  const profile = await page.evaluate(`(() => { const d = ${V}.getProfile().data; return { source: d.source, min: d.min_m, max: d.max_m }; })()`);
  check('its profile is the terrain\'s, not a flat line at -30', profile.source === 'terrain' && profile.max - profile.min > 5 && profile.min > -30, JSON.stringify(profile));
  const figures = await cardFigures(page);
  check('the card shows distance, ascent, descent and highest point, the last three from the profile', figures.map((f) => f[0]).join() === 'Distanse,Stigning,Nedstigning,Høyeste punkt' && figures.slice(1).every((f) => /^\d+ m$/.test(f[1])) && parseInt(figures[3][1], 10) === Math.round(profile.max), JSON.stringify({ figures, profile }));
  await page.screenshot({ path: join(OUT, '23-constant-heights.png') });

  await open(page, 'climbing.gpx', climbing);
  const real = await page.evaluate(`(() => { const d = ${V}.getProfile().data; return { status: ${V}.getProfile().status, source: d?.source, min: d?.min_m, max: d?.max_m }; })()`);
  const realFigures = await cardFigures(page);
  check('a route with real heights keeps its own profile (the route\'s, at once), and the card follows it', real.status === 'ready' && real.source === 'route' && real.min === 100 && realFigures.length === 4 && parseInt(realFigures[3][1], 10) === Math.round(real.max), JSON.stringify({ real, realFigures }));
  await noErrors('constant heights: no page errors and no console errors', page, log);
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 24
console.log('\n== 24. A 3D marker the page draws in the map\'s own pass (?marker=layer): on the line, on the ground, turned to the course, hidden behind terrain, back after a lost context (real tiles) ==');
{
  // The demo's `?marker=layer` gives the viewer a plain shaded 3D arrow (demo/src/layerArrow.ts), magenta because no basemap uses that colour, so
  // a screenshot can say where it is drawn. `kart3dDemo.layerArrow.stats` has its counters and the last pose it was given.
  const LAYER = 'kart3d-host-marker';
  const CURSOR_LAYER = 'kart3d-route-cursor-marker';
  const ROUND_LAYER = 'kart3d-route-position-marker';
  const frameCounter = (page) => page.evaluate(() => { window.__frameCount = 0; window.kart3dDemo.viewer.on('frame', () => window.__frameCount++); });
  /** The last pose as the page saw it, with the origin and the model's forward and right axes put on the screen by the pose's own matrix. */
  const poseInfo = (page) =>
    page.evaluate(() => {
      const m = window.kart3dDemo.viewer.map;
      const st = window.kart3dDemo.layerArrow.stats;
      const L = st.last;
      if (!L) return null;
      const W = m.getContainer().clientWidth;
      const H = m.getContainer().clientHeight;
      const mat = L.matrix;
      const screen = (x, y, z) => {
        const c = [0, 1, 2, 3].map((r) => mat[r] * x + mat[4 + r] * y + mat[8 + r] * z + mat[12 + r]);
        return [((c[0] / c[3] + 1) / 2) * W, ((1 - c[1] / c[3]) / 2) * H];
      };
      const o = screen(0, 0, 0);
      const f = screen(0, 10, 0);
      const r = screen(10, 0, 0);
      const p = m.project(L.position);
      const clockwiseFromUp = (a, b) => (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI;
      // east of the marker by 30 m, in pixels along x: what `metersPerPixel` claims
      const east = m.project([L.position[0] + 30 / (111195 * Math.cos((L.position[1] * Math.PI) / 180)), L.position[1]]);
      return {
        renders: st.renders, adds: st.adds, removes: st.removes, removedWithLostContext: st.removedWithLostContext,
        mode: L.mode, playing: L.playing, progress_m: L.progress_m, position: L.position, course: L.course, poseBearing: L.cameraBearing, posePitch: L.cameraPitch,
        mapBearing: m.getBearing(), mapPitch: m.getPitch(), mpp: L.metersPerPixel,
        origin: o, projected: [p.x, p.y], offset: Math.hypot(o[0] - p.x, o[1] - p.y),
        forwardDeg: clockwiseFromUp(o, f),
        handed: (f[0] - o[0]) * (r[1] - o[1]) - (f[1] - o[1]) * (r[0] - o[0]), // > 0: the model's right is clockwise from its forward on the screen, as in the model (no mirror)
        metersPerPixelFromProject: 30 / Math.abs(east.x - p.x),
        ahead: L.ahead, behind: L.behind, right: L.right, left: L.left,
        ground: m.queryTerrainElevation(L.position),
      };
    });
  /**
   * A screenshot, and what the arrow's colour looks like in it within `radius` CSS px of `around`: how many pixels, their centre and the
   * direction of their long axis (degrees clockwise from the top of the screen, 0 to 180). The screenshot is decoded in the page.
   */
  const arrowOnScreen = async (page, file, around, radius = 70) => {
    const png = await page.screenshot(file ? { path: join(OUT, file) } : {});
    return page.evaluate(async ([b64, aroundInMap, radius]) => {
      // `around` and the answer are in the map's own pixels (what `map.project` gives); the screenshot is of the whole page.
      const box = document.getElementById('map').getBoundingClientRect();
      const around = [aroundInMap[0] + box.left, aroundInMap[1] + box.top];
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const k = img.width / window.innerWidth;
      const x0 = Math.max(0, Math.floor((around[0] - radius) * k));
      const y0 = Math.max(0, Math.floor((around[1] - radius) * k));
      const x1 = Math.min(img.width, Math.ceil((around[0] + radius) * k));
      const y1 = Math.min(img.height, Math.ceil((around[1] + radius) * k));
      const w = x1 - x0;
      const d = ctx.getImageData(x0, y0, w, y1 - y0).data;
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        if (r >= 150 && g <= 70 && b >= 80 && b <= 200 && r > b + 10) {
          const x = (((i / 4) % w) + x0) / k, y = (Math.floor(i / 4 / w) + y0) / k;
          n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        }
      }
      if (!n) return { n: 0 };
      const mx = sx / n, my = sy / n;
      const theta = 0.5 * Math.atan2(2 * (sxy / n - mx * my), sxx / n - mx * mx - (syy / n - my * my)); // the long axis, from +x towards +y (y runs down)
      const deg = ((Math.atan2(Math.cos(theta), -Math.sin(theta)) * 180) / Math.PI + 360) % 180;
      return { n: n / (k * k), x: mx - box.left, y: my - box.top, axisDeg: deg };
    }, [png.toString('base64'), around, radius]);
  };
  const angleMod180 = (a, b) => { const d = Math.abs(((a - b) % 180) + 180) % 180; return Math.min(d, 180 - d); };
  const angleMod360 = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
  const jump = (page, camera) => page.evaluate(`(() => { ${MAP}.jumpTo(${JSON.stringify(camera)}); })()`);
  const rendered = async (page) => { await settle(page).catch(() => {}); await sleep(page, 500); return poseInfo(page); };

  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light&marker=layer&markerStart=1&antialias=1`);
    await readyWithRoute(page);
    await frameCounter(page);
    await sleep(page, 800);

    // ---- Parked at the start, in the whole-route view the page opens on.
    const start = await rendered(page);
    const first = await page.evaluate(() => window.kart3dDemo.viewer.getRoute().segments[0].coords[0]);
    const layerState = await page.evaluate((id) => {
      const m = window.kart3dDemo.viewer.map;
      const order = m.style?._order;
      return {
        type: m.getLayer(id)?.type,
        order: Array.isArray(order) ? order.slice(-3) : null,
        round: m.getLayoutProperty('kart3d-route-position-marker', 'visibility'),
        antialias: m.getCanvas().getContext('webgl2').getContextAttributes().antialias,
        adds: window.kart3dDemo.layerArrow.stats.adds,
      };
    }, LAYER);
    check('layer marker: the layer is a custom one on the map, `add` was called once, and the round marker is not drawn', layerState.type === 'custom' && layerState.adds === 1 && layerState.round === 'none', JSON.stringify(layerState));
    if (layerState.order) check('layer marker: it is placed after the route\'s circles and before the cursor\'s, so the cursor stays on top', JSON.stringify(layerState.order) === JSON.stringify([ROUND_LAYER, LAYER, CURSOR_LAYER]), JSON.stringify(layerState.order));
    else console.log('NOTE  the layer order was not read (map.style._order is not there in this MapLibre): the unit tests cover it');
    check('layer marker: ?antialias=1 makes the map\'s context with antialias', layerState.antialias === true, String(layerState.antialias));
    check('layer marker: parked at the first point before any play (showAtStart): not playing, 0 m, 3D, and the position is the route\'s first point', !!start && start.mode === '3d' && start.playing === false && start.progress_m === 0 && Math.abs(start.position[0] - first[0]) < 1e-6 && Math.abs(start.position[1] - first[1]) < 1e-6, JSON.stringify(start));
    check('layer marker: it is on the line (the route\'s first point), on the ground (the pose\'s origin is where the map projects that place, on the terrain) and the model is not mirrored', !!start && start.offset < 2 && start.ground > 5 && start.handed > 0, JSON.stringify({ offset: start?.offset, ground: start?.ground, handed: start?.handed }));
    check('layer marker: metersPerPixel is the size of a pixel on the ground (30 m east measured with the map\'s own projection, within 6 %)', !!start && Math.abs(start.mpp / start.metersPerPixelFromProject - 1) < 0.06, JSON.stringify({ mpp: start?.mpp, byProject: start?.metersPerPixelFromProject }));
    const startShot = await arrowOnScreen(page, '24-overview-start-light.png', start.projected, 60);
    check('layer marker: the arrow is drawn there in the whole-route view (about 44 px long, magenta pixels around the place)', startShot.n > 150 && Math.hypot(startShot.x - start.projected[0], startShot.y - start.projected[1]) < 20, JSON.stringify(startShot));
    const firstFrames = await page.evaluate(() => window.kart3dDemo.firstFrames);
    check('layer marker: it is turned to the first stretch of line (the `course` of the first frame the host was told)', firstFrames.length > 0 && firstFrames.every((f) => f && f.playing === false) && angleMod360(start.course, firstFrames[0].course) < 0.01, JSON.stringify({ course: start.course, firstFrames: firstFrames.slice(0, 1) }));

    // ---- Playing in 3D, the chase view.
    await frameCounter(page);
    await page.evaluate(() => {
      // The tie that keeps a DOM marker in step (a synchronous `redraw` in each frame that moved the camera) is for element markers only.
      const m = window.kart3dDemo.viewer.map;
      const redraw = m.redraw.bind(m);
      window.__redraws = 0;
      m.redraw = () => { window.__redraws++; return redraw(); };
      window.kart3dDemo.viewer.setSpeed(2);
      window.kart3dDemo.viewer.play();
    });
    await sleep(page, 4500);
    const before = await poseInfo(page);
    await sleep(page, 1000);
    const chase = await poseInfo(page);
    const perSecond = chase.renders - before.renders;
    const fly = await flyoverOf(page);
    check('layer marker: while it plays `render` is called at every draw of the map, about as often as the frames come', perSecond >= 40 && perSecond <= 75, `${perSecond} renders in a second`);
    check('layer marker: the pose stands on the playhead (within a frame or two) while it plays', chase.playing === true && Math.abs(chase.progress_m - fly.progress_m) < 30, JSON.stringify({ pose: chase.progress_m, now: fly.progress_m }));
    check('layer marker: the viewer made no `redraw` of the map for it (the pose is made in the map\'s own draw, so it is in step by construction)', (await page.evaluate(() => window.__redraws)) === 0, String(await page.evaluate(() => window.__redraws)));
    // The camera moves between two draws, so the pose is compared with the map's projection once the flyover is paused and a draw has come.
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 600);
    const rest = await poseInfo(page);
    check('layer marker: in step with the camera: the origin is where the map projects the place (< 2 px) and the pose has the camera\'s bearing', rest.offset < 2 && Math.abs(rest.poseBearing - rest.mapBearing) < 0.01 && Math.abs(rest.posePitch - rest.mapPitch) < 0.01, JSON.stringify({ offset: rest.offset, bearings: [rest.poseBearing, rest.mapBearing] }));
    const chaseShot = await arrowOnScreen(page, '24-chase-light.png', rest.projected, 60);
    chase.projected = rest.projected;
    check('layer marker: in the 3D chase view the arrow is drawn on the line at the playhead', chaseShot.n > 150 && Math.hypot(chaseShot.x - chase.projected[0], chaseShot.y - chase.projected[1]) < 20, JSON.stringify(chaseShot));

    // ---- Paused, camera moved by the page: the arrow follows the camera with no frame coming (free look).
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 300);
    const frames0 = await page.evaluate(() => window.__frameCount);
    const at = await poseInfo(page);
    await jump(page, { center: at.position, zoom: 18, pitch: 60, bearing: at.mapBearing + 70 });
    const close = await rendered(page);
    const frames1 = await page.evaluate(() => window.__frameCount);
    const closeShot = await arrowOnScreen(page, '24-closeup-3d-light.png', close.projected, 90);
    check('layer marker: the camera moved while paused (no frame came), and the next draw has a pose for the new camera: the arrow is at the place, 70 degrees round', frames1 === frames0 && close.renders > at.renders && Math.abs(close.poseBearing - close.mapBearing) < 0.01 && Math.abs(close.poseBearing - at.poseBearing) > 60 && close.offset < 2 && closeShot.n > 150, JSON.stringify({ frames: [frames0, frames1], renders: [at.renders, close.renders], offset: close.offset, n: closeShot.n }));
    // (an arrow 44 px long seen at a pitch of 60 degrees covers about 260 px squared; from straight above, about 500)
    check('layer marker: close up (zoom 18) the arrow is the same 44 px on the screen, not a thing of fixed metres: metersPerPixel followed the zoom', close.mpp < chase.mpp * 0.8 || close.mpp < 0.6, JSON.stringify({ chase: chase.mpp, close: close.mpp }));
    check('layer marker: groundAt answers in 3D (the heights a few metres around, relative to the origin)', [close.ahead, close.behind, close.right, close.left].every((v) => typeof v === 'number'), JSON.stringify([close.ahead, close.behind, close.right, close.left]));

    // ---- Deep zoom: a mercator coordinate is a number between 0 and 1 and one metre is about 1e-8 of it, so a matrix multiplied out in
    // Float32 is the thing to guard against at zoom 19 and 20. The pose's matrix is composed in doubles: the origin must stay on the line.
    for (const zoom of [19, 20]) { // (the map stops at zoom 20: a jump to 21 gives the same view as 20)
      await jump(page, { center: at.position, zoom, pitch: 60, bearing: at.mapBearing + 20 });
      const deep = await rendered(page);
      const origins = [deep.origin];
      const offsets = [deep.offset];
      for (let i = 0; i < 6; i++) {
        await page.evaluate(() => window.kart3dDemo.viewer.map.triggerRepaint());
        await sleep(page, 150);
        const p = await poseInfo(page);
        origins.push(p.origin);
        offsets.push(p.offset);
      }
      const spread = Math.max(...origins.map((o) => Math.hypot(o[0] - origins[0][0], o[1] - origins[0][1])));
      const shot = await arrowOnScreen(page, zoom === 20 ? '24-zoom20-light.png' : null, deep.projected, 80);
      check(`layer marker: at zoom ${zoom} the pose's origin stays within 0.5 px of the map's own projection (${Math.max(...offsets).toFixed(3)} px at most) and does not move across six repaints of a paused map (${spread.toFixed(4)} px)`, Math.max(...offsets) < 0.5 && spread < 0.05 && deep.mpp < 0.2, JSON.stringify({ zoom, offsets, spread, mpp: deep.mpp }));
      check(`layer marker: at zoom ${zoom} the arrow is still drawn on the line, 44 px long`, shot.n > 100 && Math.hypot(shot.x - deep.projected[0], shot.y - deep.projected[1]) < 20, JSON.stringify(shot));
    }

    // ---- Straight down, north up or turned: the arrow's long axis is the course, as the map turns.
    const turned = [];
    for (const bearing of [0, 40, 130, 250]) {
      await jump(page, { center: at.position, zoom: 18, pitch: 0, bearing });
      const p = await rendered(page);
      const shot = await arrowOnScreen(page, bearing === 40 ? '24-closeup-topdown-light.png' : null, p.projected, 80);
      const expected = (((p.course - bearing) % 360) + 360) % 360;
      turned.push({ bearing, course: Math.round(p.course), expected: Math.round(expected), matrix: Math.round(((p.forwardDeg % 360) + 360) % 360), axis: shot.axisDeg === undefined ? null : Math.round(shot.axisDeg), n: Math.round(shot.n), handed: p.handed > 0 });
    }
    check('layer marker: turned to the course: from straight above the model\'s forward axis on the screen is the course less the map\'s bearing, at four bearings (the pose\'s matrix, within 1.5 degrees)', turned.every((t) => angleMod360(t.matrix, t.expected) < 1.5 && t.handed), JSON.stringify(turned));
    check('layer marker: ...and the arrow as drawn lies along it (the long axis of its pixels, within 12 degrees)', turned.every((t) => t.axis !== null && angleMod180(t.axis, t.expected) < 12 && t.n > 300), JSON.stringify(turned));

    // ---- Behind a ridge: the map's own depth buffer hides it.
    const rev = await poseInfo(page);
    const search = await page.evaluate(() => {
      const m = window.kart3dDemo.viewer.map;
      const P = window.kart3dDemo.layerArrow.stats.last.position;
      const gP = m.queryTerrainElevation(P);
      const k = 111195, cl = Math.cos((P[1] * Math.PI) / 180);
      const FOV = 0.6435011087932844; // MapLibre's vertical field of view
      let best = null;
      for (let b = 0; b < 360; b += 15) {
        for (const z of [15, 16]) {
          m.jumpTo({ center: P, bearing: b, pitch: 85, zoom: z, elevation: gP });
          const pitch = (85 * Math.PI) / 180, bearing = (b * Math.PI) / 180;
          const d = ((0.5 * m.getContainer().clientHeight) / Math.tan(FOV / 2)) * ((40075016.686 * cl) / (512 * 2 ** z));
          const camH = gP + d * Math.cos(pitch), back = d * Math.sin(pitch);
          const C = [P[0] - (Math.sin(bearing) * back) / (k * cl), P[1] - (Math.cos(bearing) * back) / k];
          let margin = -1e9;
          for (let t = 0.03; t < 0.97; t += 0.01) {
            const g = m.queryTerrainElevation([C[0] + (P[0] - C[0]) * t, C[1] + (P[1] - C[1]) * t]) ?? 0;
            margin = Math.max(margin, g - (camH + (gP - camH) * t));
          }
          if (!best || margin > best.margin) best = { b, z, margin, camH, back };
        }
      }
      m.jumpTo({ center: P, bearing: best.b, pitch: 85, zoom: best.z, elevation: gP });
      return best;
    });
    const hidden = await rendered(page);
    const hiddenShot = await arrowOnScreen(page, '24-hidden-behind-terrain-light.png', hidden.projected, 80);
    check('layer marker: a ridge stands between the camera and the arrow (the search found one at least 20 m above the line of sight)', search.margin >= 20, JSON.stringify(search));
    check('layer marker: ...`render` is still called (the terrain there is known), and not one pixel of the arrow is drawn: the map\'s depth buffer hides it', hidden.renders > rev.renders && hiddenShot.n === 0, JSON.stringify({ renders: [rev.renders, hidden.renders], n: hiddenShot.n }));
    await jump(page, { center: hidden.position, zoom: 16, pitch: 0, bearing: 0 });
    const seen = await rendered(page);
    const seenShot = await arrowOnScreen(page, null, seen.projected, 80);
    check('layer marker: ...and from straight above the same place the arrow is there (the hiding was the ridge)', seenShot.n > 150, JSON.stringify(seenShot));

    // ---- 2D: the origin is at height 0 and there is no ground to read.
    await page.evaluate(() => window.kart3dDemo.viewer.setMode('2d'));
    await sleep(page, 1500);
    await jump(page, { center: hidden.position, zoom: 17, pitch: 0, bearing: 0 });
    const flat = await rendered(page);
    const flatShot = await arrowOnScreen(page, '24-2d-light.png', flat.projected, 80);
    check('layer marker: in 2D the pose says so, groundAt is null, and the arrow is still drawn at the place', flat.mode === '2d' && flat.ahead === null && flat.behind === null && flat.right === null && flat.left === null && flat.offset < 2 && flatShot.n > 300, JSON.stringify({ mode: flat.mode, ahead: flat.ahead, offset: flat.offset, n: flatShot.n }));
    await page.evaluate(() => window.kart3dDemo.viewer.setMode('3d'));
    await sleep(page, 2500);
    const adds2d = await page.evaluate(() => window.kart3dDemo.layerArrow.stats.adds);
    check('layer marker: a change of mode keeps the layer (`add` was not called again)', adds2d === 1 && (await page.evaluate((id) => !!window.kart3dDemo.viewer.map.getLayer(id), LAYER)), String(adds2d));

    // ---- A change of basemap and the whole-route view.
    await chooseBasemap(page, 'toporaster');
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1500);
    const overview = await rendered(page);
    const overviewShot = await arrowOnScreen(page, '24-overview-light.png', overview.projected, 60);
    check('layer marker: after a change of basemap and «Vis hele ruta» the layer is the same one and the arrow is drawn (`add` still once)', overview.adds === 1 && overview.removes === 0 && overviewShot.n > 100, JSON.stringify({ adds: overview.adds, removes: overview.removes, n: overviewShot.n }));
    await chooseBasemap(page, 'topo');

    // ---- A theme change, then a lost and restored graphics context.
    await page.evaluate(() => window.kart3dDemo.viewer.setTheme('dark'));
    await sleep(page, 800);
    await jump(page, { center: overview.position, zoom: 17, pitch: 60, bearing: overview.mapBearing });
    const dark = await rendered(page);
    const darkShot = await arrowOnScreen(page, '24-closeup-3d-dark.png', dark.projected, 90);
    check('layer marker: in the dark theme the arrow is drawn the same (it is the page\'s own colour)', darkShot.n > 150, JSON.stringify(darkShot));

    await page.evaluate(() => {
      const gl = document.querySelector('canvas.maplibregl-canvas').getContext('webgl2');
      window.__ext = gl.getExtension('WEBGL_lose_context');
      window.__ext.loseContext();
    });
    await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
    await sleep(page, 500);
    const lost = await poseInfo(page);
    const lostLayer = await page.evaluate((id) => !!window.kart3dDemo.viewer.map.getLayer(id), LAYER);
    check('layer marker: a lost context calls `remove` once, with the lost context (so the page frees nothing), and the layer is off the map', lost.removes === 1 && lost.removedWithLostContext === 1 && !lostLayer, JSON.stringify({ removes: lost.removes, withLost: lost.removedWithLostContext, lostLayer }));
    await page.evaluate(() => window.__ext.restoreContext());
    await waitState(page, (s) => !s.error, 15000).catch(() => {});
    await sleep(page, 2500);
    const back = await rendered(page);
    const backLayer = await page.evaluate((id) => !!window.kart3dDemo.viewer.map.getLayer(id), LAYER);
    const backShot = await arrowOnScreen(page, '24-after-context-loss-dark.png', back.projected, 90);
    check('layer marker: when the context is back `add` is called again (twice in all), the layer is on the map again and the arrow is drawn', back.adds === 2 && backLayer && back.renders > lost.renders && backShot.n > 150, JSON.stringify({ adds: back.adds, backLayer, renders: [lost.renders, back.renders], n: backShot.n }));
    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 3500);
    const again = await poseInfo(page);
    check('layer marker: and the flyover plays on with the arrow after the restore (the pose follows the playhead)', again.playing === true && again.progress_m > back.progress_m + 50 && Math.abs(again.progress_m - (await flyoverOf(page)).progress_m) < 30, JSON.stringify({ was: back.progress_m, now: again.progress_m }));
    await page.screenshot({ path: join(OUT, '24-chase-after-restore-dark.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 800);
    const afterStop = await poseInfo(page);
    check('layer marker: stop() with showAtStart puts it back at the first point', afterStop.progress_m === 0 && afterStop.playing === false && Math.abs(afterStop.position[0] - first[0]) < 1e-6, JSON.stringify({ progress: afterStop.progress_m, position: afterStop.position }));
    await noErrors('layer marker (3D, 2D, light, dark, paused, free look, behind a ridge, lost context): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- The default: no antialias, and no layer marker without the page asking for one; a layer marker alone in the dark theme from the start.
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=dark&marker=layer&markerStart=1`);
    await readyWithRoute(page);
    await sleep(page, 800);
    const p = await rendered(page);
    const ctx = await page.evaluate(() => window.kart3dDemo.viewer.map.getCanvas().getContext('webgl2').getContextAttributes().antialias);
    const shot = await arrowOnScreen(page, '24-overview-start-dark.png', p.projected, 60);
    check('layer marker: without ?antialias the context is made as MapLibre does (antialias false), and the arrow is drawn in the dark theme from the start', ctx === false && shot.n > 150, JSON.stringify({ ctx, n: shot.n }));
    await noErrors('layer marker (dark, no antialias): no page errors and no console errors', page, log);
    await browser.close();
  }
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light`);
    await readyWithRoute(page);
    const none = await page.evaluate((id) => ({ layer: !!window.kart3dDemo.viewer.map.getLayer(id), round: window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'), antialias: window.kart3dDemo.viewer.map.getCanvas().getContext('webgl2').getContextAttributes().antialias }), LAYER);
    check('layer marker: with no marker there is no layer on the map, the round marker stays and the context has no antialias', !none.layer && none.round !== 'none' && none.antialias === false, JSON.stringify(none));
    await noErrors('no marker: no page errors and no console errors', page, log);
    await browser.close();
  }
}

// ------------------------------------------------------------------------------------------- run 25
console.log('\n== 25. A map viewer a page draws its own live layers on (?hostMap=1): getMap, onStyleLoad, poseAt, hostCamera, onContextChange (real tiles) ==');
{
  // The demo's `?hostMap=1` (demo/src/hostMap.ts): a `createMapViewer` with `hostCamera: true` and no controls; the page's own ring line, its own 3D
  // arrow circling on it (a custom layer that asks `poseAt` at every draw) and its own chase camera (a `jumpTo` every frame). `kart3dDemo.hostMap`
  // has what the page saw: the style loads, the context changes, the arrow's counters and the last pose.
  const HOST = 'window.kart3dDemo.hostMap';
  const { browser, page, log } = await startPage({}, `${URL_}?hostMap=1&theme=light`);
  await waitState(page, (s) => s.ready && s.terrain === 'ok');
  await page.waitForFunction(`${HOST}.arrow.stats.renders > 5`, null, { timeout: 30000 });
  await sleep(page, 2500);
  // The layers are asked for by id: getStyle() leaves custom layers out, and is undefined while the context is lost, when getLayer may throw.
  const mapInfo = () =>
    page.evaluate(`(() => {
      const h = ${HOST};
      const map = h.viewer.getMap();
      const c = map.getContainer();
      const last = h.arrow.stats.last;
      const p = last ? map.project(last.position) : null;
      return {
        same: map === h.viewer.getMap(), usable: typeof map.jumpTo === 'function' && typeof map.queryTerrainElevation === 'function',
        ids: ['host-ring-line', 'host-arrow', 'kart3d-host-marker'].filter((id) => { try { return !!map.getLayer(id); } catch { return false; } }),
        offset: p ? Math.hypot(p.x - c.clientWidth / 2, p.y - c.clientHeight / 2) : null,
        pitch: map.getPitch(), maxPitch: map.getMaxPitch(), mode: h.viewer.getState().mode, terrain: h.viewer.getState().terrain,
        styleLoads: h.styleLoads, contextChanges: h.contextChanges, adds: h.arrow.stats.adds, removes: h.arrow.stats.removes,
        removedWithLost: h.arrow.stats.removedWithLostContext, renders: h.arrow.stats.renders, poseMode: last && last.mode, poses: { ...h.poses },
        error: h.viewer.getState().error && h.viewer.getState().error.code,
      };
    })()`);
  const a = await mapInfo();
  check('host map: getMap gives the same usable MapLibre map every time, and the page\'s line and arrow layers are on it (no layer marker of kart3d\'s)', a.same && a.usable && a.ids.includes('host-ring-line') && a.ids.includes('host-arrow') && !a.ids.includes('kart3d-host-marker'), JSON.stringify(a.ids));
  check('host map: onStyleLoad was called once, for the first style (not reloaded)', JSON.stringify(a.styleLoads) === '[false]', JSON.stringify(a.styleLoads));
  check('host map: poseAt gave a pose at the draws (a few before the terrain was known gave none)', a.poses.given > 100 && a.renders === a.poses.given, JSON.stringify(a.poses));
  check('host map: the arrow stands on the page\'s own camera\'s centre (< 2 px from map.project, sampled five times over 2.5 s): the viewer does not fight a host camera', await (async () => {
    const offsets = [];
    for (let i = 0; i < 5; i++) { offsets.push((await mapInfo()).offset); await sleep(page, 500); }
    return offsets.every((o) => o !== null && o < 2) || false;
  })(), JSON.stringify(a.offset));
  check('host map: the pitch is the page\'s 62 and the limit is 85', Math.abs(a.pitch - 62) < 0.01 && a.maxPitch === 85, JSON.stringify({ pitch: a.pitch, max: a.maxPitch }));
  await page.screenshot({ path: join(OUT, '25-host-map-light.png') });

  // ---- hostCamera: a change of mode switches the terrain and leaves the tilt (and its limit) to the page.
  await page.evaluate(`${HOST}.viewer.setMode('2d')`);
  await sleep(page, 1500);
  const flat = await mapInfo();
  check('host map: setMode(\'2d\') turns the terrain off and the state says 2D, the pose is made for 2D, and the page\'s tilt and its limit are untouched', flat.mode === '2d' && flat.terrain === 'off' && flat.poseMode === '2d' && Math.abs(flat.pitch - 62) < 0.01 && flat.maxPitch === 85, JSON.stringify(flat));
  await page.evaluate(`${HOST}.viewer.setMode('3d')`);
  await sleep(page, 2500);
  const tall = await mapInfo();
  check('host map: setMode(\'3d\') brings the terrain back and the pose with it', tall.mode === '3d' && tall.poseMode === '3d' && Math.abs(tall.pitch - 62) < 0.01, JSON.stringify(tall));

  // ---- A lost graphics context and its restore: the page hears both, and its layers are put on again.
  await page.evaluate(() => {
    const gl = document.querySelector('canvas.maplibregl-canvas').getContext('webgl2');
    window.__ext = gl.getExtension('WEBGL_lose_context');
    window.__ext.loseContext();
  });
  await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
  await sleep(page, 500);
  const lost = await mapInfo();
  check('host map: onContextChange says lost, with the same code in the state, and the page\'s arrow layer is off the map', JSON.stringify(lost.contextChanges) === '["lost"]' && lost.error === 'webgl_lost' && !lost.ids.includes('host-arrow'), JSON.stringify({ ctx: lost.contextChanges, error: lost.error, ids: lost.ids }));
  await page.evaluate(() => window.__ext.restoreContext());
  await waitState(page, (s) => !s.error, 15000).catch(() => {});
  await sleep(page, 3000);
  const back = await mapInfo();
  check('host map: onContextChange says restored, onStyleLoad is called again as reloaded, and the page puts its line and arrow back (`add` twice, `remove` once with the lost context) and the arrow is drawn again', JSON.stringify(back.contextChanges) === '["lost","restored"]' && JSON.stringify(back.styleLoads) === '[false,true]' && back.ids.includes('host-arrow') && back.ids.includes('host-ring-line') && back.adds === 2 && back.removes === 1 && back.removedWithLost === 1 && back.renders > lost.renders, JSON.stringify({ ctx: back.contextChanges, loads: back.styleLoads, ids: back.ids, adds: back.adds, removes: back.removes, withLost: back.removedWithLost, renders: [lost.renders, back.renders] }));
  check('host map: after the restore the arrow is on the page\'s camera again', back.offset !== null && back.offset < 2, JSON.stringify(back.offset));
  await page.screenshot({ path: join(OUT, '25-host-map-after-context-loss.png') });
  await noErrors('host map (3D, 2D, a lost context): no page errors and no console errors', page, log);
  await browser.close();
}

await strictServer.close();
await server?.close();
console.log(`\nscreenshots: ${OUT}`);
console.log(failures === 0 ? `ALL CHECKS PASSED${warnings > 0 ? `, with ${warnings} WARNING(S): tile-host failures within the bound, listed above` : ''}` : `${failures} CHECK(S) FAILED${warnings > 0 ? `, and ${warnings} warning(s)` : ''}`);
process.exit(failures === 0 ? 0 : 1);

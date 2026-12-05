// Browser checks for the kart3d demo, in headless Chrome (playwright-core, your installed Chrome;
// no browser download). Prints PASS or FAIL per check and exits 1 if any failed.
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
// Runs: (1) the demo as a user sees it; (2) with the terrain host blocked; (3) with WebGL off;
// (4) controls: false, with a file dropped while the example is still loading; (5) the terrain host
// answering 404; (6) the flyover and the elevation profile; (7) a gap in the route is a cut;
// (8) destroy, and ten opens and closes, leak nothing; (9) the flyover with the terrain host blocked
// (flat); (10) a lost WebGL context; (11) the drive preset, chosen with the «Type tur» selector;
// (12) a phone-sized screen (390 x 844 at DPR 3); (13) ?hud=1, the frame-time readout, on a desktop
// and a phone screen.
//
// Env: CHROME (the Chrome to run; it defaults to the macOS path /Applications/Google Chrome.app/...,
//      so set it on Linux and Windows), OUT (screenshots dir, default <tmp>/kart3d-verify),
//      BASE (a running dev server to check instead of the built demo),
//      W, H, DPR (viewport, default 1280x800 @1). Screenshots never go in the repository.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';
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
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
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

async function launch({ args = [], init, block = null, size = { width: W, height: H }, dpr = DPR, mobile = false } = {}) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', ...args] });
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: dpr, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  if (block) await ctx.route(block, (r) => r.abort());
  const page = await ctx.newPage();
  const log = { errors: [], pageErrors: [], workers: [], requests: [], failed: [], writes: [], aborted: new Set() };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push({ text: m.text(), url: m.location().url }); });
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
    else log.failed.push(`FAILED ${why} ${r.url()}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  if (init) await page.addInitScript(init);
  return { browser, page, log };
}

// Console errors that are real: not the log line of a tile request MapLibre itself cancelled.
const realErrors = (log) => log.errors.filter((e) => !log.aborted.has(e.url)).map((e) => e.text);

const state = (page) => page.evaluate(`${V}.getState()`);
const waitState = (page, predicate, timeout = 45000) =>
  page.waitForFunction(`(${predicate})(${V}.getState())`, null, { timeout });
// Camera at rest and tiles for the view loaded.
const settle = async (page) => {
  await page.waitForFunction(`!${MAP}.isMoving() && ${MAP}.areTilesLoaded()`, null, { timeout: 45000 });
  await page.waitForTimeout(400);
};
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
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await settle(page);
  i = await introspect(page);
  s = await state(page);
  check('2D: terrain off, pitch 0, tilting disabled, bearing kept', !i.terrain && i.pitch === 0 && i.maxPitch === 0 && s.mode === '2d', JSON.stringify({ terrain: i.terrain, pitch: i.pitch, maxPitch: i.maxPitch, mode: s.mode }));
  check('2D: the route is still in view', await routeInView(page));
  credits = await creditsOk(page);
  check('credits in 2D: «© Kartverket» and Mapterhorn, visible, in the viewport, not covered', credits.ok, credits.text);
  await page.screenshot({ path: join(OUT, '2-2d-route.png') });
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await settle(page);
  i = await introspect(page);
  check('back to 3D: terrain on, pitch about 60, maxPitch 85', i.terrain && Math.abs(i.pitch - 60) < 1.5 && i.maxPitch === 85, `pitch=${i.pitch.toFixed(1)}`);

  // Theming: a --kart3d-* variable set on an ancestor must reach the interface (the defaults are fallbacks at each use,
  // not declarations on the element, which would shadow the ancestor). Same element and removal work too.
  const pressedBg = () => page.evaluate(() => getComputedStyle(document.querySelector('.kart3d-button[aria-pressed="true"]')).backgroundColor);
  const defaultBg = await pressedBg();
  await page.evaluate(() => document.body.style.setProperty('--kart3d-accent', 'rgb(1, 2, 3)'));
  const ancestorBg = await pressedBg();
  await page.evaluate(() => document.getElementById('map').style.setProperty('--kart3d-accent', 'rgb(4, 5, 6)'));
  const elementBg = await pressedBg();
  await page.evaluate(() => { document.body.style.removeProperty('--kart3d-accent'); document.getElementById('map').style.removeProperty('--kart3d-accent'); });
  const resetBg = await pressedBg();
  check('theming: default accent, then an ancestor variable, then the element\'s own, then back', defaultBg === 'rgb(29, 78, 216)' && ancestorBg === 'rgb(1, 2, 3)' && elementBg === 'rgb(4, 5, 6)' && resetBg === defaultBg, [defaultBg, ancestorBg, elementBg, resetBg].join(' | '));

  // Basemap switch.
  await page.locator('.kart3d-select').selectOption('toporaster');
  await settle(page);
  s = await state(page);
  const visible = await page.evaluate(`${MAP}.getStyle().layers.filter((l) => l.type === 'raster' && l.layout.visibility === 'visible').map((l) => l.id)`);
  check('basemap switch: Turkart shown, only that raster layer visible', s.basemap === 'toporaster' && visible.join() === 'kart3d-basemap-toporaster', visible.join());
  await page.screenshot({ path: join(OUT, '3-3d-toporaster.png') });
  await page.locator('.kart3d-select').selectOption('topo');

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
  await page.locator('#file').setInputFiles(join(here, '../../test/fixtures/synthetic-walk-5km.gpx'));
  await waitNewRoute(page);
  await settle(page);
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

  check('no console errors, no page errors, no failed requests (cancelled tile requests excepted)', realErrors(log).length === 0 && log.pageErrors.length === 0 && log.failed.length === 0, [...realErrors(log), ...log.pageErrors, ...log.failed].slice(0, 3).join(' | '));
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
  await page.locator('.kart3d-select').selectOption('topograatone');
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
  await page.getByRole('button', { name: '3D', exact: true }).click();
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
  await page.getByRole('button', { name: 'Eksempelrute' }).click();
  await page.waitForFunction(`${V}.getRoute() !== window.__prevRoute`, null, { timeout: 15000 });
  const after = await state(page);
  check('loading a route without WebGL: the route is kept, no page error, no demo error box, state unchanged', log.pageErrors.length === 0 && !(await page.locator('#demo-error').isVisible()) && after.error?.code === 'webgl_missing', `${log.pageErrors.join(' | ')} ${JSON.stringify(after)}`);
  await page.screenshot({ path: join(OUT, '9-no-webgl.png') });
  await browser.close();
}

// ------------------------------------------------------------------------------------------- run 4
console.log('\n== 4. controls: false (?controls=0), and a file dropped while the example is still loading ==');
{
  // The example takes 4 s to arrive. A file dropped meanwhile must win: it is queued behind the example, never overwritten by it.
  const { browser, page, log } = await launch();
  await page.route('**/*synthetic-walk-5km*', async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue();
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
  check('controls: false has no toolbar, no select, no mode buttons', (await page.locator('.kart3d-toolbar, .kart3d-select, .kart3d-segmented').count()) === 0);
  const credits = await creditsOk(page);
  check('controls: false still shows the credits (criterion 7), in the viewport, not covered', credits.ok, credits.text);
  const s = await state(page);
  check('controls: false still has the state, in 3D with terrain ok', s.mode === '3d' && s.terrain === 'ok' && !s.error, JSON.stringify(s));
  check('controls: false: no zoom/compass control either', (await page.locator('.maplibregl-ctrl-zoom-in').count()) === 0);
  check('controls: false: no console errors, no page errors, no failed requests (cancelled tile requests excepted)', realErrors(log).length === 0 && log.pageErrors.length === 0 && log.failed.length === 0, [...realErrors(log), ...log.pageErrors, ...log.failed].slice(0, 3).join(' | '));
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
const PROFILE_PAD = { left: 38, right: 10 }; // src/ui/profile.ts: where the plot sits inside the canvas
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
const profileBox = async (page) => {
  const box = await page.locator('.kart3d-profile canvas').boundingBox();
  const length = (await flyoverOf(page)).length_m;
  const xAt = (metres) => box.x + PROFILE_PAD.left + (metres / length) * (box.width - PROFILE_PAD.left - PROFILE_PAD.right);
  return { box, length, xAt, y: box.y + box.height / 2 };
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
  check('the viewer opens still, on the whole route: not playing, progress 0, 5 km that take 40 s at 1x, foot preset', !fly.playing && fly.progress_m === 0 && Math.abs(fly.length_m - 5000) < 80 && Math.abs(fly.duration_s - 40) < 1 && fly.preset === 'foot' && !fly.pausedByUser, JSON.stringify(fly));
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
  check('play moves the camera along the route: progress grows at about 125 m/s (5 km in 40 s)', f2.progress_m - m1 > 400 && f2.progress_m - m1 < 700, `${m1.toFixed(0)} -> ${f2.progress_m.toFixed(0)} m in 4.5 s`);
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
  check('the profile marker follows the flyover (the slider value grows)', v2 > v1 + 100, `${v1} -> ${v2}`);

  // Pause and resume.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pa = await flyoverOf(page);
  await sleep(page, 1200);
  const pb = await flyoverOf(page);
  check('pause keeps the progress (does not move for 1.2 s), and the button says «Spill av» again', !pa.playing && Math.abs(pb.progress_m - pa.progress_m) < 0.5 && (await page.getByRole('button', { name: 'Spill av', exact: true }).count()) === 1, `${pa.progress_m.toFixed(1)} -> ${pb.progress_m.toFixed(1)}`);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2500);
  const pc = await flyoverOf(page);
  check('resume continues from the same metre, not from zero', pc.playing && pc.progress_m > pa.progress_m + 150 && pc.progress_m < pa.progress_m + 500, `${pa.progress_m.toFixed(0)} -> ${pc.progress_m.toFixed(0)}`);

  // Speeds.
  const rates = {};
  for (const speed of [0.5, 1, 2, 4]) {
    await page.locator('.kart3d-speed').selectOption(String(speed));
    await page.evaluate(`${V}.seek(300)`);
    await sleep(page, 400);
    rates[speed] = await measureRate(page, 2000);
  }
  const base = 5000 / 40;
  check('each speed changes the rate: 0.5x, 1x, 2x and 4x are 62, 125, 250 and 500 m/s within 20 %', [0.5, 1, 2, 4].every((sp) => Math.abs(rates[sp] / (base * sp) - 1) < 0.2), Object.entries(rates).map(([k, r]) => `${k}x=${r.toFixed(0)}`).join(' '));
  check('speed ratios: 4x is about 8 times 0.5x', rates[4] / rates[0.5] > 6.4 && rates[4] / rates[0.5] < 9.6, (rates[4] / rates[0.5]).toFixed(2));
  await page.locator('.kart3d-speed').selectOption('1');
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

  // Manual navigation: a mouse drag on the map pauses; «Fortsett» picks up at the same metre.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 3000);
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 300);
  const mp = await flyoverOf(page);
  const resumeBtn = page.getByRole('button', { name: 'Fortsett', exact: true });
  check('a drag on the map pauses the flyover, as the user\'s pause, and shows «Fortsett»', !mp.playing && mp.pausedByUser && (await resumeBtn.isVisible()), JSON.stringify({ playing: mp.playing, byUser: mp.pausedByUser }));
  await sleep(page, 800);
  check('while paused by the user the playhead does not move', Math.abs((await flyoverOf(page)).progress_m - mp.progress_m) < 0.5);
  await resumeBtn.click();
  await sleep(page, 350);
  const rp = await flyoverOf(page);
  check('«Fortsett» eases back first: the playhead has not moved from the same metre 350 ms later', rp.playing && Math.abs(rp.progress_m - mp.progress_m) < 1, `${mp.progress_m.toFixed(1)} -> ${rp.progress_m.toFixed(1)}`);
  await sleep(page, 3000);
  const rq = await flyoverOf(page);
  check('then the flyover goes on from that metre, and «Fortsett» is gone', rq.progress_m > mp.progress_m + 150 && !rq.pausedByUser && !(await resumeBtn.isVisible()), `${mp.progress_m.toFixed(0)} -> ${rq.progress_m.toFixed(0)}`);
  await page.screenshot({ path: join(OUT, '12-after-manual.png') });

  // Wheel zoom is a manual move too.
  await page.mouse.move(640, 330);
  await page.mouse.wheel(0, -200);
  await sleep(page, 400);
  check('a mouse wheel zoom on the map pauses it too', (await flyoverOf(page)).pausedByUser);
  await resumeBtn.click();
  await sleep(page, 1200);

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

  // Hidden tab.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1500);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(page, 200);
  const hid = await flyoverOf(page);
  await sleep(page, 800);
  const hid2 = await flyoverOf(page);
  check('a hidden tab pauses the flyover (not as the user\'s pause), and it stays paused when the tab comes back', !hid.playing && !hid.pausedByUser && hid2.progress_m === hid.progress_m, JSON.stringify({ playing: hid.playing, byUser: hid.pausedByUser }));
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(page, 500);
  check('...and it still stays paused until asked', !(await flyoverOf(page)).playing);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // End: the playhead reaches the end and stops.
  await page.evaluate(`${V}.setSpeed(4); ${V}.seek(${V}.getFlyover().length_m - 300); ${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: 15000 });
  const end = await flyoverOf(page);
  check('playing to the end stops there: ended, not playing, progress = length', end.ended && !end.playing && Math.abs(end.progress_m - end.length_m) < 1, JSON.stringify({ ended: end.ended, p: end.progress_m }));
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // «Vis hele ruta» while the flyover plays: it is the user moving the camera, so the flyover pauses (as the user's pause) and the whole route is shown.
  await page.evaluate(`${V}.setSpeed(1); ${V}.seek(1500); ${V}.play()`);
  await sleep(page, 1200);
  check('before «Vis hele ruta»: the flyover is playing', (await flyoverOf(page)).playing);
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await sleep(page, 300);
  const fitted = await flyoverOf(page);
  const fitAt = fitted.progress_m;
  await settle(page).catch(() => {});
  const afterFit = await flyoverOf(page);
  check('«Vis hele ruta» during playback pauses the flyover as the user\'s own pause: not playing, pausedByUser, and the playhead stays', !fitted.playing && fitted.pausedByUser && Math.abs(afterFit.progress_m - fitAt) < 0.5, JSON.stringify({ playing: fitted.playing, byUser: fitted.pausedByUser, moved: afterFit.progress_m - fitAt }));
  check('...and the camera is at the whole-route view (the flyover did not pull it back)', await routeInView(page));
  check('...and the button says «Spill av» again (play continues from the same metre)', (await page.getByRole('button', { name: 'Spill av', exact: true }).count()) === 1);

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

  check('flyover run: no console errors, no page errors, no failed requests (cancelled tile requests excepted)', realErrors(log).length === 0 && log.pageErrors.length === 0 && log.failed.length === 0, [...realErrors(log), ...log.pageErrors, ...log.failed].slice(0, 3).join(' | '));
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
  await page.evaluate(`${V}.setSpeed(4); ${V}.play()`);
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
  check('cut run: no console errors, no page errors', realErrors(log).length === 0 && log.pageErrors.length === 0, [...realErrors(log), ...log.pageErrors].slice(0, 3).join(' | '));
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
  check('open/close run: no console errors, no page errors', realErrors(log).length === 0 && log.pageErrors.length === 0, [...realErrors(log), ...log.pageErrors].slice(0, 3).join(' | '));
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
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 3500);
  const fly = await flyoverOf(page);
  const cam = await page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); const f = ${V}.getFlyover(); return { off: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), pitch: m.getPitch(), zoom: m.getZoom(), mode: ${V}.getState().mode }; })()`);
  check('flat flight: it plays (progress grows), the map is in 2D at pitch 0 centred on the playhead', fly.playing && fly.progress_m > 100 && cam.mode === '2d' && cam.pitch === 0 && cam.off < 40, JSON.stringify({ p: fly.progress_m, ...cam }));
  await page.screenshot({ path: join(OUT, '14-flat-flight.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  // A route that has heights gets its profile from them, even with the terrain host blocked.
  await page.evaluate(`${V}.setRoute({ version: 1, title: 'With heights', segments: [{ coords: Array.from({ length: 200 }, (_, i) => [10.15 + i * 0.0003, 59.28 + Math.sin(i / 20) * 0.003, 100 + 50 * Math.sin(i / 15)]) }] })`);
  await settle(page).catch(() => {});
  const own = await page.evaluate(`({ status: ${V}.getProfile().status, source: ${V}.getProfile().data && ${V}.getProfile().data.source })`);
  check('with the host blocked, a route whose points all have heights still shows its profile, from those heights', own.status === 'ready' && own.source === 'route' && (await page.locator('.kart3d-profile canvas').isVisible()), JSON.stringify(own));
  await page.mouse.click(...(await (async () => { const b = await profileBox(page); return [b.xAt(b.length * 0.5), b.y]; })()));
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
  await page.locator('#activity').selectOption('drive');
  await page.waitForFunction(`${V}.getRoute().activity === 'drive'`, null, { timeout: 10000 });
  await settle(page).catch(() => {});
  const drive = await flyFor(4000);
  check('choosing «Bil» sets route.activity = drive, and the drive preset is applied: the camera is clearly further back (about 900 m and more) than the foot preset\'s 350 m', drive.n >= 20 && drive.median > 700 && drive.median > foot.median * 2, `${drive.median.toFixed(0)} m behind (foot ${foot.median.toFixed(0)}) over ${drive.n} samples`);
  await page.locator('#activity').selectOption('');
  await settle(page).catch(() => {});
  const foot2 = await flyFor(3000);
  check('...and back on «Som i filen» it is the foot preset again', foot2.n >= 15 && Math.abs(foot2.median - 350) < 60, `${foot2.median.toFixed(0)} m behind`);
  check('drive preset run: no console errors, no page errors', realErrors(log).length === 0 && log.pageErrors.length === 0, [...realErrors(log), ...log.pageErrors].slice(0, 3).join(' | '));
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
  const rects = await page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    const covered = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [[b.x + 4, b.y + 4], [b.right - 4, b.y + 4], [b.x + 4, b.bottom - 4], [b.right - 4, b.bottom - 4], [b.x + b.width / 2, b.y + b.height / 2]].every(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); }); };
    return { toolbar: r('.kart3d-toolbar'), status: r('.kart3d-status'), profile: r('.kart3d-profile'), credits: r('.kart3d-credits'), panel: r('#demo-panel'), profileFree: covered('.kart3d-profile'), toolbarFree: [...document.querySelectorAll('.kart3d-toolbar button, .kart3d-toolbar select')].filter((e) => e.getBoundingClientRect().width > 0).every((e) => { const b = e.getBoundingClientRect(); const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!t && (t === e || e.contains(t)); }), statusFree: covered('.kart3d-status'), buttonsInside: [...document.querySelectorAll('.kart3d-toolbar > *, .kart3d-toolbar button, .kart3d-toolbar select')].every((e) => { const b = e.getBoundingClientRect(); return b.width === 0 || (b.x >= 0 && b.right <= innerWidth + 0.5); }) };
  });
  const credits = await creditsOk(page, size);
  check('phone: the credits are in view, readable, and nothing is on top of them (centre and corners)', credits.ok, credits.text);
  check('phone: the toolbar has several rows (it wraps) and all its controls are inside the screen width', !!rects.toolbar && rects.toolbar.h >= 70 && rects.buttonsInside, JSON.stringify(rects.toolbar));
  check('phone: the status line is shown, and starts below the toolbar (the wrapped toolbar does not overlap it)', !!rects.status && !!rects.toolbar && rects.status.y >= rects.toolbar.b - 0.5, JSON.stringify({ toolbar: rects.toolbar && rects.toolbar.b, status: rects.status && rects.status.y }));
  check('phone: the status line and the toolbar are not covered by anything else', rects.statusFree === true && rects.toolbarFree === true, JSON.stringify({ status: rects.statusFree, toolbar: rects.toolbarFree }));
  check('phone: the profile is shown, above the credits (its bottom is not below the credits\' top)', !!rects.profile && !!rects.credits && rects.profile.b <= rects.credits.y + 0.5, JSON.stringify({ profileBottom: rects.profile && rects.profile.b, creditsTop: rects.credits && rects.credits.y }));
  check('phone: the profile is not covered by the demo\'s own panel, and fits the width', rects.profileFree === true && !!rects.profile && rects.profile.r <= 390 + 0.5, JSON.stringify({ free: rects.profileFree, profile: rects.profile, panel: rects.panel }));
  check('phone: the profile does not overlap the toolbar or the status line', !!rects.profile && !!rects.toolbar && rects.profile.y >= rects.toolbar.b && (!rects.status || rects.profile.y >= rects.status.b), JSON.stringify({ profileTop: rects.profile && rects.profile.y, toolbarBottom: rects.toolbar && rects.toolbar.b, statusBottom: rects.status && rects.status.b }));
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
  await page.waitForFunction(() => /frame avg \d+\.\d ms · p95 \d+\.\d ms · >33 ms \d+\.\d %/.test(document.getElementById('demo-hud')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  const hud = await page.evaluate(() => {
    const e = document.getElementById('demo-hud');
    if (!e) return null;
    const b = e.getBoundingClientRect();
    const overlaps = ['.kart3d-toolbar button, .kart3d-toolbar select', '.kart3d-status', '.kart3d-profile', '.kart3d-credits', '#demo-panel'].flatMap((sel) =>
      [...document.querySelectorAll(sel)].filter((o) => !o.hidden && o.getBoundingClientRect().width > 0).filter((o) => {
        const r = o.getBoundingClientRect();
        return r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y;
      }).map(() => sel),
    );
    return { text: e.textContent, inView: b.x >= 0 && b.right <= innerWidth && b.y >= 0 && b.bottom <= innerHeight, overlaps };
  });
  check(`hud (${label}): shown with average, p95 and the share of slow frames`, !!hud && /frame avg [\d.]+ ms · p95 [\d.]+ ms · >33 ms [\d.]+ %/.test(hud.text), hud?.text);
  check(`hud (${label}): inside the screen, and not on top of the toolbar, status, profile, credits or the demo panel`, !!hud && hud.inView && hud.overlaps.length === 0, JSON.stringify(hud));
  const credits = await creditsOk(page, size);
  check(`hud (${label}): the credits are still shown and not covered`, credits.ok, credits.text);
  check(`hud (${label}): no page errors`, log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}
{
  const { browser, page } = await launch();
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  check('hud: not there without ?hud=1', (await page.locator('#demo-hud').count()) === 0);
  await browser.close();
}

await server?.close();
console.log(`\nscreenshots: ${OUT}`);
console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

// Frame times of the flyover in headless Chrome on this machine (real GPU), for docs/performance.md.
//
//   npm run build && npm --prefix demo run build
//   npm --prefix demo run frametime            (about 6 minutes: it plays the routes to the end; at 2x the 5 km walk takes 40 s, the 20 km bike ride and the 60 km drive 150 s each, and at 8x a quarter of that)
//
// For each of the 5 km walk, the 20 km bike and the 60 km drive (with the drive preset), at 2x and at 8x (the ground speeds the numbers in docs/performance.md were measured at, when they were called 1x and 4x), it opens the demo, drops the route's
// GPX file, waits for the map to settle, plays the flyover to the end, and records the interval between
// requestAnimationFrame callbacks (a loop of its own, started with the playback). It prints the
// median, 95th and 99th percentile, the longest, and the share of frames over 33.4 ms (a missed
// frame at 30 fps) and over 50 ms. A run of the same page with nothing moving gives the baseline.
//
// This measures the page on a desktop GPU. It says nothing about a phone.
//
// Env: CHROME (a Chromium or Chrome to run; unset, Playwright's own browser), W, H, DPR (viewport, default 1280x800 @1),
//      ONLY (a case name, e.g. "bike20 8x", to run one), BASE (a running dev server),
//      MARKER (e.g. "arrow": the demo's ?marker= value, to measure with a marker of the page's own),
//      THROTTLE (a CPU slowdown factor such as 4; default 1).
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus, totalmem, release } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const demoDir = join(here, '..');
// Unset (or empty): no executablePath, so Playwright uses its own browser (npx playwright install chromium).
const CHROME = process.env.CHROME || undefined;
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 800), DPR = Number(process.env.DPR ?? 1);

const server = process.env.BASE ? null : await preview({ root: demoDir, base: process.env.DEMO_BASE ?? '/kart3d/', preview: { port: 4175, strictPort: false, open: false } });
const URL_ = process.env.BASE ?? server.resolvedUrls.local[0];
const V = 'window.kart3dDemo.viewer';
// MARKER=arrow opens the demo with ?marker=arrow (the page's own marker element in place of the round one), to measure what it costs.
const MARKER = process.env.MARKER ?? '';
const THROTTLE = Number(process.env.THROTTLE ?? 1);

const cases = [
  { name: 'walk5 2x', file: 'synthetic-walk-5km.gpx', speed: 2 },
  { name: 'walk5 8x', file: 'synthetic-walk-5km.gpx', speed: 8 },
  { name: 'bike20 2x', file: 'synthetic-bike-20km.gpx', speed: 2 },
  { name: 'bike20 8x', file: 'synthetic-bike-20km.gpx', speed: 8 },
  // The drive preset (a GPX file carries no activity: the demo's «Type tur» selector sets it before the file is dropped).
  { name: 'drive60 2x', file: 'synthetic-drive-60km.gpx', speed: 2, activity: 'drive' },
  { name: 'drive60 8x', file: 'synthetic-drive-60km.gpx', speed: 8, activity: 'drive' },
].filter((c) => !process.env.ONLY || c.name === process.env.ONLY);

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
const version = browser.version();

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const stats = (a) => ({
  n: a.length, avg: a.reduce((x, y) => x + y, 0) / a.length, p50: pct(a, 0.5), p95: pct(a, 0.95), p99: pct(a, 0.99), max: Math.max(...a),
  over33: (100 * a.filter((x) => x > 33.4).length) / a.length, over50: (100 * a.filter((x) => x > 50).length) / a.length,
});
const f1 = (n) => n.toFixed(1);
const row = (name, st, extra = '') => `| ${name} | ${st.n} | ${f1(st.avg)} | ${f1(st.p50)} | ${f1(st.p95)} | ${f1(st.p99)} | ${f1(st.max)} | ${f1(st.over33)} % | ${f1(st.over50)} % |${extra}`;

async function open() {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const page = await ctx.newPage();
  // THROTTLE=4 slows the page's CPU four times (as docs/performance.md does), so a cost shows on a GPU and a CPU as fast as this one.
  if (THROTTLE > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await page.goto(MARKER ? `${URL_}?marker=${MARKER}` : URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await page.waitForFunction(`${V}.getState().terrain === 'ok' && ${V}.getRoute() !== null`, null, { timeout: 60000 });
  return { ctx, page };
}
async function dropGpx(page, file, activity = '') {
  // «Type tur» is in the dialog of «Åpne rute» (closed until it is opened), so only a case that sets one opens it.
  if (activity) {
    await page.locator('#demo-open').click();
    await page.locator('#activity').selectOption(activity);
  }
  const text = readFileSync(join(here, '../../test/fixtures', file), 'utf8');
  await page.evaluate(({ text }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'route.gpx'));
    window.__prev = window.kart3dDemo.viewer.getRoute();
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { text });
  await page.waitForFunction(`${V}.getRoute() !== window.__prev`, null, { timeout: 30000 });
  await page.waitForFunction(`!${V}.map.isMoving() && ${V}.map.areTilesLoaded()`, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
}
const record = (page) => page.evaluate(() => {
  window.__dts = []; let prev = 0; window.__recording = true;
  const loop = (t) => { if (prev) window.__dts.push(t - prev); prev = t; if (window.__recording) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
const collect = (page) => page.evaluate(() => { window.__recording = false; return window.__dts; });

const lines = [];
console.log(`Chrome ${version}, ${cpus()[0].model} x${cpus().length}, ${(totalmem() / 2 ** 30).toFixed(0)} GiB, Darwin ${release()}, viewport ${W}x${H} @${DPR}`);
{
  // Baseline: the map at rest on the 5 km route, nothing playing, 5 s of frames.
  const { ctx, page } = await open();
  await dropGpx(page, 'synthetic-walk-5km.gpx');
  const gl = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
  console.log(`WebGL: ${gl}`);
  await record(page);
  await page.waitForTimeout(5000);
  lines.push(row('at rest (no flyover), 5 s', stats(await collect(page))));
  await ctx.close();
}
for (const c of cases) {
  const { ctx, page } = await open();
  await dropGpx(page, c.file, c.activity);
  if (c.activity) {
    const applied = await page.evaluate(`${V}.getRoute().activity`);
    if (applied !== c.activity) throw new Error(`${c.name}: the route has activity ${applied}, not ${c.activity}`);
  }
  await page.evaluate(`${V}.setSpeed(${c.speed})`);
  const dur = (await page.evaluate(`${V}.getFlyover()`)).duration_s / c.speed;
  await record(page);
  await page.evaluate(`${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: (dur + 30) * 1000, polling: 500 });
  const st = stats(await collect(page));
  const km = (await page.evaluate(`${V}.getFlyover().length_m`)) / 1000;
  const extra = ` ${km.toFixed(1)} km, ${dur.toFixed(0)} s |`;
  lines.push(row(`${c.name} (whole flyover)`, st, extra));
  console.log(lines.at(-1));
  await ctx.close();
}
await browser.close();
await server?.close();
console.log('\n| Case | Frames | Average ms | Median | 95th | 99th | Longest | Over 33.4 ms | Over 50 ms | Route, playing time |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
for (const l of lines) console.log(l);

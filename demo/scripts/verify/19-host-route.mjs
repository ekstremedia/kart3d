// Run 19: a host-shaped route (2000 vertices, two segments, a drive, no times, some heights missing, four totals) in a
// host-shaped page: the card, the profile's break, the host's colours, a full flyover with its one cut, nothing time-shaped,
// and twenty theme flips while it plays.
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { check, isTileUrl, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { settle } from './lib/page.mjs';
import { introspect } from './lib/probes.mjs';
import { sleep, flyoverOf, readyWithRoute } from './lib/flyover.mjs';
import { cardFigures, timeShapedIn } from './lib/card.mjs';
import { STRICT_URL, countFetches, tilesIn, tileCounts } from './lib/strict.mjs';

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

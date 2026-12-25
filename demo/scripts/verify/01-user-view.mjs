// Run 1: the demo as a user sees it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { here, OUT, V, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { state, waitState, settle, toggleMode, chooseBasemap, dropFile, waitNewRoute, openRouteDialog } from './lib/page.mjs';
import { introspect, routeInView, routeDrawn, creditsOk } from './lib/probes.mjs';
import { BIG_POINTS, generateGpx } from './lib/gpx.mjs';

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

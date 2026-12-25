// Run 2: with the terrain host blocked.
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { state, waitState, settle, toggleMode, chooseBasemap } from './lib/page.mjs';
import { introspect, routeInView, routeDrawn, creditsOk } from './lib/probes.mjs';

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

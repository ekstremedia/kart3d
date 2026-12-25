// Run 4: controls: false, with a file dropped while the example is still loading.
import { join } from 'node:path';
import { OUT, V, isExample } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { state, waitState, settle, dropFile } from './lib/page.mjs';
import { creditsOk } from './lib/probes.mjs';
import { generateGpx } from './lib/gpx.mjs';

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

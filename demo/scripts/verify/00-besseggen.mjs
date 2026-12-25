// Run 0: the demo opens on Besseggen, the real example that no other run sees: the route drawn on the map, its elevation
// profile, the credits, and no errors.
import { V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch, onTimeout } from './lib/browser.mjs';
import { waitState, settle } from './lib/page.mjs';
import { routeDrawn, creditsOk } from './lib/probes.mjs';

// ------------------------------------------------------------------------------------------- run 0
console.log('\n== 0. The demo as it is built: the example is Besseggen ==');
{
  const { browser, page, log } = await launch({ walk: false });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(`window.kart3dDemo?.viewer?.getFlyover()?.hasRoute`, null, { timeout: 30000 });
  const example = await page.evaluate(`(() => { const r = ${V}.getRoute(); const c = r.segments.flatMap((s) => s.coords); return { title: r.title, length: Math.round(${V}.getFlyover().length_m), from: c[0].slice(0, 2), to: c.at(-1).slice(0, 2) }; })()`);
  check('the demo opens on Besseggen, 13.5 km, from Memurubu in the west to Gjendesheim in the east', example.title === 'Besseggen' && Math.abs(example.length - 13536) < 100 && example.from[0] < 8.64 && example.to[0] > 8.8, JSON.stringify(example));
  await waitState(page, (s) => s.ready && s.terrain === 'ok');
  await settle(page);
  const drawn = await routeDrawn(page);
  check('the route is drawn: casing, line, start and end layers with data', drawn.ok, JSON.stringify(drawn));
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 45000 }).catch(onTimeout(null));
  const profile = await page.evaluate(`${V}.getProfile().status`);
  check('the elevation profile is ready and shown', profile === 'ready' && (await page.locator('.kart3d-profile canvas').isVisible()), profile);
  const credits = await creditsOk(page);
  check('credits: «© Kartverket» and Mapterhorn, visible, in the viewport, not covered', credits.ok, credits.text);
  await noErrors('no console errors, no page errors, no failed requests (cancelled tile requests excepted; a tile server hiccup is a WARN)', page, log);
  await browser.close();
}

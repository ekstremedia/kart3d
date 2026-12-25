// Run 23: a route whose every `<ele>` is the same number (a file dropped in the picker): its profile is the terrain's (not a
// flat line at the constant), the route card shows ascent, descent and highest point from it, and a route with real heights
// keeps its own profile.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { here, OUT, V } from './lib/env.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { settle, waitNewRoute, openRouteDialog } from './lib/page.mjs';
import { readyWithRoute } from './lib/flyover.mjs';
import { cardFigures } from './lib/card.mjs';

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

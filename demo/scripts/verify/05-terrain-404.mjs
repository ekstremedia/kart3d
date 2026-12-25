// Run 5: the terrain host answering 404.
import { V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { state } from './lib/page.mjs';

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

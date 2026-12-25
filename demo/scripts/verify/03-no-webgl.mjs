// Run 3: with WebGL off.
import { join } from 'node:path';
import { OUT, V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { state, openRouteDialog } from './lib/page.mjs';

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

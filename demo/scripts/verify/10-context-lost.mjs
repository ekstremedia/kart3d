// Run 10: a lost WebGL context, and what is drawn after the restore in both themes.
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { onTimeout, startPage } from './lib/browser.mjs';
import { state, waitState, settle } from './lib/page.mjs';
import { routeDrawn, creditsOk } from './lib/probes.mjs';
import { sleep, flyoverOf, readyWithRoute, profileBox } from './lib/flyover.mjs';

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

// What is DRAWN after a restore, in 3D on terrain, in both themes. The state, the style and the paint values can all be right while
// the map is not: MapLibre drapes a restored terrain with the lost context's textures unless the viewer makes the terrain anew.
for (const [theme, want] of [['dark', { bg: '#141a26', sky: '#0b1220', raster: 0.62 }], ['light', { bg: '#dfe6ea', sky: '#9ec8f0', raster: 1 }]]) {
  const { browser, page, log } = await startPage({}, `${URL_}?theme=${theme}`);
  await readyWithRoute(page);
  const shoot = async () => `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
  // Two screenshots: the share of pixels that differ, and how many are of the route's red in each.
  const compare = (a, b) =>
    page.evaluate(async (urls) => {
      const [x, y] = await Promise.all(urls.map(async (url) => {
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      }));
      const red = (d, i) => d[i] > 180 && d[i + 1] < 100 && d[i + 2] < 110;
      let differ = 0, redBefore = 0, redAfter = 0;
      for (let i = 0; i < x.length; i += 4) {
        if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 32) differ++;
        if (red(x, i)) redBefore++;
        if (red(y, i)) redAfter++;
      }
      return { share: differ / (x.length / 4), redBefore, redAfter };
    }, [a, b]);
  // The walk has no heights: the profile's graph and the card's figures come from the elevation tiles, and may arrive last.
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  await settle(page);
  const before = await shoot();
  await page.evaluate(`${MAP}.once('style.load', () => { window.__restyled = true; });
    window.__ext = ${MAP}.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context'); window.__ext.loseContext();`);
  await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
  await page.evaluate(() => window.__ext.restoreContext());
  await page.waitForFunction('window.__restyled === true', null, { timeout: 15000 }).catch(onTimeout());
  await settle(page).catch(() => {});
  // The tiles come back one by one: look until the picture is the one from before, for at most 15 s.
  const same = (d) => d.share < 0.02 && d.redBefore > 100 && d.redAfter > d.redBefore * 0.8;
  let drawn = await compare(before, await shoot());
  for (let i = 0; i < 30 && !same(drawn); i++) {
    await sleep(page, 500);
    drawn = await compare(before, await shoot());
  }
  await page.screenshot({ path: join(OUT, `16b-webgl-restored-${theme}.png`) });
  check(`${theme}, 3D: after a restored context the basemap and the route lines are drawn as before (pixels)`, same(drawn), `${(drawn.share * 100).toFixed(1)} % of the pixels differ, route red ${drawn.redBefore} -> ${drawn.redAfter}`);
  const look = await page.evaluate(`(() => {
    const m = ${MAP};
    return { bg: m.getPaintProperty('kart3d-background', 'background-color'), sky: m.getSky()['sky-color'], raster: m.getPaintProperty('kart3d-basemap-topo', 'raster-brightness-max'), basemap: m.getLayoutProperty('kart3d-basemap-topo', 'visibility'), terrain: m.getTerrain()?.source ?? null };
  })()`);
  const route = await routeDrawn(page);
  const after = await state(page);
  check(`${theme}, 3D: ...and the style has the basemap, the route lines, the terrain and the theme's paint`, !after.error && after.mode === '3d' && after.theme === theme && route.ok && look.basemap === 'visible' && look.terrain === 'kart3d-terrain' && look.bg === want.bg && look.sky === want.sky && look.raster === want.raster, JSON.stringify({ look, route, state: after }));
  await noErrors(`${theme}, 3D, a restored context: no page errors and no console errors`, page, log);
  await browser.close();
}

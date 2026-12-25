// Run 10: a lost WebGL context, mode and basemap chosen while the style cannot be changed, and what is drawn after the restore in
// both themes.
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { onTimeout, startPage } from './lib/browser.mjs';
import { BASEMAP_NAMES, state, waitState, settle, toggleMode, layersButton, chooseBasemap } from './lib/page.mjs';
import { routeDrawn, creditsOk } from './lib/probes.mjs';
import { sleep, flyoverOf, readyWithRoute, profileBox } from './lib/flyover.mjs';

const shoot = async (page) => `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
// Two screenshots: the share of pixels that differ, and how many are of the route's red in each.
const compare = (page, a, b) =>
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
const same = (d) => d.share < 0.02 && d.redBefore > 100 && d.redAfter > d.redBefore * 0.8;
const differs = (d) => `${(d.share * 100).toFixed(1)} % of the pixels differ, route red ${d.redBefore} -> ${d.redAfter}`;
// The tiles come back one by one: look until the picture is the one from before, for at most 15 s.
const drawnAs = async (page, before) => {
  let drawn = await compare(page, before, await shoot(page));
  for (let i = 0; i < 30 && !same(drawn); i++) {
    await sleep(page, 500);
    drawn = await compare(page, before, await shoot(page));
  }
  return drawn;
};
// Takes the context away and returns when the viewer has said so; `window.__restyled` turns true at the next `style.load`.
const lose = async (page) => {
  await page.evaluate(`window.__restyled = false; ${MAP}.once('style.load', () => { window.__restyled = true; });
    window.__ext = ${MAP}.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context'); window.__ext.loseContext();`);
  await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
};
const restyled = async (page) => {
  await page.waitForFunction('window.__restyled === true', null, { timeout: 15000 }).catch(onTimeout());
  await settle(page).catch(() => {});
};
// What the map itself has on screen of the mode and the basemap.
const SCREEN = `((m) => {
  const shown = (id) => m.getLayoutProperty(id, 'visibility') !== 'none';
  return { terrain: m.getTerrain()?.source ?? null, hillshade: shown('kart3d-hillshade'), basemaps: ['topo', 'toporaster', 'topograatone'].filter((id) => shown('kart3d-basemap-' + id)), pitch: Math.round(m.getPitch()), maxPitch: m.getMaxPitch() };
})`;
const FLAT = JSON.stringify({ terrain: null, hillshade: false, basemaps: ['toporaster'], pitch: 0, maxPitch: 0 });
const TILTED = JSON.stringify({ terrain: 'kart3d-terrain', hillshade: true, basemaps: ['topograatone'], pitch: 60, maxPitch: 85 });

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

  // Mode and basemap chosen while the style cannot be changed (MapLibre throws then): the state and the interface take the choice
  // at once, and the map shows it when the style is there. The pictures are held against the same choices made on a live map.
  await page.evaluate(`${V}.stop()`);
  await settle(page);
  const camera = await page.evaluate(`({ center: ${MAP}.getCenter().toArray(), zoom: ${MAP}.getZoom(), bearing: 0 })`);
  const pictureAt = async (pitch) => {
    // A block body: `jumpTo` returns the map, which would be copied out of the page whole, for seconds.
    await page.evaluate((to) => { window.kart3dDemo.viewer.map.jumpTo(to); }, { ...camera, pitch });
    await settle(page);
  };
  const reference = async (mode, basemap, pitch) => {
    await page.evaluate(`${V}.setMode('${mode}'); ${V}.setBasemap('${basemap}')`);
    await settle(page);
    await pictureAt(pitch);
    return shoot(page);
  };
  const flat = await reference('2d', 'toporaster', 0);
  const tilted = await reference('3d', 'topograatone', 60);

  await lose(page);
  await toggleMode(page);
  await chooseBasemap(page, 'toporaster');
  const waiting = await state(page);
  const pressed = await page.getByRole('button', { name: 'Visning: 3D', exact: true }).getAttribute('aria-pressed');
  await layersButton(page).click();
  const chosen = await page.getByRole('menuitemradio', { name: BASEMAP_NAMES.toporaster, exact: true }).getAttribute('aria-checked');
  await page.keyboard.press('Escape');
  check('while the context is lost the rail changes 2D/3D and basemap: nothing throws, and the state and the buttons have the choice at once', log.pageErrors.length === 0 && waiting.mode === '2d' && waiting.basemap === 'toporaster' && waiting.error?.code === 'webgl_lost' && pressed === 'false' && chosen === 'true', JSON.stringify({ waiting, pressed, chosen, errors: log.pageErrors }));
  await page.evaluate(() => window.__ext.restoreContext());
  await restyled(page);
  const flatScreen = JSON.stringify(await page.evaluate(`${SCREEN}(${MAP})`));
  await pictureAt(0);
  const flatDrawn = await drawnAs(page, flat);
  check('...and after the restore the map is flat on the chosen basemap, drawn as on a live map (pixels)', flatScreen === FLAT && same(flatDrawn), `${flatScreen}, ${differs(flatDrawn)}`);

  // A cursor, not in the pictures taken above: the same route set again below clears it, while its source is not there.
  await page.evaluate(`${V}.setCursor({ distance: 1000 })`);
  await lose(page);
  const early = await page.evaluate(`new Promise((resolve) => {
    const off = ${V}.onContextChange(({ status }) => {
      if (status !== 'restored') return;
      off();
      const loaded = window.__restyled;
      let thrown = null;
      try { ${V}.setMode('3d'); ${V}.setBasemap('topograatone'); ${V}.setRoute(${V}.getRoute(), { fit: false }); } catch (error) { thrown = String(error); }
      resolve({ loaded, thrown, state: ${V}.getState() });
    });
    window.__ext.restoreContext();
  })`);
  check('between the restore and style.load the same calls do not throw, and the state has them', early.loaded === false && early.thrown === null && early.state.mode === '3d' && early.state.basemap === 'topograatone', JSON.stringify(early));
  await restyled(page);
  const cursors = await page.evaluate(`${MAP}.getSource('kart3d-route-cursor').getData().then((data) => data.features.length)`);
  check('...a cursor that a route set then has cleared is gone from the map', cursors === 0, `${cursors} on the map`);
  const tiltedScreen = JSON.stringify(await page.evaluate(`${SCREEN}(${MAP})`));
  await pictureAt(60);
  const tiltedDrawn = await drawnAs(page, tilted);
  check('...and the restored map is in 3D on the chosen basemap, drawn as on a live map (pixels)', tiltedScreen === TILTED && same(tiltedDrawn), `${tiltedScreen}, ${differs(tiltedDrawn)}`);

  const born = await page.evaluate(`new Promise((resolve) => {
    const element = document.createElement('div');
    element.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;z-index:99';
    document.body.append(element);
    const viewer = window.kart3dDemo.createRouteViewer(element, { route: ${V}.getRoute() });
    const done = (result) => { viewer.destroy(); element.remove(); resolve(result); };
    const loaded = viewer.getMap() !== null;
    try { viewer.setMode('2d'); viewer.setBasemap('toporaster'); } catch (error) { return done({ loaded, thrown: String(error) }); }
    setTimeout(() => done({ loaded, thrown: 'the map never came to rest' }), 30000);
    viewer.onStyleLoad(({ map }) => map.once('idle', () => done({ loaded, thrown: null, screen: ${SCREEN}(map) })));
  })`);
  check('right after a viewer is made, before its first style.load, they do not throw, and it opens flat on the chosen basemap', born.loaded === false && born.thrown === null && JSON.stringify(born.screen) === FLAT, JSON.stringify(born));
  check('lost-context run: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// What is DRAWN after a restore, in 3D on terrain, in both themes. The state, the style and the paint values can all be right while
// the map is not: MapLibre drapes a restored terrain with the lost context's textures unless the viewer makes the terrain anew.
for (const [theme, want] of [['dark', { bg: '#141a26', sky: '#0b1220', raster: 0.62 }], ['light', { bg: '#dfe6ea', sky: '#9ec8f0', raster: 1 }]]) {
  const { browser, page, log } = await startPage({}, `${URL_}?theme=${theme}`);
  await readyWithRoute(page);
  // The walk has no heights: the profile's graph and the card's figures come from the elevation tiles, and may arrive last.
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  await settle(page);
  const before = await shoot(page);
  await lose(page);
  await page.evaluate(() => window.__ext.restoreContext());
  await restyled(page);
  const drawn = await drawnAs(page, before);
  await page.screenshot({ path: join(OUT, `16b-webgl-restored-${theme}.png`) });
  check(`${theme}, 3D: after a restored context the basemap and the route lines are drawn as before (pixels)`, same(drawn), differs(drawn));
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

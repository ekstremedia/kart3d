// Run 25: a map viewer the page draws its own live layers on (?hostMap=1, `createMapViewer` with `hostCamera`): `getMap`,
// `onStyleLoad` (first and reloaded), `poseAt` from the page's own custom layer (the arrow on the page's camera centre, < 2
// px), `setMode` leaving the page's tilt and its limit alone, and `onContextChange` with a forced context loss and restore and
// the page putting its layers back.
import { join } from 'node:path';
import { OUT } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { waitState } from './lib/page.mjs';
import { sleep } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 25
console.log('\n== 25. A map viewer a page draws its own live layers on (?hostMap=1): getMap, onStyleLoad, poseAt, hostCamera, onContextChange (real tiles) ==');
{
  // The demo's `?hostMap=1` (demo/src/hostMap.ts): a `createMapViewer` with `hostCamera: true` and no controls; the page's own ring line, its own 3D
  // arrow circling on it (a custom layer that asks `poseAt` at every draw) and its own chase camera (a `jumpTo` every frame). `kart3dDemo.hostMap`
  // has what the page saw: the style loads, the context changes, the arrow's counters and the last pose.
  const HOST = 'window.kart3dDemo.hostMap';
  const { browser, page, log } = await startPage({}, `${URL_}?hostMap=1&theme=light`);
  await waitState(page, (s) => s.ready && s.terrain === 'ok');
  await page.waitForFunction(`${HOST}.arrow.stats.renders > 5`, null, { timeout: 30000 });
  await sleep(page, 2500);
  // The layers are asked for by id: getStyle() leaves custom layers out, and is undefined while the context is lost, when getLayer may throw.
  const mapInfo = () =>
    page.evaluate(`(() => {
      const h = ${HOST};
      const map = h.viewer.getMap();
      const c = map.getContainer();
      const last = h.arrow.stats.last;
      const p = last ? map.project(last.position) : null;
      return {
        same: map === h.viewer.getMap(), usable: typeof map.jumpTo === 'function' && typeof map.queryTerrainElevation === 'function',
        ids: ['host-ring-line', 'host-arrow', 'kart3d-host-marker'].filter((id) => { try { return !!map.getLayer(id); } catch { return false; } }),
        offset: p ? Math.hypot(p.x - c.clientWidth / 2, p.y - c.clientHeight / 2) : null,
        pitch: map.getPitch(), maxPitch: map.getMaxPitch(), mode: h.viewer.getState().mode, terrain: h.viewer.getState().terrain,
        styleLoads: h.styleLoads, contextChanges: h.contextChanges, adds: h.arrow.stats.adds, removes: h.arrow.stats.removes,
        removedWithLost: h.arrow.stats.removedWithLostContext, renders: h.arrow.stats.renders, poseMode: last && last.mode, poses: { ...h.poses },
        error: h.viewer.getState().error && h.viewer.getState().error.code,
      };
    })()`);
  const a = await mapInfo();
  check('host map: getMap gives the same usable MapLibre map every time, and the page\'s line and arrow layers are on it (no layer marker of kart3d\'s)', a.same && a.usable && a.ids.includes('host-ring-line') && a.ids.includes('host-arrow') && !a.ids.includes('kart3d-host-marker'), JSON.stringify(a.ids));
  check('host map: onStyleLoad was called once, for the first style (not reloaded)', JSON.stringify(a.styleLoads) === '[false]', JSON.stringify(a.styleLoads));
  check('host map: poseAt gave a pose at the draws (a few before the terrain was known gave none)', a.poses.given > 100 && a.renders === a.poses.given, JSON.stringify(a.poses));
  check('host map: the arrow stands on the page\'s own camera\'s centre (< 2 px from map.project, sampled five times over 2.5 s): the viewer does not fight a host camera', await (async () => {
    const offsets = [];
    for (let i = 0; i < 5; i++) { offsets.push((await mapInfo()).offset); await sleep(page, 500); }
    return offsets.every((o) => o !== null && o < 2) || false;
  })(), JSON.stringify(a.offset));
  check('host map: the pitch is the page\'s 62 and the limit is 85', Math.abs(a.pitch - 62) < 0.01 && a.maxPitch === 85, JSON.stringify({ pitch: a.pitch, max: a.maxPitch }));
  await page.screenshot({ path: join(OUT, '25-host-map-light.png') });

  // ---- hostCamera: a change of mode switches the terrain and leaves the tilt (and its limit) to the page.
  await page.evaluate(`${HOST}.viewer.setMode('2d')`);
  await sleep(page, 1500);
  const flat = await mapInfo();
  check('host map: setMode(\'2d\') turns the terrain off and the state says 2D, the pose is made for 2D, and the page\'s tilt and its limit are untouched', flat.mode === '2d' && flat.terrain === 'off' && flat.poseMode === '2d' && Math.abs(flat.pitch - 62) < 0.01 && flat.maxPitch === 85, JSON.stringify(flat));
  await page.evaluate(`${HOST}.viewer.setMode('3d')`);
  await sleep(page, 2500);
  const tall = await mapInfo();
  check('host map: setMode(\'3d\') brings the terrain back and the pose with it', tall.mode === '3d' && tall.poseMode === '3d' && Math.abs(tall.pitch - 62) < 0.01, JSON.stringify(tall));

  // ---- A lost graphics context and its restore: the page hears both, and its layers are put on again.
  await page.evaluate(() => {
    const gl = document.querySelector('canvas.maplibregl-canvas').getContext('webgl2');
    window.__ext = gl.getExtension('WEBGL_lose_context');
    window.__ext.loseContext();
  });
  await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
  await sleep(page, 500);
  const lost = await mapInfo();
  check('host map: onContextChange says lost, with the same code in the state, and the page\'s arrow layer is off the map', JSON.stringify(lost.contextChanges) === '["lost"]' && lost.error === 'webgl_lost' && !lost.ids.includes('host-arrow'), JSON.stringify({ ctx: lost.contextChanges, error: lost.error, ids: lost.ids }));
  await page.evaluate(() => window.__ext.restoreContext());
  await waitState(page, (s) => !s.error, 15000).catch(() => {});
  await sleep(page, 3000);
  const back = await mapInfo();
  check('host map: onContextChange says restored, onStyleLoad is called again as reloaded, and the page puts its line and arrow back (`add` twice, `remove` once with the lost context) and the arrow is drawn again', JSON.stringify(back.contextChanges) === '["lost","restored"]' && JSON.stringify(back.styleLoads) === '[false,true]' && back.ids.includes('host-arrow') && back.ids.includes('host-ring-line') && back.adds === 2 && back.removes === 1 && back.removedWithLost === 1 && back.renders > lost.renders, JSON.stringify({ ctx: back.contextChanges, loads: back.styleLoads, ids: back.ids, adds: back.adds, removes: back.removes, withLost: back.removedWithLost, renders: [lost.renders, back.renders] }));
  check('host map: after the restore the arrow is on the page\'s camera again', back.offset !== null && back.offset < 2, JSON.stringify(back.offset));
  await page.screenshot({ path: join(OUT, '25-host-map-after-context-loss.png') });
  await noErrors('host map (3D, 2D, a lost context): no page errors and no console errors', page, log);
  await browser.close();
}

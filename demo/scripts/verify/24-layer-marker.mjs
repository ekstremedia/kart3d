// Run 24: a 3D marker the page draws in the map's own WebGL pass (?marker=layer, `marker: { layer }`, and ?antialias=1): the
// layer between the route's circles and the cursor's, `render` at every draw, the pose's origin on the line and on the terrain
// (< 2 px from `map.project`), its forward axis on the course at four bearings, `metersPerPixel`, `groundAt` in 3D and null in
// 2D, no `redraw` of the map for it, free look with no frame coming, the arrow hidden behind a ridge the run finds from the
// map's own heights (and there from straight above), 2D, a change of basemap and of theme keeping the one layer, a forced
// context loss and restore (`remove` once with the lost context, `add` again) and play on after it, `stop()` with
// `showAtStart`, the context's `antialias` with and without the option, and no layer with no marker.
import { join } from 'node:path';
import { OUT, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { waitState, settle, chooseBasemap } from './lib/page.mjs';
import { sleep, flyoverOf, readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 24
console.log('\n== 24. A 3D marker the page draws in the map\'s own pass (?marker=layer): on the line, on the ground, turned to the course, hidden behind terrain, back after a lost context (real tiles) ==');
{
  // The demo's `?marker=layer` gives the viewer a plain shaded 3D arrow (demo/src/layerArrow.ts), magenta because no basemap uses that colour, so
  // a screenshot can say where it is drawn. `kart3dDemo.layerArrow.stats` has its counters and the last pose it was given.
  const LAYER = 'kart3d-host-marker';
  const CURSOR_LAYER = 'kart3d-route-cursor-marker';
  const ROUND_LAYER = 'kart3d-route-position-marker';
  const frameCounter = (page) => page.evaluate(() => { window.__frameCount = 0; window.kart3dDemo.viewer.on('frame', () => window.__frameCount++); });
  /** The last pose as the page saw it, with the origin and the model's forward and right axes put on the screen by the pose's own matrix. */
  const poseInfo = (page) =>
    page.evaluate(() => {
      const m = window.kart3dDemo.viewer.map;
      const st = window.kart3dDemo.layerArrow.stats;
      const L = st.last;
      if (!L) return null;
      const W = m.getContainer().clientWidth;
      const H = m.getContainer().clientHeight;
      const mat = L.matrix;
      const screen = (x, y, z) => {
        const c = [0, 1, 2, 3].map((r) => mat[r] * x + mat[4 + r] * y + mat[8 + r] * z + mat[12 + r]);
        return [((c[0] / c[3] + 1) / 2) * W, ((1 - c[1] / c[3]) / 2) * H];
      };
      const o = screen(0, 0, 0);
      const f = screen(0, 10, 0);
      const r = screen(10, 0, 0);
      const p = m.project(L.position);
      const clockwiseFromUp = (a, b) => (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI;
      // east of the marker by 30 m, in pixels along x: what `metersPerPixel` claims
      const east = m.project([L.position[0] + 30 / (111195 * Math.cos((L.position[1] * Math.PI) / 180)), L.position[1]]);
      return {
        renders: st.renders, adds: st.adds, removes: st.removes, removedWithLostContext: st.removedWithLostContext,
        mode: L.mode, playing: L.playing, progress_m: L.progress_m, position: L.position, course: L.course, poseBearing: L.cameraBearing, posePitch: L.cameraPitch,
        mapBearing: m.getBearing(), mapPitch: m.getPitch(), mpp: L.metersPerPixel,
        origin: o, projected: [p.x, p.y], offset: Math.hypot(o[0] - p.x, o[1] - p.y),
        forwardDeg: clockwiseFromUp(o, f),
        handed: (f[0] - o[0]) * (r[1] - o[1]) - (f[1] - o[1]) * (r[0] - o[0]), // > 0: the model's right is clockwise from its forward on the screen, as in the model (no mirror)
        metersPerPixelFromProject: 30 / Math.abs(east.x - p.x),
        ahead: L.ahead, behind: L.behind, right: L.right, left: L.left,
        ground: m.queryTerrainElevation(L.position),
      };
    });
  /**
   * A screenshot, and what the arrow's colour looks like in it within `radius` CSS px of `around`: how many pixels, their centre and the
   * direction of their long axis (degrees clockwise from the top of the screen, 0 to 180). The screenshot is decoded in the page.
   */
  const arrowOnScreen = async (page, file, around, radius = 70) => {
    const png = await page.screenshot(file ? { path: join(OUT, file) } : {});
    return page.evaluate(async ([b64, aroundInMap, radius]) => {
      // `around` and the answer are in the map's own pixels (what `map.project` gives); the screenshot is of the whole page.
      const box = document.getElementById('map').getBoundingClientRect();
      const around = [aroundInMap[0] + box.left, aroundInMap[1] + box.top];
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const k = img.width / window.innerWidth;
      const x0 = Math.max(0, Math.floor((around[0] - radius) * k));
      const y0 = Math.max(0, Math.floor((around[1] - radius) * k));
      const x1 = Math.min(img.width, Math.ceil((around[0] + radius) * k));
      const y1 = Math.min(img.height, Math.ceil((around[1] + radius) * k));
      const w = x1 - x0;
      const d = ctx.getImageData(x0, y0, w, y1 - y0).data;
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        if (r >= 150 && g <= 70 && b >= 80 && b <= 200 && r > b + 10) {
          const x = (((i / 4) % w) + x0) / k, y = (Math.floor(i / 4 / w) + y0) / k;
          n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        }
      }
      if (!n) return { n: 0 };
      const mx = sx / n, my = sy / n;
      const theta = 0.5 * Math.atan2(2 * (sxy / n - mx * my), sxx / n - mx * mx - (syy / n - my * my)); // the long axis, from +x towards +y (y runs down)
      const deg = ((Math.atan2(Math.cos(theta), -Math.sin(theta)) * 180) / Math.PI + 360) % 180;
      return { n: n / (k * k), x: mx - box.left, y: my - box.top, axisDeg: deg };
    }, [png.toString('base64'), around, radius]);
  };
  const angleMod180 = (a, b) => { const d = Math.abs(((a - b) % 180) + 180) % 180; return Math.min(d, 180 - d); };
  const angleMod360 = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
  const jump = (page, camera) => page.evaluate(`(() => { ${MAP}.jumpTo(${JSON.stringify(camera)}); })()`);
  const rendered = async (page) => { await settle(page).catch(() => {}); await sleep(page, 500); return poseInfo(page); };

  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light&marker=layer&markerStart=1&antialias=1`);
    await readyWithRoute(page);
    await frameCounter(page);
    await sleep(page, 800);

    // ---- Parked at the start, in the whole-route view the page opens on.
    const start = await rendered(page);
    const first = await page.evaluate(() => window.kart3dDemo.viewer.getRoute().segments[0].coords[0]);
    const layerState = await page.evaluate((id) => {
      const m = window.kart3dDemo.viewer.map;
      const order = m.style?._order;
      return {
        type: m.getLayer(id)?.type,
        order: Array.isArray(order) ? order.slice(-3) : null,
        round: m.getLayoutProperty('kart3d-route-position-marker', 'visibility'),
        antialias: m.getCanvas().getContext('webgl2').getContextAttributes().antialias,
        adds: window.kart3dDemo.layerArrow.stats.adds,
      };
    }, LAYER);
    check('layer marker: the layer is a custom one on the map, `add` was called once, and the round marker is not drawn', layerState.type === 'custom' && layerState.adds === 1 && layerState.round === 'none', JSON.stringify(layerState));
    if (layerState.order) check('layer marker: it is placed after the route\'s circles and before the cursor\'s, so the cursor stays on top', JSON.stringify(layerState.order) === JSON.stringify([ROUND_LAYER, LAYER, CURSOR_LAYER]), JSON.stringify(layerState.order));
    else console.log('NOTE  the layer order was not read (map.style._order is not there in this MapLibre): the unit tests cover it');
    check('layer marker: ?antialias=1 makes the map\'s context with antialias', layerState.antialias === true, String(layerState.antialias));
    check('layer marker: parked at the first point before any play (showAtStart): not playing, 0 m, 3D, and the position is the route\'s first point', !!start && start.mode === '3d' && start.playing === false && start.progress_m === 0 && Math.abs(start.position[0] - first[0]) < 1e-6 && Math.abs(start.position[1] - first[1]) < 1e-6, JSON.stringify(start));
    check('layer marker: it is on the line (the route\'s first point), on the ground (the pose\'s origin is where the map projects that place, on the terrain) and the model is not mirrored', !!start && start.offset < 2 && start.ground > 5 && start.handed > 0, JSON.stringify({ offset: start?.offset, ground: start?.ground, handed: start?.handed }));
    check('layer marker: metersPerPixel is the size of a pixel on the ground (30 m east measured with the map\'s own projection, within 6 %)', !!start && Math.abs(start.mpp / start.metersPerPixelFromProject - 1) < 0.06, JSON.stringify({ mpp: start?.mpp, byProject: start?.metersPerPixelFromProject }));
    const startShot = await arrowOnScreen(page, '24-overview-start-light.png', start.projected, 60);
    check('layer marker: the arrow is drawn there in the whole-route view (about 44 px long, magenta pixels around the place)', startShot.n > 150 && Math.hypot(startShot.x - start.projected[0], startShot.y - start.projected[1]) < 20, JSON.stringify(startShot));
    const firstFrames = await page.evaluate(() => window.kart3dDemo.firstFrames);
    check('layer marker: it is turned to the first stretch of line (the `course` of the first frame the host was told)', firstFrames.length > 0 && firstFrames.every((f) => f && f.playing === false) && angleMod360(start.course, firstFrames[0].course) < 0.01, JSON.stringify({ course: start.course, firstFrames: firstFrames.slice(0, 1) }));

    // ---- Playing in 3D, the chase view.
    await frameCounter(page);
    await page.evaluate(() => {
      // The tie that keeps a DOM marker in step (a synchronous `redraw` in each frame that moved the camera) is for element markers only.
      const m = window.kart3dDemo.viewer.map;
      const redraw = m.redraw.bind(m);
      window.__redraws = 0;
      m.redraw = () => { window.__redraws++; return redraw(); };
      window.kart3dDemo.viewer.setSpeed(2);
      window.kart3dDemo.viewer.play();
    });
    await sleep(page, 4500);
    const before = await poseInfo(page);
    await sleep(page, 1000);
    const chase = await poseInfo(page);
    const perSecond = chase.renders - before.renders;
    const fly = await flyoverOf(page);
    check('layer marker: while it plays `render` is called at every draw of the map, about as often as the frames come', perSecond >= 40 && perSecond <= 75, `${perSecond} renders in a second`);
    check('layer marker: the pose stands on the playhead (within a frame or two) while it plays', chase.playing === true && Math.abs(chase.progress_m - fly.progress_m) < 30, JSON.stringify({ pose: chase.progress_m, now: fly.progress_m }));
    check('layer marker: the viewer made no `redraw` of the map for it (the pose is made in the map\'s own draw, so it is in step by construction)', (await page.evaluate(() => window.__redraws)) === 0, String(await page.evaluate(() => window.__redraws)));
    // The camera moves between two draws, so the pose is compared with the map's projection once the flyover is paused and a draw has come.
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 600);
    const rest = await poseInfo(page);
    check('layer marker: in step with the camera: the origin is where the map projects the place (< 2 px) and the pose has the camera\'s bearing', rest.offset < 2 && Math.abs(rest.poseBearing - rest.mapBearing) < 0.01 && Math.abs(rest.posePitch - rest.mapPitch) < 0.01, JSON.stringify({ offset: rest.offset, bearings: [rest.poseBearing, rest.mapBearing] }));
    const chaseShot = await arrowOnScreen(page, '24-chase-light.png', rest.projected, 60);
    chase.projected = rest.projected;
    check('layer marker: in the 3D chase view the arrow is drawn on the line at the playhead', chaseShot.n > 150 && Math.hypot(chaseShot.x - chase.projected[0], chaseShot.y - chase.projected[1]) < 20, JSON.stringify(chaseShot));

    // ---- Paused, camera moved by the page: the arrow follows the camera with no frame coming (free look).
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 300);
    const frames0 = await page.evaluate(() => window.__frameCount);
    const at = await poseInfo(page);
    await jump(page, { center: at.position, zoom: 18, pitch: 60, bearing: at.mapBearing + 70 });
    const close = await rendered(page);
    const frames1 = await page.evaluate(() => window.__frameCount);
    const closeShot = await arrowOnScreen(page, '24-closeup-3d-light.png', close.projected, 90);
    check('layer marker: the camera moved while paused (no frame came), and the next draw has a pose for the new camera: the arrow is at the place, 70 degrees round', frames1 === frames0 && close.renders > at.renders && Math.abs(close.poseBearing - close.mapBearing) < 0.01 && Math.abs(close.poseBearing - at.poseBearing) > 60 && close.offset < 2 && closeShot.n > 150, JSON.stringify({ frames: [frames0, frames1], renders: [at.renders, close.renders], offset: close.offset, n: closeShot.n }));
    // (an arrow 44 px long seen at a pitch of 60 degrees covers about 260 px squared; from straight above, about 500)
    check('layer marker: close up (zoom 18) the arrow is the same 44 px on the screen, not a thing of fixed metres: metersPerPixel followed the zoom', close.mpp < chase.mpp * 0.8 || close.mpp < 0.6, JSON.stringify({ chase: chase.mpp, close: close.mpp }));
    check('layer marker: groundAt answers in 3D (the heights a few metres around, relative to the origin)', [close.ahead, close.behind, close.right, close.left].every((v) => typeof v === 'number'), JSON.stringify([close.ahead, close.behind, close.right, close.left]));

    // ---- Deep zoom: a mercator coordinate is a number between 0 and 1 and one metre is about 1e-8 of it, so a matrix multiplied out in
    // Float32 is the thing to guard against at zoom 19 and 20. The pose's matrix is composed in doubles: the origin must stay on the line.
    for (const zoom of [19, 20]) { // (the map stops at zoom 20: a jump to 21 gives the same view as 20)
      await jump(page, { center: at.position, zoom, pitch: 60, bearing: at.mapBearing + 20 });
      const deep = await rendered(page);
      const origins = [deep.origin];
      const offsets = [deep.offset];
      for (let i = 0; i < 6; i++) {
        await page.evaluate(() => window.kart3dDemo.viewer.map.triggerRepaint());
        await sleep(page, 150);
        const p = await poseInfo(page);
        origins.push(p.origin);
        offsets.push(p.offset);
      }
      const spread = Math.max(...origins.map((o) => Math.hypot(o[0] - origins[0][0], o[1] - origins[0][1])));
      const shot = await arrowOnScreen(page, zoom === 20 ? '24-zoom20-light.png' : null, deep.projected, 80);
      check(`layer marker: at zoom ${zoom} the pose's origin stays within 0.5 px of the map's own projection (${Math.max(...offsets).toFixed(3)} px at most) and does not move across six repaints of a paused map (${spread.toFixed(4)} px)`, Math.max(...offsets) < 0.5 && spread < 0.05 && deep.mpp < 0.2, JSON.stringify({ zoom, offsets, spread, mpp: deep.mpp }));
      check(`layer marker: at zoom ${zoom} the arrow is still drawn on the line, 44 px long`, shot.n > 100 && Math.hypot(shot.x - deep.projected[0], shot.y - deep.projected[1]) < 20, JSON.stringify(shot));
    }

    // ---- Straight down, north up or turned: the arrow's long axis is the course, as the map turns.
    const turned = [];
    for (const bearing of [0, 40, 130, 250]) {
      await jump(page, { center: at.position, zoom: 18, pitch: 0, bearing });
      const p = await rendered(page);
      const shot = await arrowOnScreen(page, bearing === 40 ? '24-closeup-topdown-light.png' : null, p.projected, 80);
      const expected = (((p.course - bearing) % 360) + 360) % 360;
      turned.push({ bearing, course: Math.round(p.course), expected: Math.round(expected), matrix: Math.round(((p.forwardDeg % 360) + 360) % 360), axis: shot.axisDeg === undefined ? null : Math.round(shot.axisDeg), n: Math.round(shot.n), handed: p.handed > 0 });
    }
    check('layer marker: turned to the course: from straight above the model\'s forward axis on the screen is the course less the map\'s bearing, at four bearings (the pose\'s matrix, within 1.5 degrees)', turned.every((t) => angleMod360(t.matrix, t.expected) < 1.5 && t.handed), JSON.stringify(turned));
    check('layer marker: ...and the arrow as drawn lies along it (the long axis of its pixels, within 12 degrees)', turned.every((t) => t.axis !== null && angleMod180(t.axis, t.expected) < 12 && t.n > 300), JSON.stringify(turned));

    // ---- Behind a ridge: the map's own depth buffer hides it.
    const rev = await poseInfo(page);
    const search = await page.evaluate(() => {
      const m = window.kart3dDemo.viewer.map;
      const P = window.kart3dDemo.layerArrow.stats.last.position;
      const gP = m.queryTerrainElevation(P);
      const k = 111195, cl = Math.cos((P[1] * Math.PI) / 180);
      const FOV = 0.6435011087932844; // MapLibre's vertical field of view
      let best = null;
      for (let b = 0; b < 360; b += 15) {
        for (const z of [15, 16]) {
          m.jumpTo({ center: P, bearing: b, pitch: 85, zoom: z, elevation: gP });
          const pitch = (85 * Math.PI) / 180, bearing = (b * Math.PI) / 180;
          const d = ((0.5 * m.getContainer().clientHeight) / Math.tan(FOV / 2)) * ((40075016.686 * cl) / (512 * 2 ** z));
          const camH = gP + d * Math.cos(pitch), back = d * Math.sin(pitch);
          const C = [P[0] - (Math.sin(bearing) * back) / (k * cl), P[1] - (Math.cos(bearing) * back) / k];
          let margin = -1e9;
          for (let t = 0.03; t < 0.97; t += 0.01) {
            const g = m.queryTerrainElevation([C[0] + (P[0] - C[0]) * t, C[1] + (P[1] - C[1]) * t]) ?? 0;
            margin = Math.max(margin, g - (camH + (gP - camH) * t));
          }
          if (!best || margin > best.margin) best = { b, z, margin, camH, back };
        }
      }
      m.jumpTo({ center: P, bearing: best.b, pitch: 85, zoom: best.z, elevation: gP });
      return best;
    });
    const hidden = await rendered(page);
    const hiddenShot = await arrowOnScreen(page, '24-hidden-behind-terrain-light.png', hidden.projected, 80);
    check('layer marker: a ridge stands between the camera and the arrow (the search found one at least 20 m above the line of sight)', search.margin >= 20, JSON.stringify(search));
    check('layer marker: ...`render` is still called (the terrain there is known), and not one pixel of the arrow is drawn: the map\'s depth buffer hides it', hidden.renders > rev.renders && hiddenShot.n === 0, JSON.stringify({ renders: [rev.renders, hidden.renders], n: hiddenShot.n }));
    await jump(page, { center: hidden.position, zoom: 16, pitch: 0, bearing: 0 });
    const seen = await rendered(page);
    const seenShot = await arrowOnScreen(page, null, seen.projected, 80);
    check('layer marker: ...and from straight above the same place the arrow is there (the hiding was the ridge)', seenShot.n > 150, JSON.stringify(seenShot));

    // ---- 2D: the origin is at height 0 and there is no ground to read.
    await page.evaluate(() => window.kart3dDemo.viewer.setMode('2d'));
    await sleep(page, 1500);
    await jump(page, { center: hidden.position, zoom: 17, pitch: 0, bearing: 0 });
    const flat = await rendered(page);
    const flatShot = await arrowOnScreen(page, '24-2d-light.png', flat.projected, 80);
    check('layer marker: in 2D the pose says so, groundAt is null, and the arrow is still drawn at the place', flat.mode === '2d' && flat.ahead === null && flat.behind === null && flat.right === null && flat.left === null && flat.offset < 2 && flatShot.n > 300, JSON.stringify({ mode: flat.mode, ahead: flat.ahead, offset: flat.offset, n: flatShot.n }));
    await page.evaluate(() => window.kart3dDemo.viewer.setMode('3d'));
    await sleep(page, 2500);
    const adds2d = await page.evaluate(() => window.kart3dDemo.layerArrow.stats.adds);
    check('layer marker: a change of mode keeps the layer (`add` was not called again)', adds2d === 1 && (await page.evaluate((id) => !!window.kart3dDemo.viewer.map.getLayer(id), LAYER)), String(adds2d));

    // ---- A change of basemap and the whole-route view.
    await chooseBasemap(page, 'toporaster');
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1500);
    const overview = await rendered(page);
    const overviewShot = await arrowOnScreen(page, '24-overview-light.png', overview.projected, 60);
    check('layer marker: after a change of basemap and «Vis hele ruta» the layer is the same one and the arrow is drawn (`add` still once)', overview.adds === 1 && overview.removes === 0 && overviewShot.n > 100, JSON.stringify({ adds: overview.adds, removes: overview.removes, n: overviewShot.n }));
    await chooseBasemap(page, 'topo');

    // ---- A theme change, then a lost and restored graphics context.
    await page.evaluate(() => window.kart3dDemo.viewer.setTheme('dark'));
    await sleep(page, 800);
    await jump(page, { center: overview.position, zoom: 17, pitch: 60, bearing: overview.mapBearing });
    const dark = await rendered(page);
    const darkShot = await arrowOnScreen(page, '24-closeup-3d-dark.png', dark.projected, 90);
    check('layer marker: in the dark theme the arrow is drawn the same (it is the page\'s own colour)', darkShot.n > 150, JSON.stringify(darkShot));

    await page.evaluate(() => {
      const gl = document.querySelector('canvas.maplibregl-canvas').getContext('webgl2');
      window.__ext = gl.getExtension('WEBGL_lose_context');
      window.__ext.loseContext();
    });
    await waitState(page, (s) => s.error && s.error.code === 'webgl_lost', 10000).catch(() => {});
    await sleep(page, 500);
    const lost = await poseInfo(page);
    const lostLayer = await page.evaluate((id) => !!window.kart3dDemo.viewer.map.getLayer(id), LAYER);
    check('layer marker: a lost context calls `remove` once, with the lost context (so the page frees nothing), and the layer is off the map', lost.removes === 1 && lost.removedWithLostContext === 1 && !lostLayer, JSON.stringify({ removes: lost.removes, withLost: lost.removedWithLostContext, lostLayer }));
    await page.evaluate(() => window.__ext.restoreContext());
    await waitState(page, (s) => !s.error, 15000).catch(() => {});
    await sleep(page, 2500);
    const back = await rendered(page);
    const backLayer = await page.evaluate((id) => !!window.kart3dDemo.viewer.map.getLayer(id), LAYER);
    const backShot = await arrowOnScreen(page, '24-after-context-loss-dark.png', back.projected, 90);
    check('layer marker: when the context is back `add` is called again (twice in all), the layer is on the map again and the arrow is drawn', back.adds === 2 && backLayer && back.renders > lost.renders && backShot.n > 150, JSON.stringify({ adds: back.adds, backLayer, renders: [lost.renders, back.renders], n: backShot.n }));
    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 3500);
    const again = await poseInfo(page);
    check('layer marker: and the flyover plays on with the arrow after the restore (the pose follows the playhead)', again.playing === true && again.progress_m > back.progress_m + 50 && Math.abs(again.progress_m - (await flyoverOf(page)).progress_m) < 30, JSON.stringify({ was: back.progress_m, now: again.progress_m }));
    await page.screenshot({ path: join(OUT, '24-chase-after-restore-dark.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 800);
    const afterStop = await poseInfo(page);
    check('layer marker: stop() with showAtStart puts it back at the first point', afterStop.progress_m === 0 && afterStop.playing === false && Math.abs(afterStop.position[0] - first[0]) < 1e-6, JSON.stringify({ progress: afterStop.progress_m, position: afterStop.position }));
    await noErrors('layer marker (3D, 2D, light, dark, paused, free look, behind a ridge, lost context): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- The default: no antialias, and no layer marker without the page asking for one; a layer marker alone in the dark theme from the start.
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=dark&marker=layer&markerStart=1`);
    await readyWithRoute(page);
    await sleep(page, 800);
    const p = await rendered(page);
    const ctx = await page.evaluate(() => window.kart3dDemo.viewer.map.getCanvas().getContext('webgl2').getContextAttributes().antialias);
    const shot = await arrowOnScreen(page, '24-overview-start-dark.png', p.projected, 60);
    check('layer marker: without ?antialias the context is made as MapLibre does (antialias false), and the arrow is drawn in the dark theme from the start', ctx === false && shot.n > 150, JSON.stringify({ ctx, n: shot.n }));
    await noErrors('layer marker (dark, no antialias): no page errors and no console errors', page, log);
    await browser.close();
  }
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light`);
    await readyWithRoute(page);
    const none = await page.evaluate((id) => ({ layer: !!window.kart3dDemo.viewer.map.getLayer(id), round: window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'), antialias: window.kart3dDemo.viewer.map.getCanvas().getContext('webgl2').getContextAttributes().antialias }), LAYER);
    check('layer marker: with no marker there is no layer on the map, the round marker stays and the context has no antialias', !none.layer && none.round !== 'none' && none.antialias === false, JSON.stringify(none));
    await noErrors('no marker: no page errors and no console errors', page, log);
    await browser.close();
  }
}

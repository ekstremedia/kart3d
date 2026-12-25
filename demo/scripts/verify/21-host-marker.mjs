// Run 21: a marker of the page's own (?marker=arrow).
import { join } from 'node:path';
import { OUT } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { sleep, flyoverOf, readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 21
console.log('\n== 21. A marker of the page\'s own: an arrow element on the ground at the playhead (real tiles) ==');
{
  // The demo's `?marker=arrow` hands the viewer a plain arrow element (demo/src/arrow.ts) as `marker`; `?markerStart=1` shows it at the start of the
  // route while nothing plays, `?markerTurn=0` leaves the turning to the page. `kart3dDemo.firstFrames` holds the frames the route in the options drew
  // while the viewer was made, which `on('frame')` could not have heard.
  const arrowState = (page) =>
    page.evaluate(() => {
      const v = window.kart3dDemo.viewer;
      const a = document.querySelector('[data-demo-arrow]');
      if (!a) return null;
      const t = a.style.transform;
      const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)(?: rotateX\(([-\d.e]+)deg\))?(?: rotateZ\(([-\d.e]+)deg\))?/.exec(t);
      const r = a.getBoundingClientRect();
      return {
        connected: a.isConnected,
        inCanvasContainer: a.parentElement?.classList.contains('maplibregl-canvas-container') === true,
        transform: t, x: m ? Number(m[1]) : null, y: m ? Number(m[2]) : null, rotateX: m && m[3] !== undefined ? Number(m[3]) : null, rotateZ: m && m[4] !== undefined ? Number(m[4]) : null,
        opacity: a.style.opacity, covered: a.classList.contains('maplibregl-marker-covered'),
        centre: [r.x + r.width / 2, r.y + r.height / 2], className: a.className,
        bearing: v.map.getBearing(), pitch: v.map.getPitch(), mode: v.getState().mode,
        round: v.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'),
        children: a.children.length,
        // The last frame the host was told, read in the same breath as the arrow, so the two belong together whatever the playhead is doing.
        frame: (window.__frames ?? []).filter((f) => f !== null).at(-1) ?? null,
      };
    });
  /** How far, in degrees, an arrow rotated by `rotateZ` is from where it should be: a direction (the route's `course`, say) less the map's `bearing`. */
  const turnError = (rotateZ, direction, bearing) => Math.abs((((rotateZ - (direction - bearing)) % 360) + 540) % 360 - 180);
  /** The smallest angle between two directions in degrees. */
  const angleBetween = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
  const startMarker = async (query) => {
    const r = await startPage({}, `${URL_}?theme=light&${query}`);
    await readyWithRoute(r.page);
    await r.page.evaluate(() => {
      const v = window.kart3dDemo.viewer;
      window.__frames = [];
      window.__order = [];
      let ts = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { ts = Math.round(t * 10); cb(t); });
      let last = null;
      v.on('frame', (f) => { last = f; window.__frames.push(f); window.__order.push(['f', ts]); });
      // At every draw: where the arrow is (its translate) and where the map puts the position of the frame that was just placed.
      window.__spots = [];
      v.map.on('render', () => {
        window.__order.push(['r', ts]);
        const a = document.querySelector('[data-demo-arrow]');
        const m = a && last && last.playing ? /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(a.style.transform) : null;
        if (!m) return;
        const p = v.map.project(last.position);
        window.__spots.push([Number(m[1]), Number(m[2]), p.x, p.y]);
      });
      window.__progress = 0;
      v.on('progress', () => window.__progress++);
    });
    return r;
  };
  const resetRecords = (page) => page.evaluate(() => { window.__frames.length = 0; window.__order.length = 0; window.__spots.length = 0; window.__progress = 0; });

  // ---- The arrow at the start of the route, the round marker not drawn, and a play in 3D.
  {
    const { browser, page, log } = await startMarker('marker=arrow&markerStart=1');
    const start = await arrowState(page);
    const first = await page.evaluate(() => window.kart3dDemo.viewer.getRoute().segments[0].coords[0]);
    const firstFrames = await page.evaluate(() => window.kart3dDemo.firstFrames);
    check('host marker: the page\'s arrow is on the map before anything plays (showAtStart), inside the map\'s canvas container, and the round marker is not drawn', !!start && start.connected && start.inCanvasContainer && start.round === 'none', JSON.stringify(start));
    check('host marker: the host is told, by the route in the options, that the flyover is not playing, with the marker at the route\'s first point', firstFrames.length >= 1 && firstFrames.every((f) => f !== null && f.playing === false && f.progress_m === 0 && f.fraction === 0 && Math.abs(f.position[0] - first[0]) < 1e-6 && Math.abs(f.position[1] - first[1]) < 1e-6), JSON.stringify({ firstFrames, first }));
    check('host marker: turned to the direction of the route\'s first stretch (the frame\'s course) before the first play', !!start && start.rotateZ !== null && turnError(start.rotateZ, firstFrames[0].course, start.bearing) < 2, JSON.stringify({ rotateZ: start?.rotateZ, course: firstFrames[0]?.course, heading: firstFrames[0]?.heading, bearing: start?.bearing }));
    check('host marker: flat on the map, tilted with it (rotateX is the map\'s pitch)', !!start && start.rotateX !== null && Math.abs(start.rotateX - start.pitch) < 1.5, JSON.stringify({ rotateX: start?.rotateX, pitch: start?.pitch }));
    await page.screenshot({ path: join(OUT, '21-marker-start.png') });

    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 3500); // the ease to the flyover's first camera takes 0.8 s
    await resetRecords(page);
    await page.evaluate(() => { window.__xs = []; window.__t = setInterval(() => window.__xs.push(document.querySelector('[data-demo-arrow]').style.transform), 16); });
    await sleep(page, 2000);
    const run = await page.evaluate(() => { clearInterval(window.__t); return { frames: window.__frames.slice(), order: window.__order.slice(), progress: window.__progress, xs: window.__xs.slice(), spots: window.__spots.slice() }; });
    const drawn = run.frames.filter((f) => f !== null);
    const perSecond = drawn.length / 2;
    check('host marker: the host is told about every drawn frame, at the frame rate (not the 10 Hz of progress)', perSecond >= 45 && run.progress / 2 <= 12 && perSecond > 3 * (run.progress / 2), `${perSecond.toFixed(0)} frames/s, ${(run.progress / 2).toFixed(0)} progress/s`);
    const last = drawn.at(-1);
    const fly = await flyoverOf(page);
    const basePace = fly.length_m / fly.duration_s;
    check('host marker: every frame carries the metres, fraction, position, heading, course, the speed over the ground (2x the base pace) and that it plays', drawn.length > 0 && drawn.every((f) => typeof f.progress_m === 'number' && f.fraction >= 0 && f.fraction <= 1 && Array.isArray(f.position) && typeof f.heading === 'number' && typeof f.course === 'number' && f.course >= 0 && f.course < 360 && f.speed_mps > 0 && f.playing === true) && Math.abs(last.speed_mps - 2 * basePace) < 0.01, JSON.stringify({ last, basePace }));
    const during = await arrowState(page);
    check('host marker: while it plays the arrow is on the map and the round marker is not; the arrow keeps its own class and its one child', !!during && during.connected && during.round === 'none' && during.className.startsWith('demo-arrow') && during.children === 1, JSON.stringify(during));
    const centre = await page.evaluate(() => { const r = document.querySelector('.maplibregl-canvas').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    check('host marker: following, it stays about where the camera looks (near the middle of the map)', !!during && Math.hypot(during.centre[0] - centre[0], during.centre[1] - centre[1]) < 120, JSON.stringify({ arrow: during?.centre, centre }));
    // While the camera follows, the arrow is held near the middle of the map by the camera itself, so its place is not what moves; what is checked is that
    // at every draw it is exactly where the map puts the playhead of the frame just placed (the arrow and the canvas agree), and that it does not jump
    // between draws. That it is not rounded to whole pixels is checked with the camera let go, below, where its place does change by fractions.
    const agree = run.spots.filter(([tx, ty, px, py]) => Math.hypot(tx - px, ty - py) <= 0.05).length;
    const jumps = run.spots.slice(1).filter(([tx, ty], i) => Math.hypot(tx - run.spots[i][0], ty - run.spots[i][1]) < 1).length;
    check('host marker: following, at every draw the arrow is where the map puts the playhead (within 0.05 px, in 95 % of the draws or more) and moves under 1 px between draws (off-whole-pixel placing is the detached twin below)', run.spots.length > 50 && agree >= run.spots.length * 0.95 && jumps >= (run.spots.length - 1) * 0.95, `${agree} of ${run.spots.length} agree, ${jumps} of ${run.spots.length - 1} steps under 1 px, first ${JSON.stringify(run.spots[0])}`);
    check('host marker: in 3D the arrow\'s rotation is the route\'s course less the map\'s bearing', turnError(during.rotateZ, during.frame.course, during.bearing) < 3, JSON.stringify({ rotateZ: during.rotateZ, course: during.frame.course, heading: during.frame.heading, bearing: during.bearing }));
    // On a straight stretch the course and the camera's heading are the same line, so the arrow points up the screen while the map turns with the route.
    // The demo route is a real walk: look for a stretch where they agree to within 2 degrees (a bend is checked on a route made for it, below).
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    const straight = await page.evaluate(async () => {
      const v = window.kart3dDemo.viewer;
      const length = v.getFlyover().length_m;
      let best = null;
      for (let m = 120; m < length - 120; m += 30) {
        v.seek(m);
        const f = window.__frames.filter((x) => x !== null).at(-1);
        const d = Math.abs((((f.course - f.heading) % 360) + 540) % 360 - 180);
        if (best === null || d < best.d) best = { m, d, course: f.course, heading: f.heading };
        if (d < 0.5) break;
      }
      v.seek(best.m);
      return best;
    });
    const upScreen = await arrowState(page);
    check('host marker: on a straight stretch it points up the screen while the map turns with the route (the arrow\'s rotation is the map\'s bearing, so on screen it is 0)', straight.d < 2 && angleBetween(upScreen.rotateZ, 0) < 3 && angleBetween(upScreen.bearing, straight.heading) < 1, JSON.stringify({ straight, rotateZ: upScreen.rotateZ, bearing: upScreen.bearing }));
    // Back to playing (from where the search left it) for what follows: the camera let go, a hill, stop().
    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 3000);
    // The element and the canvas reach the screen together: in each animation frame the map draws once, after the flyover has placed the arrow
    // (so with the same camera). A map that draws first shows the frame before, and the arrow is a frame ahead of the line (about 12 px at 8x).
    const perFrame = new Map();
    for (const [kind, ts] of run.order) {
      const e = perFrame.get(ts) ?? { sawFrame: false, drawsAfter: 0, drawsBefore: 0 };
      if (kind === 'f') e.sawFrame = true;
      else if (e.sawFrame) e.drawsAfter++;
      else e.drawsBefore++;
      perFrame.set(ts, e);
    }
    const frames = [...perFrame.values()].filter((e) => e.sawFrame);
    const drawnBefore = frames.filter((e) => e.drawsBefore > 0).length;
    const notDrawnAfter = frames.filter((e) => e.drawsAfter === 0).length;
    const drawnTwice = frames.filter((e) => e.drawsAfter + e.drawsBefore > 1).length;
    check('host marker: the map is drawn after the arrow is placed, in the same animation frame, once (no frame ahead of the canvas, no second draw)', frames.length > 50 && drawnBefore <= 2 && notDrawnAfter <= 2 && drawnTwice <= 2, JSON.stringify({ frames: frames.length, drawnBeforeTheArrow: drawnBefore, notDrawnAfter, drawnTwice }));
    await page.screenshot({ path: join(OUT, '21-marker-3d-play.png') });

    // ---- The camera let go: the arrow goes on with the playhead.
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1500);
    const d1 = await page.evaluate(() => ({ f: window.kart3dDemo.viewer.getState().flyover, p: window.kart3dDemo.viewer.getFlyover().progress_m }));
    const a1 = await arrowState(page);
    // The camera is still now, so the arrow's place on the screen is its own: it moves by fractions of a pixel, a little in every frame.
    await page.evaluate(() => { window.__xs = []; window.__t = setInterval(() => window.__xs.push(document.querySelector('[data-demo-arrow]').style.transform), 16); });
    await sleep(page, 1200);
    const detachedXs = await page.evaluate(() => { clearInterval(window.__t); return window.__xs.slice(); });
    const spots = detachedXs.map((t) => /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(t)).filter(Boolean).map((m) => [Number(m[1]), Number(m[2])]);
    const subpixel = spots.filter(([x, y]) => x % 1 !== 0 || y % 1 !== 0).length;
    check('host marker: with the camera let go it moves smoothly: its place changes in nearly every frame and is not rounded to whole pixels', new Set(detachedXs).size > 40 && spots.length > 40 && subpixel > spots.length * 0.8, `${new Set(detachedXs).size} distinct of ${detachedXs.length}, fractional in ${subpixel} of ${spots.length}`);
    const d2 = await page.evaluate(() => ({ p: window.kart3dDemo.viewer.getFlyover().progress_m }));
    const a2 = await arrowState(page);
    check('host marker: with the camera let go (the fit) the flyover goes on and so does the arrow', d1.f.following === false && d1.f.playing && d2.p > d1.p + 50 && a1.transform !== a2.transform && a2.connected, JSON.stringify({ d1: d1.p, d2: d2.p, a1: a1.transform, a2: a2.transform }));
    await page.screenshot({ path: join(OUT, '21-marker-detached.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 300);

    // ---- Behind a hill the map dims it. Look at the playhead from low over the ground, on one side and another, until a hill is between.
    await page.evaluate(() => window.kart3dDemo.viewer.seek(1800));
    await sleep(page, 1000);
    const hill = await page.evaluate(async () => {
      const v = window.kart3dDemo.viewer;
      const a = document.querySelector('[data-demo-arrow]');
      const m = v.map;
      const pos = v.getFlyover().position;
      const g = m.queryTerrainElevation(pos);
      for (const d of [600, 1200, 2000]) {
        for (let b = 0; b < 360; b += 30) {
          const dx = (d * Math.sin((b * Math.PI) / 180)) / (111195 * Math.cos((pos[1] * Math.PI) / 180));
          const dy = (d * Math.cos((b * Math.PI) / 180)) / 111195;
          const from = [pos[0] + dx, pos[1] + dy];
          const gf = m.queryTerrainElevation(from) ?? g;
          m.jumpTo(m.calculateCameraOptionsFromTo(from, gf + 15, pos, g));
          await new Promise((done) => setTimeout(done, 700));
          if (a.classList.contains('maplibregl-marker-covered')) return { b, d, opacity: a.style.opacity, covered: true };
        }
      }
      return { covered: false };
    });
    check('host marker: behind a hill the map dims it (MapLibre\'s covered class and a lower opacity)', hill.covered && Number(hill.opacity) < 1, JSON.stringify(hill));
    await page.screenshot({ path: join(OUT, '21-marker-behind-hill.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.seek(1800));
    await sleep(page, 500);

    // ---- stop(): back at the start and shown there; the host is told that it does not play.
    await resetRecords(page);
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 1500);
    const stopped = await arrowState(page);
    const afterStop = await page.evaluate(() => window.__frames.slice());
    check('host marker: after stop() it is shown at the start of the route again, and the host is told it does not play', !!stopped && stopped.connected && afterStop.length >= 1 && afterStop.at(-1) !== null && afterStop.at(-1).playing === false && afterStop.at(-1).progress_m === 0, JSON.stringify(afterStop.slice(-1)));
    // ---- setRoute(): the same.
    await page.evaluate(() => window.kart3dDemo.viewer.play());
    await sleep(page, 2500);
    await resetRecords(page);
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.setRoute(v.getRoute()); });
    await sleep(page, 800);
    const afterRoute = await page.evaluate(() => window.__frames.slice());
    const routed = await arrowState(page);
    check('host marker: after setRoute() it is at the start too, and the host is told it does not play', !!routed && routed.connected && afterRoute.at(-1) !== null && afterRoute.at(-1)?.playing === false && afterRoute.at(-1)?.progress_m === 0, JSON.stringify(afterRoute.slice(-1)));

    // ---- The arrow lies along the LINE, not along the camera: on routes made up for it (the flyover looks 200 m ahead, so at the ends of a
    // route and in a bend its heading is the mean of two directions, and the map's bearing is that heading while the camera follows).
    // The expected directions below come from how the routes are built here, not from kart3d.
    const setLegs = (legs) =>
      page.evaluate((legs) => {
        const c = [[10.15, 59.28, 100]];
        let [lon, lat] = [10.15, 59.28];
        for (const [b, m] of legs) {
          for (let i = 0; i < m / 10; i++) {
            lat += (10 * Math.cos((b * Math.PI) / 180)) / 111195;
            lon += (10 * Math.sin((b * Math.PI) / 180)) / (111195 * Math.cos((lat * Math.PI) / 180));
            c.push([lon, lat, 100]);
          }
        }
        window.kart3dDemo.viewer.setRoute({ version: 1, title: 'Made-up route', segments: [{ coords: c }] });
      }, legs);
    /** The arrow's rotation with the map's bearing added back: the direction on the ground it lies along. */
    const alongOf = (a) => (a.rotateZ + a.bearing + 720) % 360;
    const exampleRoute = await page.evaluate(() => window.kart3dDemo.viewer.getRoute());
    for (const mode of ['3d', '2d']) {
      await page.evaluate((m) => window.kart3dDemo.viewer.setMode(m), mode);
      // Both ends point east, and the 200 m mean there is 45 degrees.
      await setLegs([[90, 100], [0, 600], [90, 100]]);
      await sleep(page, 1200);
      const atStart = await arrowState(page);
      check(`host marker (${mode}): parked at the start it lies along the first stretch of line (east, 90 degrees), where the camera's heading is the 45 degree mean`, !!atStart && atStart.connected && angleBetween(alongOf(atStart), 90) < 3 && angleBetween(atStart.frame.course, 90) < 1 && angleBetween(atStart.frame.heading, 45) < 5, JSON.stringify({ along: alongOf(atStart), course: atStart?.frame?.course, heading: atStart?.frame?.heading, rotateZ: atStart?.rotateZ, bearing: atStart?.bearing }));
      await page.screenshot({ path: join(OUT, `21-course-${mode}-start.png`) });
      await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.seek(v.getFlyover().length_m); });
      await sleep(page, 800);
      const atEnd = await arrowState(page);
      check(`host marker (${mode}): parked at the end it lies along the last stretch of line (east, 90 degrees)`, !!atEnd && atEnd.connected && angleBetween(alongOf(atEnd), 90) < 3 && angleBetween(atEnd.frame.course, 90) < 1, JSON.stringify({ along: alongOf(atEnd), course: atEnd?.frame?.course, rotateZ: atEnd?.rotateZ, bearing: atEnd?.bearing }));
      await page.screenshot({ path: join(OUT, `21-course-${mode}-end.png`) });

      // A right-angle bend at 600 m: north, then east. Straight first (the arrow points up the screen), then in the bend.
      await setLegs([[0, 600], [90, 600]]);
      await sleep(page, 1200);
      await page.evaluate(() => window.kart3dDemo.viewer.seek(200));
      await sleep(page, 600);
      const before = await arrowState(page);
      check(`host marker (${mode}): on the straight stretch before the bend it points up the screen (rotation less bearing is 0) and lies along the line (north)`, !!before && angleBetween(alongOf(before), 0) < 3 && angleBetween(before.rotateZ, 0) < 3 && angleBetween(before.bearing, 0) < 3 && angleBetween(before.frame.heading, before.frame.course) < 1, JSON.stringify({ along: alongOf(before), rotateZ: before?.rotateZ, bearing: before?.bearing, frame: before?.frame }));
      await page.evaluate(() => window.kart3dDemo.viewer.seek(500));
      await sleep(page, 600);
      const inBend = await arrowState(page);
      // 100 m before the corner the camera looks half north, half east (a bearing of about 45 degrees), the line still runs north: on screen the
      // arrow is turned about 45 degrees to the left of up.
      const onScreen = inBend ? ((inBend.rotateZ + 540) % 360) - 180 : null;
      check(`host marker (${mode}): in the bend, 100 m before the corner, it lies along the line (north) while the map's bearing is the camera's heading (about 45): on screen it is turned against the map`, !!inBend && angleBetween(alongOf(inBend), 0) < 3 && angleBetween(inBend.bearing, inBend.frame.heading) < 1 && angleBetween(inBend.frame.heading, 45) < 6 && onScreen < -30 && onScreen > -60, JSON.stringify({ along: alongOf(inBend), onScreen, bearing: inBend?.bearing, frame: inBend?.frame }));
      await page.screenshot({ path: join(OUT, `21-course-${mode}-bend.png`) });
      if (mode === '2d') {
        // On a flat map the arrow's turn on the screen can be checked against the line itself: the way two points of the line, 30 m apart, lie
        // on the screen (taken from where the playhead is at 470 and 498 m, both on the north leg).
        const screen = await page.evaluate(() => {
          const v = window.kart3dDemo.viewer;
          v.seek(470);
          const a = window.__frames.filter((f) => f !== null).at(-1).position;
          v.seek(498);
          const b = window.__frames.filter((f) => f !== null).at(-1).position;
          v.seek(500);
          const pa = v.map.project(a);
          const pb = v.map.project(b);
          return { angle: (Math.atan2(pb.x - pa.x, -(pb.y - pa.y)) * 180) / Math.PI, bearing: v.map.getBearing() };
        });
        const arrowNow = await arrowState(page);
        check('host marker (2D): the arrow lies along the line on the screen: the line\'s direction on the screen (from two of its points) and the arrow\'s rotation are the same to within 3 degrees', !!arrowNow && angleBetween(arrowNow.rotateZ, screen.angle) < 3, JSON.stringify({ lineOnScreen: screen.angle, rotateZ: arrowNow?.rotateZ, bearing: screen.bearing }));
      }
      await page.evaluate(() => window.kart3dDemo.viewer.seek(750));
      await sleep(page, 600);
      const after = await arrowState(page);
      check(`host marker (${mode}): after the bend it lies along the east leg and points up the screen again`, !!after && angleBetween(alongOf(after), 90) < 3 && angleBetween(after.bearing, 90) < 3 && angleBetween(after.rotateZ, 0) < 3, JSON.stringify({ along: alongOf(after), rotateZ: after?.rotateZ, bearing: after?.bearing }));
      await page.evaluate(() => window.kart3dDemo.viewer.seek(100));
      await sleep(page, 600);
      const back = await arrowState(page);
      check(`host marker (${mode}): after a seek back it lies along the north leg again`, !!back && angleBetween(alongOf(back), 0) < 3, JSON.stringify({ along: alongOf(back), rotateZ: back?.rotateZ, bearing: back?.bearing }));
    }
    // The example route and the 3D view back for what follows.
    await page.evaluate((route) => { const v = window.kart3dDemo.viewer; v.setMode('3d'); v.setRoute(route); }, exampleRoute);
    await sleep(page, 1200);

    // ---- The end of a flyover: it stays at the end.
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.seek(v.getFlyover().length_m - 30); v.setSpeed(8); v.play(); });
    await sleep(page, 5000);
    const ended = await page.evaluate(() => ({ f: window.kart3dDemo.viewer.getFlyover(), last: window.__frames.at(-1) }));
    const atEnd = await arrowState(page);
    check('host marker: at the end of a flyover it stays at the end, and the last frame says it no longer plays', ended.f.ended && !!atEnd && atEnd.connected && ended.last !== null && ended.last.playing === false && ended.last.fraction > 0.99, JSON.stringify(ended));

    // ---- Cleared: the round marker is back, the arrow is off the map.
    await page.evaluate(() => window.kart3dDemo.viewer.setMarker(null));
    await sleep(page, 300);
    const cleared = await arrowState(page);
    check('host marker: clearing it brings the round marker back', await page.evaluate(() => window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility') === 'visible'), String(cleared?.round));
    check('host marker: and takes the arrow off the map', cleared === null || !cleared.connected, JSON.stringify(cleared));
    await noErrors('host marker (3D, start shown): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- A steady scene: the same stretch played twice (the second time its tiles are cached), in 3D and in 2D, at 1x and 8x. In every animation
  // frame the flyover places the arrow in, the map must draw once after it. MapLibre asks for its next draw inside a frame callback once a draw
  // has ended clean, so left to itself it can skip a frame, and the arrow would stand a frame ahead of a canvas that did not change.
  {
    const { browser, page, log } = await startMarker('marker=arrow');
    await page.evaluate(() => {
      window.__ev = [];
      let ts = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { ts = Math.round(t * 10); cb(t); });
      window.kart3dDemo.viewer.on('frame', (f) => { if (f && f.playing) window.__ev.push(['f', ts]); });
      window.kart3dDemo.viewer.map.on('render', () => window.__ev.push(['r', ts]));
    });
    for (const mode of ['3d', '2d']) {
      for (const speed of [1, 8]) {
        await page.evaluate(([m, s]) => { const v = window.kart3dDemo.viewer; v.setMode(m); v.setSpeed(s); }, [mode, speed]);
        await sleep(page, 2500);
        for (const pass of [1, 2]) {
          await page.evaluate(() => { window.kart3dDemo.viewer.seek(1200); });
          await sleep(page, 1500);
          await page.evaluate(() => window.kart3dDemo.viewer.play());
          await sleep(page, speed === 8 ? 3500 : 5500); // past the ease to the flyover's camera
          await page.evaluate(() => { window.__ev.length = 0; });
          await sleep(page, 3000);
          const ev = await page.evaluate(() => { const e = window.__ev.slice(); window.kart3dDemo.viewer.pause(); return e; });
          const per = new Map();
          for (const [kind, ts] of ev) {
            const e = per.get(ts) ?? { sawFrame: false, after: 0, before: 0 };
            if (kind === 'f') e.sawFrame = true;
            else if (e.sawFrame) e.after++;
            else e.before++;
            per.set(ts, e);
          }
          const fs = [...per.values()].filter((e) => e.sawFrame);
          const noDrawAfter = fs.filter((e) => e.after === 0).length;
          const before = fs.filter((e) => e.before > 0).length;
          const twice = fs.filter((e) => e.after + e.before > 1).length;
          // Pass 2 is the steady one: nothing is loading, the case MapLibre skips frames in. Pass 1 may be loading tiles, so one draw before is excused there.
          check(`host marker (${mode}, ${speed}x, pass ${pass}${pass === 2 ? ', cached' : ''}): one map draw after the arrow's placing in every flyover frame`, fs.length > 100 && noDrawAfter === 0 && before <= 2 && twice <= 2, JSON.stringify({ frames: fs.length, noDrawAfter, drawnBeforeTheArrow: before, moreThanOnce: twice }));
        }
      }
    }
    await noErrors('host marker (steady scene, 2D and 3D, 1x and 8x): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- The element the host keeps: given, cleared, given again, destroyed. What placing added is taken off each time.
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light`);
    await readyWithRoute(page);
    const r = await page.evaluate(async () => {
      const k = window.kart3dDemo;
      const v = k.viewer;
      const el = k.createArrow();
      el.classList.add('hosts-own');
      el.style.width = '30px';
      const before = { cls: el.className, style: el.getAttribute('style'), html: el.innerHTML };
      // MapLibre's marker puts a mousedown listener (and one for dragstart) on its element for good: how many times it is asked for one.
      let mousedownListeners = 0;
      const add = el.addEventListener.bind(el);
      el.addEventListener = (type, ...rest) => { if (type === 'mousedown') mousedownListeners++; return add(type, ...rest); };
      v.setMarker({ element: el, showAtStart: true });
      await new Promise((done) => setTimeout(done, 600));
      const during = { cls: el.className, style: el.getAttribute('style'), connected: el.isConnected, round: v.map.getLayoutProperty('kart3d-route-position-marker', 'visibility') };
      v.setMarker(null);
      await new Promise((done) => setTimeout(done, 300));
      const cleared = { cls: el.className, style: el.getAttribute('style'), html: el.innerHTML, connected: el.isConnected, round: v.map.getLayoutProperty('kart3d-route-position-marker', 'visibility') };
      v.setMarker({ element: el });
      v.seek(500);
      await new Promise((done) => setTimeout(done, 600));
      const again = { connected: el.isConnected };
      const count = document.querySelectorAll('.maplibregl-marker').length;
      v.destroy();
      await new Promise((done) => setTimeout(done, 300));
      return { before, during, cleared, again, count, mousedownListeners, destroyed: { connected: el.isConnected, cls: el.className, style: el.getAttribute('style'), html: el.innerHTML } };
    });
    check('host marker: placed, the element has MapLibre\'s marker classes and a transform, is on the map, and the round marker is not drawn', r.during.connected && /maplibregl-marker/.test(r.during.cls) && /transform/.test(r.during.style) && r.during.round === 'none', JSON.stringify(r.during));
    check('host marker: cleared, the element is off the map and exactly as the host made it (its classes, its own style, its content), and the round marker is back', !r.cleared.connected && r.cleared.cls === r.before.cls && r.cleared.style === r.before.style && r.cleared.html === r.before.html && r.cleared.round === 'visible', JSON.stringify({ before: r.before, cleared: r.cleared }));
    check('host marker: the same element can be given again, and there is one marker on the map', r.again.connected && r.count === 1, JSON.stringify({ again: r.again, count: r.count }));
    check('host marker: one MapLibre marker per element: given twice, it got one mousedown listener, not two (they would pile up for good)', r.mousedownListeners === 1, String(r.mousedownListeners));
    check('host marker: destroy() takes it off the map and gives it back as it was', !r.destroyed.connected && r.destroyed.cls === r.before.cls && r.destroyed.style === r.before.style && r.destroyed.html === r.before.html, JSON.stringify(r.destroyed));
    await noErrors('host marker (cleared, given again, destroyed): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- Without showAtStart: hidden before the first play and after stop(); in 2D, and with north up, the rotation is the course less the bearing.
  {
    const { browser, page, log } = await startMarker('marker=arrow');
    const pre = await arrowState(page);
    const told = await page.evaluate(() => window.kart3dDemo.firstFrames);
    check('host marker (no showAtStart): hidden before the first play, the round marker not drawn, and the host is told it is hidden', !!pre === false && told.length >= 1 && told.every((f) => f === null) && (await page.evaluate(() => window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'))) === 'none', JSON.stringify({ arrow: pre, told }));
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.setMode('2d'); v.seek(1200); v.setSpeed(2); v.play(); });
    await sleep(page, 4500);
    const flat = await arrowState(page);
    check('host marker: in 2D it is on the map, flat (no tilt) and turned to the course less the bearing', !!flat && flat.connected && flat.mode === '2d' && Math.abs(flat.rotateX ?? 0) < 0.5 && turnError(flat.rotateZ, flat.frame.course, flat.bearing) < 3, JSON.stringify({ rotateX: flat?.rotateX, rotateZ: flat?.rotateZ, course: flat?.frame?.course, heading: flat?.frame?.heading, bearing: flat?.bearing }));
    await page.screenshot({ path: join(OUT, '21-marker-2d.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.setNorthUp(true));
    await sleep(page, 3000);
    const nu = await arrowState(page);
    check('host marker: in 2D with north up the map stays north and the arrow turns to the route\'s course (rotation = course, bearing 0)', !!nu && Math.abs(nu.bearing) < 0.5 && turnError(nu.rotateZ, nu.frame.course, 0) < 3, JSON.stringify({ rotateZ: nu?.rotateZ, course: nu?.frame?.course, bearing: nu?.bearing }));
    await page.screenshot({ path: join(OUT, '21-marker-2d-north-up.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 1500);
    const post = await arrowState(page);
    check('host marker (no showAtStart): hidden after stop(), too', post === null || !post.connected, JSON.stringify(post));
    await noErrors('host marker (2D, north up, no showAtStart): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- The page turns it itself (turn: false): the viewer never rotates it.
  {
    const { browser, page, log } = await startMarker('marker=arrow&markerTurn=0');
    await page.evaluate(() => { window.kart3dDemo.viewer.setSpeed(2); window.kart3dDemo.viewer.play(); });
    await sleep(page, 4000);
    const s = await arrowState(page);
    const f = await page.evaluate(() => window.__frames.filter((x) => x !== null).at(-1));
    check('host marker (turn: false): the viewer does not turn it (its rotation is the map\'s alone: minus the bearing), and the frames still carry the course and the heading', !!s && s.connected && turnError(s.rotateZ, 0, s.bearing) < 1.5 && typeof f.heading === 'number' && typeof f.course === 'number', JSON.stringify({ rotateZ: s?.rotateZ, bearing: s?.bearing, heading: f?.heading }));
    await noErrors('host marker (turn: false): no page errors and no console errors', page, log);
    await browser.close();
  }
}

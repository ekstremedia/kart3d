// Run 22: a cursor the host moves (?cursor=1, `setCursor`): the second marker and the profile's tick (and the scrub bar's) in
// both themes, a distance, a snapped coordinate, a far one, a clamped one, 2D and 3D, while the flyover plays and with its
// camera let go (the camera exactly where it was), `stop()` and `setRoute()` clearing it, and with a host marker set.
import { join } from 'node:path';
import { OUT } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { settle } from './lib/page.mjs';
import { sleep, flyoverOf, readyWithRoute, profileBox, distanceToRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 22
console.log('\n== 22. A cursor the host moves: a second marker on the route and a tick on the profile, the camera and the playback untouched (real tiles) ==');
{
  // The demo's `?cursor=1` adds a strip with a slider under the map, outside the viewer: a host's own graph in miniature. The slider calls `setCursor`.
  const LIGHT_CURSOR = [124, 58, 237]; // #7c3aed
  const DARK_CURSOR = [183, 156, 255]; // #b79cff
  const CURSOR_LAYER = 'kart3d-route-cursor-marker';
  const CURSOR_SOURCE = 'kart3d-route-cursor';
  const cameraOf = (page) =>
    page.evaluate(() => { const m = window.kart3dDemo.viewer.map; const c = m.getCenter(); return JSON.stringify([c.lng, c.lat, m.getZoom(), m.getBearing(), m.getPitch(), m.getCenterElevation()]); });
  const cursorSource = (page) => page.evaluate((id) => window.kart3dDemo.viewer.map.getSource(id).serialize().data?.features?.map((f) => f.geometry.coordinates) ?? null, CURSOR_SOURCE);
  // How many pixels of the profile's canvas are in the cursor's colour, and where (their mean x, in CSS px from the canvas's left edge).
  const tickOf = (page, [r, g, b]) =>
    page.evaluate(([r, g, b]) => {
      const c = document.querySelector('.kart3d-profile canvas');
      if (!c || c.hidden) return { n: -1, x: null };
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const dpr = c.width / c.clientWidth;
      let n = 0, sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 200 && Math.abs(d[i] - r) < 14 && Math.abs(d[i + 1] - g) < 14 && Math.abs(d[i + 2] - b) < 14) { n++; sum += ((i / 4) % c.width) / dpr; }
      }
      return { n, x: n ? sum / n : null };
    }, [r, g, b]);
  /** Rendered features of the cursor layer at the projected place (so: drawn by the map, in view). */
  const renderedAt = (page, [lon, lat]) =>
    page.evaluate(([lon, lat, layer]) => { const m = window.kart3dDemo.viewer.map; const p = m.project([lon, lat]); return m.queryRenderedFeatures([[p.x - 12, p.y - 12], [p.x + 12, p.y + 12]], { layers: [layer] }).length; }, [lon, lat, CURSOR_LAYER]);
  const paintOf = (page, name) => page.evaluate(([layer, name]) => window.kart3dDemo.viewer.map.getPaintProperty(layer, name), [CURSOR_LAYER, name]);

  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light&cursor=1`);
    await readyWithRoute(page);
    const fly = await flyoverOf(page);
    const L = fly.length_m;
    const barShown = await page.evaluate(() => !document.getElementById('demo-cursor-bar').hidden);
    check('cursor: the demo\'s cursor strip (?cursor=1) is there, outside the viewer, with its slider', barShown && (await page.evaluate(() => !document.getElementById('map').contains(document.getElementById('demo-cursor')))), '');
    check('cursor: nothing is drawn before one is set (an empty layer and no tick)', ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, JSON.stringify(await cursorSource(page)));

    // ---- 3D, the flyover idle: a distance puts the marker on the route and a tick on the profile; the camera and the playhead stay.
    await settle(page);
    await page.evaluate(() => { window.__moves = 0; window.kart3dDemo.viewer.map.on('movestart', () => window.__moves++); window.__prog = 0; window.kart3dDemo.viewer.on('progress', () => window.__prog++); });
    const camBefore = await cameraOf(page);
    const progBefore = await page.evaluate(() => window.__prog);
    await page.evaluate((d) => window.kart3dDemo.viewer.setCursor({ distance: d }), L * 0.4);
    await sleep(page, 700);
    const c1 = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    const src1 = await cursorSource(page);
    check('cursor: a distance draws the marker at that distance on the route (a point of the cursor layer\'s source, on the route)', c1 !== null && Math.abs(c1.distance - L * 0.4) < 0.5 && src1?.length === 1 && Math.abs(src1[0][0] - c1.position[0]) < 1e-9 && (await distanceToRoute(page, c1.position)) < 15, JSON.stringify({ c1, src1 }));
    check('cursor: the map draws it (a rendered feature of its layer at its place) in the light theme\'s violet with a white ring', (await renderedAt(page, c1.position)) >= 1 && (await paintOf(page, 'circle-color')) === '#7c3aed' && (await paintOf(page, 'circle-stroke-color')) === '#ffffff', `${await renderedAt(page, c1.position)} ${await paintOf(page, 'circle-color')}`);
    const box = await profileBox(page);
    const tick = await tickOf(page, LIGHT_CURSOR);
    check('cursor: the profile has a tick in the same violet at that distance', tick.n > 10 && tick.x !== null && Math.abs(tick.x - (box.xAt(c1.distance) - box.box.x)) < 2.5, JSON.stringify({ tick, expected: box.xAt(c1.distance) - box.box.x }));
    const after1 = { cam: await cameraOf(page), moves: await page.evaluate(() => window.__moves), fly: await flyoverOf(page), prog: await page.evaluate(() => window.__prog) };
    check('cursor: the camera did not move (no movestart, the same centre, zoom, bearing, pitch and height) and the playhead and playback are as they were', after1.cam === camBefore && after1.moves === 0 && after1.fly.progress_m === fly.progress_m && after1.fly.playing === false && after1.prog === progBefore, JSON.stringify({ camBefore, cam: after1.cam, moves: after1.moves, progress: after1.fly.progress_m, events: after1.prog - progBefore }));
    await page.screenshot({ path: join(OUT, '22-cursor-3d-light.png') });

    // ---- It is different from the position marker: seek puts the playhead's marker elsewhere, and both are on the map.
    await page.evaluate((d) => window.kart3dDemo.viewer.seek(d), c1.distance - 120); // 120 m behind the cursor, so both are in view
    await sleep(page, 1500);
    const both = await page.evaluate(() => {
      const m = window.kart3dDemo.viewer.map;
      const f = window.kart3dDemo.viewer.getFlyover();
      const cursor = window.kart3dDemo.viewer.getCursor().position;
      const apart = Math.hypot((f.position[0] - cursor[0]) * 111195 * Math.cos((cursor[1] * Math.PI) / 180), (f.position[1] - cursor[1]) * 111195);
      return { apart, positionColour: m.getPaintProperty('kart3d-route-position-marker', 'circle-color'), cursorColour: m.getPaintProperty('kart3d-route-cursor-marker', 'circle-color'), cursor };
    });
    check('cursor: with the playhead 120 m away there are two markers, in different colours, and the cursor is still where the host put it', (await renderedAt(page, c1.position)) >= 1 && both.positionColour !== both.cursorColour && Math.abs(both.cursor[0] - c1.position[0]) < 1e-12 && both.apart > 90 && both.apart < 150, JSON.stringify(both));
    await page.screenshot({ path: join(OUT, '22-cursor-and-playhead.png') });

    // ---- The dark theme recolours both, and keeps the cursor.
    await page.evaluate(() => window.kart3dDemo.viewer.setTheme('dark'));
    await sleep(page, 900);
    const dark = await tickOf(page, DARK_CURSOR);
    check('cursor: in the dark theme the marker and the tick are the dark theme\'s violet, and the light one is gone', (await paintOf(page, 'circle-color')) === '#b79cff' && dark.n > 10 && (await tickOf(page, LIGHT_CURSOR)).n === 0 && (await page.evaluate(() => window.kart3dDemo.viewer.getCursor().distance)) === c1.distance, JSON.stringify({ dark, paint: await paintOf(page, 'circle-color') }));
    await page.screenshot({ path: join(OUT, '22-cursor-3d-dark.png') });

    // ---- The slim scrub bar has the tick where the graph is hidden.
    await page.locator('.kart3d-profile-toggle').click();
    await sleep(page, 500);
    const bar = await page.evaluate(() => { const t = document.querySelector('.kart3d-scrub-cursor'); const track = document.querySelector('.kart3d-scrub-track'); const a = t.getBoundingClientRect(), b = track.getBoundingClientRect(); return { hidden: t.hidden, shown: a.width > 0, x: (a.x + a.width / 2 - b.x) / b.width, bg: getComputedStyle(t).backgroundColor, ariaHidden: t.getAttribute('aria-hidden') }; });
    check('cursor: with the graph hidden the scrub bar has the tick at the same fraction, in the same colour, and it is not read out', !bar.hidden && bar.shown && Math.abs(bar.x - c1.distance / L) < 0.01 && bar.bg === 'rgb(183, 156, 255)' && bar.ariaHidden === 'true', JSON.stringify(bar));
    await page.screenshot({ path: join(OUT, '22-cursor-scrub-bar.png') });
    await page.locator('.kart3d-profile-toggle').click();
    await sleep(page, 400);
    await page.evaluate(() => window.kart3dDemo.viewer.setTheme('light'));
    await sleep(page, 600);

    // ---- The host's slider: a drag of it moves the cursor and nothing else.
    await page.evaluate(() => { window.kart3dDemo.viewer.seek(0); });
    await sleep(page, 700);
    await settle(page);
    const camSlider = await cameraOf(page);
    await page.locator('#demo-cursor').fill('750');
    await sleep(page, 700);
    const sc = await page.evaluate(() => ({ c: window.kart3dDemo.viewer.getCursor(), out: document.getElementById('demo-cursor-out').textContent, moves: window.__moves }));
    check('cursor: the host\'s slider moves it (75 % of the route), says where in its own readout, and the camera does not move', !!sc.c && Math.abs(sc.c.distance - L * 0.75) < 1 && sc.out === `${Math.round(sc.c.distance)} m` && (await cameraOf(page)) === camSlider, JSON.stringify({ c: sc.c, out: sc.out }));
    await page.locator('#demo-cursor-clear').click();
    await sleep(page, 400);
    check('cursor: the host\'s «Fjern» removes it from the map and the profile', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, JSON.stringify(await cursorSource(page)));

    // ---- A coordinate beside the route is snapped to it; one far away draws nothing and clears. (The whole route in view first: stop() fits it.)
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 2000);
    await settle(page);
    const near = await page.evaluate(() => { const r = window.kart3dDemo.viewer.getRoute(); const c = r.segments[0].coords[Math.floor(r.segments[0].coords.length / 2)]; return [c[0] + 40 / (111195 * Math.cos((c[1] * Math.PI) / 180)), c[1]]; });
    await page.evaluate((p) => window.kart3dDemo.viewer.setCursor(p), near);
    await sleep(page, 400);
    const snapped = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    check('cursor: a [lon, lat] 40 m beside the route is snapped onto it', !!snapped && (await distanceToRoute(page, snapped.position)) < 12 && (await renderedAt(page, snapped.position)) >= 1, JSON.stringify({ near, snapped }));
    await page.evaluate(([lon, lat]) => window.kart3dDemo.viewer.setCursor([lon + 0.05, lat + 0.05]), near);
    await sleep(page, 400);
    check('cursor: a coordinate far from the route draws nothing and clears the cursor that was there', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0, JSON.stringify(await cursorSource(page)));
    const beyond = await page.evaluate((l) => { const v = window.kart3dDemo.viewer; v.setCursor({ distance: l * 5 }); const a = v.getCursor().distance; v.setCursor({ distance: -100 }); return [a, v.getCursor().distance]; }, L);
    check('cursor: a distance beyond the route clamps to its end, a negative one to its start', Math.abs(beyond[0] - L) < 1 && beyond[1] === 0, JSON.stringify(beyond));

    // ---- 2D.
    await page.evaluate((d) => { const v = window.kart3dDemo.viewer; v.setMode('2d'); v.setCursor({ distance: d }); }, L * 0.6);
    await sleep(page, 2500);
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1800);
    const c2 = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    check('cursor: in 2D it is drawn too', (await renderedAt(page, c2.position)) >= 1 && (await tickOf(page, LIGHT_CURSOR)).n > 10, JSON.stringify(c2));
    await page.screenshot({ path: join(OUT, '22-cursor-2d.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.setMode('3d'));
    await sleep(page, 2500);
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 1800);
    check('cursor: and survives 2D to 3D', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor()))?.distance === c2.distance && (await renderedAt(page, c2.position)) >= 1, '');

    // ---- While it plays.
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.seek(0); v.setSpeed(2); v.play(); });
    await sleep(page, 3000); // past the ease to the flyover's first camera
    const p0 = (await flyoverOf(page)).progress_m;
    await page.evaluate((d) => { let n = 0; window.__t = setInterval(() => { window.kart3dDemo.viewer.setCursor({ distance: d + (n++ % 40) * 5 }); }, 16); }, L * 0.5);
    await sleep(page, 1500);
    await page.evaluate(() => clearInterval(window.__t));
    const f1 = await flyoverOf(page);
    const cp = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    check('cursor: moved 60 times a second while the flyover plays, the playback goes on (still playing, still following, the playhead advancing) and the cursor is where it was last put', f1.playing && f1.following && f1.progress_m > p0 + 20 && !!cp && cp.distance >= L * 0.5 && ((await cursorSource(page))?.length ?? 0) === 1, JSON.stringify({ p0, p1: f1.progress_m, cp }));
    await page.screenshot({ path: join(OUT, '22-cursor-during-play.png') });
    // Held still while the flyover plays and the playhead runs past.
    await page.evaluate((d) => window.kart3dDemo.viewer.setCursor({ distance: d }), L * 0.8);
    const held = await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()));
    await sleep(page, 1500);
    check('cursor: while it plays the cursor stays where the host put it, not at the playhead', (await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()))) === held && ((await cursorSource(page))?.length ?? 0) === 1, held);

    // ---- The camera let go: the flyover plays on, the cursor moves, and nothing touches the camera.
    await page.evaluate(() => window.kart3dDemo.viewer.fitRoute());
    await sleep(page, 2500);
    await settle(page);
    await page.evaluate(() => { window.__moves = 0; });
    const camDetached = await cameraOf(page);
    const fd = await flyoverOf(page);
    await page.evaluate((d) => { let n = 0; window.__t = setInterval(() => { window.kart3dDemo.viewer.setCursor({ distance: d + (n++ % 60) * 10 }); }, 16); }, L * 0.3);
    await sleep(page, 1500);
    await page.evaluate(() => clearInterval(window.__t));
    const fd2 = await flyoverOf(page);
    check('cursor: with the camera let go the flyover plays on, the cursor moves, and the camera is exactly where it was (no movestart, the same centre, zoom, bearing, pitch and height)', fd.following === false && fd2.following === false && fd2.playing && fd2.progress_m > fd.progress_m + 20 && (await cameraOf(page)) === camDetached && (await page.evaluate(() => window.__moves)) === 0, JSON.stringify({ following: fd2.following, moves: await page.evaluate(() => window.__moves) }));
    await page.screenshot({ path: join(OUT, '22-cursor-detached.png') });
    await page.evaluate(() => window.kart3dDemo.viewer.pause());
    await sleep(page, 400);
    const camPaused = await cameraOf(page);
    const cpaused = await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()));
    await sleep(page, 600);
    check('cursor: pausing leaves it where it is', (await page.evaluate(() => JSON.stringify(window.kart3dDemo.viewer.getCursor()))) === cpaused && (await cameraOf(page)) === camPaused, cpaused);

    // ---- stop() and setRoute() clear it.
    await page.evaluate(() => window.kart3dDemo.viewer.stop());
    await sleep(page, 1200);
    check('cursor: stop() clears it from the map and the profile', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, '');
    await page.evaluate(() => window.kart3dDemo.viewer.setCursor({ distance: 500 }));
    await page.evaluate(() => { const v = window.kart3dDemo.viewer; v.setRoute(v.getRoute()); });
    await sleep(page, 1200);
    check('cursor: setRoute() clears it, too', (await page.evaluate(() => window.kart3dDemo.viewer.getCursor())) === null && ((await cursorSource(page)) ?? []).length === 0 && (await tickOf(page, LIGHT_CURSOR)).n === 0, '');
    check('cursor: a wrong value is a TypeError and the viewer goes on', await page.evaluate(() => { try { window.kart3dDemo.viewer.setCursor('5'); return false; } catch (e) { return e instanceof TypeError; } }), '');
    await noErrors('cursor (3D, 2D, light, dark, playing, detached): no page errors and no console errors', page, log);
    await browser.close();
  }

  // ---- With a host marker of the page's own set: the cursor is a layer of the map and is drawn regardless.
  {
    const { browser, page, log } = await startPage({}, `${URL_}?theme=light&cursor=1&marker=arrow&markerStart=1`);
    await readyWithRoute(page);
    const L = (await flyoverOf(page)).length_m;
    await page.evaluate((d) => window.kart3dDemo.viewer.setCursor({ distance: d }), L * 0.5);
    await sleep(page, 800);
    const c = await page.evaluate(() => window.kart3dDemo.viewer.getCursor());
    const s = await page.evaluate(() => ({ arrow: !!document.querySelector('[data-demo-arrow]')?.isConnected, round: window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-position-marker', 'visibility'), cursorVisibility: window.kart3dDemo.viewer.map.getLayoutProperty('kart3d-route-cursor-marker', 'visibility') }));
    check('cursor: with the page\'s own arrow as the marker (the round one hidden) the cursor is still drawn, and the arrow is still on the map', !!c && s.arrow && s.round === 'none' && s.cursorVisibility !== 'none' && (await renderedAt(page, c.position)) >= 1 && (await tickOf(page, LIGHT_CURSOR)).n > 10, JSON.stringify(s));
    await page.screenshot({ path: join(OUT, '22-cursor-with-arrow.png') });
    await noErrors('cursor (with a host marker): no page errors and no console errors', page, log);
    await browser.close();
  }
}

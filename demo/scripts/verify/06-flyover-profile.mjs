// Run 6: the flyover and the elevation profile.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { here, OUT, V, MAP } from './lib/env.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { settle, chooseSpeed, dropFile, waitNewRoute } from './lib/page.mjs';
import { introspect, routeInView, creditsOk } from './lib/probes.mjs';
import { sleep, flyoverOf, SCRUB_PAD, readyWithRoute, measureRate, profileBox, distanceToRoute, startCamSampler, stopCamSampler } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 6
console.log('\n== 6. The flyover and the elevation profile (real tiles) ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  await page.evaluate(`window.__prog = []; ${V}.on('progress', (p) => window.__prog.push(p))`);
  const fly = await flyoverOf(page);
  check('the viewer opens still, on the whole route: not playing, progress 0, 5 km that take 80 s at 1x, foot preset', !fly.playing && fly.progress_m === 0 && Math.abs(fly.length_m - 5000) < 80 && Math.abs(fly.duration_s - 80) < 1 && fly.preset === 'foot' && fly.following === true, JSON.stringify(fly));
  check('opening still: the whole route is in view and the camera is at the 3D start tilt', (await routeInView(page)) && Math.abs((await introspect(page)).pitch - 60) < 1.5);

  // The profile: ONE height source. The example route has no heights, so it comes from the terrain tiles.
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  const prof = await page.evaluate(`(() => { const p = ${V}.getProfile(); const r = ${V}.getRoute();
    const all = r.segments.every((s) => s.coords.every((c) => typeof c[2] === 'number'));
    return { status: p.status, source: p.data.source, expected: all ? 'route' : 'terrain', n: p.data.distances_m.length, min: p.data.min_m, max: p.data.max_m, breaks: p.data.heights_m.filter((h) => h === null).length }; })()`);
  check('profile: ready, from ONE source (the route\'s own heights if every point has one, else the terrain tiles), no break on one segment', prof.status === 'ready' && prof.source === prof.expected && prof.breaks === 0 && prof.n > 100, JSON.stringify(prof));
  const pbox = await page.locator('.kart3d-profile canvas').boundingBox();
  const drawn = await page.evaluate(() => { const c = document.querySelector('.kart3d-profile canvas'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++; return ink; });
  check('profile: a canvas under the map with a line drawn on it, and the slider role with a value', !!pbox && pbox.width > 300 && pbox.height > 40 && drawn > 500 && (await page.locator('.kart3d-profile[role=slider][aria-valuemax]').count()) === 1, `box ${pbox && Math.round(pbox.width)}x${pbox && Math.round(pbox.height)}, ${drawn} inked pixels`);
  const credits0 = await creditsOk(page);
  check('credits still visible and not covered with the profile and the flyover buttons on screen', credits0.ok, credits0.text);

  // The terrain tiles the profile reads agree with the heights the map itself shows (the Terrarium decode is right).
  const agree = await page.evaluate(`(async () => {
    const v = ${V}; const p = v.getProfile().data; const diffs = [];
    for (const f of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) {
      const d = f * p.length_m; v.seek(d);
      await new Promise((r) => setTimeout(r, 700));
      const pos = v.getFlyover().position; const g = v.map.queryTerrainElevation(pos);
      let i = 0; while (i < p.distances_m.length - 1 && p.distances_m[i] < d) i++;
      if (g != null && p.heights_m[i] != null) diffs.push(Math.abs(g - p.heights_m[i]));
    }
    v.stop(); return diffs;
  })()`);
  const maxDiff = Math.max(0, ...agree);
  check('profile heights (read from the tiles) match the map\'s own terrain heights within 12 m at 6 places', agree.length >= 5 && maxDiff < 12, `max ${maxDiff.toFixed(1)} m over ${agree.length}: ${agree.map((x) => x.toFixed(1)).join(' ')}`);
  await settle(page).catch(() => {});

  await startCamSampler(page);

  // Play.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await page.waitForFunction(`${V}.getFlyover().playing`, null, { timeout: 5000 });
  check('«Spill av» plays, and the same button now says «Pause»', (await page.getByRole('button', { name: 'Pause', exact: true }).count()) === 1);
  await sleep(page, 2500);
  await page.screenshot({ path: join(OUT, '11-flyover-2s.png') });
  await page.evaluate('window.__prog.length = 0');
  const m1 = (await flyoverOf(page)).progress_m;
  await sleep(page, 4500);
  const f2 = await flyoverOf(page);
  check('play moves the camera along the route: progress grows at about 62 m/s (5 km in 80 s)', f2.progress_m - m1 > 200 && f2.progress_m - m1 < 350, `${m1.toFixed(0)} -> ${f2.progress_m.toFixed(0)} m in 4.5 s`);
  const near = await distanceToRoute(page, f2.position);
  check('the playhead is on the route line (nearest route vertex within 25 m)', near < 25, `${near.toFixed(1)} m`);
  const cam = await page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); const f = ${V}.getFlyover(); return { centreOff: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), pitch: m.getPitch(), terrain: !!m.getTerrain() }; })()`);
  check('the camera looks at the playhead, tilted, over terrain', cam.centreOff < 40 && cam.pitch > 50 && cam.pitch < 75 && cam.terrain, JSON.stringify(cam));
  const cams = await page.evaluate('window.__cam.filter((s) => s.playing)');
  // A reading of 0 or null is the map saying "not loaded" (MapLibre answers 0 for a tile it does not have): no evidence either way.
  const real = cams.filter((s) => s.ground != null && s.ground !== 0);
  const clearances = real.map((s) => s.alt - s.ground);
  const agreement = cams.filter((s) => s.claimed != null).map((s) => Math.abs(s.alt - s.claimed)).sort((a, b) => a - b);
  const medianAgreement = agreement.length ? agreement[Math.floor(agreement.length / 2)] : Infinity;
  check('the sampler is trustworthy: the camera height it works out from the map\'s own state agrees with the height the flyover asked for (median within 30 m)', agreement.length >= 20 && medianAgreement < 30, `median ${medianAgreement.toFixed(1)} m over ${agreement.length} samples`);
  check('the camera is never under the terrain: sampled during the flight, at least 25 m above the map\'s own height under the camera (the foot preset asks for 30)', real.length >= 20 && Math.min(...clearances) >= 25, `min ${Math.min(...clearances).toFixed(1)} m over ${real.length} real readings (of ${cams.length} samples; zero and null readings skipped)`);
  check('the camera sits about 350 m behind the playhead (the foot preset), seen from the map\'s own state', cams.length >= 20 && cams.filter((s) => Math.abs(s.back - 350) < 60).length >= cams.length * 0.8, `median back ${cams.map((s) => s.back).sort((a, b) => a - b)[Math.floor(cams.length / 2)]?.toFixed(0)} m`);
  await stopCamSampler(page);
  const v1 = Number(await page.locator('.kart3d-profile').getAttribute('aria-valuenow'));
  await sleep(page, 1500);
  const v2 = Number(await page.locator('.kart3d-profile').getAttribute('aria-valuenow'));
  check('the profile marker follows the flyover (the slider value grows)', v2 > v1 + 50, `${v1} -> ${v2}`);

  // Pause and resume.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pa = await flyoverOf(page);
  await sleep(page, 1200);
  const pb = await flyoverOf(page);
  check('pause keeps the progress (does not move for 1.2 s), and the button says «Spill av» again', !pa.playing && Math.abs(pb.progress_m - pa.progress_m) < 0.5 && (await page.getByRole('button', { name: 'Spill av', exact: true }).count()) === 1, `${pa.progress_m.toFixed(1)} -> ${pb.progress_m.toFixed(1)}`);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2500);
  const pc = await flyoverOf(page);
  check('resume continues from the same metre, not from zero', pc.playing && pc.progress_m > pa.progress_m + 75 && pc.progress_m < pa.progress_m + 250, `${pa.progress_m.toFixed(0)} -> ${pc.progress_m.toFixed(0)}`);

  // Speeds.
  const rates = {};
  for (const speed of [0.5, 1, 2, 4, 8]) {
    await chooseSpeed(page, speed);
    await page.evaluate(`${V}.seek(300)`);
    await sleep(page, 400);
    rates[speed] = await measureRate(page, 2000);
  }
  const base = 5000 / 80;
  check('each speed changes the rate: 0.5x, 1x, 2x, 4x and 8x are 31, 62, 125, 250 and 500 m/s within 20 %', [0.5, 1, 2, 4, 8].every((sp) => Math.abs(rates[sp] / (base * sp) - 1) < 0.2), Object.entries(rates).map(([k, r]) => `${k}x=${r.toFixed(0)}`).join(' '));
  check('speed ratios: 8x is about 16 times 0.5x', rates[8] / rates[0.5] > 12.8 && rates[8] / rates[0.5] < 19.2, (rates[8] / rates[0.5]).toFixed(2));
  await chooseSpeed(page, 1);
  const cont = await page.evaluate(`(() => { const v = ${V}; v.seek(1000); const a = v.getFlyover().progress_m; v.setSpeed(4); const b = v.getFlyover().progress_m; v.setSpeed(1); return [a, b, v.getFlyover().progress_m]; })()`);
  check('changing speed mid-flight keeps the position (no jump)', Math.abs(cont[1] - cont[0]) < 1 && Math.abs(cont[2] - cont[1]) < 1, `${cont.join(' ')} (a change of rate would show as a jump of metres; the 0.1 m is the frame's own time)`);

  // Stop.
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();
  await settle(page).catch(() => {});
  const st = await flyoverOf(page);
  const stCam = await introspect(page);
  const markers = await page.evaluate(`({ pos: ${MAP}.getSource('kart3d-route-position').serialize().data.features.length, walked: ${MAP}.getSource('kart3d-route-walked').serialize().data.features.length })`);
  check('stop returns to 0, not playing, the marker and the walked line cleared', st.progress_m === 0 && !st.playing && markers.pos === 0 && markers.walked === 0, JSON.stringify({ st: st.progress_m, ...markers }));
  check('stop returns to the whole-route view: route in view, north up, 3D tilt', (await routeInView(page)) && Math.abs(stCam.bearing) < 2 && Math.abs(stCam.pitch - 60) < 1.5, `bearing ${stCam.bearing.toFixed(1)} pitch ${stCam.pitch.toFixed(1)}`);

  // Free look: a mouse drag on the map lets go of the camera and the flyover plays on; «Følg» brings the camera back, with no stop.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 3000);
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 300);
  const mp = await flyoverOf(page);
  const followBtn = page.getByRole('button', { name: 'Følg', exact: true });
  check('a drag on the map does not pause the flyover: it plays on with the camera let go, and shows «Følg»', mp.playing && mp.following === false && (await followBtn.isVisible()), JSON.stringify({ playing: mp.playing, following: mp.following }));
  const centreAt = () => page.evaluate(`(() => { const c = ${MAP}.getCenter(); return [c.lng, c.lat]; })()`);
  const metresBetween = (a, b) => Math.hypot((a[0] - b[0]) * 111195 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111195);
  const detachedCentre = await centreAt();
  await sleep(page, 1500);
  const mq = await flyoverOf(page);
  check('while the camera is let go the playhead keeps its rate (about 62 m/s at 1x) and the marker moves', mq.playing && mq.progress_m > mp.progress_m + 60 && mq.position[1] !== mp.position[1], `${mp.progress_m.toFixed(0)} -> ${mq.progress_m.toFixed(0)}`);
  check('and the flyover does not touch the camera: the centre is where the drag left it', metresBetween(detachedCentre, await centreAt()) < 1, `${metresBetween(detachedCentre, await centreAt()).toFixed(2)} m`);
  await page.screenshot({ path: join(OUT, '12-after-manual.png') });

  // «Følg»: the camera comes back to the marker in about a second while the playhead goes on, and no frame jumps.
  const markerFromCentre = async () => metresBetween(await centreAt(), (await flyoverOf(page)).position);
  const away = await markerFromCentre();
  const trackP = page.evaluate(`new Promise((resolve) => { const out = []; const t0 = performance.now(); const m = ${MAP}; const tick = () => { const c = m.getCenter(); out.push([performance.now(), c.lng, c.lat]); if (performance.now() - t0 < 2200) requestAnimationFrame(tick); else resolve(out); }; requestAnimationFrame(tick); })`);
  const beforeFollow = await flyoverOf(page);
  await followBtn.click();
  await sleep(page, 350);
  const fp = await flyoverOf(page);
  check('«Følg» does not hold the playhead: it has moved on 350 ms later, and the flyover is following', fp.playing && fp.following === true && fp.progress_m > beforeFollow.progress_m + 10, `${beforeFollow.progress_m.toFixed(1)} -> ${fp.progress_m.toFixed(1)}`);
  const track = await trackP;
  const steps = track.slice(1).map((t, i) => metresBetween([track[i][1], track[i][2]], [t[1], t[2]]));
  const stepLimit = away * 0.1 + 8; // a smoothstep blend moves at most about 3 % of the way a frame; the marker itself, a metre or two
  check(`the camera is back on the marker after the blend (${away.toFixed(0)} m away to ${(await markerFromCentre()).toFixed(0)} m)`, (await markerFromCentre()) < 25 && !(await followBtn.isVisible()), `${(await markerFromCentre()).toFixed(1)} m`);
  check(`no frame of the way back jumps: the largest step is ${Math.max(...steps).toFixed(1)} m, under ${stepLimit.toFixed(0)} m`, Math.max(...steps) < stepLimit, `frames ${steps.length}`);
  check('the flyover went on all through it', (await flyoverOf(page)).progress_m > fp.progress_m + 60);

  // A wheel zoom while the camera follows is the follow distance: the camera is not let go, there is no «Følg», the rail has a reset.
  const resetBtn = page.getByRole('button', { name: 'Tilbakestill kameraavstand', exact: true });
  check('before any zoom the reset of the camera distance is not shown', (await flyoverOf(page)).zoomOffset === 0 && !(await resetBtn.isVisible()));
  await page.mouse.move(640, 330);
  await page.mouse.wheel(0, -300);
  await sleep(page, 1500);
  const wheeled = await flyoverOf(page);
  check('a mouse wheel zoom on the map keeps the camera on the flyover: it plays on, follows, shows no «Følg», and the distance is closer', wheeled.playing && wheeled.following === true && wheeled.zoomOffset > 0.2 && !(await followBtn.isVisible()), JSON.stringify({ playing: wheeled.playing, following: wheeled.following, zoomOffset: wheeled.zoomOffset }));
  check('the rail shows the reset while the distance is not the preset\'s', await resetBtn.isVisible());
  // A drag lets go as ever, and «Følg» comes back at the distance that was chosen.
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 360, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 400);
  const dragged = await flyoverOf(page);
  check('a drag after a zoom lets go of the camera, and the chosen distance is kept', dragged.following === false && dragged.zoomOffset === wheeled.zoomOffset && (await followBtn.isVisible()), JSON.stringify({ following: dragged.following, zoomOffset: dragged.zoomOffset }));
  await followBtn.click();
  await sleep(page, 2500);
  const refollowed = await flyoverOf(page);
  check('«Følg» again: following at the chosen distance, and the pill is gone', refollowed.following === true && refollowed.zoomOffset === wheeled.zoomOffset && !(await followBtn.isVisible()), JSON.stringify({ zoomOffset: refollowed.zoomOffset }));
  await resetBtn.click();
  await sleep(page, 1200);
  check('the reset puts the distance back to the preset\'s own, and goes away', (await flyoverOf(page)).zoomOffset === 0 && (await flyoverOf(page)).following === true && !(await resetBtn.isVisible()));

  // Pause, move the map, play: nothing plays on the move, and the next play eases back to the rig (the playhead held for the ease) and follows.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.mouse.move(640, 330);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 6 });
  await page.mouse.up();
  await sleep(page, 300);
  const pm = await flyoverOf(page);
  check('a drag while paused plays nothing and detaches the camera, with no «Følg» (nothing is playing)', !pm.playing && pm.following === false && !(await followBtn.isVisible()), JSON.stringify({ playing: pm.playing, following: pm.following }));
  const pausedAway = await markerFromCentre();
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 350);
  const pe = await flyoverOf(page);
  check('play after it eases back first: following again, the playhead still at the same metre 350 ms later', pe.playing && pe.following === true && Math.abs(pe.progress_m - pm.progress_m) < 1, `${pm.progress_m.toFixed(1)} -> ${pe.progress_m.toFixed(1)}`);
  await sleep(page, 1800);
  const pf = await flyoverOf(page);
  check(`then it plays on with the camera on the marker again (${pausedAway.toFixed(0)} m away to ${(await markerFromCentre()).toFixed(0)} m)`, pf.playing && pf.progress_m > pm.progress_m + 50 && (await markerFromCentre()) < 25, `${pm.progress_m.toFixed(0)} -> ${pf.progress_m.toFixed(0)}`);

  // The profile is the timeline: a tap seeks, a drag scrubs, the keys step.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  let pb2 = await profileBox(page);
  await page.mouse.click(pb2.xAt(pb2.length * 0.5), pb2.y);
  await sleep(page, 400);
  const tap = await flyoverOf(page);
  const tapCentre = await page.evaluate(`(() => { const c = ${MAP}.getCenter(); const f = ${V}.getFlyover(); return Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195); })()`);
  check('a click on the profile at 50 % moves the playhead there, and the camera with it', Math.abs(tap.progress_m - pb2.length * 0.5) < pb2.length * 0.012 && tapCentre < 60 && !tap.playing, `${tap.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m, camera ${tapCentre.toFixed(0)} m off`);
  await page.screenshot({ path: join(OUT, '13-profile-seek.png') });
  await page.mouse.move(pb2.xAt(pb2.length * 0.2), pb2.y);
  await page.mouse.down();
  await page.mouse.move(pb2.xAt(pb2.length * 0.45), pb2.y, { steps: 8 });
  await page.mouse.move(pb2.xAt(pb2.length * 0.7), pb2.y, { steps: 8 });
  await page.mouse.up();
  await sleep(page, 300);
  const drag = await flyoverOf(page);
  check('a drag on the profile from 20 % to 70 % ends at 70 %, and stays paused if it was paused', Math.abs(drag.progress_m - pb2.length * 0.7) < pb2.length * 0.012 && !drag.playing, `${drag.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m`);
  // While playing: the drag pauses, then it plays on from where the pointer was lifted.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1200);
  await page.mouse.move(pb2.xAt(pb2.length * 0.3), pb2.y);
  await page.mouse.down();
  const during = await (async () => { await page.mouse.move(pb2.xAt(pb2.length * 0.35), pb2.y, { steps: 5 }); const a = (await flyoverOf(page)); await sleep(page, 500); const b = await flyoverOf(page); return { a, b }; })();
  await page.mouse.up();
  await sleep(page, 1200);
  const after = await flyoverOf(page);
  check('while dragging the flyover is paused (the playhead sits under the finger), and after the drag it plays on from there', !during.a.playing && Math.abs(during.b.progress_m - during.a.progress_m) < 0.5 && Math.abs(during.a.progress_m - pb2.length * 0.35) < pb2.length * 0.012 && after.playing && after.progress_m > during.a.progress_m + 50, `${during.a.progress_m.toFixed(0)} -> ${after.progress_m.toFixed(0)}`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.locator('.kart3d-profile').focus();
  const k0 = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('ArrowRight');
  await sleep(page, 150);
  const k1 = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('Home');
  await sleep(page, 150);
  const k2 = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('End');
  await sleep(page, 150);
  const k3 = await flyoverOf(page);
  check('keyboard on the profile: ArrowRight steps 1 %, Home goes to the start, End to the end', Math.abs(k1 - k0 - pb2.length * 0.01) < 1 && k2 === 0 && Math.abs(k3.progress_m - pb2.length) < 1 && !k3.playing, `${k0.toFixed(0)} +> ${k1.toFixed(0)}, Home ${k2}, End ${k3.progress_m.toFixed(0)}`);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // The readout: a mouse over the profile says the distance and the height there, and does not seek.
  const hoverFrom = (await flyoverOf(page)).progress_m;
  await page.mouse.move(pb2.xAt(pb2.length * 0.3), pb2.y);
  await sleep(page, 200);
  const readoutBox = page.locator('.kart3d-profile-readout');
  const readoutText = (await readoutBox.isVisible()) ? (await readoutBox.innerText()).trim() : '';
  check('hovering the profile with a mouse shows a readout of the distance and the height there (a comma, no time), and does not move the playhead', /^\d+(,\d)? km · -?\d+ m$/.test(readoutText) && (await flyoverOf(page)).progress_m === hoverFrom, JSON.stringify(readoutText));
  await page.mouse.move(5, 5);
  await sleep(page, 200);
  check('...and the readout goes when the pointer leaves', !(await readoutBox.isVisible()));
  const valueText = (await page.locator('.kart3d-profile').getAttribute('aria-valuetext')) ?? '';
  check('the slider\'s value text carries the height, with the Norwegian decimal comma', /^\d+(,\d)? km \/ \d+(,\d)? km, høyde -?\d+ m$/.test(valueText), valueText);

  // The toggle: the graph goes, the scrub bar stays, and it seeks like the graph. Exactly one slider all along.
  const hideButton = page.getByRole('button', { name: 'Skjul høydeprofil', exact: true });
  check('the profile is shown by default: its button says so (aria-expanded true) and there is one slider', (await hideButton.getAttribute('aria-expanded')) === 'true' && (await page.getByRole('slider').count()) === 1 && (await page.locator('.kart3d-profile canvas').isVisible()));
  const dockShown = (await page.locator('.kart3d-dock').boundingBox()).height;
  await hideButton.click();
  const showButton = page.getByRole('button', { name: 'Vis høydeprofil', exact: true });
  await sleep(page, 200);
  const dockHidden = (await page.locator('.kart3d-dock').boundingBox()).height;
  check('hidden: the button says so (aria-expanded false), the graph is gone, one slider (the scrub bar) is left, and the dock is lower', (await showButton.getAttribute('aria-expanded')) === 'false' && !(await page.locator('.kart3d-profile canvas').isVisible()) && (await page.getByRole('slider').count()) === 1 && (await page.getByRole('slider', { name: 'Posisjon langs ruta' }).count()) === 1 && dockHidden < dockShown - 20, JSON.stringify({ dockShown, dockHidden }));
  const bar = await page.locator('.kart3d-profile').boundingBox();
  const barX = (fraction) => bar.x + SCRUB_PAD + (bar.width - 2 * SCRUB_PAD) * fraction;
  const barY = bar.y + bar.height / 2;
  // The bar itself (not the slider element round it) is what a finger hits; and it is part of the one slider, which carries the
  // route's range and the playhead's value.
  const scrubBox = await page.locator('.kart3d-scrub').boundingBox();
  const slider = page.getByRole('slider');
  const now = await flyoverOf(page);
  const sliderNow = { min: await slider.getAttribute('aria-valuemin'), max: await slider.getAttribute('aria-valuemax'), value: await slider.getAttribute('aria-valuenow') };
  const sliderHoldsBar = await slider.evaluate((e) => e.classList.contains('kart3d-profile') && e.querySelector('.kart3d-scrub') !== null);
  check('the scrub bar is at least 44 px high, for a finger, and is part of the one slider, whose range is the route\'s length and whose value is the playhead', !!scrubBox && scrubBox.height >= 44 && sliderHoldsBar && sliderNow.min === '0' && sliderNow.max === String(Math.round(now.length_m)) && sliderNow.value === String(Math.round(now.progress_m)), JSON.stringify({ bar: scrubBox?.height, ...sliderNow, length: now.length_m, progress: now.progress_m }));
  await page.mouse.click(barX(0.25), barY);
  await sleep(page, 300);
  const barTap = await flyoverOf(page);
  check('hidden: a click on the scrub bar at 25 % moves the playhead there, and the camera with it', Math.abs(barTap.progress_m - pb2.length * 0.25) < pb2.length * 0.015 && !barTap.playing, `${barTap.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m`);
  await page.mouse.move(barX(0.2), barY);
  await page.mouse.down();
  await page.mouse.move(barX(0.5), barY, { steps: 8 });
  await page.mouse.move(barX(0.8), barY, { steps: 8 });
  const barReadout = (await readoutBox.isVisible()) ? (await readoutBox.innerText()).trim() : '';
  await page.mouse.up();
  await sleep(page, 300);
  const barDrag = await flyoverOf(page);
  check('hidden: a drag on the scrub bar from 20 % to 80 % ends at 80 % (with the readout over it while dragging)', Math.abs(barDrag.progress_m - pb2.length * 0.8) < pb2.length * 0.015 && /km/.test(barReadout), `${barDrag.progress_m.toFixed(0)} of ${pb2.length.toFixed(0)} m, readout "${barReadout}"`);
  await page.locator('.kart3d-profile').focus();
  await page.keyboard.press('Home');
  await sleep(page, 150);
  const barHome = (await flyoverOf(page)).progress_m;
  await page.keyboard.press('ArrowRight');
  await sleep(page, 150);
  const barStep = (await flyoverOf(page)).progress_m;
  check('hidden: the keyboard steps the scrub bar (Home to the start, ArrowRight 1 %)', barHome === 0 && Math.abs(barStep - pb2.length * 0.01) < 1, `${barHome} -> ${barStep.toFixed(0)}`);
  await page.screenshot({ path: join(OUT, '13b-profile-hidden.png') });
  await showButton.click();
  await sleep(page, 200);
  check('shown again: the graph is back, one slider, aria-expanded true', (await hideButton.getAttribute('aria-expanded')) === 'true' && (await page.locator('.kart3d-profile canvas').isVisible()) && (await page.getByRole('slider').count()) === 1);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // Hidden tab.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1500);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(page, 200);
  const hid = await flyoverOf(page);
  await sleep(page, 800);
  const hid2 = await flyoverOf(page);
  check('a hidden tab pauses the flyover, and it stays paused when the tab comes back', !hid.playing && hid2.progress_m === hid.progress_m, JSON.stringify({ playing: hid.playing }));
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(page, 500);
  check('...and it still stays paused until asked', !(await flyoverOf(page)).playing);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // End: the playhead reaches the end and stops.
  await page.evaluate(`${V}.setSpeed(8); ${V}.seek(${V}.getFlyover().length_m - 300); ${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: 15000 });
  const end = await flyoverOf(page);
  check('playing to the end stops there: ended, not playing, progress = length', end.ended && !end.playing && Math.abs(end.progress_m - end.length_m) < 1, JSON.stringify({ ended: end.ended, p: end.progress_m }));
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  // «Vis hele ruta» while the flyover plays: it is the user moving the camera, so the camera is let go (the flyover plays on) and the whole route is shown.
  await page.evaluate(`${V}.setSpeed(1); ${V}.seek(1500); ${V}.play()`);
  await sleep(page, 1200);
  check('before «Vis hele ruta»: the flyover is playing', (await flyoverOf(page)).playing);
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await sleep(page, 300);
  const fitted = await flyoverOf(page);
  const fitAt = fitted.progress_m;
  await settle(page).catch(() => {});
  const afterFit = await flyoverOf(page);
  check('«Vis hele ruta» during playback lets go of the camera and the flyover plays on: playing, not following, the playhead moves, the marker moves', fitted.playing && fitted.following === false && afterFit.progress_m > fitAt + 20, JSON.stringify({ playing: fitted.playing, following: fitted.following, moved: afterFit.progress_m - fitAt }));
  check('...and the camera is at the whole-route view (the flyover did not pull it back)', await routeInView(page));
  check('...and «Følg» shows while the button says «Pause» (it is still playing)', (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 1 && (await page.getByRole('button', { name: 'Pause', exact: true }).count()) === 1);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();
  check('stop leaves the flyover following, and «Følg» gone', (await flyoverOf(page)).following === true && !(await page.getByRole('button', { name: 'Følg', exact: true }).isVisible()));

  // A second GPX dropped while the flyover plays: a clean start on the new route, nothing left over from the old one.
  await page.evaluate(`(() => {
    window.__raf = { scheduled: 0, ran: 0, cancelled: new Set(), live: new Set() };
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { window.__raf.scheduled++; const id = raf((t) => { window.__raf.live.delete(id); window.__raf.ran++; cb(t); }); window.__raf.live.add(id); return id; };
    window.cancelAnimationFrame = (id) => { window.__raf.live.delete(id); caf(id); };
  })()`);
  await page.evaluate(`${V}.setSpeed(1); ${V}.seek(800); ${V}.play()`);
  await sleep(page, 1500);
  const rafRate = async () => {
    const a = await page.evaluate('window.__raf.scheduled');
    await sleep(page, 2000);
    return ((await page.evaluate('window.__raf.scheduled')) - a) / 2;
  };
  const rateBefore = await rafRate();
  const introBefore = await introspect(page);
  const second = readFileSync(join(here, '../../test/fixtures/synthetic-bike-20km.gpx'), 'utf8');
  check('before the second drop: playing', (await flyoverOf(page)).playing);
  await dropFile(page, 'second.gpx', second);
  await waitNewRoute(page);
  await sleep(page, 150);
  const fresh = await flyoverOf(page);
  check('a second GPX dropped during playback: the flyover starts again from 0 on the new route, not playing', fresh.progress_m === 0 && !fresh.playing && fresh.hasRoute, JSON.stringify({ p: fresh.progress_m, playing: fresh.playing }));
  await settle(page).catch(() => {});
  check('...and the camera is at the whole-route view of the new route', await routeInView(page));
  const introAfter = await introspect(page);
  check('...and no layer, source or map listener was left behind or added', introAfter.layers === introBefore.layers && introAfter.sources === introBefore.sources && introAfter.listeners <= introBefore.listeners, JSON.stringify({ before: introBefore, after: introAfter }));
  await page.evaluate(`${V}.setSpeed(1); ${V}.play()`);
  await sleep(page, 1500);
  const rateAfter = await rafRate();
  const pending = await page.evaluate('window.__raf.live.size');
  check('...and playing the new route runs ONE frame loop: the frame callbacks per second are not more than 1.5 times those with the old route playing', rateAfter <= rateBefore * 1.5 + 2 && pending <= 3, `${rateBefore.toFixed(0)}/s before, ${rateAfter.toFixed(0)}/s after, ${pending} pending`);
  await page.getByRole('button', { name: 'Stopp', exact: true }).click();

  await noErrors('flyover run: no console errors, no page errors, no failed requests (cancelled tile requests excepted)', page, log);
  await browser.close();
}

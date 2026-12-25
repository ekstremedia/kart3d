// Run 14: the shell (rail, dock, status line, «Følg»): at six sizes (four screens and two boxes) nothing overlaps or leaves the
// viewer, targets are 44 px on touch, the lists stay inside, and every vertex of the route is clear of the interface in the
// untouched opening view (while the profile loads and when it is ready) and after «Vis hele ruta»; then the lists (Escape, a
// press outside, a choice, arrow keys), the compass (needle, north up keeping the tilt, also during a flyover), and zoom,
// compass and «Vis hele ruta» letting go of a 3D flyover's camera, the compass of a 2D flyover switching north up instead (the
// map turns north over a short ease, the marker keeps moving, another press turns it with the route again, the choice lasts),
// and the profile's button (one slider whether it is shown or hidden, the dock's height following it, «Vis hele ruta» measuring
// the dock as it is then). Run 6 also covers the readout and the scrub bar; run 9 the scrub bar with no heights.
//
// Alone: «north up» has a few degrees to spare on the route's heading; beside other runs it came within two of them, and failed once.
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { state, waitState, settle, BASEMAP_NAMES, layersButton, speedButton, chooseBasemap, boxViewer } from './lib/page.mjs';
import { layoutProbe, introspect } from './lib/probes.mjs';
import { sleep, flyoverOf } from './lib/flyover.mjs';
import { routeUnderShell } from './lib/shell.mjs';

// ------------------------------------------------------------------------------------------- run 14
console.log('\n== 14. The shell (rail, dock, status line, «Følg»): nothing overlaps, targets are 44 px on touch, popovers stay inside ==');
const SHELL_SIZES = [
  { name: '360 x 640', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '390 x 844', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
  // The viewer's box is 844 x 390: the window is the demo's 48 px app bar taller. (In a window of 844 x 390 the viewer is 342 px high,
  // and with the profile shown the rail's two columns meet the dock's corner by 6 px: seen in the Chrome run of phase 6, a library
  // layout limit in a very short box that is reported, not hidden here. Run 17 covers that window for what the demo draws.)
  { name: '844 x 390 viewer (landscape phone, under the demo\'s app bar)', size: { width: 844, height: 438 }, mobile: true, dpr: 3 },
  { name: '1280 x 800 (mouse)', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'a 600 x 400 box in a large window', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [600, 400] },
  { name: 'a 320 x 480 box in a large window', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [320, 480] },
];
for (const { name, size, mobile, dpr, box } of SHELL_SIZES) {
  const tag = `shell at ${name}`;
  // On the screens the elevation tiles are held back for a few seconds, so the profile is still loading when the opening view is
  // made and for a while after: the view is looked at while it loads and again when it is ready, never touched in between.
  const { browser, page, log } = await launch({ size, mobile, dpr, delay: box ? null : '**://tiles.mapterhorn.com/**' });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  if (box) {
    // The viewer in a box of its own: the container queries follow the box, not the window.
    // The box is made after the viewer, so its view is made again with «Vis hele ruta» below.
    await boxViewer(page, box);
  }
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  if (!box) {
    // The example has heights of its own: its profile is ready at once. The view it opened on, untouched.
    await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
    const opened = await routeUnderShell(page);
    check(`${tag}: the untouched opening view (a route with its own heights) has the whole route clear of the interface (every vertex)`, opened.bad === 0, JSON.stringify(opened));
    // The same route without heights: its profile has to wait for the elevation tiles. `setRoute` fits the new route when it is
    // set, which is the moment the profile is loading; the view is looked at then and again once the profile is ready.
    await page.evaluate(`(() => { const r = ${V}.getRoute(); ${V}.setRoute({ ...r, eleSource: undefined, segments: r.segments.map((s) => ({ ...s, coords: s.coords.map((c) => [c[0], c[1], null]) })) }); })()`);
    await page.waitForFunction(`${V}.getProfile().status === 'loading'`, null, { timeout: 20000 }).catch(() => {});
    const loadingStatus = await page.evaluate(`${V}.getProfile().status`);
    const whileLoading = await layoutProbe(page);
    const routeLoading = await routeUnderShell(page);
    check(`${tag}: the untouched view of a route whose profile is still loading has the whole route clear of the interface (every vertex)`, loadingStatus === 'loading' && routeLoading.bad === 0, JSON.stringify({ profile: loadingStatus, ...routeLoading }));
    await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 60000 });
    await page.waitForTimeout(400);
    const whenReady = await layoutProbe(page);
    const routeReady = await routeUnderShell(page);
    check(`${tag}: the same untouched view, once the profile is ready, still has the whole route clear (every vertex)`, routeReady.bad === 0, JSON.stringify(routeReady));
    check(`${tag}: the dock is as tall while the profile loads as when it is ready (the canvas's place is kept), so nothing is refitted`, !!whileLoading.rects.dock && !!whenReady.rects.dock && Math.abs(whileLoading.rects.dock.h - whenReady.rects.dock.h) <= 1, JSON.stringify({ loading: whileLoading.rects.dock && whileLoading.rects.dock.h, ready: whenReady.rects.dock && whenReady.rects.dock.h }));
  }
  await page.evaluate(`${V}.fitRoute()`);
  await settle(page).catch(() => {});
  const still = await layoutProbe(page);
  check(`${tag}: no two of rail, dock, status, credits, card slot and «Følg» overlap, and none is outside the viewer`, still.overlaps.length === 0 && still.outside.length === 0, JSON.stringify({ overlaps: still.overlaps, outside: still.outside, rects: still.rects }));
  check(`${tag}: ${mobile ? 'every button is at least 44 x 44 px on touch' : 'the buttons are laid out'} and none is covered`, (!mobile || still.small.length === 0) && still.coveredControls.length === 0, JSON.stringify({ small: still.small, covered: still.coveredControls }));
  check(`${tag}: zoom buttons ${mobile ? 'are not there on touch (a pinch zooms)' : 'are there with a mouse'}`, still.zoomShown === !mobile, String(still.zoomShown));
  const afterFit = await routeUnderShell(page);
  check(`${tag}: «Vis hele ruta» puts the whole route (every vertex) in the part of the map the interface does not cover`, afterFit.bad === 0, JSON.stringify(afterFit));
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).click();
  await settle(page).catch(() => {});
  const afterPan = await routeUnderShell(page);
  check(`${tag}: after panning away, «Vis hele ruta» again clears the interface`, afterPan.bad === 0, JSON.stringify(afterPan));
  await page.screenshot({ path: join(OUT, `19-shell-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });
  // The profile: shown by default, except in a short viewer (under 420 px high), where it starts hidden. The toggle changes the dock's
  // height, there is one slider either way, and «Vis hele ruta» measures the dock as it is then (it does not refit by itself).
  // (The boxes are made after the viewer, which opened in the whole window: it started shown. Short is judged at mount.)
  const startsHidden = !box && (await page.locator('#map').boundingBox()).height < 420; // the viewer's own height: the window less the demo's bar
  const profileToggle = page.getByRole('button', { name: /høydeprofil$/ });
  check(`${tag}: the profile starts ${startsHidden ? 'hidden (a short viewer)' : 'shown'}, with one slider and a button that says so`, (await profileToggle.getAttribute('aria-expanded')) === String(!startsHidden) && (await page.locator('.kart3d-profile canvas').isVisible()) === !startsHidden && (await page.getByRole('slider').count()) === 1);
  const dockBeforeToggle = still.rects.dock.h;
  await profileToggle.click();
  await page.evaluate(`${V}.fitRoute()`);
  await settle(page).catch(() => {});
  const toggled = await layoutProbe(page);
  const toggledFit = await routeUnderShell(page);
  check(`${tag}: after the profile is ${startsHidden ? 'shown' : 'hidden'} the dock is ${startsHidden ? 'taller' : 'lower'}, one slider is left, nothing overlaps, and «Vis hele ruta» clears the dock as it is now`, (startsHidden ? toggled.rects.dock.h > dockBeforeToggle + 20 : toggled.rects.dock.h < dockBeforeToggle - 20) && (await page.getByRole('slider').count()) === 1 && toggled.overlaps.length === 0 && toggled.outside.length === 0 && (!mobile || toggled.small.length === 0) && toggledFit.bad === 0, JSON.stringify({ before: dockBeforeToggle, after: toggled.rects.dock.h, overlaps: toggled.overlaps, small: toggled.small, route: toggledFit }));
  await profileToggle.click();
  await page.evaluate(`${V}.fitRoute()`);
  await settle(page).catch(() => {});
  for (const [button, popover] of [[layersButton(page), 'Kartlag'], [speedButton(page), 'Hastighet']]) {
    await button.click();
    const open = await layoutProbe(page);
    check(`${tag}: the ${popover} list opens, inside the viewer, and the shell still does not overlap`, open.popovers.length === 1 && open.popovers[0] === true && open.overlaps.length === 0 && (!mobile || open.small.length === 0), JSON.stringify({ popovers: open.popovers, overlaps: open.overlaps, small: open.small }));
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 1800);
  const playing = await layoutProbe(page);
  check(`${tag}: while playing, still no overlap and no hidden control`, playing.overlaps.length === 0 && playing.outside.length === 0 && playing.coveredControls.length === 0, JSON.stringify({ overlaps: playing.overlaps, outside: playing.outside, covered: playing.coveredControls }));
  await page.getByRole('button', { name: 'Nord opp', exact: true }).click();
  await sleep(page, 300);
  const paused = await layoutProbe(page);
  check(`${tag}: camera let go by the user, «Følg» is shown and overlaps nothing`, !!paused.rects.follow && paused.overlaps.length === 0 && paused.outside.length === 0 && paused.coveredControls.length === 0, JSON.stringify({ follow: paused.rects.follow, overlaps: paused.overlaps, covered: paused.coveredControls }));
  await noErrors(`${tag}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}

// The behaviour of the rail's controls and the lists, once, at the phone size.
{
  const { browser, page, log } = await launch({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  const popoverOpen = () => page.evaluate(() => [...document.querySelectorAll('.kart3d-popover')].filter((p) => !p.hidden).length);
  const active = () => page.evaluate(() => `${document.activeElement?.className ?? ''} ${document.activeElement?.dataset?.value ?? ''}`.trim());
  // Lists: Escape closes and gives the focus back; a press outside closes; a choice closes; the arrow keys move.
  await layersButton(page).click();
  check('lists: «Kartlag» opens on a press, and the button says so (aria-expanded)', (await popoverOpen()) === 1 && (await layersButton(page).getAttribute('aria-expanded')) === 'true');
  const startFocus = await active();
  await page.keyboard.press('ArrowDown');
  const afterDown = await active();
  check('lists: the arrow keys move between the choices', /kart3d-menuitem/.test(startFocus) && afterDown !== startFocus && /kart3d-menuitem/.test(afterDown), `${startFocus} -> ${afterDown}`);
  await page.keyboard.press('Escape');
  check('lists: Escape closes the list and the focus is back on its button', (await popoverOpen()) === 0 && /kart3d-layers/.test(await active()), await active());
  await layersButton(page).click();
  await page.mouse.click(20, 400);
  check('lists: a press outside the list closes it', (await popoverOpen()) === 0);
  await layersButton(page).click();
  await page.getByRole('menuitemradio', { name: BASEMAP_NAMES.toporaster, exact: true }).click();
  await settle(page).catch(() => {});
  check('lists: a choice closes the list and takes effect', (await popoverOpen()) === 0 && (await state(page)).basemap === 'toporaster');
  await chooseBasemap(page, 'topo');
  // The compass needle shows the bearing at all times, a press turns north up and keeps the tilt.
  const needle = () => page.evaluate(() => document.querySelector('.kart3d-needle').style.transform);
  await page.evaluate(`${MAP}.jumpTo({ bearing: 40, pitch: 55 })`);
  await sleep(page, 200);
  check('compass: the needle turns against the bearing (rotate(-40deg) at bearing 40)', (await needle()) === 'rotate(-40deg)', await needle());
  await page.getByRole('button', { name: 'Nord opp', exact: true }).click();
  await settle(page).catch(() => {});
  const north = await introspect(page);
  check('compass: a press turns north up and keeps the tilt', Math.abs(north.bearing) < 0.5 && Math.abs(north.pitch - 55) < 1, `bearing ${north.bearing.toFixed(1)} pitch ${north.pitch.toFixed(1)}`);
  // The needle follows the bearing during a flyover too (the camera turns with the route).
  await page.evaluate(`${V}.setSpeed(8); ${V}.seek(0); ${V}.play()`); // 8x is the ground speed the old 4x had: the bearing turns as far in 4 s
  const samples = [];
  for (let i = 0; i < 8; i++) {
    await sleep(page, 500);
    const [shown, real] = await page.evaluate(`[document.querySelector('.kart3d-needle').style.transform, ${MAP}.getBearing()]`);
    samples.push({ shown: parseFloat(shown.replace(/[^0-9.-]/g, '')), real });
  }
  const bearings = samples.map((s) => s.real);
  check('compass: during a flyover the needle keeps showing the camera\'s bearing (and the bearing did change)', Math.max(...bearings) - Math.min(...bearings) > 3 && samples.every((s) => Math.abs(s.shown + s.real) < 2), samples.map((s) => `${s.real.toFixed(0)}:${s.shown.toFixed(0)}`).join(' '));
  await page.evaluate(`${V}.stop()`);
  await settle(page).catch(() => {});
  // Zoom, compass and «Vis hele ruta» during playback are the user's own move: the camera is let go and the flyover plays on.
  // (Zoom has no button on a touch screen: it is checked with a mouse below.)
  for (const name of ['Nord opp', 'Vis hele ruta']) {
    await page.evaluate(`${V}.setSpeed(1); ${V}.seek(800); ${V}.play()`);
    await sleep(page, 800);
    const before = await flyoverOf(page);
    await page.getByRole('button', { name, exact: true }).click();
    await sleep(page, 400);
    const after = await flyoverOf(page);
    const follow = await page.getByRole('button', { name: 'Følg', exact: true }).count();
    check(`«${name}» during playback lets go of the camera, the flyover plays on, and «Følg» appears`, before.playing && after.playing && after.following === false && after.progress_m > before.progress_m + 10 && follow === 1, JSON.stringify({ before: before.playing, playing: after.playing, following: after.following, follow }));
    if (name === 'Vis hele ruta') break;
    await page.evaluate(`${V}.stop()`);
    await settle(page).catch(() => {});
  }
  const metre = (await flyoverOf(page)).progress_m;
  await page.getByRole('button', { name: 'Følg', exact: true }).click();
  await sleep(page, 1500);
  const followed = await flyoverOf(page);
  check('«Følg» brings the camera back with the flyover still playing from where it was, and goes away', followed.playing && followed.following === true && followed.progress_m > metre + 50 && (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 0, `${metre.toFixed(0)} -> ${followed.progress_m.toFixed(0)}`);
  // North up in a 2D flyover: there the compass does not let go of the camera, it switches the map between turning with the route
  // and north up, over a short ease, while the camera keeps following the marker and the playhead never stops.
  await page.evaluate(`${V}.stop(); ${V}.setMode('2d'); window.__heading = null; window.__offHeading = ${V}.on('progress', (p) => { window.__heading = p.heading; })`);
  await waitState(page, (s) => s.mode === '2d', 15000);
  await settle(page).catch(() => {});
  const norm = (d) => ((((d % 360) + 540) % 360) - 180);
  const northButton = (name) => page.getByRole('button', { name, exact: true });
  const bearingOf = () => page.evaluate(`${MAP}.getBearing()`);
  // A place on the route where the heading is clearly not north, so that turning north up is something to see.
  const place = await page.evaluate(`(() => {
    const norm = (d) => ((((d % 360) + 540) % 360) - 180);
    const length = ${V}.getFlyover().length_m;
    for (let f = 0.05; f < 1; f += 0.05) { ${V}.seek(f * length); const b = norm(${MAP}.getBearing()); if (Math.abs(b) > 40 && Math.abs(b) < 150) return { metres: f * length, bearing: b }; }
    return null;
  })()`);
  check('north up: the example route has a stretch whose heading is not north (a 2D flyover turns the map with the route)', place !== null, JSON.stringify(place));
  if (place) {
    await page.evaluate(`${V}.setSpeed(1); ${V}.seek(${place.metres}); ${V}.play()`);
    await sleep(page, 1800); // past the ease to the rig
    const before = await flyoverOf(page);
    const b0 = norm(await bearingOf());
    check('north up: before the press the 2D flyover plays turned with the route, the button is not pressed and says «Nord opp»', before.playing && before.following && !before.northUp && Math.abs(b0) > 30 && (await northButton('Nord opp').getAttribute('aria-pressed')) === 'false', JSON.stringify({ b0, playing: before.playing, following: before.following }));
    await northButton('Nord opp').click();
    const turn = [];
    for (let i = 0; i < 30; i++) {
      turn.push(await page.evaluate(`({ b: ${MAP}.getBearing(), p: ${V}.getFlyover().progress_m, playing: ${V}.getFlyover().playing, following: ${V}.getFlyover().following })`));
      await sleep(page, 50);
    }
    const abs = turn.map((t) => Math.abs(norm(t.b)));
    const steps = abs.slice(1).map((v, i) => Math.abs(v - abs[i]));
    const between = abs.filter((v) => v > 1 && v < Math.abs(b0) - 1).length;
    check('north up: a press turns the map north up over a short ease (no snap), and never the long way round', abs.at(-1) < 0.5 && between >= 3 && Math.max(...steps) < Math.abs(b0) * 0.6 && abs.every((v, i) => i === 0 || v <= abs[i - 1] + 2), JSON.stringify({ b0: b0.toFixed(0), between, maxStep: Math.max(...steps).toFixed(1), last: abs.at(-1).toFixed(2) }));
    check('north up: the playhead never stops, the camera stays on the flyover (no «Følg»), and the flyover plays on', turn.every((t) => t.playing && t.following) && turn.at(-1).p > turn[0].p + 20 && (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 0, JSON.stringify({ from: turn[0].p.toFixed(0), to: turn.at(-1).p.toFixed(0) }));
    const pressed = await northButton('Snu kartet med ruta').getAttribute('aria-pressed');
    const needle0 = await page.evaluate(() => document.querySelector('.kart3d-needle').style.transform);
    check('north up: the button is pressed and its name says what a press does now; the needle points up', pressed === 'true' && Math.abs(parseFloat(/rotate\(([^d]+)deg\)/.exec(needle0)?.[1] ?? 'NaN')) < 1 && (await flyoverOf(page)).northUp === true, `${pressed} ${needle0}`);
    // The centre still follows the marker, and the marker's heading is the route's whatever the map's bearing.
    await sleep(page, 600);
    const follow2d = await page.evaluate(`(() => { const c = ${MAP}.getCenter(); const f = ${V}.getFlyover(); return { off: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), bearing: ${MAP}.getBearing(), heading: window.__heading }; })()`);
    check('north up: the map is centred on the marker, the bearing stays 0, and the marker\'s heading is still the route\'s', follow2d.off < 40 && Math.abs(norm(follow2d.bearing)) < 0.5 && follow2d.heading !== null && Math.abs(norm(follow2d.heading - b0)) < 40, JSON.stringify(follow2d));
    // A second press turns back to the route's heading.
    await northButton('Snu kartet med ruta').click();
    await sleep(page, 1800);
    const back = await page.evaluate(`({ bearing: ${MAP}.getBearing(), heading: window.__heading })`);
    check('north up: another press turns the map with the route again (the bearing is the heading), unpressed, named «Nord opp»', Math.abs(norm(back.bearing - back.heading)) < 3 && (await northButton('Nord opp').getAttribute('aria-pressed')) === 'false' && (await flyoverOf(page)).northUp === false, JSON.stringify(back));
    // The choice lasts: pause, 3D and back, a new route. In 3D the button is not pressed (it does nothing there).
    await northButton('Nord opp').click();
    await sleep(page, 1200);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const kept = [(await flyoverOf(page)).northUp];
    await page.evaluate(`${V}.setMode('3d')`);
    await waitState(page, (s) => s.mode === '3d', 45000);
    kept.push((await page.locator('.kart3d-compass').getAttribute('aria-pressed')) === 'false', (await flyoverOf(page)).northUp);
    await page.evaluate(`${V}.setMode('2d')`);
    await waitState(page, (s) => s.mode === '2d', 15000);
    kept.push((await page.locator('.kart3d-compass').getAttribute('aria-pressed')) === 'true');
    await page.evaluate(`${V}.setRoute(${V}.getRoute())`);
    kept.push((await flyoverOf(page)).northUp, (await page.locator('.kart3d-compass').getAttribute('aria-pressed')) === 'true');
    check('north up: the choice lasts through pause, 2D to 3D to 2D (not pressed in 3D) and a new route', kept.every(Boolean), JSON.stringify(kept));
    await page.evaluate(`${V}.setNorthUp(false); ${V}.stop()`);
    await settle(page).catch(() => {});
  }
  // Take the check's own listener and global off again, so the rest of the run (and a run that follows in the same page) never sees them.
  await page.evaluate(() => { window.__offHeading?.(); delete window.__offHeading; delete window.__heading; });
  await page.evaluate(`${V}.setMode('3d')`);
  await waitState(page, (s) => s.mode === '3d', 45000).catch(() => {});
  await noErrors('no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}
{
  // Zoom with a mouse: it moves the zoom by a step, and during playback it is the user's own move (the camera is let go).
  const { browser, page } = await launch();
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  const z0 = await page.evaluate(`${MAP}.getZoom()`);
  await page.getByRole('button', { name: 'Zoom inn', exact: true }).click();
  await settle(page).catch(() => {});
  const z1 = await page.evaluate(`${MAP}.getZoom()`);
  await page.getByRole('button', { name: 'Zoom ut', exact: true }).click();
  await settle(page).catch(() => {});
  const z2 = await page.evaluate(`${MAP}.getZoom()`);
  check('zoom with a mouse: «Zoom inn» is one step in, «Zoom ut» one step out', z1 - z0 > 0.5 && Math.abs(z2 - z0) < 0.05, `${z0.toFixed(2)} -> ${z1.toFixed(2)} -> ${z2.toFixed(2)}`);
  for (const [name, levels] of [['Zoom inn', 1], ['Zoom ut', -1]]) {
    await page.evaluate(`${V}.setSpeed(1); ${V}.seek(800); ${V}.play()`);
    await sleep(page, 1500);
    await page.getByRole('button', { name, exact: true }).click();
    await sleep(page, 400);
    const f = await flyoverOf(page);
    check(`«${name}» during playback changes the camera distance by a level: the flyover plays on, follows, and there is no «Følg»`, f.playing && f.following === true && f.zoomOffset === levels && (await page.getByRole('button', { name: 'Følg', exact: true }).count()) === 0, JSON.stringify({ playing: f.playing, following: f.following, zoomOffset: f.zoomOffset }));
    await page.getByRole('button', { name: 'Tilbakestill kameraavstand', exact: true }).click();
    check(`the reset after «${name}» puts the distance back`, (await flyoverOf(page)).zoomOffset === 0);
    await page.evaluate(`${V}.stop()`);
    await settle(page).catch(() => {});
  }
  await browser.close();
}

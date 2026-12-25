// Run 16: the help and the keyboard: «?» opens a modal dialog inside the viewer at five sizes (focus in, Tab kept inside,
// Escape, the close button and a press outside close it and give focus back, a flyover under way goes on, the credits stay on
// screen, the legend's swatches are the colours the map draws, also with a host's oklch() colours and after a theme change),
// the shortcuts on the real map (Space, K, S, F, 3, H, L, `,` `.`, `?`; deaf from the page, with Ctrl, Meta or Alt, and while
// the help is open; each of Ctrl+K, Meta+S, Alt+F and Ctrl+3 by its own effect; `?` as a Nordic key event, Shift and keyCode
// 187, opening the help without the map zooming), the rest of the viewer inert while the help is open (Tab and Escape from a
// credit link), a wheel, a finger and the scroll keys on the open help not scrolling the host's page, MapLibre's own keys still
// working, and every gesture the help describes tried with real input (mouse drag, wheel, right-drag and Ctrl-drag; one finger,
// a pinch, a twist and two fingers up or down on a touch screen, which in 2D does not tilt).
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch, startPage } from './lib/browser.mjs';
import { state, settle, boxViewer, helpDialogOf } from './lib/page.mjs';
import { routeInView, creditsOk } from './lib/probes.mjs';
import { flyoverOf, readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 16
console.log('\n== 16. The help and the keyboard shortcuts, and every gesture the help describes tried on the real map ==');
const helpButtonOf = (page) => page.getByRole('button', { name: 'Hjelp', exact: true });
// Where focus is: its accessible name or class, and whether it is inside the help.
const focusIn = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return { label: a?.getAttribute('aria-label') ?? '', cls: a?.className?.toString?.() ?? '', inHelp: !!a?.closest?.('.kart3d-help'), tag: a?.tagName ?? '' };
  });
const camera = (page) =>
  page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); return { b: m.getBearing(), p: m.getPitch(), z: m.getZoom(), lng: c.lng, lat: c.lat }; })()`);
// The colour the map draws each route layer with now, and the one the legend's swatch is painted in (both as the strings MapLibre and the code hold).
const mapAndSwatchColors = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    const swatch = (k) => document.querySelector('.kart3d-swatch-' + k)?.style.getPropertyValue('--k3d-swatch');
    const ring = (k) => document.querySelector('.kart3d-swatch-' + k)?.style.getPropertyValue('--k3d-swatch-ring');
    return {
      map: { route: m.getPaintProperty('kart3d-route-line', 'line-color'), walked: m.getPaintProperty('kart3d-route-walked-line', 'line-color'), casing: m.getPaintProperty('kart3d-route-casing', 'line-color'),
        start: m.getPaintProperty('kart3d-route-start', 'circle-color'), end: m.getPaintProperty('kart3d-route-end', 'circle-color'), position: m.getPaintProperty('kart3d-route-position-marker', 'circle-color'),
        startRing: m.getPaintProperty('kart3d-route-start', 'circle-stroke-color'), positionRing: m.getPaintProperty('kart3d-route-position-marker', 'circle-stroke-color') },
      swatch: { route: swatch('route'), walked: swatch('walked'), casing: ring('route'), start: swatch('start'), end: swatch('end'), position: swatch('position'), startRing: ring('start'), positionRing: ring('position') },
    };
  })()`);
const HELP_SIZES = [
  { name: '360 x 640 (touch)', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '844 x 390 (landscape phone)', size: { width: 844, height: 390 }, mobile: true, dpr: 3 },
  { name: '1280 x 800 (mouse)', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'a 600 x 400 box', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [600, 400] },
  { name: 'a 320 x 480 box', size: { width: 1280, height: 800 }, mobile: false, dpr: 1, box: [320, 480] },
];
for (const { name, size, mobile, dpr, box } of HELP_SIZES) {
  const tag = `help at ${name}`;
  const { browser, page, log } = await startPage({ size, mobile, dpr });
  if (box) await boxViewer(page, box);
  await readyWithRoute(page);
  const root = await page.locator('.kart3d-root').boundingBox();

  // Playing: opening the help must not touch the flyover.
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await page.waitForFunction(`${V}.getFlyover().playing && ${V}.getFlyover().progress_m > 30`, null, { timeout: 30000 });
  const p0 = (await flyoverOf(page)).progress_m;
  await helpButtonOf(page).click();
  check(`${tag}: «?» opens a modal dialog named «Slik bruker du kartet», and focus is inside it`, (await helpDialogOf(page).isVisible()) && (await helpDialogOf(page).getAttribute('aria-modal')) === 'true' && (await focusIn(page)).inHelp, JSON.stringify(await focusIn(page)));
  await page.waitForTimeout(700);
  const during = await flyoverOf(page);
  check(`${tag}: opening it while playing does not pause or change the flyover (it went on: ${p0.toFixed(0)} -> ${during.progress_m.toFixed(0)} m)`, during.playing && during.following === true && during.progress_m > p0 + 20, JSON.stringify({ playing: during.playing, following: during.following }));

  const panel = await page.locator('.kart3d-help-panel').boundingBox();
  // A bottom sheet below 600 px wide (the width of the viewer's box, not the device's), a centred panel from 600 px: the label says what the next check asserts.
  const wide = (box ? box[0] : size.width) >= 600;
  check(`${tag}: the sheet is inside the viewer's box${wide ? ' (a centred panel)' : ' (a bottom sheet)'}`, !!panel && panel.x >= root.x - 0.5 && panel.y >= root.y - 0.5 && panel.x + panel.width <= root.x + root.width + 0.5 && panel.y + panel.height <= root.y + root.height + 0.5, JSON.stringify({ panel, root }));
  check(`${tag}: ${wide ? 'a centred panel (not as wide as the box)' : 'a bottom sheet as wide as the box, resting on the credits'}`, wide ? panel.width < root.width - 8 : panel.width >= root.width - 1 && Math.abs(panel.y + panel.height - (await page.locator('.kart3d-credits').boundingBox()).y) <= 1.5, JSON.stringify(panel));
  const headings = await page.locator('.kart3d-help-heading').allTextContents();
  const hasKeyboard = headings.includes('Tastatur');
  check(`${tag}: the sections are in order${mobile ? ', with no keyboard section on a phone' : ' and the keyboard is there'}`, JSON.stringify(headings) === JSON.stringify(mobile ? ['Kartet', 'Flyvningen', 'Høydeprofilen', 'Visning', 'Tegnforklaring', 'Kartdata'] : ['Kartet', 'Flyvningen', 'Høydeprofilen', 'Visning', 'Tegnforklaring', 'Tastatur', 'Kartdata']) && hasKeyboard === !mobile, JSON.stringify(headings));
  const groups = await page.locator('.kart3d-help-map h4').allTextContents();
  check(`${tag}: the gestures that fit the device come first (${mobile ? 'touch' : 'mouse'})`, JSON.stringify(groups) === JSON.stringify(mobile ? ['Berøring', 'Mus'] : ['Mus', 'Berøring']), JSON.stringify(groups));
  const colors = await mapAndSwatchColors(page);
  check(`${tag}: the legend's swatches are the colours the map draws (route, flown part, casing, start, end, position)`, JSON.stringify(colors.swatch) === JSON.stringify({ route: colors.map.route, walked: colors.map.walked, casing: colors.map.casing, start: colors.map.start, end: colors.map.end, position: colors.map.position, startRing: colors.map.startRing, positionRing: colors.map.positionRing }), JSON.stringify(colors));
  const credits = await creditsOk(page, { width: size.width, height: size.height });
  check(`${tag}: the credits line is still on screen and not covered while the help is open`, credits.ok, credits.text);

  // Scrolled to the end: the map data, as links that open safely.
  await page.evaluate(() => { const b = document.querySelector('.kart3d-help-body'); b.scrollTop = b.scrollHeight; });
  const links = await page.evaluate(() => [...document.querySelectorAll('.kart3d-help-data a')].map((a) => ({ href: a.href, rel: a.rel, target: a.target, shown: a.getBoundingClientRect().height > 0 && a.getBoundingClientRect().bottom <= document.querySelector('.kart3d-help-panel').getBoundingClientRect().bottom + 1 })));
  check(`${tag}: scrolled to the end the map data is there as links (rel noopener noreferrer, new tab), and the panel scrolls inside itself`, links.length === 2 && links.every((l) => l.rel === 'noopener noreferrer' && l.target === '_blank' && l.shown) && (await page.evaluate(() => { const b = document.querySelector('.kart3d-help-body'); return b.scrollHeight > b.clientHeight; })), JSON.stringify(links));
  await page.screenshot({ path: join(OUT, `20-help-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });

  // Tab stays inside, both ways.
  const seen = [];
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); seen.push((await focusIn(page)).inHelp); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); seen.push((await focusIn(page)).inHelp); }
  check(`${tag}: Tab and Shift+Tab never leave the help (18 presses)`, seen.every(Boolean), seen.join());
  // The rest of the viewer is inert while it is open; the credits line is not, and a click on a credit link leaves focus there.
  const inertNow = await page.evaluate(() => {
    const root = document.querySelector('.kart3d-root');
    return {
      top: document.querySelector('.kart3d-top').inert,
      dock: document.querySelector('.kart3d-dock').inert,
      canvas: [...root.children].filter((c) => !c.classList.contains('kart3d-ui')).every((c) => c.inert),
      credits: document.querySelector('.kart3d-credits').matches(':not([inert] *)') && !document.querySelector('.kart3d-credits').inert,
      layer: !document.querySelector('.kart3d-help').closest('[inert]'),
    };
  });
  check(`${tag}: while it is open the rail, the card, the dock and the map are inert, the credits line and the sheet are not`, Object.values(inertNow).every(Boolean), JSON.stringify(inertNow));
  await page.evaluate(() => document.querySelectorAll('.kart3d-credits a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()))); // no new tab in a test
  await page.locator('.kart3d-credits a').first().click();
  const onCredit = await focusIn(page);
  const strayed = [];
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Shift+Tab'); strayed.push(await page.evaluate(() => { const a = document.activeElement; return !!a?.closest?.('.kart3d-top, .kart3d-dock') || (!a?.closest?.('.kart3d-help') && !a?.closest?.('.kart3d-credits')); })); }
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); strayed.push(await page.evaluate(() => { const a = document.activeElement; return !!a?.closest?.('.kart3d-top, .kart3d-dock') || (!a?.closest?.('.kart3d-help') && !a?.closest?.('.kart3d-credits')); })); }
  check(`${tag}: after a click on a credit link, Tab and Shift+Tab (12 presses) never reach a rail or dock button hidden under the dim part`, onCredit.tag === 'A' && strayed.every((s) => !s), JSON.stringify({ onCredit, strayed }));
  await page.locator('.kart3d-credits a').first().focus();
  await page.keyboard.press('Escape');
  check(`${tag}: Escape closes it with focus on a credit link, and focus is back on «?»; nothing is inert after`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp' && (await page.evaluate(() => !document.querySelector('[inert]'))), JSON.stringify(await focusIn(page)));
  await helpButtonOf(page).click();
  // Escape, the close button and a press outside each close it and give focus back to «?»; none changes the flyover.
  await page.keyboard.press('Escape');
  check(`${tag}: Escape closes it and focus is back on «?»`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp', JSON.stringify(await focusIn(page)));
  await helpButtonOf(page).click();
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  check(`${tag}: the close button closes it and focus is back on «?»`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp', JSON.stringify(await focusIn(page)));
  await helpButtonOf(page).click();
  // A press on the dim part: the corner of the viewer, which no panel covers (a bottom sheet leaves a strip at the top, a centred panel the sides).
  await page.mouse.click(root.x + 4, root.y + 4);
  check(`${tag}: a press outside closes it and focus is back on «?»`, !(await helpDialogOf(page).isVisible()) && (await focusIn(page)).label === 'Hjelp', JSON.stringify(await focusIn(page)));
  const after = await flyoverOf(page);
  check(`${tag}: after three opens and closes the flyover is still playing, never paused`, after.playing && after.following === true && after.progress_m > during.progress_m, JSON.stringify({ playing: after.playing, following: after.following }));
  await noErrors(`${tag}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}

// The help's legend follows a host's colours and the theme, in a real browser.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  await page.evaluate(`(() => { document.body.style.setProperty('--kart3d-route', 'oklch(0.62 0.2 30)'); document.body.style.setProperty('--kart3d-walked', 'oklch(0.8 0.09 288)'); ${V}.setTheme(${V}.getState().theme); })()`);
  await helpButtonOf(page).click();
  const light = await mapAndSwatchColors(page);
  check('help: a host\'s --kart3d-route and --kart3d-walked (oklch) are in the swatches, in the rgb the map is given', /^rgb\(/.test(light.swatch.route) && light.swatch.route === light.map.route && light.swatch.walked === light.map.walked && light.swatch.route !== '#e63946', JSON.stringify(light));
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.waitForTimeout(300);
  const dark = await mapAndSwatchColors(page);
  check('help: switching to dark while it is open repaints the swatches to what the map draws now (the host\'s route colour kept)', JSON.stringify(dark.swatch) === JSON.stringify({ route: dark.map.route, walked: dark.map.walked, casing: dark.map.casing, start: dark.map.start, end: dark.map.end, position: dark.map.position, startRing: dark.map.startRing, positionRing: dark.map.positionRing }) && dark.swatch.route === light.swatch.route, JSON.stringify({ light: light.swatch, dark: dark.swatch }));
  await page.screenshot({ path: join(OUT, '20-help-dark-host-colours.png') });
  await page.keyboard.press('Escape');
  await page.evaluate(`(() => { document.body.style.removeProperty('--kart3d-route'); document.body.style.removeProperty('--kart3d-walked'); ${V}.setTheme('light'); })()`);
  await helpButtonOf(page).click();
  const back = await mapAndSwatchColors(page);
  check('help: without the host\'s variables the swatches are the theme\'s own colours again (the map\'s too)', back.swatch.route === '#e63946' && back.swatch.route === back.map.route && back.swatch.walked === back.map.walked, JSON.stringify(back.swatch));
  await noErrors('help colours: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// The keyboard shortcuts on the real map, and MapLibre's own keys still working beside them.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  const canvas = page.locator('canvas.maplibregl-canvas');
  const fl = () => flyoverOf(page);
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(250); };
  await canvas.focus();
  await key('Space');
  const a = await fl();
  await key('Space');
  const b = await fl();
  check('keyboard: Space on the map plays, and again pauses', a.playing && !b.playing, JSON.stringify({ a: a.playing, b: b.playing }));
  await key('k');
  const k1 = await fl();
  await key('k');
  const k2 = await fl();
  check('keyboard: K plays and pauses', k1.playing && !k2.playing);
  await key('.');
  const fast = (await fl()).speed;
  await key(',');
  await key(',');
  const slow = (await fl()).speed;
  await key(',');
  const clampLow = (await fl()).speed;
  for (let i = 0; i < 5; i++) await key('.');
  const clampHigh = (await fl()).speed;
  check('keyboard: `.` and `,` step the speeds 0.5, 1, 2, 4, 8 and stop at the ends', fast === 2 && slow === 0.5 && clampLow === 0.5 && clampHigh === 8, JSON.stringify({ fast, slow, clampLow, clampHigh }));
  await key(',');
  await key(',');
  await key(',');
  await key(',');
  await key('.');
  check('keyboard: back to 1× (8 down to 0.5 in four steps, then one up)', (await fl()).speed === 1);
  await key('k');
  await page.waitForTimeout(500);
  await key('s');
  const stopped = await fl();
  check('keyboard: S stops (not playing, back at the start)', !stopped.playing && stopped.progress_m === 0, JSON.stringify({ playing: stopped.playing, progress: stopped.progress_m }));
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  await canvas.focus();
  await key('f');
  await settle(page).catch(() => {});
  check('keyboard: F shows the whole route', await routeInView(page));
  await key('c');
  check('keyboard: C does nothing while there is nothing to follow (the flyover is not playing)', !(await fl()).playing);
  await key('k');
  await page.waitForTimeout(500);
  await key('f');
  const letGo = await fl();
  check('keyboard: F during playback lets go of the camera and the flyover plays on', letGo.playing && letGo.following === false, JSON.stringify({ playing: letGo.playing, following: letGo.following }));
  await key('c');
  await page.waitForTimeout(600);
  const brought = await fl();
  check('keyboard: C brings the camera back: following, still playing, «Følg» gone', brought.playing && brought.following === true && !(await page.getByRole('button', { name: 'Følg', exact: true }).isVisible()), JSON.stringify({ playing: brought.playing, following: brought.following }));
  await key('s');
  await key('3');
  const flat = await state(page);
  await key('3');
  const threeD = await state(page);
  check('keyboard: 3 switches to 2D and back to 3D', flat.mode === '2d' && threeD.mode === '3d', JSON.stringify({ flat: flat.mode, threeD: threeD.mode }));
  const toggle = page.getByRole('button', { name: /høydeprofil$/ });
  const was = await toggle.getAttribute('aria-expanded');
  await key('h');
  const flipped = await toggle.getAttribute('aria-expanded');
  await key('h');
  check('keyboard: H hides and shows the profile', flipped !== was && (await toggle.getAttribute('aria-expanded')) === was, `${was} -> ${flipped}`);
  await key('l');
  check('keyboard: L opens the map layers list, and Escape closes it with focus back on its button', (await page.getByRole('menu', { name: 'Kartlag' }).isVisible()) && (await page.keyboard.press('Escape'), true) && !(await page.getByRole('menu', { name: 'Kartlag' }).isVisible()) && (await focusIn(page)).label === 'Kartlag');
  await canvas.focus();
  await key('Shift+?');
  check('keyboard: ? opens the help, which keeps the keys while open (K does nothing in it), Escape closes it', (await helpDialogOf(page).isVisible()) && (await page.keyboard.press('k'), !(await fl()).playing) && (await page.keyboard.press('Escape'), !(await helpDialogOf(page).isVisible())) && (await focusIn(page)).label === 'Hjelp');
  // A button's own Space: «Vis hele ruta» pressed with Space shows the whole route (its own effect), and the flyover stays stopped:
  // a play-on-keydown would show here (the button's click comes on keyup, and does not play). From the page nothing is heard.
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  const away = await routeInView(page);
  await page.getByRole('button', { name: 'Vis hele ruta', exact: true }).focus();
  await key('Space');
  await settle(page).catch(() => {});
  check('keyboard: Space on a button presses that button (the route comes into view) and does not play', !away && (await routeInView(page)) && !(await fl()).playing, JSON.stringify({ away, playing: (await fl()).playing }));
  await page.evaluate(() => { const o = document.createElement('button'); o.id = 'outside-viewer'; o.textContent = 'x'; document.body.append(o); o.focus(); });
  await key('k');
  await key('3');
  await key('Shift+?');
  check('keyboard: from the page (focus outside the viewer) K, 3 and ? do nothing', !(await fl()).playing && (await state(page)).mode === '3d' && !(await helpDialogOf(page).isVisible()));
  // With Ctrl, Meta or Alt held the viewer takes nothing: each combination by its own observable effect. S and K are tried while
  // the flyover plays (a stop would reset it, a pause would halt it); F and 3 while it is stopped, with the camera moved away.
  await canvas.focus();
  await page.evaluate(`${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().playing && ${V}.getFlyover().progress_m > 30`, null, { timeout: 30000 });
  const ctrl0 = await fl();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(400);
  const ctrl1 = await fl();
  check('keyboard: Ctrl+K does not pause the flyover', ctrl1.playing && ctrl1.following === true && ctrl1.progress_m > ctrl0.progress_m, JSON.stringify({ before: ctrl0.progress_m, after: ctrl1.progress_m, playing: ctrl1.playing }));
  await page.keyboard.press('Meta+s');
  await page.waitForTimeout(400);
  const meta = await fl();
  check('keyboard: Meta+S does not stop the flyover (it goes on, not back to the start)', meta.playing && meta.progress_m > ctrl1.progress_m, JSON.stringify({ before: ctrl1.progress_m, after: meta.progress_m, playing: meta.playing }));
  await page.evaluate(`${V}.stop()`);
  await page.evaluate(`${MAP}.jumpTo({ center: [8.0, 61.0], zoom: 12 })`);
  await settle(page).catch(() => {});
  await canvas.focus();
  const m0 = await camera(page);
  const mode0 = (await state(page)).mode;
  await page.keyboard.press('Alt+f');
  await page.waitForTimeout(1200);
  const m1 = await camera(page);
  check('keyboard: Alt+F does not show the whole route (the camera has not moved)', m1.lng === m0.lng && m1.lat === m0.lat && m1.z === m0.z && !(await routeInView(page)), JSON.stringify({ m0, m1 }));
  await page.keyboard.press('Control+3');
  await page.waitForTimeout(600);
  const m2 = await camera(page);
  check('keyboard: Ctrl+3 does not switch 2D / 3D (the mode and the pitch are the same)', (await state(page)).mode === mode0 && m2.p === m1.p, JSON.stringify({ mode0, mode: (await state(page)).mode, p: [m1.p, m2.p] }));
  // `?` on a Nordic layout is Shift and the key that is `+` elsewhere (keyCode 187): MapLibre zooms in on that key, so the press is kept from the map.
  // Sent as a real key event with the Nordic key's own code; a plain `+` on the same key is the control and does zoom.
  const nordic = await page.context().newCDPSession(page);
  const nordicKey = async (key, shift) => {
    const base = { key, code: 'Equal', windowsVirtualKeyCode: 187, nativeVirtualKeyCode: 187, modifiers: shift ? 8 : 0, text: key };
    await nordic.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
    await nordic.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await page.waitForTimeout(700);
  };
  await canvas.focus();
  const z0 = (await camera(page)).z;
  await nordicKey('+', false);
  const z1 = (await camera(page)).z;
  check('keyboard: a plain + on that key (keyCode 187) zooms the map in (the control)', z1 > z0 + 0.5, JSON.stringify({ z0, z1 }));
  await nordicKey('?', true);
  const z2 = (await camera(page)).z;
  check('keyboard: `?` on a Nordic layout (Shift, keyCode 187) opens the help and the map does not zoom', (await helpDialogOf(page).isVisible()) && Math.abs(z2 - z1) < 0.05, JSON.stringify({ z1, z2 }));
  await page.keyboard.press('Escape');
  // MapLibre's own keys still work on the same map: an arrow pans, + zooms in, Shift and an arrow turns.
  await canvas.focus();
  const c0 = await camera(page);
  await key('ArrowLeft');
  await page.waitForTimeout(500);
  const c1 = await camera(page);
  await key('+');
  await page.waitForTimeout(500);
  const c2 = await camera(page);
  await key('Shift+ArrowRight');
  await page.waitForTimeout(500);
  const c3 = await camera(page);
  check('keyboard: MapLibre\'s own keys still work (an arrow pans, + zooms in, Shift+arrow turns)', Math.abs(c1.lng - c0.lng) + Math.abs(c1.lat - c0.lat) > 1e-4 && c2.z > c1.z + 0.5 && Math.abs(c3.b - c2.b) > 5, JSON.stringify({ pan: [c0.lng, c1.lng], zoom: [c1.z, c2.z], bearing: [c2.b, c3.b] }));
  await noErrors('keyboard: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// The mouse gestures the help describes, with real (trusted) input on the real map: drag, wheel, right-drag and Ctrl-drag.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  await page.evaluate(`${V}.stop()`);
  const area = await page.evaluate(`(() => { const r = ${MAP}.getCanvas().getBoundingClientRect(); return { x: r.left + r.width / 2 - 150, y: r.top + r.height / 2 - 20 }; })()`);
  const drag = async (button, dx, dy, modifier) => {
    if (modifier) await page.keyboard.down(modifier);
    await page.mouse.move(area.x, area.y);
    await page.mouse.down({ button });
    for (let i = 1; i <= 12; i++) { await page.mouse.move(area.x + (dx * i) / 12, area.y + (dy * i) / 12); await page.waitForTimeout(16); }
    await page.mouse.up({ button });
    if (modifier) await page.keyboard.up(modifier);
    await page.waitForTimeout(800);
  };
  const delta = async (fn) => { const before = await camera(page); await fn(); const after = await camera(page); return { before, after }; };
  const moved = await delta(() => drag('left', 120, 0));
  check('mouse: a drag moves the map (and does not turn or tilt it)', Math.abs(moved.after.lng - moved.before.lng) > 1e-3 && Math.abs(moved.after.b - moved.before.b) < 1 && Math.abs(moved.after.p - moved.before.p) < 1, JSON.stringify(moved));
  const turned = await delta(() => drag('right', 100, 0));
  check('mouse: a right-drag across turns the map', Math.abs(turned.after.b - turned.before.b) > 20, JSON.stringify(turned));
  const tilted = await delta(() => drag('right', 0, 60));
  check('mouse: a right-drag up or down tilts it', Math.abs(tilted.after.p - tilted.before.p) > 5, JSON.stringify(tilted));
  const ctrlTurn = await delta(() => drag('left', 100, 0, 'Control'));
  check('mouse: Ctrl and a drag across turns the map', Math.abs(ctrlTurn.after.b - ctrlTurn.before.b) > 20, JSON.stringify(ctrlTurn));
  const ctrlTilt = await delta(() => drag('left', 0, -50, 'Control'));
  check('mouse: Ctrl and a drag up or down tilts it', Math.abs(ctrlTilt.after.p - ctrlTilt.before.p) > 5, JSON.stringify(ctrlTilt));
  const wheel = await delta(async () => { await page.mouse.move(area.x, area.y); await page.mouse.wheel(0, -400); await page.waitForTimeout(900); });
  check('mouse: the wheel zooms', wheel.after.z > wheel.before.z + 0.2, JSON.stringify(wheel));
  // In 2D the map cannot be tilted (maxPitch 0): the help says tilting is for 3D.
  await page.getByRole('button', { name: 'Visning: 3D', exact: true }).click();
  await settle(page).catch(() => {});
  const flat = await delta(() => drag('right', 0, -60));
  check('mouse: in 2D a right-drag cannot tilt the map (the help says tilting is for 3D)', flat.after.p === 0, JSON.stringify(flat));
  await noErrors('mouse gestures: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

// The touch gestures, with real touch input sent to the browser (a phone-sized touch screen): the real device is still on the manual list.
{
  const { browser, page, log } = await startPage({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  await readyWithRoute(page);
  await page.evaluate(`${V}.stop()`);
  const cdp = await page.context().newCDPSession(page);
  const spot = await page.evaluate(`(() => { const r = ${MAP}.getCanvas().getBoundingClientRect(); return { x: r.left + r.width / 2 - 30, y: r.top + r.height / 2 }; })()`);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const gesture = async (start, end) => {
    const before = await camera(page);
    await touch('touchStart', start);
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      await touch('touchMove', start.map(([x, y], k) => [x + (end[k][0] - x) * t, y + (end[k][1] - y) * t]));
      await page.waitForTimeout(20);
    }
    await touch('touchEnd', []);
    await page.waitForTimeout(900);
    return { before, after: await camera(page) };
  };
  const { x, y } = spot;
  const one = await gesture([[x, y]], [[x + 90, y + 10]]);
  check('touch: one finger moves the map (and does not zoom, turn or tilt it)', Math.abs(one.after.lng - one.before.lng) > 1e-3 && Math.abs(one.after.z - one.before.z) < 0.3 && Math.abs(one.after.b - one.before.b) < 1, JSON.stringify(one));
  const pinch = await gesture([[x - 30, y], [x + 30, y]], [[x - 90, y], [x + 90, y]]);
  check('touch: two fingers moving apart zoom in', pinch.after.z > pinch.before.z + 0.5, JSON.stringify(pinch));
  const a = (deg) => (deg * Math.PI) / 180;
  const twist = await gesture([[x - 70, y], [x + 70, y]], [[x - 70 * Math.cos(a(40)), y - 70 * Math.sin(a(40))], [x + 70 * Math.cos(a(40)), y + 70 * Math.sin(a(40))]]);
  check('touch: twisting two fingers turns the map', Math.abs(twist.after.b - twist.before.b) > 10, JSON.stringify(twist));
  const up = await gesture([[x - 50, y + 60], [x + 50, y + 60]], [[x - 50, y - 60], [x + 50, y - 60]]);
  const down = await gesture([[x - 50, y - 60], [x + 50, y - 60]], [[x - 50, y + 60], [x + 50, y + 60]]);
  check('touch: two fingers dragged up or down tilt the map', Math.abs(up.after.p - up.before.p) > 5 && Math.abs(down.after.p - down.before.p) > 5, JSON.stringify({ up, down }));
  // In 2D the map is flat (maxPitch 0): the same two-finger drag does not tilt it, as the help says («i 3D»).
  await page.getByRole('button', { name: 'Visning: 3D', exact: true }).click();
  await settle(page).catch(() => {});
  const flatUp = await gesture([[x - 50, y + 60], [x + 50, y + 60]], [[x - 50, y - 60], [x + 50, y - 60]]);
  const flatDown = await gesture([[x - 50, y - 60], [x + 50, y - 60]], [[x - 50, y + 60], [x + 50, y + 60]]);
  check('touch: in 2D two fingers dragged up or down do not tilt the map (the pitch stays 0)', flatUp.before.p === 0 && flatUp.after.p === 0 && flatDown.after.p === 0, JSON.stringify({ flatUp, flatDown }));
  await noErrors('touch gestures: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}
// A finger or a wheel on the dim part or the header of the open help does not scroll the host's page behind it; only the body scrolls.
for (const { name, size, mobile, dpr } of [
  { name: 'a mouse wheel', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'a finger', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
]) {
  const { browser, page, log } = await startPage({ size, mobile, dpr });
  // The viewer is a box in a page that is much taller than the window (and scrolls): a host's page.
  await page.evaluate((mob) => {
    const m = document.getElementById('map');
    m.style.flex = 'none'; m.style.position = 'absolute'; m.style.left = '10px'; m.style.top = '300px'; m.style.width = mob ? '300px' : '600px'; m.style.height = mob ? '420px' : '400px';
    document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'; document.body.style.height = '4000px'; document.body.style.position = 'static';
  }, mobile);
  await readyWithRoute(page);
  const cdp = await page.context().newCDPSession(page);
  const scrollY = () => page.evaluate(() => window.scrollY);
  // One scroll gesture (a wheel, or a finger dragged up) starting at the middle of what `locate` finds, with the page at the top
  // each time, so that the positions are the ones measured. `locate` returns a point in the window.
  const scrollAt = async (locate) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const [x, y] = await locate();
    if (mobile) {
      const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([px, py], id) => ({ x: px, y: py, id })) });
      await touch('touchStart', [[x, y]]);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x, y - i * 12]]); await page.waitForTimeout(16); }
      await touch('touchEnd', []);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 500);
    }
    await page.waitForTimeout(800);
  };
  const centre = (selector) => async () => { const r = await page.locator(selector).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const rootBox = await page.locator('.kart3d-root').boundingBox();
  // Control: with the help closed a scroll on the page outside the viewer does scroll the page.
  await scrollAt(async () => [rootBox.x + rootBox.width + 30 > size.width ? size.width - 8 : rootBox.x + rootBox.width + 30, 150]);
  const control = await scrollY();
  check(`help, ${name}: the control, with the help closed a scroll on the page scrolls it`, control > 50, `scrollY ${control}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await helpButtonOf(page).click();
  await scrollAt(async () => [rootBox.x + 4, rootBox.y + 4]); // the corner of the viewer: the dim part, which no panel covers
  const onDim = await scrollY();
  await scrollAt(centre('.kart3d-help-head'));
  const onHead = await scrollY();
  check(`help, ${name}: on the dim part and on the header the page does not scroll`, onDim === 0 && onHead === 0, JSON.stringify({ onDim, onHead }));
  await page.evaluate(() => { document.querySelector('.kart3d-help-body').scrollTop = 0; });
  await scrollAt(centre('.kart3d-help-body'));
  const inBody = await page.evaluate(() => ({ y: window.scrollY, top: document.querySelector('.kart3d-help-body').scrollTop }));
  check(`help, ${name}: on the body the body scrolls and the page does not`, inBody.top > 20 && inBody.y === 0, JSON.stringify(inBody));
  await page.evaluate(() => { const b = document.querySelector('.kart3d-help-body'); b.scrollTop = b.scrollHeight; });
  await scrollAt(centre('.kart3d-help-body'));
  check(`help, ${name}: at the end of the body a further scroll does not carry on to the page`, (await scrollY()) === 0, `scrollY ${await scrollY()}`);
  if (!mobile) {
    // The keyboard: with focus on the panel (where it lands) PageDown and Space scroll the help, not the host's page.
    const keyScrolled = [];
    for (const k of ['PageDown', 'Space', 'End']) {
      await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.kart3d-help-body').scrollTop = 0; });
      await page.locator('.kart3d-help-panel').focus();
      await page.keyboard.press(k);
      await page.waitForTimeout(400);
      keyScrolled.push({ k, ...(await page.evaluate(() => ({ y: window.scrollY, top: document.querySelector('.kart3d-help-body').scrollTop }))) });
    }
    check(`help, ${name}: PageDown, Space and End with focus on the panel scroll the help and not the page`, keyScrolled.every((s) => s.y === 0 && s.top > 20), JSON.stringify(keyScrolled));
  }
  await noErrors(`help, ${name}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}
{
  const { browser, page } = await launch();
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  check('hud: not there without ?hud=1', (await page.locator('#demo-hud').count()) === 0);
  await browser.close();
}

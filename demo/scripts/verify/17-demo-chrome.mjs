// Run 17: the demo's own chrome: the page opens on the map with no dialog, the bar and the viewer below it overlap nothing and
// nothing overflows at 320 to 1440 px, «Åpne rute» opens the dialog (focus, Escape, focus back, a press outside, the viewer's
// keys silent meanwhile), a route shown closes it, an error is shown in the dialog while it is open and in the page's box
// otherwise, it opens by itself only when the example did not load, a file dropped on the page with the dialog closed shows the
// overlay and then the route, the theme switch goes round Auto, Lys and Mørk (the viewer's theme, the page's colours and
// colour-scheme follow, it survives a reload, ?theme= forces one and is not stored), and the demo's colours in both themes.
import { join } from 'node:path';
import { here, OUT, V, MAP, isExample } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch, onTimeout, startPage } from './lib/browser.mjs';
import { state, waitState, dropFile, waitNewRoute, openRouteDialog, helpDialogOf } from './lib/page.mjs';
import { layoutProbe, creditsOk } from './lib/probes.mjs';
import { generateGpx } from './lib/gpx.mjs';
import { readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 17
console.log('\n== 17. The demo\'s own chrome: the app bar, the dialog, errors, the drop overlay, the theme switch ==');
const demoLayout = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('.demo-bar'), map = document.getElementById('map');
    const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
    const shown = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]'); };
    const b = box(bar), m = box(map);
    const parts = ['.demo-name', '#demo-open', '#demo-theme', '#demo-source'].map((sel) => { const e = document.querySelector(sel); return { sel, shown: shown(e), ...box(e) }; });
    const meets = (a, c) => a.x < c.r - 0.5 && a.r > c.x + 0.5 && a.y < c.b - 0.5 && a.b > c.y + 0.5;
    // Every piece of the demo that is on screen in the quiet state (the bar, the frame-time strip) against the viewer's box.
    const over = ['.demo-bar', '#demo-hud', '#demo-error', '#demo-drop'].map((s) => document.querySelector(s)).filter((e) => e && shown(e)).filter((e) => meets(box(e), m)).map((e) => e.className || e.id);
    const at = document.elementFromPoint(m.x + m.w / 2, m.y + m.h / 2);
    return { bar: b, map: m, parts, over, innerWidth, innerHeight, scrollWidth: document.documentElement.scrollWidth, barScroll: bar.scrollWidth, barClient: bar.clientWidth, mapHit: !!at && !!at.closest('#map'), dialogOpen: !!document.querySelector('dialog[open]') };
  });
const countModals = () => { window.__modalCalls = 0; const orig = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { window.__modalCalls++; return orig.call(this); }; };
const dragEvent = (page, type) =>
  page.evaluate((type) => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.gpx')); window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true })); }, type);
const dialogOf = (page) => page.locator('#demo-dialog');
const activeId = (page) => page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName);
// Focus goes back to «Åpne rute» when the dialog's 'close' event runs, a moment after the dialog is hidden.
const focusBack = (page) => page.waitForFunction(() => document.activeElement?.id === 'demo-open', null, { timeout: 2000 }).then(() => true, onTimeout(false));
const focusInDialog = (page) => page.evaluate(() => !!document.activeElement?.closest('#demo-dialog'));

// A: the page opens on the map alone, at five phone and desktop sizes (and 320 px, the narrowest).
for (const { name, size, mobile, dpr } of [
  { name: '320 x 568', size: { width: 320, height: 568 }, mobile: true, dpr: 2 },
  { name: '360 x 640', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '390 x 844', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
  { name: '844 x 390 (landscape phone)', size: { width: 844, height: 390 }, mobile: true, dpr: 3 },
  { name: '768 x 1024', size: { width: 768, height: 1024 }, mobile: true, dpr: 2 },
  { name: '1440 x 900', size: { width: 1440, height: 900 }, mobile: false, dpr: 1 },
]) {
  const tag = `demo at ${name}`;
  const { browser, page, log } = await startPage({ size, mobile, dpr, init: countModals });
  await readyWithRoute(page);
  const lay = await demoLayout(page);
  check(`${tag}: it opens on the map alone: no dialog, the dialog was never opened, the example is shown, nothing covers the map`, !lay.dialogOpen && (await page.evaluate('window.__modalCalls')) === 0 && lay.mapHit && !(await page.locator('#demo-error').isVisible()));
  check(`${tag}: the bar is one slim row (at most 56 px) and the viewer is the rest of the window, below it`, lay.bar.h <= 56 && lay.bar.y === 0 && Math.abs(lay.map.y - lay.bar.b) < 0.5 && Math.abs(lay.map.b - lay.innerHeight) < 1 && lay.map.w === lay.innerWidth, JSON.stringify({ bar: lay.bar, map: lay.map }));
  check(`${tag}: the bar shows the name, «Åpne rute», the theme switch and the source link, inside the bar and the window`, lay.parts.every((p) => p.shown && p.x >= -0.5 && p.r <= lay.innerWidth + 0.5 && p.b <= lay.bar.b + 0.5), JSON.stringify(lay.parts.map((p) => [p.sel, p.shown, Math.round(p.x), Math.round(p.r)])));
  check(`${tag}: nothing overflows sideways, and no part of the demo overlaps the viewer's box`, lay.scrollWidth <= lay.innerWidth && lay.barScroll <= lay.barClient && lay.over.length === 0, JSON.stringify({ sw: lay.scrollWidth, w: lay.innerWidth, bar: [lay.barScroll, lay.barClient], over: lay.over }));
  if (mobile) check(`${tag}: the bar's buttons are 44 x 44 px or more on touch`, lay.parts.filter((p) => p.sel !== '.demo-name').every((p) => p.w >= 43.5 && p.h >= 43.5), JSON.stringify(lay.parts.map((p) => [p.sel, Math.round(p.w), Math.round(p.h)])));
  const probe = await layoutProbe(page);
  check(`${tag}: the viewer's own shell still overlaps nothing, with every button 44 px on touch`, probe.overlaps.length === 0 && probe.outside.length === 0 && (!mobile || probe.small.length === 0), JSON.stringify({ o: probe.overlaps, out: probe.outside, small: probe.small }));
  const credits = await creditsOk(page, size);
  check(`${tag}: the credits are shown and not covered`, credits.ok, credits.text);
  await page.screenshot({ path: join(OUT, `17-open-${size.width}x${size.height}.png`) });
  check(`${tag}: no page errors`, log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// B: the dialog, at a desktop size and as a sheet on a phone.
for (const { name, size, mobile, dpr } of [
  { name: 'desktop 1280 x 800', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
  { name: 'phone 390 x 844', size: { width: 390, height: 844 }, mobile: true, dpr: 3 },
]) {
  const tag = `dialog, ${name}`;
  const { browser, page, log } = await startPage({ size, mobile, dpr });
  await readyWithRoute(page);
  check(`${tag}: «Åpne rute» opens it: a modal dialog named «Åpne rute», focus inside, with the file picker, «Eksempelrute», «Type tur» and the privacy sentence`, await (async () => {
    await openRouteDialog(page);
    const named = await page.getByRole('dialog', { name: 'Åpne rute', exact: true }).isVisible();
    const text = (await dialogOf(page).innerText()).replace(/\s+/g, ' ');
    const parts = (await page.locator('#demo-dialog input[type=file]').count()) === 1 && (await page.getByRole('button', { name: 'Eksempelrute', exact: true }).isVisible()) && (await page.getByRole('combobox', { name: 'Type tur', exact: true }).isVisible());
    return named && (await focusInDialog(page)) && parts && text.includes('Filen leses i nettleseren og lastes ikke opp noe sted.');
  })());
  await page.waitForTimeout(400); // its opening animation (a few px of slide) is over
  const rect = await dialogOf(page).evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.x, r: b.right, y: b.y, b: b.bottom, w: b.width, h: b.height, iw: innerWidth, ih: innerHeight }; });
  if (mobile) check(`${tag}: a sheet from the bottom edge, as wide as the screen and inside it`, Math.abs(rect.x) < 1 && Math.abs(rect.r - rect.iw) < 1 && Math.abs(rect.b - rect.ih) < 1 && rect.y >= 0, JSON.stringify(rect));
  else check(`${tag}: a panel in the middle of the window, not wider than 440 px`, Math.abs((rect.x + rect.r) / 2 - rect.iw / 2) < 2 && Math.abs((rect.y + rect.b) / 2 - rect.ih / 2) < 2 && rect.w <= 441, JSON.stringify(rect));
  const targets = await page.evaluate(() => [...document.querySelectorAll('#demo-dialog button, #demo-dialog select, #demo-dialog .demo-dropzone')].map((e) => { const b = e.getBoundingClientRect(); return `${e.id || e.className} ${Math.round(b.width)}x${Math.round(b.height)}`; }).filter((s) => { const [w, h] = s.split(' ').pop().split('x').map(Number); return w < 43.5 || h < 43.5; }));
  if (mobile) check(`${tag}: every control in it is 44 px or more on touch`, targets.length === 0, targets.join(', '));
  await page.screenshot({ path: join(OUT, `17-dialog-${size.width}x${size.height}.png`) });
  // The page behind it takes nothing: a press where the map is lands on the dialog's backdrop. The viewer's keys are quiet.
  check(`${tag}: the page behind it is out of reach (the backdrop is on top of the viewer)`, await page.evaluate(() => document.elementFromPoint(innerWidth / 2, 100)?.id === 'demo-dialog' || !!document.elementFromPoint(innerWidth / 2, 100)?.closest('#demo-dialog')));
  await page.keyboard.press('3');
  await page.keyboard.press('?');
  await page.waitForTimeout(400);
  check(`${tag}: the viewer's keys (3, ?) do nothing while the dialog has focus`, (await state(page)).mode === '3d' && !(await helpDialogOf(page).isVisible()));
  await page.keyboard.press('Escape');
  await dialogOf(page).waitFor({ state: 'hidden' });
  check(`${tag}: Escape closes it and focus goes back to «Åpne rute»`, await focusBack(page), await activeId(page));
  // The same key does work in the viewer, so the check above can fail.
  const mid = await page.evaluate(() => { const r = document.querySelector('canvas.maplibregl-canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.3 }; });
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.press('3');
  await waitState(page, (s) => s.mode === '2d', 15000).catch(() => {});
  check(`${tag}: control: the same key with focus in the viewer does switch to 2D`, (await state(page)).mode === '2d');
  await page.keyboard.press('3');
  await waitState(page, (s) => s.mode === '3d', 30000).catch(() => {});
  await openRouteDialog(page);
  await page.mouse.click(2, 2); // the backdrop
  await dialogOf(page).waitFor({ state: 'hidden' });
  check(`${tag}: a press on the backdrop closes it, and focus goes back`, await focusBack(page));
  await openRouteDialog(page);
  await dialogOf(page).locator('h2').click(); // a press inside does not close it
  check(`${tag}: a press inside it does not close it`, await dialogOf(page).isVisible());
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  await dialogOf(page).waitFor({ state: 'hidden' });
  check(`${tag}: the close button closes it, and focus goes back`, await focusBack(page));
  await noErrors(`${tag}: no console errors, no page errors`, page, log, { requests: false });
  await browser.close();
}

// C: a route shown closes the dialog; an error is shown where the visitor is looking; dropping works with the dialog closed and open.
{
  const { browser, page, log } = await startPage({ size: { width: 1280, height: 800 } });
  await readyWithRoute(page);
  const errorPlaces = async () => ({
    page: (await page.locator('#demo-error').isVisible()) ? (await page.locator('#demo-error').innerText()).replace(/\s+/g, ' ') : null,
    dialog: (await page.locator('#demo-dialog-error').isVisible()) ? (await page.locator('#demo-dialog-error').innerText()).replace(/\s+/g, ' ') : null,
  });
  await openRouteDialog(page);
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await page.locator('#file').setInputFiles(join(here, '../../test/fixtures/synthetic-bike-20km.gpx'));
  await waitNewRoute(page);
  await dialogOf(page).waitFor({ state: 'hidden', timeout: 5000 });
  check('a route shown from the dialog closes it, and focus is on «Åpne rute»', (await page.evaluate(`${V}.getRoute().title`)) === 'Synthetic bike 20 km' && (await focusBack(page)));
  await openRouteDialog(page);
  await page.locator('#file').setInputFiles({ name: 'notes.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('this is not xml') });
  await page.locator('#demo-dialog-error').waitFor({ state: 'visible', timeout: 10000 });
  let places = await errorPlaces();
  check('a bad file with the dialog open: the error is in the dialog, the dialog stays open, the page\'s box is empty', places.dialog?.includes('Kunne ikke vise filen') && places.page === null && (await dialogOf(page).isVisible()), JSON.stringify(places));
  await page.screenshot({ path: join(OUT, '17-dialog-error.png') });
  await page.keyboard.press('Escape');
  await dialogOf(page).waitFor({ state: 'hidden' });
  await page.locator('#demo-error').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  places = await errorPlaces();
  check('closing the dialog moves the error to the page\'s box (it was not read away), and not twice', places.page?.includes('Kunne ikke vise filen') && places.dialog === null, JSON.stringify(places));
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  check('the box closes with its button', (await errorPlaces()).page === null);
  await dropFile(page, 'notes.gpx', 'this is not xml');
  await page.locator('#demo-error').waitFor({ state: 'visible', timeout: 10000 });
  places = await errorPlaces();
  check('a bad file dropped on the page with the dialog closed: the error is in the page\'s box and the dialog stays closed', places.page?.includes('Kunne ikke vise filen') && places.dialog === null && !(await dialogOf(page).isVisible()), JSON.stringify(places));
  await openRouteDialog(page);
  places = await errorPlaces();
  check('opening the dialog moves that error into it', places.dialog?.includes('Kunne ikke vise filen') && places.page === null, JSON.stringify(places));
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await dropFile(page, 'again.gpx', generateGpx(500));
  await waitNewRoute(page);
  await dialogOf(page).waitFor({ state: 'hidden', timeout: 5000 });
  places = await errorPlaces();
  check('a file dropped while the dialog is open is shown, closes the dialog and clears the error', (await page.evaluate(`${V}.getRoute().title`)) === 'Generated' && places.page === null && places.dialog === null, JSON.stringify(places));
  // The drop overlay: shown while a file is dragged over the page with the dialog closed, never while it is open (the dialog's own
  // place to drop is lit instead), gone again at once when the drag leaves or the file is dropped, and it takes no press.
  await dragEvent(page, 'dragenter');
  const overlayShown = await page.locator('#demo-drop').isVisible();
  const overlayPassive = await page.evaluate(() => getComputedStyle(document.getElementById('demo-drop')).pointerEvents === 'none');
  await page.screenshot({ path: join(OUT, '17-drop-overlay.png') });
  await dragEvent(page, 'dragleave');
  check('dragging a file over the page shows the overlay (it takes no press), and leaving takes it away', overlayShown && overlayPassive && !(await page.locator('#demo-drop').isVisible()) && (await page.evaluate(() => document.documentElement.dataset.demoDragging)) === undefined);
  await dragEvent(page, 'dragenter');
  await dragEvent(page, 'drop');
  check('dropping hides the overlay at once', !(await page.locator('#demo-drop').isVisible()));
  await page.locator('#demo-error').waitFor({ state: 'visible', timeout: 10000 }); // the dropped file is not GPX: an error follows
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  await openRouteDialog(page);
  await dragEvent(page, 'dragenter');
  check('dragging a file over the open dialog lights its drop area and shows no overlay over it', !(await page.locator('#demo-drop').isVisible()) && (await page.evaluate(() => document.documentElement.dataset.demoDragging)) === '');
  await dragEvent(page, 'dragleave');
  check('...and leaving puts both away', (await page.evaluate(() => document.documentElement.dataset.demoDragging)) === undefined);
  await noErrors('dialog, errors and drops: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

// D: the dialog opens by itself only when there is nothing to show: the example did not load.
{
  const blocked = (url) => isExample(url); // its own function, so that unroute below takes away the block and not the walk
  const { browser, page, log } = await startPage({ size: { width: 390, height: 844 }, mobile: true, dpr: 3, block: blocked });
  await dialogOf(page).waitFor({ state: 'visible', timeout: 20000 });
  const errText = (await page.locator('#demo-dialog-error').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('the example did not load: the dialog opened by itself with the reason in it, focus inside, the page\'s box empty, nothing on the map', errText.includes('Kunne ikke laste eksempelruta') && (await focusInDialog(page)) && !(await page.locator('#demo-error').isVisible()) && (await page.evaluate(`${V}.getRoute()`)) === null, errText);
  await page.screenshot({ path: join(OUT, '17-example-failed.png') });
  await page.keyboard.press('Escape');
  await dialogOf(page).waitFor({ state: 'hidden' });
  await page.waitForTimeout(500);
  check('closing it leaves it closed, with the error in the page\'s box where the visitor looks now', !(await dialogOf(page).isVisible()) && (await page.locator('#demo-error').innerText()).includes('Kunne ikke laste eksempelruta'));
  await page.context().unroute(blocked);
  await openRouteDialog(page);
  await page.evaluate('window.__prevRoute = window.kart3dDemo.viewer.getRoute()');
  await page.getByRole('button', { name: 'Eksempelrute', exact: true }).click();
  await waitNewRoute(page);
  await dialogOf(page).waitFor({ state: 'hidden', timeout: 5000 });
  check('«Eksempelrute» in the dialog loads the example (once the file is reachable), closes the dialog and clears the error', (await page.evaluate(`${V}.getRoute().title`)) === 'Synthetic walk 5 km' && !(await page.locator('#demo-error').isVisible()));
  check('no page errors (the blocked request is expected)', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// E: the theme switch. The demo's choice: Auto by default, remembered, forced by ?theme=, given to the viewer, and the demo's own colours follow.
{
  const KEY = 'kart3d-demo-theme';
  const { browser, page, log } = await startPage({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  const read = () => page.evaluate((key) => ({
    choice: document.documentElement.dataset.demoTheme, label: document.getElementById('demo-theme').getAttribute('aria-label'),
    viewer: window.kart3dDemo.viewer.getState().theme, attr: document.getElementById('map').dataset.kart3dTheme,
    scheme: getComputedStyle(document.documentElement).colorScheme, bar: getComputedStyle(document.querySelector('.demo-bar')).backgroundColor,
    page: getComputedStyle(document.body).backgroundColor, stored: localStorage.getItem(key),
  }), KEY);
  const themeButton = page.getByRole('button', { name: /^Tema: / });
  const LIGHT_BAR = 'rgb(255, 255, 255)', DARK_BAR = 'rgb(27, 32, 44)';
  await readyWithRoute(page);
  let t = await read();
  check('theme: Auto to begin with: the button says so, the viewer follows the system (light here), the page is light, nothing stored', t.choice === 'auto' && t.label === 'Tema: Auto' && t.viewer === 'light' && t.attr === 'light' && t.bar === LIGHT_BAR && t.stored === null, JSON.stringify(t));
  check('theme: the page\'s colour-scheme allows both, so native controls follow the system', t.scheme === 'light dark', t.scheme);
  await page.emulateMedia({ colorScheme: 'dark' });
  await waitState(page, (s) => s.theme === 'dark', 5000).catch(() => {});
  t = await read();
  check('theme: Auto follows the system live: the viewer, the element and the demo\'s own bar all go dark with no script of the demo', t.viewer === 'dark' && t.attr === 'dark' && t.bar === DARK_BAR && t.choice === 'auto', JSON.stringify(t));
  await page.screenshot({ path: join(OUT, '17-auto-dark.png') });
  await themeButton.click();
  t = await read();
  check('theme: the first press gives «Lys»: the viewer and the page are light although the system is dark, and it is stored', t.choice === 'light' && t.label === 'Tema: Lys' && t.viewer === 'light' && t.attr === 'light' && t.bar === LIGHT_BAR && t.scheme === 'light' && t.stored === 'light', JSON.stringify(t));
  await themeButton.click();
  t = await read();
  const look = await page.evaluate(`({ bg: ${MAP}.getPaintProperty('kart3d-background', 'background-color'), sky: ${MAP}.getSky()['sky-color'] })`);
  check('theme: the second press gives «Mørk»: the viewer (state, element, night sky and dark map) and the page are dark, native controls dark, stored', t.choice === 'dark' && t.label === 'Tema: Mørk' && t.viewer === 'dark' && t.attr === 'dark' && t.bar === DARK_BAR && t.scheme === 'dark' && t.stored === 'dark' && look.bg === '#141a26' && look.sky === '#0b1220', JSON.stringify({ ...t, look }));
  await page.emulateMedia({ colorScheme: 'light' }); // not null: that would hand the choice back to this machine's own setting
  await page.screenshot({ path: join(OUT, '17-theme-dark.png') });
  // The dialog, the error box and the overlay in dark: the demo's colours, and a native select that follows.
  await openRouteDialog(page);
  const dialogLook = await page.evaluate(() => ({ bg: getComputedStyle(document.getElementById('demo-dialog')).backgroundColor, select: getComputedStyle(document.getElementById('activity')).colorScheme, fg: getComputedStyle(document.getElementById('demo-dialog')).color }));
  check('theme dark: the dialog is dark with light text, and its select takes the dark colour-scheme', dialogLook.bg === DARK_BAR && dialogLook.select === 'dark' && /rgb\(2[0-9]{2}, 2[0-9]{2}, 2[0-9]{2}\)/.test(dialogLook.fg), JSON.stringify(dialogLook));
  await page.locator('#file').setInputFiles({ name: 'notes.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('this is not xml') });
  await page.locator('#demo-dialog-error').waitFor({ state: 'visible', timeout: 10000 });
  const errLook = await page.evaluate(() => getComputedStyle(document.getElementById('demo-dialog-error')).backgroundColor);
  await page.screenshot({ path: join(OUT, '17-theme-dark-dialog.png') });
  await page.keyboard.press('Escape');
  const boxLook = await page.evaluate(() => getComputedStyle(document.getElementById('demo-error')).backgroundColor);
  check('theme dark: the error (in the dialog and in the page\'s box) is a dark red, not the light pink', errLook === 'rgb(74, 35, 38)' && boxLook === 'rgb(74, 35, 38)', `${errLook} | ${boxLook}`);
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  await dragEvent(page, 'dragenter');
  const dropLook = await page.evaluate(() => getComputedStyle(document.querySelector('#demo-drop p')).backgroundColor);
  await dragEvent(page, 'dragleave');
  check('theme dark: the drop overlay\'s label is dark', dropLook === DARK_BAR, dropLook);
  // It lasts: a reload opens on the same choice, and the viewer is made with it (its state says so as soon as it exists).
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  t = await read();
  check('theme: «Mørk» survives a reload: the button, the page and the viewer (made with it)', t.choice === 'dark' && t.label === 'Tema: Mørk' && t.viewer === 'dark' && t.attr === 'dark' && t.bar === DARK_BAR && t.stored === 'dark', JSON.stringify(t));
  await themeButton.click();
  t = await read();
  check('theme: the third press is «Auto» again, and that is what is stored and what a reload gives', t.choice === 'auto' && t.stored === 'auto' && t.viewer === 'light', JSON.stringify(t));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  check('theme: «Auto» survives a reload', (await read()).choice === 'auto');
  await noErrors('theme switch: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}
{
  const KEY = 'kart3d-demo-theme';
  // ?theme= forces one for the visit, and is never written; a press is the visitor's own choice and is.
  const { browser, page, log } = await launch({ size: { width: 1280, height: 800 } });
  await page.goto(`${URL_}?theme=dark`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  const read = () => page.evaluate((key) => ({ choice: document.documentElement.dataset.demoTheme, viewer: window.kart3dDemo.viewer.getState().theme, stored: localStorage.getItem(key) }), KEY);
  let t = await read();
  check('?theme=dark: the page and the viewer are dark with the system light, and nothing is stored', t.choice === 'dark' && t.viewer === 'dark' && t.stored === null, JSON.stringify(t));
  await page.evaluate((key) => localStorage.setItem(key, 'dark'), KEY);
  await page.goto(`${URL_}?theme=light`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  t = await read();
  check('?theme=light wins over a stored «Mørk», which stays as it was', t.choice === 'light' && t.viewer === 'light' && t.stored === 'dark', JSON.stringify(t));
  await page.goto(`${URL_}?theme=sepia`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  t = await read();
  check('?theme=something else is ignored: the stored choice holds', t.choice === 'dark' && t.viewer === 'dark', JSON.stringify(t));
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  check('no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

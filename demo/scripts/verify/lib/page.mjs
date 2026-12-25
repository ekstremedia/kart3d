// Waiting for the viewer and the map, and working the interface the way a user does.
import { V, MAP } from './env.mjs';

export const state = (page) => page.evaluate(`${V}.getState()`);
export const waitState = (page, predicate, timeout = 45000) =>
  page.waitForFunction(`(${predicate})(${V}.getState())`, null, { timeout });
// Camera at rest and tiles for the view loaded.
export const settle = async (page) => {
  await page.waitForFunction(`!${MAP}.isMoving() && ${MAP}.areTilesLoaded()`, null, { timeout: 45000 });
  await page.waitForTimeout(400);
};
// The built-in interface, the way a user works it: the one 2D/3D toggle, the list of basemaps and the list of speeds.
// They are found the way a user (or a screen reader) finds them, by their accessible names: the demo's words are the Norwegian
// defaults (src/ui/strings.ts: modeLabel + mode3d, basemapLabel, basemap_<id>, speedLabel).
export const BASEMAP_NAMES = { topo: 'Kart', toporaster: 'Turkart', topograatone: 'Gråtone' };
const modeToggle = (page) => page.getByRole('button', { name: 'Visning: 3D', exact: true });
export const layersButton = (page) => page.getByRole('button', { name: 'Kartlag', exact: true });
export const speedButton = (page) => page.getByRole('button', { name: /^Hastighet: / });
export const toggleMode = (page) => modeToggle(page).click();
export const chooseBasemap = async (page, id) => {
  await layersButton(page).click();
  await page.getByRole('menuitemradio', { name: BASEMAP_NAMES[id], exact: true }).click();
};
export const chooseSpeed = async (page, speed) => {
  await speedButton(page).click();
  // The demo's words are Norwegian: the decimal separator is a comma («0,5×»).
  await page.getByRole('menuitemradio', { name: `${String(speed).replace('.', ',')}×`, exact: true }).click();
};
export async function dropFile(page, name, text) {
  await page.evaluate(({ name, text }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: 'application/gpx+xml' }));
    window.__prevRoute = window.kart3dDemo.viewer.getRoute();
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { name, text });
}
export const waitNewRoute = (page) => page.waitForFunction(`${V}.getRoute() !== window.__prevRoute`, null, { timeout: 30000 });
// The demo's dialog (the file picker, the example, «Type tur»), opened the way a visitor opens it: with «Åpne rute» in the app bar.
export const openRouteDialog = async (page) => {
  await page.getByRole('button', { name: 'Åpne rute', exact: true }).click();
  await page.locator('#demo-dialog').waitFor({ state: 'visible' });
};
// The viewer in a box of its own, in a large window, like a host's card: the container queries follow the box, not the window. The
// box is a fixed one under the demo's app bar, so nothing of the demo is on it. (The viewer is made first: its view is made again
// with «Vis hele ruta» where that matters.)
export const boxViewer = (page, [w, h], { left = 40, top = 80 } = {}) =>
  page.evaluate(([w, h, left, top]) => {
    const m = document.getElementById('map');
    m.style.position = 'fixed'; m.style.flex = 'none'; m.style.left = `${left}px`; m.style.top = `${top}px`; m.style.width = `${w}px`; m.style.height = `${h}px`;
  }, [w, h, left, top]);

export const helpDialogOf = (page) => page.getByRole('dialog', { name: 'Slik bruker du kartet', exact: true });

/**
 * The rail: one column of buttons at the inline end of the map. Map layers (a list of the basemaps), 2D/3D (one toggle), show
 * the whole route (only on a route viewer), the compass (its needle follows the bearing, a press turns north up), and zoom in
 * and out (the stylesheet shows these only where there is a mouse: on a touch screen, pinch zooms). It draws what the viewer's
 * state says and asks the viewer to act.
 *
 * The help button («?») is last in the column. It is not part of the map's controls: it opens the help (`help.ts`), which works
 * with no map as well, so it is never disabled.
 */

import type { CameraControls, MapViewer, ViewerState } from '../map/viewer.js';
import { iconButton } from './buttons.js';
import { el } from './dom.js';
import { createPopover } from './popover.js';
import type { Popover } from './popover.js';
import { basemapLabel } from './strings.js';
import type { Strings } from './strings.js';

/** The part of a viewer the rail uses; `fitRoute` only a route viewer has. */
export type RailHost = Pick<MapViewer, 'getSources' | 'getState' | 'setBasemap' | 'setMode'> & { fitRoute?: () => void };

export interface Rail {
  element: HTMLElement;
  /** The buttons the keyboard shortcuts press (`fit` only on a route viewer). */
  buttons: { layers: HTMLButtonElement; mode: HTMLButtonElement; fit: HTMLButtonElement | null; help: HTMLButtonElement };
  /** Draws the state; `disabled` is true when there is no map to control. */
  update(state: ViewerState, disabled: boolean): void;
  dispose(): void;
}

export interface RailOptions {
  viewer: RailHost;
  camera: CameraControls;
  strings: Strings;
  /** The overlay the basemap list opens in. */
  overlay: HTMLElement;
}

/** The compass needle turns by less than this many degrees: not worth a style change. */
const BEARING_EPSILON = 0.05;

export function createRail({ viewer, camera, strings, overlay }: RailOptions): Rail {
  const element = el('div', 'kart3d-rail');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', strings.mapControlsLabel);
  const cleanups: Array<() => void> = [];
  const listen = (target: HTMLElement, handler: (event: Event) => void): void => {
    target.addEventListener('click', handler);
    cleanups.push(() => target.removeEventListener('click', handler));
  };

  // Map layers: a button that opens the list of basemaps.
  const layers = iconButton('kart3d-layers', strings.basemapLabel, 'layers');
  const basemaps: Popover = createPopover({
    anchor: layers,
    host: overlay,
    label: strings.basemapLabel,
    items: Object.keys(viewer.getSources().basemaps).map((id) => ({ value: id, label: basemapLabel(strings, id) })),
    placement: 'beside',
    onChoose: (id) => viewer.setBasemap(id),
  });
  cleanups.push(() => basemaps.dispose());

  // 2D/3D: one toggle, pressed when the map is in 3D. A press in 2D asks for 3D, which retries terrain that failed.
  const mode = iconButton('kart3d-mode', `${strings.modeLabel}: ${strings.mode3d}`, null, strings.mode3d);
  listen(mode, () => viewer.setMode(viewer.getState().mode === '3d' ? '2d' : '3d'));

  element.append(layers, mode);

  let fit: HTMLButtonElement | null = null;
  if (typeof viewer.fitRoute === 'function') {
    fit = iconButton('kart3d-fit', strings.fitRoute, 'fit');
    listen(fit, () => viewer.fitRoute?.());
    element.append(fit);
  }

  // The compass: the needle shows the bearing at all times; a press turns north up and keeps the tilt.
  const compass = iconButton('kart3d-compass', strings.compassLabel, 'compass');
  const needle = compass.querySelector<SVGElement>('.kart3d-needle');
  let shown = Number.NaN;
  const showBearing = (bearing: number): void => {
    if (Math.abs(bearing - shown) < BEARING_EPSILON) return;
    shown = bearing;
    needle?.style.setProperty('transform', `rotate(${-bearing}deg)`);
  };
  showBearing(camera.bearing());
  cleanups.push(camera.onBearing(showBearing));
  listen(compass, (event) => camera.resetNorth(event));

  const zoomIn = iconButton('kart3d-zoom kart3d-zoom-in', strings.zoomIn, 'plus');
  const zoomOut = iconButton('kart3d-zoom kart3d-zoom-out', strings.zoomOut, 'minus');
  listen(zoomIn, (event) => camera.zoomIn(event));
  listen(zoomOut, (event) => camera.zoomOut(event));
  const help = iconButton('kart3d-help-button', strings.helpLabel, 'help');
  element.append(compass, zoomIn, zoomOut, help);

  const buttons = [layers, mode, ...(fit ? [fit] : []), compass, zoomIn, zoomOut];
  return {
    element,
    buttons: { layers, mode, fit, help },
    update(state, disabled) {
      const threeD = state.mode === '3d';
      mode.setAttribute('aria-pressed', String(threeD));
      basemaps.setValue(state.basemap);
      for (const button of buttons) button.disabled = disabled;
      if (disabled) basemaps.close();
    },
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup();
      element.remove();
    },
  };
}

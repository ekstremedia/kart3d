/**
 * The rail: one column of buttons at the inline end of the map. Map layers (a list of the basemaps), 2D/3D (one toggle), show
 * the whole route (only on a route viewer), the compass (its needle follows the bearing, a press turns north up), and zoom in
 * and out (the stylesheet shows these only where there is a mouse: on a touch screen, pinch zooms), and full screen (unless the
 * `fullscreen` option is off). It draws what the viewer's state says and asks the viewer to act. On a route viewer a reset button for
 * the flyover's camera distance comes last, shown only while the distance is not the preset's own.
 *
 * The help button («?») is the last of the map's buttons (the reset above comes after it, so that it moves nothing). It is not part of the map's controls: it opens the help (`help.ts`), which works
 * with no map as well, so it is never disabled.
 */

import type { FlyoverSnapshot } from '../flyover/types.js';
import type { CameraControls, MapViewer, RouteViewerState, ViewerState } from '../map/viewer.js';
import { iconButton, setIcon, setLabel } from './buttons.js';
import { el } from './dom.js';
import type { Fullscreen } from './fullscreen.js';
import { createPopover } from './popover.js';
import type { Popover } from './popover.js';
import { basemapLabel } from './strings.js';
import type { Strings } from './strings.js';

/** The part of a viewer the rail uses; `fitRoute` only a route viewer has. */
export type RailHost = Pick<MapViewer, 'getSources' | 'getState' | 'setBasemap' | 'setMode'> & {
  fitRoute?: () => void;
  setNorthUp?: (northUp: boolean) => void;
  setFollowZoom?: (offset: number) => void;
};

export interface Rail {
  element: HTMLElement;
  /** The buttons the keyboard shortcuts press (`fit` only on a route viewer, `layers` only where there is more than one basemap to choose from). */
  buttons: { layers: HTMLButtonElement | null; mode: HTMLButtonElement; fit: HTMLButtonElement | null; fullscreen: HTMLButtonElement | null; help: HTMLButtonElement };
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
  /** The viewer's full screen, which the button toggles and follows. Absent: no button (the `fullscreen` option is off). */
  fullscreen?: Fullscreen | null;
}

/** The compass needle turns by less than this many degrees: not worth a style change. */
const BEARING_EPSILON = 0.05;

/**
 * The flyover's state when a compass press means "switch north up on or off" and not "turn the map north up": a 2D map, a flyover
 * that plays, and a camera that rides the rig. Null in every other case (3D, nothing playing, the camera detached, no flyover),
 * where a press is the plain north-up move of the user's own, which in 3D also detaches the flyover.
 */
function northUpToggle(viewer: RailHost, state: ViewerState = viewer.getState()): FlyoverSnapshot | null {
  const flyover = (state as RouteViewerState).flyover;
  if (typeof viewer.setNorthUp !== 'function' || !flyover || state.mode !== '2d') return null;
  return flyover.playing && flyover.following ? flyover : null;
}

export function createRail({ viewer, camera, strings, overlay, fullscreen = null }: RailOptions): Rail {
  const element = el('div', 'kart3d-rail');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', strings.mapControlsLabel);
  const cleanups: Array<() => void> = [];
  const listen = (target: HTMLElement, handler: (event: Event) => void): void => {
    target.addEventListener('click', handler);
    cleanups.push(() => target.removeEventListener('click', handler));
  };

  // Map layers: a button that opens the list of basemaps. A list of one is no choice, so a viewer with a single basemap (a host that
  // draws its own map over it, see `getMap`) has no button.
  const basemapIds = Object.keys(viewer.getSources().basemaps);
  const layers = basemapIds.length > 1 ? iconButton('kart3d-layers', strings.basemapLabel, 'layers') : null;
  const basemaps: Popover | null = layers
    ? createPopover({
        anchor: layers,
        host: overlay,
        label: strings.basemapLabel,
        items: basemapIds.map((id) => ({ value: id, label: basemapLabel(strings, id) })),
        placement: 'beside',
        onChoose: (id) => viewer.setBasemap(id),
      })
    : null;
  if (basemaps) cleanups.push(() => basemaps.dispose());

  // 2D/3D: one toggle, pressed when the map is in 3D. A press in 2D asks for 3D, which retries terrain that failed.
  const mode = iconButton('kart3d-mode', `${strings.modeLabel}: ${strings.mode3d}`, null, strings.mode3d);
  listen(mode, () => viewer.setMode(viewer.getState().mode === '3d' ? '2d' : '3d'));

  if (layers) element.append(layers);
  element.append(mode);

  let fit: HTMLButtonElement | null = null;
  if (typeof viewer.fitRoute === 'function') {
    fit = iconButton('kart3d-fit', strings.fitRoute, 'fit');
    listen(fit, () => viewer.fitRoute?.());
    element.append(fit);
  }

  // The compass: the needle shows the bearing at all times. A press turns north up and keeps the tilt, except while a 2D flyover
  // plays with the camera on the rig: there it switches the flyover between turning with the route and north up (`northUpToggle`).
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
  listen(compass, (event) => {
    const flyover = northUpToggle(viewer);
    if (flyover) viewer.setNorthUp?.(!flyover.northUp);
    else camera.resetNorth(event);
  });

  const zoomIn = iconButton('kart3d-zoom kart3d-zoom-in', strings.zoomIn, 'plus');
  const zoomOut = iconButton('kart3d-zoom kart3d-zoom-out', strings.zoomOut, 'minus');
  listen(zoomIn, (event) => camera.zoomIn(event));
  listen(zoomOut, (event) => camera.zoomOut(event));
  element.append(compass, zoomIn, zoomOut);

  // Full screen: the button follows what the page really says (a `fullscreenchange` the browser made counts), in its icon, its name
  // and `aria-pressed`. It is the page's and not the map's, like «?»: never disabled, so a viewer in the CSS full screen can always be left.
  let fullscreenButton: HTMLButtonElement | null = null;
  if (fullscreen) {
    const toggle = iconButton('kart3d-fullscreen', strings.fullscreenEnter, 'fullscreen');
    fullscreenButton = toggle;
    const showFullscreen = (): void => {
      const on = fullscreen.active();
      toggle.setAttribute('aria-pressed', String(on));
      setLabel(toggle, on ? strings.fullscreenLeave : strings.fullscreenEnter);
      setIcon(toggle, on ? 'fullscreenExit' : 'fullscreen');
    };
    showFullscreen();
    listen(toggle, () => fullscreen.toggle());
    cleanups.push(fullscreen.onChange(showFullscreen));
    element.append(toggle);
  }

  const help = iconButton('kart3d-help-button', strings.helpLabel, 'help');
  element.append(help);

  // The camera distance's reset, on a route viewer: last, so that showing it moves no button above it, and not hidden on a touch screen
  // (a pinch made the distance, and there is no zoom button there to undo it).
  let zoomReset: HTMLButtonElement | null = null;
  if (typeof viewer.setFollowZoom === 'function') {
    zoomReset = iconButton('kart3d-zoom-reset', strings.zoomReset, 'zoomReset');
    zoomReset.hidden = true;
    listen(zoomReset, () => viewer.setFollowZoom?.(0));
    element.append(zoomReset);
  }

  const buttons = [...(layers ? [layers] : []), mode, ...(fit ? [fit] : []), compass, zoomIn, zoomOut, ...(zoomReset ? [zoomReset] : [])];
  return {
    element,
    buttons: { layers, mode, fit, fullscreen: fullscreenButton, help },
    update(state, disabled) {
      const threeD = state.mode === '3d';
      mode.setAttribute('aria-pressed', String(threeD));
      // Pressed: north up is the flyover's choice in 2D (it lasts through pause and a new route, and in 3D it does nothing).
      // The name says what a press does now.
      const flyover = (state as RouteViewerState).flyover;
      if (typeof viewer.setNorthUp === 'function' && flyover) compass.setAttribute('aria-pressed', String(flyover.northUp && !threeD));
      else compass.removeAttribute('aria-pressed');
      setLabel(compass, northUpToggle(viewer, state)?.northUp ? strings.compassTurnLabel : strings.compassLabel);
      if (zoomReset) zoomReset.hidden = !(flyover && flyover.zoomOffset !== 0);
      basemaps?.setValue(state.basemap);
      for (const button of buttons) button.disabled = disabled;
      if (disabled) basemaps?.close();
    },
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup();
      element.remove();
    },
  };
}

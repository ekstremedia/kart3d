/**
 * The built-in interface in plain DOM: credits, status messages, and the toolbar.
 *
 * - Credits («© Kartverket», the terrain credit) are always drawn, also with `controls: false`.
 * - Status messages (no WebGL, tiles failing, terrain unavailable) are always drawn too: they say
 *   what is on screen.
 * - The toolbar (flyover buttons, basemap, 2D/3D, «Vis hele ruta») and the elevation profile are
 *   drawn when `controls` is true.
 *
 * Theme it with the `--kart3d-*` CSS variables in `kart3d/style.css`. Only this file touches
 * the DOM, and only when a viewer is mounted.
 */

import type { MapViewer, RouteViewerState, ViewerState } from '../map/viewer.js';
import { buildCredits } from '../map/sources.js';
import { el } from './dom.js';
import { basemapLabel } from './strings.js';
import type { Strings } from './strings.js';
import { describeUi } from './viewModel.js';
import { createFlyoverControls, hasFlyover } from './flyoverControls.js';
import type { FlyoverControls } from './flyoverControls.js';
import { hasProfile, mountProfile } from './profile.js';
import type { CutEvent } from '../flyover/types.js';

type FitCapable = MapViewer & { fitRoute(): void };
type CutCapable = MapViewer & { on(event: 'cut', listener: (cut: CutEvent) => void): () => void };

export function mountUi(viewer: MapViewer, element: HTMLElement, strings: Strings, options: { controls: boolean }): () => void {
  element.classList.add('kart3d-root');
  const ui = el('div', 'kart3d-ui');
  element.append(ui);

  // The no-WebGL panel fills the map, under everything else.
  const alert = el('div', 'kart3d-alert');
  alert.setAttribute('role', 'alert');
  alert.hidden = true;
  ui.append(alert);

  // Two stacks, so that what is in them can never overlap however the toolbar wraps or the credits break into lines:
  // the toolbar with the status line under it at the top, the profile with the credits under it at the bottom.
  const top = el('div', 'kart3d-top');
  const bottom = el('div', 'kart3d-bottom');
  ui.append(top, bottom);

  // The profile's place in the bottom stack, above the credits (it has no height until a profile is drawn in it).
  const profileSlot = el('div', 'kart3d-profile-slot');
  bottom.append(profileSlot);

  // Credits: always.
  const credits = el('div', 'kart3d-credits');
  bottom.append(credits);

  // Status line: always.
  const status = el('div', 'kart3d-status');
  status.setAttribute('role', 'status');
  status.hidden = true;
  top.append(status);

  // Toolbar: only with controls.
  let toolbar: HTMLElement | null = null;
  let select: HTMLSelectElement | null = null;
  let btn2d: HTMLButtonElement | null = null;
  let btn3d: HTMLButtonElement | null = null;
  let fitButton: HTMLButtonElement | null = null;
  let flyoverControls: FlyoverControls | null = null;
  const cleanups: Array<() => void> = [];
  if (options.controls) {
    toolbar = el('div', 'kart3d-toolbar');
    toolbar.setAttribute('role', 'toolbar');

    select = el('select', 'kart3d-select');
    select.setAttribute('aria-label', strings.basemapLabel);
    for (const id of Object.keys(viewer.getSources().basemaps)) {
      const option = el('option', '', basemapLabel(strings, id));
      option.value = id;
      select.append(option);
    }
    const onSelect = (): void => viewer.setBasemap((select as HTMLSelectElement).value);
    select.addEventListener('change', onSelect);
    cleanups.push(() => select?.removeEventListener('change', onSelect));

    const modes = el('div', 'kart3d-segmented');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', strings.modeLabel);
    btn2d = el('button', 'kart3d-button', strings.mode2d);
    btn3d = el('button', 'kart3d-button', strings.mode3d);
    btn2d.type = btn3d.type = 'button';
    const on2d = (): void => viewer.setMode('2d');
    const on3d = (): void => viewer.setMode('3d');
    btn2d.addEventListener('click', on2d);
    btn3d.addEventListener('click', on3d);
    cleanups.push(() => btn2d?.removeEventListener('click', on2d), () => btn3d?.removeEventListener('click', on3d));
    modes.append(btn2d, btn3d);
    toolbar.append(select, modes);

    if (hasFlyover(viewer)) {
      flyoverControls = createFlyoverControls(viewer, strings);
      toolbar.prepend(flyoverControls.element);
      cleanups.push(() => flyoverControls?.dispose());
    }

    if ('fitRoute' in viewer && typeof (viewer as FitCapable).fitRoute === 'function') {
      const fit = el('button', 'kart3d-button kart3d-fit', strings.fitRoute);
      fit.type = 'button';
      const onFit = (): void => (viewer as FitCapable).fitRoute();
      fit.addEventListener('click', onFit);
      cleanups.push(() => fit.removeEventListener('click', onFit));
      fitButton = fit;
      toolbar.append(fit);
    }
    top.prepend(toolbar);
    // The elevation profile, the timeline of the flyover, above the credits.
    if (hasProfile(viewer)) cleanups.push(mountProfile(viewer, profileSlot, strings));
  }

  // The fade over a cut: the flyover jumps across a gap in the route, half way through this.
  if (options.controls && 'play' in viewer) {
    const fade = el('div', 'kart3d-fade');
    fade.setAttribute('aria-hidden', 'true');
    ui.append(fade);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const offCut = (viewer as CutCapable).on('cut', (cut) => {
      fade.style.setProperty('--kart3d-cut-ms', `${cut.duration_ms}ms`);
      fade.classList.remove('kart3d-fading');
      void fade.offsetWidth; // restart the animation if one is still running
      fade.classList.add('kart3d-fading');
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => fade.classList.remove('kart3d-fading'), cut.duration_ms);
    });
    cleanups.push(offCut, () => {
      if (timer !== null) clearTimeout(timer);
      fade.remove();
    });
  }

  let creditsFor = '';
  const render = (state: ViewerState): void => {
    if (creditsFor !== state.basemap) {
      creditsFor = state.basemap;
      credits.replaceChildren();
      buildCredits(viewer.getSources(), state.basemap, strings.terrainCreditLabel).forEach((html, i) => {
        if (i > 0) credits.append(document.createTextNode(' | '));
        const span = el('span', 'kart3d-credit');
        span.innerHTML = html; // our own configured credit strings, with a link
        for (const a of span.querySelectorAll('a')) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        credits.append(span);
      });
    }
    const model = describeUi(state, strings);
    status.hidden = !model.message || model.message.kind === 'alert';
    alert.hidden = model.message?.kind !== 'alert';
    if (model.message) {
      const target = model.message.kind === 'alert' ? alert : status;
      target.textContent = model.message.text;
      status.dataset.kind = model.message.kind;
    }
    element.dataset.kart3dMode = state.mode;
    element.dataset.kart3dTerrain = state.terrain;
    if (toolbar && select && btn2d && btn3d) {
      select.value = state.basemap;
      select.disabled = btn2d.disabled = btn3d.disabled = model.toolbarDisabled;
      if (fitButton) fitButton.disabled = model.toolbarDisabled;
      flyoverControls?.update((state as RouteViewerState).flyover, model.flyoverDisabled);
      btn2d.setAttribute('aria-pressed', String(state.mode === '2d'));
      btn3d.setAttribute('aria-pressed', String(state.mode === '3d'));
    }
  };

  render(viewer.getState());
  const off = viewer.on('state', render);

  return () => {
    off();
    for (const cleanup of cleanups) cleanup();
    ui.remove();
    element.classList.remove('kart3d-root');
    delete element.dataset.kart3dMode;
    delete element.dataset.kart3dTerrain;
  };
}

/**
 * The built-in interface in plain DOM, over the map:
 *
 * - Credits («© Kartverket», the terrain credit): one line at the very bottom. Always drawn, also with `controls: false`.
 * - Status messages (no WebGL, tiles failing, terrain unavailable): top centre, a quiet pill. Always drawn too: they say
 *   what is on screen.
 * - With `controls`: the rail (map layers, 2D/3D, show whole route, compass, zoom, full screen) at the top, inline end; the dock (the
 *   elevation profile, or the slim scrub bar where it is hidden, with the flyover buttons and the profile's toggle under it) at
 *   the bottom; «Følg» just above the dock; the fade over a cut.
 *   The route card (the route's title and the host's totals) is at the top inline start, and the status line under it.
 *   The «?» button, last in the rail, opens the help (a modal sheet inside the element, above the credits line); the keyboard
 *   shortcuts (`shortcuts.ts`) press the buttons, while focus is inside the element.
 *
 * Theme it with the `--kart3d-*` CSS variables in `kart3d/style.css`. The viewer's element carries `data-kart3d-theme`
 * ('light' or 'dark', the theme on screen), which the stylesheet's defaults follow. The layout answers to the size of the
 * element, not of the window (container queries). Only the files in `ui/` touch the DOM, and only when a viewer is mounted.
 */

import type { MapViewer, MountOptions, RouteViewerState, ViewerState } from '../map/viewer.js';
import { readMapColors } from './colors.js';
import { measureCoverage } from './coverage.js';
import { createCredits, creditElements } from './credits.js';
import { el } from './dom.js';
import { hasCuts, mountFade } from './fade.js';
import { createFlyoverControls, hasFlyover } from './flyoverControls.js';
import type { FlyoverControls } from './flyoverControls.js';
import { createFullscreen } from './fullscreen.js';
import { createHelp, readDeviceHints } from './help.js';
import { describeHelp } from './helpContent.js';
import { hasProfile, mountProfile } from './profile.js';
import { createRail } from './rail.js';
import type { Rail, RailHost } from './rail.js';
import { createRouteCard, hasRouteCard } from './routeCard.js';
import { mountShortcuts } from './shortcuts.js';
import { createStatus } from './status.js';
import type { Strings } from './strings.js';
import { describeUi } from './viewModel.js';

/** A container lower than this (px) starts with the profile hidden: the graph would take too much of a small map. */
const SHORT_CONTAINER_PX = 420;

/** True for a container that is laid out and lower than `SHORT_CONTAINER_PX`; one with no height yet (nothing to measure) is not short. */
function isShortContainer(element: HTMLElement): boolean {
  const height = element.getBoundingClientRect().height;
  return height > 0 && height < SHORT_CONTAINER_PX;
}

export function mountUi(viewer: MapViewer, element: HTMLElement, strings: Strings, options: MountOptions): () => void {
  element.classList.add('kart3d-root');
  const ui = el('div', 'kart3d-ui');
  element.append(ui);
  const cleanups: Array<() => void> = [];

  const status = createStatus();
  const credits = createCredits(viewer, strings);

  // Two zones over the map, so that what is in them can never overlap however the credits break into lines or the status
  // line grows. The top: the route card's slot with the status line under it, and the rail beside them. The bottom: the dock,
  // with the credits under it.
  const top = el('div', 'kart3d-top');
  const topMain = el('div', 'kart3d-top-main');
  const cardSlot = el('div', 'kart3d-card-slot');
  topMain.append(cardSlot, status.line);
  top.append(topMain);
  const bottom = el('div', 'kart3d-bottom');
  // `credits: false`: the host shows the credits itself. The element is still made, so the help's map data and its reserve keep working.
  const showCredits = options.credits !== false;
  if (showCredits) bottom.append(credits.element);
  // The no-WebGL panel fills the map, under everything else.
  ui.append(status.alert, top, bottom);

  let rail: Rail | null = null;
  let flyoverControls: FlyoverControls | null = null;
  let profileToggle: HTMLButtonElement | null = null;
  /** Rebuilds the help's map data (the basemap changed while it is open). */
  let refreshHelpCredits: (() => void) | null = null;
  if (options.controls) {
    // Full screen is the element's own, made before the rail so that it is taken down after it (leaving full screen if it is in it).
    const fullscreen = options.fullscreen === false ? null : createFullscreen(element);
    if (fullscreen) cleanups.push(() => fullscreen.dispose());
    rail = createRail({ viewer: viewer as RailHost, camera: options.camera, strings, overlay: ui, fullscreen });
    top.append(rail.element);
    cleanups.push(() => rail?.dispose());

    // The route card: the route's title and the host's totals, in the slot at the top inline start.
    if (options.routeCard !== false && hasRouteCard(viewer)) {
      const card = createRouteCard({ viewer, strings, onRouteChange: options.onRouteChange });
      cardSlot.append(card.element);
      cleanups.push(() => card.dispose());
    }

    // The dock: the elevation profile on top, the flyover's row under it.
    if (hasFlyover(viewer) || hasProfile(viewer)) {
      const dock = el('div', 'kart3d-dock');
      const profileSlot = el('div', 'kart3d-profile-slot');
      dock.append(profileSlot);
      bottom.prepend(dock);
      cleanups.push(() => dock.remove());
      if (hasFlyover(viewer)) {
        flyoverControls = createFlyoverControls({ viewer, strings, overlay: ui });
        dock.append(flyoverControls.element);
        top.append(flyoverControls.follow);
        cleanups.push(() => flyoverControls?.dispose());
      }
      if (hasProfile(viewer)) {
        const profile = mountProfile(
          viewer,
          profileSlot,
          strings,
          { theme: () => viewer.getState().theme, onThemeRefresh: options.onThemeRefresh },
          { shown: options.profile ?? !isShortContainer(element) },
        );
        // A host that turned the button off keeps the toggle out of the page (it is never shown, so nothing can press it, and the `H` key and the help have no profile to name).
        if (options.profileToggle !== false) {
          (flyoverControls?.element ?? dock).append(profile.toggle);
          profileToggle = profile.toggle;
        }
        cleanups.push(() => profile.dispose());
      }
    }

    // The help, and the keys that go with it. What the help says is asked each time it opens, from what this viewer has then: a
    // profile with no data has no toggle, a route viewer may have no route (yet), and the credits are those of the basemap on show.
    const buttons = rail.buttons;
    const help = createHelp({
      strings,
      button: buttons.help,
      overlay: ui,
      host: element,
      // The rest of the viewer is inert while the help is open: the rail, the route card and «Følg» (all in `top`), the dock and
      // whatever MapLibre made in the element (the canvas). The credits line stays live.
      inert: () => [top, ...ui.querySelectorAll<HTMLElement>('.kart3d-dock'), ...[...element.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child !== ui)],
      sections: () =>
        describeHelp({
          strings,
          features: { flyover: hasFlyover(viewer), profile: profileToggle !== null && !profileToggle.hidden, fit: buttons.fit !== null, fullscreen: buttons.fullscreen !== null, layers: buttons.layers !== null },
          route: hasRouteCard(viewer) && viewer.getRoute() !== null,
          basemaps: Object.keys(viewer.getSources().basemaps),
          ...readDeviceHints(),
        }),
      credits: () => creditElements(viewer, strings, viewer.getState().basemap),
      // The colours the map layers are drawn with: the same reading of the same element as the viewer's own (`ViewerDeps.readMapColors`).
      colors: () => readMapColors(element, viewer.getState().theme),
      onThemeRefresh: options.onThemeRefresh,
      reserve: credits.element,
    });
    cleanups.push(() => help.dispose());
    refreshHelpCredits = () => help.refreshCredits();
    cleanups.push(() => (refreshHelpCredits = null));
    cleanups.push(
      mountShortcuts({
        element,
        overlay: ui,
        helpOpen: () => help.isOpen(),
        targets: {
          play: flyoverControls?.buttons.play,
          stop: flyoverControls?.buttons.stop,
          follow: flyoverControls?.buttons.follow,
          speed: flyoverControls?.speed,
          fit: rail.buttons.fit,
          mode: rail.buttons.mode,
          layers: rail.buttons.layers,
          fullscreen: rail.buttons.fullscreen,
          profile: profileToggle,
          help: rail.buttons.help,
        },
      }),
    );

    // `fit` leaves the route clear of what this covers.
    options.coverage(() => measureCoverage(ui, { top: cardSlot, rail: rail?.element ?? null, bottom }));
    cleanups.push(() => options.coverage(null));
    if (hasCuts(viewer)) cleanups.push(mountFade(viewer, ui));
  }

  let shownBasemap: string | null = null;
  const render = (state: ViewerState): void => {
    if (showCredits) credits.update(state.basemap);
    if (state.basemap !== shownBasemap) {
      shownBasemap = state.basemap;
      refreshHelpCredits?.(); // the help's map data follow the map on show, also while it is open
    }
    const model = describeUi(state, strings);
    status.update(model.message);
    element.dataset.kart3dMode = state.mode;
    element.dataset.kart3dTerrain = state.terrain;
    element.dataset.kart3dTheme = state.theme;
    rail?.update(state, model.mapDisabled);
    flyoverControls?.update((state as RouteViewerState).flyover, model.flyoverDisabled);
  };

  render(viewer.getState());
  const off = viewer.on('state', render);

  return () => {
    off();
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    ui.remove();
    element.classList.remove('kart3d-root');
    delete element.dataset.kart3dMode;
    delete element.dataset.kart3dTerrain;
    delete element.dataset.kart3dTheme;
  };
}

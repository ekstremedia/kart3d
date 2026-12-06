/**
 * The real browser dependencies of the viewer: the MapLibre map and the DOM interface.
 *
 * This is the only file that calls MapLibre at run time. Importing it runs no code beyond
 * loading `maplibre-gl` (which itself touches no `window` on import); nothing happens until a
 * viewer is created. See docs/architecture.md for how hosts load this (dynamic import, never on
 * the server).
 *
 * Hosts that bundle with Vite, in development and in the production build, must give MapLibre its
 * worker URL themselves (`setWorkerUrl`); see the README, "Quick start".
 */

import * as maplibregl from 'maplibre-gl';
import { mountUi } from '../ui/mount.js';
import { readMapColors } from '../ui/colors.js';
import { detectWebGl } from './webgl.js';
import { fetchTileImage } from '../terrain/browserTiles.js';
import type { MapInit, ViewerDeps } from './viewer.js';
import type { MapLike } from './mapLike.js';

/** How far a user may zoom in. Above the basemap's own maximum (z18), the tiles are scaled up. */
const MAX_ZOOM = 20;

function createMap(container: HTMLElement, init: MapInit): MapLike {
  const map = new maplibregl.Map({
    container,
    style: init.style,
    center: init.center,
    zoom: init.zoom,
    pitch: init.pitch,
    bearing: init.bearing,
    maxPitch: init.maxPitch,
    maxZoom: MAX_ZOOM,
    centerClampedToGround: init.centerClampedToGround,
    // The credits are drawn by kart3d so they show on every view (ui/credits.ts).
    attributionControl: false,
  });
  return map as unknown as MapLike;
}

// The frame loop, visibility, reduced-motion and system-theme lookups default to the page's own (src/flyover/env.ts).
export const realDeps: ViewerDeps = {
  hasWebGl: () => detectWebGl(),
  createMap,
  mountUi,
  fetchTerrainTile: fetchTileImage,
  // The route's colours are the host's CSS variables, converted to what MapLibre parses (ui/colors.ts).
  readMapColors: (element, theme) => readMapColors(element, theme),
};

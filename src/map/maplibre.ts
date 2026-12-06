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
import { markerFactory, type MarkerInit } from './hostMarker.js';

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

/**
 * A host's own marker is a MapLibre `Marker`: it places an element on the terrain, flat on the map, smoothly, and dims it where the
 * terrain hides it. The factory keeps the map and the real class out of the rest of the code (`hostMarker.ts` knows `MarkerLike` only),
 * and makes one marker per element however often it is given (see `markerFactory`).
 */
const createMarker = markerFactory((init: MarkerInit) => {
  const marker = new maplibregl.Marker(init);
  return {
    setLngLat: (lngLat) => marker.setLngLat(lngLat),
    setRotation: (degrees) => marker.setRotation(degrees),
    addTo: (map) => marker.addTo(map as unknown as maplibregl.Map),
    remove: () => marker.remove(),
  };
});

// The frame loop, visibility, reduced-motion and system-theme lookups default to the page's own (src/flyover/env.ts).
export const realDeps: ViewerDeps = {
  hasWebGl: () => detectWebGl(),
  createMap,
  createMarker,
  mountUi,
  fetchTerrainTile: fetchTileImage,
  // The route's colours are the host's CSS variables, converted to what MapLibre parses (ui/colors.ts).
  readMapColors: (element, theme) => readMapColors(element, theme),
};

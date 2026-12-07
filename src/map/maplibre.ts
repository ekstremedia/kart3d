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
import type { MarkerLayerFactory, MercatorFn } from './hostMarkerLayer.js';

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
    // MapLibre's own default is false; the option is the host's (`MapViewerOptions.antialias`) and fixed for the map's life. It is
    // merged with MapLibre's other defaults for the context (power preference and so on), not in place of them.
    canvasContextAttributes: { antialias: init.antialias },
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

/**
 * The map layer of a host's 3D marker (`hostMarkerLayer.ts`): a `custom` layer in the `3d` rendering mode, so the map draws it in its
 * 3D pass with the depth buffer the terrain filled and ridges hide it. `render` has two arguments in MapLibre 6.21. The matrix it
 * is given is `defaultProjectionData.mainMatrix` (mercator 0 to 1 to clip space), not `modelViewProjectionMatrix`, which is for a
 * different space; it is a `Float64Array` there, and the hooks do not assume that. A custom layer is not restored after a lost
 * graphics context (MapLibre says so in the console), so the viewer puts it back at the next style load.
 */
const createMarkerLayer: MarkerLayerFactory = (id, hooks) => ({
  id,
  type: 'custom',
  renderingMode: '3d',
  onAdd: (_map: maplibregl.Map, gl: WebGL2RenderingContext) => hooks.add(gl),
  onRemove: (_map: maplibregl.Map, gl: WebGL2RenderingContext) => hooks.remove(gl),
  render: (gl: WebGL2RenderingContext, args: maplibregl.CustomRenderMethodInput) => hooks.render(gl, args.defaultProjectionData.mainMatrix),
});

/** A place in the map's own (mercator) space, and how much of its unit a metre is there. `z` is the height in the same unit. */
const mercator: MercatorFn = (lngLat, altitude_m) => {
  const at = maplibregl.MercatorCoordinate.fromLngLat(lngLat, altitude_m);
  return { x: at.x, y: at.y, z: at.z, scale: at.meterInMercatorCoordinateUnits() };
};

// The frame loop, visibility, reduced-motion and system-theme lookups default to the page's own (src/flyover/env.ts).
export const realDeps: ViewerDeps = {
  hasWebGl: () => detectWebGl(),
  createMap,
  createMarker,
  createMarkerLayer,
  mercator,
  mountUi,
  fetchTerrainTile: fetchTileImage,
  // The route's colours are the host's CSS variables, converted to what MapLibre parses (ui/colors.ts).
  readMapColors: (element, theme) => readMapColors(element, theme),
};

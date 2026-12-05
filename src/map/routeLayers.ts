/**
 * The MapLibre sources and layers a route is drawn with.
 *
 * They are added once, the first time a route is set, and after that only their data changes.
 * That is what keeps a second route from leaking layers or sources: there is nothing to
 * remove and add again. `destroy()` removes exactly what this class added.
 *
 * Layers, bottom to top: casing, line, walked (empty, for the flyover), start and end markers,
 * position marker (empty, for the flyover). Lines and circles are draped on terrain by MapLibre.
 */

import { EMPTY_LINES, EMPTY_POINTS } from './routeFeatures.js';
import type { LineCollection, PointCollection, RouteFeatures } from './routeFeatures.js';
import type { MapLike } from './mapLike.js';

export const ROUTE_SOURCE_IDS = {
  line: 'kart3d-route',
  ends: 'kart3d-route-ends',
  /** The part already walked. Empty until the flyover fills it. */
  walked: 'kart3d-route-walked',
  /** The current position. Empty until the flyover moves it. */
  position: 'kart3d-route-position',
} as const;

export const ROUTE_LAYER_IDS = {
  casing: 'kart3d-route-casing',
  line: 'kart3d-route-line',
  walked: 'kart3d-route-walked-line',
  start: 'kart3d-route-start',
  end: 'kart3d-route-end',
  position: 'kart3d-route-position-marker',
} as const;

const LINE_COLOR = '#e63946';
const WALKED_COLOR = '#1d4ed8';
const START_COLOR = '#2a9d4a';
const END_COLOR = '#111111';

const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;
const zoomWidth = (low: number, high: number) => ['interpolate', ['linear'], ['zoom'], 8, low, 16, high];

export class RouteLayers {
  private added = false;

  constructor(private readonly map: MapLike) {}

  /** Shows a route (or, with an empty `features`, nothing). Adds the layers on first use. */
  set(features: RouteFeatures): void {
    this.ensure();
    this.source(ROUTE_SOURCE_IDS.line)?.setData(features.line);
    this.source(ROUTE_SOURCE_IDS.ends)?.setData(features.ends);
    // A new route starts unwalked.
    this.source(ROUTE_SOURCE_IDS.walked)?.setData(EMPTY_LINES);
    this.source(ROUTE_SOURCE_IDS.position)?.setData(EMPTY_POINTS);
  }

  /**
   * The hook for the flyover: moves the position marker, or hides it with null. Does nothing
   * before the route has been drawn (the layers, and perhaps the style, are not there yet).
   */
  setPosition(lonLat: [number, number] | null): void {
    if (!this.added) return;
    const data: PointCollection = lonLat
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { kind: 'end' }, geometry: { type: 'Point', coordinates: lonLat } }] }
      : EMPTY_POINTS;
    this.source(ROUTE_SOURCE_IDS.position)?.setData(data);
  }

  /** The hook for the flyover: the part of the route already walked. Does nothing before the route is drawn. */
  setWalked(lines: LineCollection): void {
    if (!this.added) return;
    this.source(ROUTE_SOURCE_IDS.walked)?.setData(lines);
  }

  /** Removes the layers and sources this class added. Call before the map is removed. */
  destroy(): void {
    if (!this.added) return;
    for (const id of Object.values(ROUTE_LAYER_IDS)) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of Object.values(ROUTE_SOURCE_IDS)) if (this.map.getSource(id)) this.map.removeSource(id);
    this.added = false;
  }

  /** The source, or undefined while the map has no style (its graphics context is lost). */
  private source(id: string): { setData(data: unknown): unknown } | undefined {
    return this.map.getSource(id);
  }

  private ensure(): void {
    if (this.added) return;
    const { map } = this;
    map.addSource(ROUTE_SOURCE_IDS.line, { type: 'geojson', data: EMPTY_LINES });
    map.addSource(ROUTE_SOURCE_IDS.ends, { type: 'geojson', data: EMPTY_POINTS });
    map.addSource(ROUTE_SOURCE_IDS.walked, { type: 'geojson', data: EMPTY_LINES });
    map.addSource(ROUTE_SOURCE_IDS.position, { type: 'geojson', data: EMPTY_POINTS });

    map.addLayer({
      id: ROUTE_LAYER_IDS.casing,
      type: 'line',
      source: ROUTE_SOURCE_IDS.line,
      layout: LINE_LAYOUT,
      paint: { 'line-color': '#ffffff', 'line-width': zoomWidth(6, 10), 'line-opacity': 0.9 },
    });
    map.addLayer({
      id: ROUTE_LAYER_IDS.line,
      type: 'line',
      source: ROUTE_SOURCE_IDS.line,
      layout: LINE_LAYOUT,
      paint: { 'line-color': LINE_COLOR, 'line-width': zoomWidth(3, 5) },
    });
    map.addLayer({
      id: ROUTE_LAYER_IDS.walked,
      type: 'line',
      source: ROUTE_SOURCE_IDS.walked,
      layout: LINE_LAYOUT,
      paint: { 'line-color': WALKED_COLOR, 'line-width': zoomWidth(3, 5) },
    });
    for (const kind of ['start', 'end'] as const) {
      map.addLayer({
        id: ROUTE_LAYER_IDS[kind],
        type: 'circle',
        source: ROUTE_SOURCE_IDS.ends,
        filter: ['==', ['get', 'kind'], kind],
        paint: {
          'circle-radius': 7,
          'circle-color': kind === 'start' ? START_COLOR : END_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
    }
    map.addLayer({
      id: ROUTE_LAYER_IDS.position,
      type: 'circle',
      source: ROUTE_SOURCE_IDS.position,
      paint: { 'circle-radius': 8, 'circle-color': '#ffd400', 'circle-stroke-color': '#111111', 'circle-stroke-width': 2.5 },
    });
    this.added = true;
  }
}

/**
 * The MapLibre sources and layers a route is drawn with.
 *
 * They are added once, the first time a route is set, and after that only their data changes.
 * That is what keeps a second route from leaking layers or sources: there is nothing to
 * remove and add again. `destroy()` removes exactly what this class added.
 *
 * Layers, bottom to top: casing, line, walked (empty, for the flyover), start and end markers,
 * position marker (empty, for the flyover), cursor marker (empty, for the host's `setCursor`). Lines and circles are draped on terrain by MapLibre.
 * Every colour comes from `colors` (the theme's, and for the route and the walked line the host's CSS
 * variables), read when the layers are made and again on `refreshColors()`. This file has no colour of its own.
 */

import { EMPTY_LINES, EMPTY_POINTS } from './routeFeatures.js';
import type { LineCollection, PointCollection, RouteFeatures } from './routeFeatures.js';
import type { MapLike } from './mapLike.js';
import type { MapColors } from './mapTheme.js';

export const ROUTE_SOURCE_IDS = {
  line: 'kart3d-route',
  ends: 'kart3d-route-ends',
  /** The part already walked. Empty until the flyover fills it. */
  walked: 'kart3d-route-walked',
  /** The current position. Empty until the flyover moves it. */
  position: 'kart3d-route-position',
  /** The host's cursor (`setCursor`). Empty until the host sets one. */
  cursor: 'kart3d-route-cursor',
} as const;

export const ROUTE_LAYER_IDS = {
  casing: 'kart3d-route-casing',
  line: 'kart3d-route-line',
  walked: 'kart3d-route-walked-line',
  start: 'kart3d-route-start',
  end: 'kart3d-route-end',
  position: 'kart3d-route-position-marker',
  cursor: 'kart3d-route-cursor-marker',
} as const;

/** The cursor marker is smaller than the position marker (radius 8) and has a wider ring, so the two read apart where they meet. */
const CURSOR_RADIUS_PX = 6;
const CURSOR_STROKE_PX = 3;

const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;
const zoomWidth = (low: number, high: number) => ['interpolate', ['linear'], ['zoom'], 8, low, 16, high];

export class RouteLayers {
  private added = false;
  /** The round position marker is drawn (false while a host's own marker stands in for it). */
  private positionShown = true;
  /** Where the flyover last put the marker, kept for when the round one is shown again. */
  private lastPosition: [number, number] | null = null;
  /** Where the host's cursor is, kept for the layers that are made later (the route is drawn once the style has loaded). */
  private cursor: [number, number] | null = null;

  /** `colors` is asked for when the layers are made and again by `refreshColors()`. */
  constructor(
    private readonly map: MapLike,
    private readonly colors: () => MapColors,
  ) {}

  /** Paints every layer in the colours `colors()` gives now. Does nothing before the route is drawn. */
  refreshColors(): void {
    if (!this.added) return;
    const c = this.colors();
    const { map } = this;
    map.setPaintProperty(ROUTE_LAYER_IDS.casing, 'line-color', c.casing);
    map.setPaintProperty(ROUTE_LAYER_IDS.line, 'line-color', c.route);
    map.setPaintProperty(ROUTE_LAYER_IDS.walked, 'line-color', c.walked);
    map.setPaintProperty(ROUTE_LAYER_IDS.start, 'circle-color', c.start);
    map.setPaintProperty(ROUTE_LAYER_IDS.start, 'circle-stroke-color', c.markerStroke);
    map.setPaintProperty(ROUTE_LAYER_IDS.end, 'circle-color', c.end);
    map.setPaintProperty(ROUTE_LAYER_IDS.end, 'circle-stroke-color', c.markerStroke);
    map.setPaintProperty(ROUTE_LAYER_IDS.position, 'circle-color', c.position);
    map.setPaintProperty(ROUTE_LAYER_IDS.position, 'circle-stroke-color', c.positionStroke);
    map.setPaintProperty(ROUTE_LAYER_IDS.cursor, 'circle-color', c.cursor);
    map.setPaintProperty(ROUTE_LAYER_IDS.cursor, 'circle-stroke-color', c.cursorStroke);
  }

  /** Shows a route (or, with an empty `features`, nothing). Adds the layers on first use. */
  set(features: RouteFeatures): void {
    const existed = this.added;
    this.ensure();
    this.source(ROUTE_SOURCE_IDS.line)?.setData(features.line);
    this.source(ROUTE_SOURCE_IDS.ends)?.setData(features.ends);
    // A new route starts unwalked.
    this.source(ROUTE_SOURCE_IDS.walked)?.setData(EMPTY_LINES);
    this.source(ROUTE_SOURCE_IDS.position)?.setData(EMPTY_POINTS);
    this.lastPosition = null;
    // The cursor is the viewer's to clear (a new route does it). One set before the route was drawn is drawn now. On layers that were
    // there already, none is written too: it may have been cleared while the source was not there (a lost graphics context).
    if (this.cursor || existed) this.drawCursor();
  }

  /**
   * Moves the host's cursor marker, or removes it with null. Kept when the route is not drawn yet and drawn with it. The camera and
   * the flyover are not this class's to touch.
   */
  setCursor(lonLat: [number, number] | null): void {
    this.cursor = lonLat;
    if (this.added) this.drawCursor();
  }

  private drawCursor(): void {
    const lonLat = this.cursor;
    const data: PointCollection = lonLat
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { kind: 'cursor' }, geometry: { type: 'Point', coordinates: lonLat } }] }
      : EMPTY_POINTS;
    this.source(ROUTE_SOURCE_IDS.cursor)?.setData(data);
  }

  /** Draws the cursor again from what `setCursor` last gave (a style that was lost and made again has an empty source). Does nothing before the route is drawn. */
  syncCursor(): void {
    if (this.added) this.drawCursor();
  }

  /**
   * The hook for the flyover: moves the position marker, or hides it with null. Does nothing
   * before the route has been drawn (the layers, and perhaps the style, are not there yet).
   */
  setPosition(lonLat: [number, number] | null): void {
    this.lastPosition = lonLat;
    // A host's own marker stands in for the round one: nothing is drawn, so no point is sent to the map every frame.
    if (!this.added || !this.positionShown) return;
    this.drawPosition();
  }

  /**
   * Shows or hides the round position marker (a host's own marker replaces it). Hidden, the layer is not drawn and the source is not
   * updated; shown again, the layer is back at the position the flyover last gave. Does nothing to the map before the route is drawn
   * (`ensure` applies it) and while the map has no style (`syncPositionMarker` applies it again).
   */
  setPositionMarkerShown(shown: boolean): void {
    if (this.positionShown === shown) return;
    this.positionShown = shown;
    this.syncPositionMarker();
  }

  /** Puts the round marker's visibility, and its point, as `setPositionMarkerShown` and the flyover last left them. */
  syncPositionMarker(): void {
    if (!this.added) return;
    try {
      this.map.setLayoutProperty(ROUTE_LAYER_IDS.position, 'visibility', this.positionShown ? 'visible' : 'none');
    } catch {
      // The map has no style (its graphics context is lost): it makes the layer again from what it had, and the next style load calls this again.
      return;
    }
    if (this.positionShown) this.drawPosition();
  }

  private drawPosition(): void {
    const lonLat = this.lastPosition;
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
    const c = this.colors();
    map.addSource(ROUTE_SOURCE_IDS.line, { type: 'geojson', data: EMPTY_LINES });
    map.addSource(ROUTE_SOURCE_IDS.ends, { type: 'geojson', data: EMPTY_POINTS });
    map.addSource(ROUTE_SOURCE_IDS.walked, { type: 'geojson', data: EMPTY_LINES });
    map.addSource(ROUTE_SOURCE_IDS.position, { type: 'geojson', data: EMPTY_POINTS });
    map.addSource(ROUTE_SOURCE_IDS.cursor, { type: 'geojson', data: EMPTY_POINTS });

    map.addLayer({
      id: ROUTE_LAYER_IDS.casing,
      type: 'line',
      source: ROUTE_SOURCE_IDS.line,
      layout: LINE_LAYOUT,
      paint: { 'line-color': c.casing, 'line-width': zoomWidth(6, 10), 'line-opacity': 0.9 },
    });
    map.addLayer({
      id: ROUTE_LAYER_IDS.line,
      type: 'line',
      source: ROUTE_SOURCE_IDS.line,
      layout: LINE_LAYOUT,
      paint: { 'line-color': c.route, 'line-width': zoomWidth(3, 5) },
    });
    map.addLayer({
      id: ROUTE_LAYER_IDS.walked,
      type: 'line',
      source: ROUTE_SOURCE_IDS.walked,
      layout: LINE_LAYOUT,
      paint: { 'line-color': c.walked, 'line-width': zoomWidth(3, 5) },
    });
    for (const kind of ['start', 'end'] as const) {
      map.addLayer({
        id: ROUTE_LAYER_IDS[kind],
        type: 'circle',
        source: ROUTE_SOURCE_IDS.ends,
        filter: ['==', ['get', 'kind'], kind],
        paint: {
          'circle-radius': 7,
          'circle-color': c[kind],
          'circle-stroke-color': c.markerStroke,
          'circle-stroke-width': 2.5,
        },
      });
    }
    map.addLayer({
      id: ROUTE_LAYER_IDS.position,
      type: 'circle',
      source: ROUTE_SOURCE_IDS.position,
      layout: { visibility: this.positionShown ? 'visible' : 'none' },
      paint: { 'circle-radius': 8, 'circle-color': c.position, 'circle-stroke-color': c.positionStroke, 'circle-stroke-width': 2.5 },
    });
    // On top of the position marker: the host's cursor is never hidden by the flyover's.
    map.addLayer({
      id: ROUTE_LAYER_IDS.cursor,
      type: 'circle',
      source: ROUTE_SOURCE_IDS.cursor,
      paint: { 'circle-radius': CURSOR_RADIUS_PX, 'circle-color': c.cursor, 'circle-stroke-color': c.cursorStroke, 'circle-stroke-width': CURSOR_STROKE_PX },
    });
    this.added = true;
  }
}

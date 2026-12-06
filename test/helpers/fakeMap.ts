import type { CameraOptionsLike, MapLike } from '../../src/map/mapLike.js';

type Handler = (event: never) => void;

interface FakeSource {
  spec: unknown;
  data: unknown;
  setData(data: unknown): void;
}

/**
 * A stand-in for a MapLibre map that records what was done to it. It keeps the real registry of
 * sources, layers and listeners, so a test can assert that nothing is left behind.
 */
export class FakeMap implements MapLike {
  sources = new Map<string, FakeSource>();
  layers: Array<{ id: string; [k: string]: unknown }> = [];
  listeners = new Map<string, Set<Handler>>();
  calls: Array<[name: string, ...args: unknown[]]> = [];
  listenersAtRemove: number | null = null;
  terrain: unknown = null;
  maxPitch = 85;
  pitch = 0;
  bearing = 0;
  removed = false;
  containerSize = { clientWidth: 1200, clientHeight: 800 };
  layoutProps = new Map<string, unknown>();
  counts = { addSource: 0, addLayer: 0, removeSource: 0, removeLayer: 0 };

  /** Every method called after `remove()`: there should be none. */
  callsAfterRemove: string[] = [];

  private record(name: string, ...args: unknown[]): void {
    if (this.removed) this.callsAfterRemove.push(name);
    this.calls.push([name, ...args]);
  }

  addSource(id: string, spec: unknown): void {
    this.record('addSource', id);
    if (this.sources.has(id)) throw new Error(`Source "${id}" already exists.`);
    this.counts.addSource++;
    const source: FakeSource = { spec, data: (spec as { data?: unknown }).data, setData: (d) => { source.data = d; this.record('setData', id); } };
    this.sources.set(id, source);
  }
  getSource(id: string): FakeSource | undefined {
    return this.sources.get(id);
  }
  removeSource(id: string): void {
    this.record('removeSource', id);
    if (this.layers.some((l) => l.source === id)) throw new Error(`Source "${id}" is still used by a layer.`);
    this.counts.removeSource++;
    this.sources.delete(id);
  }
  addLayer(layer: { id: string; [k: string]: unknown }): void {
    this.record('addLayer', layer.id);
    if (this.layers.some((l) => l.id === layer.id)) throw new Error(`Layer "${layer.id}" already exists.`);
    this.counts.addLayer++;
    this.layers.push(layer);
    for (const [name, value] of Object.entries((layer.paint as Record<string, unknown> | undefined) ?? {})) this.paintProps.set(`${layer.id}.${name}`, value);
  }
  getLayer(id: string): { id: string } | undefined {
    // The real map answers undefined until its style has loaded (and while the context is lost and it has none).
    if (this.strictStyle && !this.styleLoaded) return undefined;
    return this.layers.find((l) => l.id === id);
  }
  removeLayer(id: string): void {
    this.record('removeLayer', id);
    this.counts.removeLayer++;
    this.layers = this.layers.filter((l) => l.id !== id);
    for (const key of [...this.paintProps.keys()]) if (key.startsWith(`${id}.`)) this.paintProps.delete(key);
  }
  setLayoutProperty(layer: string, name: string, value: unknown): void {
    this.record('setLayoutProperty', layer, name, value);
    this.layoutProps.set(`${layer}.${name}`, value);
  }

  // What MapLibre 6.21 does (seen on the real map): `setPaintProperty` and `setSky` throw "Style is not done loading."
  // until `style.load`. While the graphics context is lost the map has no style: `setPaintProperty` then does nothing,
  // but `setSky` makes a new empty style (`_lazyInitEmptyStyle`) and fires `style.load` for it, synchronously. A layer
  // that is not there and a colour its own parser rejects (`color-mix()`, `var()`, rubbish) raise an `error` event without
  // a `sourceId` and change nothing, never throw. It reads hex, `rgb()`, `rgba()`, `oklch()` and `color()`. Both return the map.
  private styleSpec: { layers?: Array<{ id: string; [k: string]: unknown }>; sky?: unknown } | null = null;
  /** After `useStyle`: the layers are not there for `getLayer` until `style.load`, as on the real map. */
  private strictStyle = false;
  /** How many times `setSky` was called while the context was lost (each made a new, empty style). */
  skyCallsWhileLost = 0;
  /**
   * Gives the map the style it was made with: its layers (and sky) are there from the first `style.load`, not before,
   * as on MapLibre. Not every test needs it.
   */
  useStyle(style: { layers?: Array<{ id: string; [k: string]: unknown }>; sky?: unknown }): this {
    this.styleSpec = style;
    this.strictStyle = true;
    return this;
  }
  private applyStyleSpec(): void {
    const style = this.styleSpec;
    if (!style) return;
    this.styleSpec = null;
    for (const layer of style.layers ?? []) {
      this.layers.push(layer);
      for (const [name, value] of Object.entries((layer.paint as Record<string, unknown> | undefined) ?? {})) this.paintProps.set(`${layer.id}.${name}`, value);
    }
    this.sky = style.sky;
  }
  /** `style.load` has fired and the context has not been lost since. */
  styleLoaded = false;
  /** The context is lost: the map has no style. */
  contextLost = false;
  paintProps = new Map<string, unknown>();
  sky: unknown = undefined;
  /** Every `error` event the fake raised for a rejected style change. */
  rejected: string[] = [];
  private checkStyle(): boolean {
    if (this.contextLost) return false;
    if (!this.styleLoaded) throw new Error('Style is not done loading.');
    return true;
  }
  private rejectStyleChange(message: string): void {
    this.rejected.push(message);
    this.fire('error', { error: new Error(message) });
  }
  private static readonly colourProps = new Set(['background-color', 'sky-color', 'horizon-color', 'fog-color', 'line-color']);
  private static parsesAsColour(value: unknown): boolean {
    return typeof value === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|oklch\([^)]*\)|color\([^)]*\))$/i.test(value.trim());
  }
  setPaintProperty(layer: string, name: string, value: unknown): this {
    this.record('setPaintProperty', layer, name, value);
    if (!this.checkStyle()) return this;
    if (!this.getLayer(layer)) {
      this.rejectStyleChange(`Cannot style non-existing layer "${layer}".`);
      return this;
    }
    if (FakeMap.colourProps.has(name) && !FakeMap.parsesAsColour(value)) {
      this.rejectStyleChange(`layers.${layer}.paint.${name}: color expected, "${String(value)}" found`);
      return this;
    }
    this.paintProps.set(`${layer}.${name}`, value);
    return this;
  }
  setSky(sky: Record<string, unknown>): this {
    this.record('setSky', sky);
    if (this.contextLost) {
      // MapLibre's `_lazyInitEmptyStyle`: no style, so a new empty one, which is loaded at once.
      this.skyCallsWhileLost++;
      this.layers = [];
      this.sources.clear();
      this.paintProps.clear();
      this.sky = undefined;
      this.styleSpec = null;
      this.fire('style.load');
    } else {
      this.checkStyle();
    }
    for (const [name, value] of Object.entries(sky)) {
      if (FakeMap.colourProps.has(name) && !FakeMap.parsesAsColour(value)) {
        this.rejectStyleChange(`${name}: color expected, "${String(value)}" found`);
        return this;
      }
    }
    this.sky = { ...sky };
    return this;
  }
  /** The browser takes the graphics context away: MapLibre drops its style, and `webglcontextlost` fires. */
  loseContext(): void {
    this.contextLost = true;
    this.styleLoaded = false;
    this.fire('webglcontextlost');
  }
  /**
   * The context is back: MapLibre makes its style again from what it had (runtime paint changes included) and `style.load`
   * fires, in either order relative to `webglcontextrestored` (both seen). `'after'` (default) fires both now,
   * `webglcontextrestored` first. `'before'` fires `style.load` first. `'later'` fires only `webglcontextrestored` and leaves
   * the style loading: until the test fires `style.load` itself, a paint call throws "Style is not done loading.".
   */
  restoreContext(styleLoad: 'after' | 'before' | 'later' = 'after'): void {
    this.contextLost = false;
    if (styleLoad === 'before') this.fire('style.load');
    this.fire('webglcontextrestored');
    if (styleLoad === 'after') this.fire('style.load');
    const pending = this.pendingMove;
    this.pendingMove = null;
    pending?.();
  }

  on(type: string, listener: Handler): this {
    this.record('on', type);
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(listener);
    return this;
  }
  once(type: string, listener: Handler): this {
    const wrapper: Handler = (event) => {
      this.off(type, wrapper);
      listener(event);
    };
    return this.on(type, wrapper);
  }
  off(type: string, listener: Handler): this {
    this.record('off', type);
    const set = this.listeners.get(type);
    set?.delete(listener);
    if (set && set.size === 0) this.listeners.delete(type);
    return this;
  }
  /** Fires an event as MapLibre would. */
  fire(type: string, event: object = {}): void {
    if (type === 'style.load') {
      this.styleLoaded = true;
      this.applyStyleSpec();
    }
    for (const l of [...(this.listeners.get(type) ?? [])]) l({ type, ...event } as never);
  }
  listenerCount(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }

  /** The style has loaded: fires `style.load`, then `load`. */
  finishLoad(): void {
    this.fire('style.load');
    this.fire('load');
  }

  setTerrain(terrain: unknown): void {
    this.record('setTerrain', terrain);
    this.terrain = terrain;
  }
  setMaxPitch(pitch: number): void {
    this.record('setMaxPitch', pitch);
    this.maxPitch = pitch;
  }
  getPitch(): number {
    return this.pitch;
  }
  getBearing(): number {
    return this.bearing;
  }
  /** MapLibre fires `rotate` whenever the bearing changes, also for a `jumpTo` (not when it stays the same). */
  private setBearing(bearing: number): void {
    if (bearing === this.bearing) return;
    this.bearing = bearing;
    this.fire('rotate');
  }
  easeTo(options: CameraOptionsLike): void {
    this.record('easeTo', options);
    if (options.pitch !== undefined) this.pitch = options.pitch;
    if (options.bearing !== undefined) this.setBearing(options.bearing);
    if (options.center !== undefined) this.center = options.center;
    if (options.zoom !== undefined) this.zoom = options.zoom;
    if (options.elevation !== undefined) this.centerElevation = options.elevation;
    this.fireProgrammaticMove();
  }
  jumpTo(options: CameraOptionsLike): void {
    this.record('jumpTo', options);
    if (options.pitch !== undefined) this.pitch = options.pitch;
    if (options.bearing !== undefined) this.setBearing(options.bearing);
    if (options.center !== undefined) this.center = options.center;
    if (options.zoom !== undefined) this.zoom = options.zoom;
    if (options.elevation !== undefined) this.centerElevation = options.elevation;
    this.fireProgrammaticMove();
  }

  /** The zoom limits of the real map in kart3d (`MAX_ZOOM` in `map/maplibre.ts`). */
  minZoom = 0;
  maxZoom = 20;
  /**
   * A zoom or a turn to north called while the context was lost: MapLibre 6.21 starts it (`movestart`, and `zoomstart` or
   * `rotatestart`) and finishes it, with the change, when the context is back (seen on the real map, each alone).
   */
  private pendingMove: (() => void) | null = null;
  /**
   * What MapLibre 6.21 does (seen on the real map): the move starts with `movestart` carrying `eventData` (so an
   * `originalEvent` makes it look like the user's), ends with `moveend`, and returns the map. At the zoom limit the
   * events fire and nothing changes. While the context is lost it starts and waits for the context, see `pendingMove`. The
   * real ease takes half a second; here it is done when the call returns.
   */
  private zoomBy(name: 'zoomIn' | 'zoomOut', delta: number, eventData: object | undefined): this {
    this.record(name, eventData);
    const data = eventData ?? {};
    this.fire('movestart', data);
    const lost = this.contextLost;
    // At the limit nothing changes and no zoom event fires; elsewhere the zoom starts now and ends when the move does.
    const atLimit = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom + delta)) === this.zoom;
    if (!atLimit) this.fire('zoomstart', data);
    const finish = (): void => {
      const target = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom + delta));
      this.zoom = target;
      this.fire('move', data);
      if (!atLimit) {
        this.fire('zoom', data);
        this.fire('zoomend', data);
      }
      this.fire('moveend', data);
    };
    if (lost) this.pendingMove = finish;
    else finish();
    return this;
  }
  zoomIn(_options?: CameraOptionsLike, eventData?: object): this {
    return this.zoomBy('zoomIn', 1, eventData);
  }
  zoomOut(_options?: CameraOptionsLike, eventData?: object): this {
    return this.zoomBy('zoomOut', -1, eventData);
  }
  /**
   * Bearing to 0, pitch kept. `rotatestart` and `rotateend` fire only when the bearing changes (seen on the real map: at
   * bearing 0 it is `movestart`, `move`, `moveend`). While the context is lost it starts and the bearing changes when the
   * context is restored.
   */
  resetNorth(_options?: CameraOptionsLike, eventData?: object): this {
    this.record('resetNorth', eventData);
    const data = eventData ?? {};
    const turns = this.bearing !== 0;
    this.fire('movestart', data);
    if (turns) this.fire('rotatestart', data);
    const finish = (): void => {
      this.fire('move', data);
      this.setBearing(0);
      if (turns) this.fire('rotateend', data);
      this.fire('moveend', data);
    };
    if (this.contextLost) this.pendingMove = finish;
    else finish();
    return this;
  }
  /** MapLibre raises movestart/moveend for programmatic moves too, without an `originalEvent`. Off by default. */
  emitMoveEvents = false;
  private fireProgrammaticMove(): void {
    if (!this.emitMoveEvents) return;
    this.fire('movestart');
    this.fire('moveend');
  }
  /** A move the user started (drag, wheel, touch): the event carries an `originalEvent`. */
  fireUserMove(): void {
    this.fire('movestart', { originalEvent: { type: 'mousedown' } });
  }

  center: unknown = null;
  zoom = 9;
  /** The terrain model the test wants the map to know: metres above sea level, or null for "tile not loaded". */
  terrainHeight: (lon: number, lat: number) => number | null = () => null;
  getZoom(): number {
    return this.zoom;
  }
  /** What `jumpTo` or `easeTo` last gave as `elevation` (MapLibre keeps the centre's own height otherwise; 0 stands in for it here). */
  centerElevation = 0;
  getCenterElevation(): number {
    return this.centerElevation;
  }
  /** Like MapLibre's: a LngLat ({lng, lat}) whatever form the centre was given in ([lon, lat] or an object); [0, 0] before any. */
  getCenter(): { lng: number; lat: number } {
    const c = this.center;
    if (Array.isArray(c)) return { lng: Number(c[0]), lat: Number(c[1]) };
    if (c && typeof c === 'object') {
      const o = c as { lng?: number; lon?: number; lat?: number };
      return { lng: Number(o.lng ?? o.lon), lat: Number(o.lat) };
    }
    return { lng: 0, lat: 0 };
  }
  /**
   * Where the tile under a point has loaded. MapLibre 6.21 answers 0 (or a coarse parent height) for a point whose tile
   * has not, and null only when terrain is off: `unloadedReading` is what this fake answers there. Default: everywhere loaded.
   */
  terrainLoaded: (lon: number, lat: number) => boolean = () => true;
  unloadedReading: number | null = 0;
  queryTerrainElevation(lngLat: [number, number]): number | null {
    this.record('queryTerrainElevation');
    if (!this.terrainLoaded(lngLat[0], lngLat[1])) return this.unloadedReading;
    return this.terrainHeight(lngLat[0], lngLat[1]);
  }
  /** Like MapLibre's: the camera that looks from one point and height to another. Bearing and pitch are exact; the zoom is a stand-in. */
  calculateCameraOptionsFromTo(from: [number, number], fromAlt: number, to: [number, number], toAlt: number): CameraOptionsLike {
    this.record('calculateCameraOptionsFromTo', from, fromAlt, to, toAlt);
    const dx = (to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180) * 111195.0802;
    const dy = (to[1] - from[1]) * 111195.0802;
    const horizontal = Math.hypot(dx, dy);
    return {
      center: to,
      elevation: toAlt,
      zoom: 14,
      bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360,
      pitch: (Math.atan2(horizontal, fromAlt - toAlt) * 180) / Math.PI,
    };
  }
  fitBounds(bounds: unknown, options: { pitch?: number; bearing?: number }): void {
    this.record('fitBounds', bounds, options);
    if (options.pitch !== undefined) this.pitch = options.pitch;
    if (options.bearing !== undefined) this.setBearing(options.bearing);
  }
  /** Like MapLibre's `redraw()`: draws now (recorded, and fires `render`); does nothing without a style. */
  redraw(): this {
    this.record('redraw');
    if (!this.contextLost) this.fire('render');
    return this;
  }
  getContainer(): { clientWidth: number; clientHeight: number } {
    return this.containerSize;
  }
  /** The element MapLibre's gestures listen on, as a tiny event target; `fireWheel()` is a scroll over the map. */
  canvasListeners = new Map<string, Set<(event: unknown) => void>>();
  getCanvasContainer() {
    return {
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        if (!this.canvasListeners.has(type)) this.canvasListeners.set(type, new Set());
        this.canvasListeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: (event: unknown) => void) => {
        this.canvasListeners.get(type)?.delete(fn);
      },
    };
  }
  fireWheel(): void {
    for (const fn of [...(this.canvasListeners.get('wheel') ?? [])]) fn({ type: 'wheel' });
  }
  canvasListenerCount(): number {
    let n = 0;
    for (const set of this.canvasListeners.values()) n += set.size;
    return n;
  }
  remove(): void {
    this.record('remove');
    this.listenersAtRemove = this.listenerCount();
    this.removed = true;
    this.sources.clear();
    this.layers = [];
    this.listeners.clear();
  }
}

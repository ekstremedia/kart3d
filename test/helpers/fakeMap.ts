import type { CameraOptionsLike, MapLike } from '../../src/map/mapLike.js';

type Handler = (event: never) => void;

interface FakeSource {
  spec: unknown;
  data: unknown;
  setData(data: unknown): void;
}

/** The map's WebGL context, as far as a custom layer sees it: `lost` is true for the one a lost context leaves behind. */
export class FakeGl {
  lost = false;
}

/** The matrix a draw of the fake map hands custom layers by default: the identity (the map's own space is clip space). */
export const IDENTITY_MATRIX = (): Float64Array => Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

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
    this.putSource(id, spec);
  }
  private putSource(id: string, spec: unknown): void {
    const source: FakeSource = { spec, data: (spec as { data?: unknown }).data, setData: (d) => { source.data = d; this.record('setData', id); } };
    this.sources.set(id, source);
  }
  getSource(id: string): FakeSource | undefined {
    // As `getLayer`: nothing to set data on, so what would have been set is not there after the restore (seen on the real map).
    if (this.strictStyle && !this.styleLoaded) return undefined;
    return this.sources.get(id);
  }
  removeSource(id: string): void {
    this.record('removeSource', id);
    if (this.layers.some((l) => l.source === id)) throw new Error(`Source "${id}" is still used by a layer.`);
    this.counts.removeSource++;
    this.sources.delete(id);
  }
  /**
   * What MapLibre 6.21 does (seen on the real map): `before` puts the layer under that one (custom layers too, which `getStyle()` leaves
   * out of its list); an unknown `before` is not an error and the layer goes last; a CUSTOM layer's `onAdd(map, gl)` is called after
   * it is registered, and a throw from it propagates and leaves the layer registered.
   */
  addLayer(layer: { id: string; [k: string]: unknown }, before?: string): void {
    this.record('addLayer', layer.id, before);
    if (this.layers.some((l) => l.id === layer.id)) throw new Error(`Layer "${layer.id}" already exists.`);
    this.counts.addLayer++;
    const at = before === undefined ? -1 : this.layers.findIndex((l) => l.id === before);
    if (at >= 0) this.layers.splice(at, 0, layer);
    else this.layers.push(layer);
    for (const [name, value] of Object.entries((layer.paint as Record<string, unknown> | undefined) ?? {})) this.paintProps.set(`${layer.id}.${name}`, value);
    if (layer.type === 'custom') (layer.onAdd as ((map: FakeMap, gl: FakeGl) => void) | undefined)?.(this, this.gl);
  }
  getLayer(id: string): { id: string } | undefined {
    // The real map answers undefined until its style has loaded (and while the context is lost and it has none).
    if (this.strictStyle && !this.styleLoaded) return undefined;
    return this.layers.find((l) => l.id === id);
  }
  removeLayer(id: string): void {
    this.record('removeLayer', id);
    this.counts.removeLayer++;
    const gone = this.layers.find((l) => l.id === id);
    this.layers = this.layers.filter((l) => l.id !== id);
    if (gone?.type === 'custom') (gone.onRemove as ((map: FakeMap, gl: FakeGl) => void) | undefined)?.(this, this.gl);
    for (const key of [...this.paintProps.keys()]) if (key.startsWith(`${id}.`)) this.paintProps.delete(key);
  }
  /** What MapLibre 6.21 does (seen on the real map): it throws while the context is lost (a TypeError, the map has no style) and before `style.load`. */
  setLayoutProperty(layer: string, name: string, value: unknown): void {
    this.record('setLayoutProperty', layer, name, value);
    this.assertStyle('setLayoutProperty');
    this.layoutProps.set(`${layer}.${name}`, value);
  }
  private assertStyle(reading: string): void {
    if (this.styleLoaded) return;
    throw this.contextLost ? new TypeError(`Cannot read properties of null (reading '${reading}')`) : new Error('Style is not done loading.');
  }

  // What MapLibre 6.21 does (seen on the real map): `setPaintProperty` and `setSky` throw "Style is not done loading."
  // until `style.load`. While the graphics context is lost the map has no style: `setPaintProperty` then does nothing,
  // but `setSky` makes a new empty style (`_lazyInitEmptyStyle`) and fires `style.load` for it, synchronously. A layer
  // that is not there and a colour its own parser rejects (`color-mix()`, `var()`, rubbish) raise an `error` event without
  // a `sourceId` and change nothing, never throw. It reads hex, `rgb()`, `rgba()`, `oklch()` and `color()`. Both return the map.
  private styleSpec: { sources?: Record<string, unknown>; layers?: Array<{ id: string; [k: string]: unknown }>; sky?: unknown; terrain?: unknown } | null = null;
  /** After `useStyle`: the layers are not there for `getLayer` until `style.load`, as on the real map. */
  private strictStyle = false;
  /** How many times `setSky` was called while the context was lost (each made a new, empty style). */
  skyCallsWhileLost = 0;
  /**
   * Gives the map the style it was made with: its sources, layers, sky and terrain are there from the first `style.load`, not before,
   * as on MapLibre. Not every test needs it.
   */
  useStyle(style: { sources?: Record<string, unknown>; layers?: Array<{ id: string; [k: string]: unknown }>; sky?: unknown; terrain?: unknown }): this {
    this.styleSpec = style;
    this.strictStyle = true;
    return this;
  }
  private applyStyleSpec(): void {
    const style = this.styleSpec;
    if (!style) return;
    this.styleSpec = null;
    for (const [id, spec] of Object.entries(style.sources ?? {})) this.putSource(id, spec);
    for (const layer of style.layers ?? []) {
      this.layers.push(layer);
      for (const [name, value] of Object.entries((layer.paint as Record<string, unknown> | undefined) ?? {})) this.paintProps.set(`${layer.id}.${name}`, value);
    }
    this.sky = style.sky;
    if (style.terrain) this.terrain = style.terrain;
  }
  /**
   * The textures the terrain drapes the map with, after a lost context. What MapLibre 6.21 does (seen on the real map): the terrain
   * object outlives the loss; when the restored style sets its terrain, the old one hands its textures, dead with the old context, to
   * the new painter's pool (`'held'` to `'pooled'`), and the new terrain draws with them. Only taking the terrain off, which frees the
   * pool, and setting it again gives live ones.
   */
  private lostDrapes: 'none' | 'held' | 'pooled' = 'none';
  /** The map is drawn on terrain with dead textures: raw terrain tiles, with no basemap and no lines. */
  get drapesDead(): boolean {
    return this.terrain !== null && this.lostDrapes === 'pooled';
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
    if (this.terrain !== null) this.lostDrapes = 'held';
    // Seen on the real map: a custom layer's `onRemove` is called with the context that is now lost, and the layer is NOT brought back
    // with the restored style (MapLibre warns that it must be added again by hand). The other layers are.
    const lost = this.gl;
    lost.lost = true;
    for (const layer of this.layers.filter((l) => l.type === 'custom')) {
      this.layers = this.layers.filter((l) => l !== layer);
      (layer.onRemove as ((map: FakeMap, gl: FakeGl) => void) | undefined)?.(this, lost);
    }
    this.fire('webglcontextlost');
  }
  /**
   * The context is back: MapLibre makes its style again from what it had (runtime paint changes included), fires
   * `webglcontextrestored` at once and `style.load` when the style has loaded, a frame later (MapLibre 6.21, `Style.loadJSON`).
   * `'after'` (default) fires both now, in that order. `'later'` fires only `webglcontextrestored` and leaves the style loading:
   * until the test fires `style.load` itself, a paint call throws "Style is not done loading.". `'before'` fires `style.load`
   * first, which a normal restore cannot do: it is there for the viewer's own defence.
   */
  restoreContext(styleLoad: 'after' | 'before' | 'later' = 'after'): void {
    this.contextLost = false;
    this.gl = new FakeGl();
    if (styleLoad === 'before') this.fire('style.load');
    this.fire('webglcontextrestored');
    if (styleLoad === 'after') this.fire('style.load');
    const pending = this.pendingMove;
    this.pendingMove = null;
    pending?.();
  }

  /**
   * MapLibre 6.21's worker pool restarts (`_handleWorkersRestarted`): the style is rebuilt from a snapshot through the same contract
   * as a lost context, but the graphics context is ALIVE. In its order: `webglcontextlost` fires; the old style is destroyed (a
   * custom layer's `onRemove` is called with the LIVE context, and the layer is not in the new style); the snapshot is restored;
   * `webglcontextrestored` fires; `style.load` fires once the new style has loaded.
   */
  restartWorkers(): void {
    const live = this.gl;
    this.styleLoaded = false;
    this.fire('webglcontextlost');
    for (const layer of this.layers.filter((l) => l.type === 'custom')) {
      this.layers = this.layers.filter((l) => l !== layer);
      (layer.onRemove as ((map: FakeMap, gl: FakeGl) => void) | undefined)?.(this, live);
    }
    this.fire('webglcontextrestored');
    this.fire('style.load');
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
      if (this.lostDrapes === 'held') this.lostDrapes = 'pooled';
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

  /**
   * What MapLibre 6.21 does (seen on the real map): it throws, `null` or not, while the context is lost (a TypeError, the map has no
   * style) and before `style.load`, and for a source the style does not have; the terrain stays as it was. One thing is left out
   * here: the missing source without `useStyle`, when the fake does not know the style's sources.
   */
  setTerrain(terrain: unknown): void {
    this.record('setTerrain', terrain);
    this.assertStyle('_checkLoaded');
    const source = (terrain as { source?: string } | null)?.source;
    if (this.strictStyle && source !== undefined && !this.sources.has(source)) {
      throw new Error(`cannot load terrain, because there exists no source with ID: ${source}`);
    }
    this.terrain = terrain;
    if (terrain === null) this.lostDrapes = 'none';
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
  /**
   * What MapLibre 6.21 does (seen on the real map): while the context is lost an ease with a duration moves nothing until the
   * context is back (it asks for a frame, and there is none without a style); with `duration: 0` the camera moves at once.
   */
  easeTo(options: CameraOptionsLike): void {
    this.record('easeTo', options);
    if (this.contextLost && options.duration !== 0) this.pendingMove = () => this.applyEase(options);
    else this.applyEase(options);
  }
  private applyEase(options: CameraOptionsLike): void {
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

  /**
   * MapLibre's hook for a host that rewrites each camera update (not on `MapLike`: kart3d never calls it). Recorded, so a test can say
   * that no code of the viewer's installed one; the function is kept in `transformCameraUpdate`.
   */
  transformCameraUpdate: unknown = null;
  setTransformCameraUpdate(fn: unknown): void {
    this.record('setTransformCameraUpdate', fn);
    this.transformCameraUpdate = fn;
  }

  /** The zoom limits of the real map in kart3d (`MAX_ZOOM` in `map/maplibre.ts`). */
  minZoom = 0;
  maxZoom = 20;
  /**
   * A zoom, a turn to north or an ease called while the context was lost: MapLibre 6.21 starts it (`movestart`, and `zoomstart`
   * or `rotatestart`) and finishes it, with the change, when the context is back (seen on the real map, each alone). A later one
   * takes the place of the one waiting.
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
  /** A move the user started with a mouse drag: `movestart` and then `dragstart`, as MapLibre fires them, each carrying an `originalEvent`. */
  fireUserMove(): void {
    const data = { originalEvent: { type: 'mousedown' } };
    this.fire('movestart', data);
    this.fire('dragstart', data);
  }

  /**
   * A zoom the user makes with the wheel, a pinch, a double click or the keys, as MapLibre fires it: `movestart`, `zoomstart`, then `zoom` events
   * as the zoom moves (`steps`, each `byLevels / steps` further), `zoomend` and `moveend`. `originalEvent` is the browser's event.
   * Returns nothing; the zoom is left where it ended.
   */
  fireUserZoom(byLevels: number, originalEvent: unknown = { type: 'wheel' }, steps = 3): void {
    const data = { originalEvent };
    this.fire('movestart', data);
    this.fire('zoomstart', data);
    for (let i = 1; i <= steps; i++) {
      this.zoom += byLevels / steps;
      this.fire('move', data);
      this.fire('zoom', data);
    }
    this.fire('zoomend', data);
    this.fire('moveend', data);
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
  /** The map's context: custom layers are given it when they are added and when they are taken off. A restored context is a new one. */
  gl = new FakeGl();
  /** How many times a repaint was asked for (`triggerRepaint`), and whether one is waiting for the next draw. */
  repaintRequests = 0;
  repaintPending = false;
  /** Like MapLibre's: asks for a draw in the next animation frame (any number of calls are one) and returns nothing. */
  triggerRepaint(): void {
    this.record('triggerRepaint');
    this.repaintRequests++;
    this.repaintPending = true;
  }
  /**
   * One draw of the map, as the map's own animation frame does it: every custom layer, in order, is given `render(gl, args)` (two
   * arguments, with the map's matrix in `args.defaultProjectionData.mainMatrix`, a Float64Array as on the real map), then `render` is
   * fired. Nothing is drawn while the context is lost. A pending repaint request is answered. Returns how many layers were drawn.
   */
  draw(mainMatrix: ArrayLike<number> = IDENTITY_MATRIX()): number {
    if (this.contextLost) return 0;
    this.repaintPending = false;
    let drawn = 0;
    for (const layer of [...this.layers]) {
      if (layer.type !== 'custom') continue;
      (layer.render as (gl: FakeGl, args: unknown) => void)(this.gl, { defaultProjectionData: { mainMatrix } });
      drawn++;
    }
    this.fire('render');
    return drawn;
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

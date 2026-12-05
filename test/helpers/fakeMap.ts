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
  controls: Array<{ control: unknown; position?: string }> = [];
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
  }
  getLayer(id: string): { id: string } | undefined {
    return this.layers.find((l) => l.id === id);
  }
  removeLayer(id: string): void {
    this.record('removeLayer', id);
    this.counts.removeLayer++;
    this.layers = this.layers.filter((l) => l.id !== id);
  }
  setLayoutProperty(layer: string, name: string, value: unknown): void {
    this.record('setLayoutProperty', layer, name, value);
    this.layoutProps.set(`${layer}.${name}`, value);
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
  easeTo(options: CameraOptionsLike): void {
    this.record('easeTo', options);
    if (options.pitch !== undefined) this.pitch = options.pitch;
    if (options.bearing !== undefined) this.bearing = options.bearing;
    if (options.center !== undefined) this.center = options.center;
    if (options.zoom !== undefined) this.zoom = options.zoom;
    this.fireProgrammaticMove();
  }
  jumpTo(options: CameraOptionsLike): void {
    this.record('jumpTo', options);
    if (options.pitch !== undefined) this.pitch = options.pitch;
    if (options.bearing !== undefined) this.bearing = options.bearing;
    if (options.center !== undefined) this.center = options.center;
    if (options.zoom !== undefined) this.zoom = options.zoom;
    this.fireProgrammaticMove();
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
      zoom: 14,
      bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360,
      pitch: (Math.atan2(horizontal, fromAlt - toAlt) * 180) / Math.PI,
    };
  }
  fitBounds(bounds: unknown, options: { pitch?: number; bearing?: number }): void {
    this.record('fitBounds', bounds, options);
    if (options.pitch !== undefined) this.pitch = options.pitch;
    if (options.bearing !== undefined) this.bearing = options.bearing;
  }
  addControl(control: unknown, position?: string): void {
    this.record('addControl', position);
    this.controls.push({ control, position });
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

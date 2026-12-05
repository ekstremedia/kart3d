/**
 * The base viewer: one MapLibre map showing Kartverket's maps, with terrain, a 2D/3D mode, a
 * basemap switch and an honest state. `RouteViewer` (src/route/) adds a route on top.
 *
 * Everything that needs a browser or MapLibre at run time comes in through `ViewerDeps`
 * (`createMap`, `hasWebGl`, `mountUi`). This file therefore imports nothing from MapLibre but
 * types, does not touch `window` or `document`, and is tested in plain Node with a fake map.
 *
 * State rules (the viewer never lies about what is on screen):
 * - No WebGL: no map is made. `mode` is '2d', `terrain` 'unavailable', `error.code` 'webgl_missing'.
 * - Terrain tiles failing three times in a row: `terrain` 'unavailable', and the viewer drops to
 *   2D (terrain off, flat). A tilted map without terrain is never shown as 3D. Asking for 3D
 *   again retries. The same happens if some tiles failed and nothing settled for 15 s; with no
 *   failed tile at all the state stays 'loading': a failure is never invented.
 * - `terrain` is 'off' in 2D when terrain has not failed, 'loading' only in 3D while tiles are pending.
 * - A tile that arrives in state 'errored' (MapLibre ignores 404s and still raises the tile event)
 *   is neither a success nor a failure.
 * - Basemap tiles failing three times in a row: `error.code` 'tiles_failed' until a tile loads.
 */

import { createEmitter } from './emitter.js';
import type { Emitter } from './emitter.js';
import type { MapLike } from './mapLike.js';
import { DEFAULT_BASEMAP, DEFAULT_SOURCES } from './sources.js';
import type { BasemapId, SourcesConfig } from './sources.js';
import {
  HILLSHADE_LAYER,
  HILLSHADE_SOURCE,
  TERRAIN_EXAGGERATION,
  TERRAIN_SOURCE,
  basemapIds,
  buildStyle,
} from './style.js';
import type { ViewMode } from './style.js';
import { TileHealth } from './tileHealth.js';
import { resolveStrings } from '../ui/strings.js';
import type { Strings } from '../ui/strings.js';
import type { Bounds } from '../core/route.js';
import type { StyleSpecification } from 'maplibre-gl';
import type { FlyoverSnapshot } from '../flyover/types.js';
import type { TileId, TileImage } from '../core/terrain.js';

export type { ViewMode } from './style.js';

/** Tilt of the 3D mode, in degrees. */
export const DEFAULT_PITCH = 60;
/** How far a user may tilt in 3D. */
export const MAX_PITCH_3D = 85;
/** The zoom of the first view, before a route fits, when `zoom` is not given. */
export const DEFAULT_ZOOM = 9;
/** The space `fit` leaves around the bounds, in pixels, when `padding` is not given. */
export const DEFAULT_FIT_PADDING_PX = 60;

/** 'off': not asked for (2D). 'loading': 3D, tiles pending. 'ok': a terrain tile has loaded. 'unavailable': the elevation model failed. */
export type TerrainStatus = 'off' | 'loading' | 'ok' | 'unavailable';

/**
 * Something the user should know about the map. `webgl_missing`: the browser gave no WebGL, so
 * there is no map. `webgl_lost`: the browser took the graphics context away (it often comes back).
 * `tiles_failed`: basemap tiles keep failing to load.
 */
export interface ViewerError {
  code: 'webgl_missing' | 'webgl_lost' | 'tiles_failed';
  /** The text for the user, from the viewer's strings. */
  message: string;
}

/** What the map viewer shows right now. Read it with `getState()`; the `state` event carries a copy on every change. */
export interface ViewerState {
  basemap: BasemapId;
  mode: ViewMode;
  terrain: TerrainStatus;
  /** The map has loaded its style and first view. */
  ready: boolean;
  /** Absent when nothing is wrong. */
  error?: ViewerError;
}

/**
 * The state of a route viewer: the base state and, on a viewer with a map, the flyover's discrete
 * state. It changes only when something discrete does (playing, paused by the user, ended, speed,
 * a new route, a failure). The playhead is not in it: use `getFlyover()` or the `progress` event.
 */
export interface RouteViewerState extends ViewerState {
  flyover?: FlyoverSnapshot;
}

export interface MapViewerOptions {
  /** A basemap id from the sources: 'topo' (Kart, the default), 'toporaster' (Turkart), 'topograatone' (Gråtone). */
  basemap?: BasemapId;
  /** '3d' (default): terrain on, tilted. '2d': flat, terrain off. */
  mode?: ViewMode;
  /** The host's strings. Missing keys fall back to Norwegian (`nb`). */
  strings?: Partial<Strings>;
  /** The built-in toolbar (basemap, 2D/3D, fit). Default true. Credits and status messages are always shown. */
  controls?: boolean;
  /** Other tile sources than the Norwegian defaults. */
  sources?: SourcesConfig;
  /** [lon, lat] of the first view, before any route fits. Default: Oslo, `[10.75, 59.91]`. */
  center?: [number, number];
  /** The zoom of the first view. Default 9 (`DEFAULT_ZOOM`). */
  zoom?: number;
  /** The compass bearing of the first view in degrees, 0 = north up. Default 0. */
  bearing?: number;
}

export interface MapInit {
  style: StyleSpecification;
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  maxPitch: number;
  centerClampedToGround: boolean;
}

/** What the viewer needs from the outside world. The real ones are in `maplibre.ts`. */
export interface ViewerDeps {
  hasWebGl(): boolean;
  createMap(container: HTMLElement, init: MapInit): MapLike;
  /** The zoom and compass control, added when `controls` is on. */
  createNavigationControl(): unknown;
  /** For tests: a clock the test moves by hand. Defaults to the global timers. */
  timers?: ViewerTimers;
  /** For the flyover: the frame loop and the page's clock. Default: `requestAnimationFrame` and `performance.now`. */
  frames?: { raf(callback: (now: number) => void): unknown; cancelRaf(handle: unknown): void; now(): number };
  /** For the flyover: whether the tab is hidden, and a way to hear it change. Default: `document.visibilityState`. */
  visibility?: { hidden(): boolean; subscribe(listener: () => void): () => void };
  /** For autoplay: true for a visitor who asked for reduced motion. Default: the `prefers-reduced-motion` media query. */
  prefersReducedMotion?(): boolean;
  /** For the elevation profile: fetches one terrain tile and returns its pixels unchanged (see `terrain/browserTiles.ts`), or null. Without it the profile can only use the route's own heights. */
  fetchTerrainTile?(tile: TileId, url: string, signal?: AbortSignal): Promise<TileImage | null>;
  /** Draws credits, status messages and (when `controls`) the toolbar. Returns a function that removes them. */
  mountUi(viewer: MapViewer, element: HTMLElement, strings: Strings, options: { controls: boolean }): () => void;
}

export interface ViewerTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface FitOptions {
  /** Default true. False jumps without animating. */
  animate?: boolean;
  /** Space left around the bounds, in pixels. Default 60 (`DEFAULT_FIT_PADDING_PX`); at most a quarter of the map's shorter side. */
  padding?: number;
}

type Events = { state: ViewerState };

const FAILURE_THRESHOLD = 3;
const EASE_MS = 600;
const FIT_MAX_ZOOM = 17;
/** In 3D, how long a terrain that has failed tiles may go without settling before it counts as unavailable. */
const TERRAIN_STALL_MS = 15_000;
const globalTimers: ViewerTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** Padding for fitBounds, at most a quarter of the shorter side so it can never be larger than the map. */
function clampPadding(requested: number, width: number, height: number): number {
  const room = Math.floor(Math.min(width, height) / 4);
  return Math.max(0, Math.min(requested, room));
}
const DEFAULT_CENTER: [number, number] = [10.75, 59.91];

/** Throws a RangeError for an id that is not one of the sources' own basemaps (`toString` and the like are not). */
function assertKnownBasemap(sources: SourcesConfig, id: BasemapId): void {
  if (!Object.hasOwn(sources.basemaps, id)) {
    throw new RangeError(`Unknown basemap "${id}". Known: ${Object.keys(sources.basemaps).join(', ') || '(none)'}.`);
  }
}

/**
 * A map with Kartverket's maps on real terrain, a basemap switch, 2D/3D, credits and an honest
 * state. Make one with `createMapViewer`; `RouteViewer` (`kart3d/route`) adds a route and the
 * flyover. The class itself is exported as a type only.
 */
export class MapViewer {
  protected readonly map: MapLike | null = null;
  protected readonly strings: Strings;
  protected readonly sources: SourcesConfig;
  protected destroyed = false;
  /** True once the style has loaded: layers and sources can be added. */
  protected styleReady = false;

  private state: RouteViewerState;
  private readonly emitter: Emitter<Events> = createEmitter<Events>();
  private readonly terrainHealth = new TileHealth(FAILURE_THRESHOLD);
  private readonly basemapHealth = new TileHealth(FAILURE_THRESHOLD);
  private readonly unmountUi: () => void;
  private flattenHandler: (() => void) | null = null;
  private readonly disposers: Array<() => void> = [];
  private readonly basemapSources = new Set<string>();
  private readonly timers: ViewerTimers;
  private stallTimer: unknown = null;

  constructor(element: HTMLElement, options: MapViewerOptions = {}, deps: ViewerDeps) {
    this.strings = resolveStrings(options.strings);
    this.sources = options.sources ?? DEFAULT_SOURCES;
    this.timers = deps.timers ?? globalTimers;
    const basemap = options.basemap ?? DEFAULT_BASEMAP;
    // Checked before anything is made, so a typo costs nothing and leaks nothing.
    assertKnownBasemap(this.sources, basemap);
    const mode: ViewMode = options.mode ?? '3d';
    this.state = { basemap, mode, terrain: mode === '3d' ? 'loading' : 'off', ready: false };
    for (const id of Object.keys(this.sources.basemaps)) this.basemapSources.add(basemapIds(id).source);

    let map: MapLike | null = null;
    if (deps.hasWebGl()) {
      try {
        map = deps.createMap(element, {
          style: buildStyle(this.sources, { basemap, mode }),
          center: options.center ?? DEFAULT_CENTER,
          zoom: options.zoom ?? DEFAULT_ZOOM,
          pitch: mode === '3d' ? DEFAULT_PITCH : 0,
          bearing: options.bearing ?? 0,
          maxPitch: mode === '3d' ? MAX_PITCH_3D : 0,
          centerClampedToGround: true,
        });
      } catch {
        map = null; // the browser has WebGL but would not give this page a context
      }
    }
    if (map) {
      this.map = map;
      this.listen(map);
      if (options.controls ?? true) map.addControl(deps.createNavigationControl(), 'bottom-right');
      this.syncStall();
    } else {
      this.state = { ...this.state, mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: this.strings.webglMissing } };
    }
    this.unmountUi = deps.mountUi(this, element, this.strings, { controls: options.controls ?? true });
  }

  /** A copy of the current state. */
  getState(): ViewerState {
    const { error, flyover, ...rest } = this.state;
    const out: RouteViewerState = { ...rest };
    if (error) out.error = { ...error };
    if (flyover) out.flyover = { ...flyover }; // only a route viewer has one; the base type does not show it
    return out;
  }

  /** Subscribes to state changes. Returns the unsubscribe function. */
  on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): () => void {
    return this.emitter.on(event, listener);
  }

  /** Removes a listener added with `on` (the function `on` returned does the same). */
  off<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): void {
    this.emitter.off(event, listener);
  }

  /** The sources this viewer was made with (for credits and the basemap list). Do not change it. */
  getSources(): SourcesConfig {
    return this.sources;
  }

  /** The words the interface shows: the Norwegian defaults with the host's `strings` on top. */
  getStrings(): Strings {
    return this.strings;
  }

  /** Shows another basemap. Throws a RangeError for an id that is not in the sources; a no-op for the one on show. */
  setBasemap(id: BasemapId): void {
    assertKnownBasemap(this.sources, id);
    if (this.destroyed || !this.map || id === this.state.basemap) return;
    for (const other of Object.keys(this.sources.basemaps)) {
      this.map.setLayoutProperty(basemapIds(other).layer, 'visibility', other === id ? 'visible' : 'none');
    }
    this.basemapHealth.reset();
    this.setState({ basemap: id, error: undefined });
  }

  /**
   * Switches between '3d' (terrain on, tilted) and '2d' (flat, terrain off). Asking for '3d' after
   * the terrain failed tries it again. A no-op for the mode already on show.
   */
  setMode(mode: ViewMode): void {
    if (this.destroyed || !this.map || mode === this.state.mode) return;
    this.applyMode(mode);
  }

  /** Fits the camera on [minLon, minLat, maxLon, maxLat], keeping the current mode's tilt and turning north up. */
  fit(bounds: Bounds, options: FitOptions = {}): void {
    if (this.destroyed || !this.map) return;
    const cam = {
      pitch: this.state.mode === '3d' ? DEFAULT_PITCH : 0,
      bearing: 0,
      maxZoom: FIT_MAX_ZOOM,
      duration: options.animate === false ? 0 : EASE_MS,
    };
    const sw: [number, number] = [bounds[0], bounds[1]];
    const ne: [number, number] = [bounds[2], bounds[3]];
    // MapLibre only warns when the padding does not fit the container, and then fits badly: never ask for too much.
    const { clientWidth, clientHeight } = this.map.getContainer();
    this.map.fitBounds([sw, ne], { ...cam, padding: clampPadding(options.padding ?? DEFAULT_FIT_PADDING_PX, clientWidth, clientHeight) });
  }

  /** Removes the UI and every listener, and removes the map. Safe to call twice. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.onDestroy();
    this.unmountUi();
    this.cancelFlatten();
    this.clearStall();
    for (const dispose of this.disposers.splice(0)) dispose();
    this.map?.remove();
    this.emitter.clear();
  }

  /** For subclasses: runs first in `destroy()`, while the map still exists. */
  protected onDestroy(): void {}

  protected setState(patch: Partial<RouteViewerState>): void {
    const next: RouteViewerState = { ...this.state, ...patch };
    if (!next.error) delete next.error;
    const same =
      next.basemap === this.state.basemap &&
      next.mode === this.state.mode &&
      next.terrain === this.state.terrain &&
      next.ready === this.state.ready &&
      next.flyover === this.state.flyover &&
      next.error?.code === this.state.error?.code;
    if (same) return;
    this.state = next;
    this.syncStall();
    this.emitter.emit('state', this.getState());
  }

  private listen(map: MapLike): void {
    const on = (type: string, handler: (event: any) => void): void => {
      map.on(type, handler);
      this.disposers.push(() => map.off(type, handler));
    };
    on('style.load', () => {
      this.styleReady = true;
      this.onStyleReady();
    });
    on('load', () => this.setState({ ready: true }));
    // The view changed: terrain tiles for it are on their way, so the stall count starts again.
    on('moveend', () => {
      if (this.state.terrain === 'loading') this.armStall();
    });
    on('error', (e: { sourceId?: string }) => this.onSourceError(e.sourceId));
    // The browser took the graphics context away (a GPU reset, too many contexts on the page). MapLibre
    // restores it when it can; until then the map is blank, and the user is told so.
    on('webglcontextlost', () => {
      this.setState({ error: { code: 'webgl_lost', message: this.strings.webglLost } });
      this.onContextLost();
    });
    on('webglcontextrestored', () => {
      if (this.state.error?.code === 'webgl_lost') this.setState({ error: undefined });
    });
    on('sourcedata', (e: { sourceId?: string; tile?: unknown }) => {
      if (e.tile) this.onTile(e.sourceId, e.tile as { state?: string });
    });
  }

  /** For subclasses: the WebGL context was lost. */
  protected onContextLost(): void {}

  /** For subclasses: the style has loaded and layers can be added. */
  protected onStyleReady(): void {}

  private isTerrainSource(id: string | undefined): boolean {
    return id === TERRAIN_SOURCE || id === HILLSHADE_SOURCE;
  }

  private terrainFailed(): void {
    if (this.state.terrain === 'unavailable') return;
    // The elevation model is not coming. Do not leave a tilted, terrain-less map on screen as "3D":
    // go to 2D and say unavailable in one state change, so no one is told "3D, unavailable".
    if (this.state.mode === '3d') this.applyMode('2d', 'unavailable');
    else this.setState({ terrain: 'unavailable' });
  }

  private syncStall(): void {
    if (this.state.terrain === 'loading' && this.state.mode === '3d') {
      if (this.stallTimer === null) this.armStall();
    } else {
      this.clearStall();
    }
  }

  private clearStall(): void {
    if (this.stallTimer !== null) {
      this.timers.clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
  }

  private armStall(): void {
    this.clearStall();
    this.stallTimer = this.timers.setTimeout(() => {
      this.stallTimer = null;
      if (this.destroyed || this.state.terrain !== 'loading' || this.state.mode !== '3d') return;
      // Only tiles that really failed count. Nothing arriving is just slow: keep waiting.
      if (this.terrainHealth.failures > 0) this.terrainFailed();
    }, TERRAIN_STALL_MS);
  }

  private onSourceError(sourceId: string | undefined): void {
    if (this.destroyed || !sourceId) return;
    if (this.isTerrainSource(sourceId)) {
      if (this.state.mode !== '3d') return; // terrain is not in use: a stray event says nothing
      if (this.terrainHealth.recordFailure()) this.terrainFailed();
    } else if (this.basemapSources.has(sourceId)) {
      if (this.basemapHealth.recordFailure() && this.state.error?.code !== 'webgl_lost') {
        this.setState({ error: { code: 'tiles_failed', message: this.strings.tilesFailed } });
      }
    }
  }

  private onTile(sourceId: string | undefined, tile: { state?: string }): void {
    if (this.destroyed || !sourceId) return;
    if (tile.state === 'errored') return; // a 404: MapLibre still raises the tile event. Not a success.
    if (this.isTerrainSource(sourceId)) {
      if (this.state.mode !== '3d') return;
      this.terrainHealth.recordSuccess();
      if (this.state.terrain !== 'ok') this.setState({ terrain: 'ok' });
    } else if (this.basemapSources.has(sourceId)) {
      if (this.basemapHealth.recordSuccess() && this.state.error?.code === 'tiles_failed') {
        this.setState({ error: undefined });
      }
    }
  }

  private cancelFlatten(): void {
    if (this.flattenHandler) {
      this.map?.off('moveend', this.flattenHandler);
      this.flattenHandler = null;
    }
  }

  private applyMode(mode: ViewMode, terrainOverride?: TerrainStatus): void {
    const map = this.map;
    if (!map) return;
    this.cancelFlatten();
    if (mode === '3d') {
      let terrain: TerrainStatus;
      if (this.state.terrain === 'unavailable') {
        // Asking for 3D again is a retry.
        this.terrainHealth.reset();
        terrain = 'loading';
      } else {
        // Tiles that loaded before are cached and raise no new event: remember that terrain worked.
        this.terrainHealth.clearFailures();
        terrain = this.terrainHealth.seenSuccess ? 'ok' : 'loading';
      }
      map.setMaxPitch(MAX_PITCH_3D);
      map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION });
      map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', 'visible');
      map.easeTo({ pitch: DEFAULT_PITCH, duration: EASE_MS });
      this.setState({ mode, terrain });
    } else {
      map.setTerrain(null);
      map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', 'none');
      map.easeTo({ pitch: 0, duration: EASE_MS });
      // Flat means flat: once the camera has levelled, the user cannot tilt it again. The bearing is kept.
      const handler = (): void => {
        map.off('moveend', handler);
        this.flattenHandler = null;
        map.setMaxPitch(0);
      };
      this.flattenHandler = handler;
      map.on('moveend', handler);
      this.setState({ mode, terrain: terrainOverride ?? (this.state.terrain === 'unavailable' ? 'unavailable' : 'off') });
    }
  }
}

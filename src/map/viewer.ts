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
 * - `theme` is the resolved theme ('auto' is the system's setting at that moment), also with no WebGL and no map.
 *   The map is only given its theme paint while its style is live: MapLibre throws before `style.load` and ignores
 *   changes while the graphics context is lost, so the theme is applied again on every `style.load`.
 * - `mode` and `basemap` are the choice, at once, like `theme`. MapLibre throws on their style changes while the style is not
 *   live, so then only the camera is asked to move here (while the context is lost the move finishes when it is back) and the
 *   style gets the choice at the next `style.load`, before it is drawn.
 */

import { createEmitter } from './emitter.js';
import type { Emitter } from './emitter.js';
import type { MapLike } from './mapLike.js';
import type { MarkerFactory } from './hostMarker.js';
import type { MarkerLayerFactory, MercatorFn } from './hostMarkerLayer.js';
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
import { BACKGROUND_LAYER, MAP_COLOR_DEFAULTS, MAP_THEMES, normaliseThemeSetting, rasterPaintFor } from './mapTheme.js';
import type { MapColors, Theme, ThemeSetting } from './mapTheme.js';
import { paddingAround } from './fitPadding.js';
import type { Insets } from './fitPadding.js';
import { pageSystemTheme } from '../flyover/env.js';
import { resolveStrings } from '../ui/strings.js';
import type { Strings } from '../ui/strings.js';
import type { Bounds } from '../core/route.js';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import type { FlyoverSnapshot } from '../flyover/types.js';
import type { TileId, TileImage } from '../core/terrain.js';
import type { MarkerPose } from './hostMarker.js';
import { frameFor, makePose } from './poseAt.js';
import type { PoseTarget } from './poseAt.js';

export type { ViewMode } from './style.js';
export type { PoseTarget } from './poseAt.js';
export type { Insets } from './fitPadding.js';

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
  /** The theme on screen: the host's `theme`, or for 'auto' the visitor's system setting. */
  theme: 'light' | 'dark';
  terrain: TerrainStatus;
  /** The map has loaded its style and first view. */
  ready: boolean;
  /** Absent when nothing is wrong. */
  error?: ViewerError;
}

/**
 * The state of a route viewer: the base state and, on a viewer with a map, the flyover's discrete
 * state. It changes only when something discrete does (playing, following, ended, speed,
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
  /**
   * 'light' or 'dark', or 'auto' (the default): follows the visitor's system setting, live. Dark is a dark interface over a
   * night sky and a dimmed map. Anything else counts as 'auto'. Change it later with `setTheme`.
   */
  theme?: 'auto' | 'light' | 'dark';
  /** The built-in interface: a rail (map layers, 2D/3D, show whole route, compass, zoom, full screen) and a dock (flyover buttons, elevation profile). Default true. Credits (unless `credits` is `false`) and status messages are always shown. */
  controls?: boolean;
  /**
   * Whether the interface draws its own credits line (`.kart3d-credits`, at the very bottom). Default true. `false`: the host shows the
   * credits of `sources` itself, e.g. MapLibre's AttributionControl on `getMap()`. The help's map data still list them. Read once.
   */
  credits?: boolean;
  /**
   * A full-screen button in the rail (and the `E` key): the viewer's own element, with its whole interface, fills the screen. Default true;
   * `false` leaves it out. Only a viewer with the built-in `controls` has one. Where the browser has no element full screen it fills the window with CSS instead.
   */
  fullscreen?: boolean;
  /** Other tile sources than the Norwegian defaults. */
  sources?: SourcesConfig;
  /** [lon, lat] of the first view, before any route fits. Default: Oslo, `[10.75, 59.91]`. */
  center?: [number, number];
  /** The zoom of the first view. Default 9 (`DEFAULT_ZOOM`). */
  zoom?: number;
  /** The compass bearing of the first view in degrees, 0 = north up. Default 0. */
  bearing?: number;
  /**
   * Smooth the edges of what is drawn in 3D (4 samples): the map's WebGL context is made with `antialias`. Default false, which is
   * MapLibre's own. It matters for a host's own 3D marker (`marker: { layer }`), whose edges are otherwise jagged; the basemap, the
   * terrain and the route lines do not need it. A property of the context, so it is fixed for the life of the viewer: there is no
   * setter, and a Vue component needs a new `:key` to change it. It costs memory and fill rate, most on a phone.
   */
  antialias?: boolean;
  /**
   * The host drives the camera itself (for example through `getMap().setTransformCameraUpdate()` or its own `jumpTo` every frame), and
   * the viewer must not move it. Default false. With it true, after the map is made the viewer never calls `easeTo`, `jumpTo` or
   * `fitBounds`, never changes the map's pitch limit and installs no `transformCameraUpdate`: `fit()` does nothing, and `setMode` (and the
   * automatic fall to 2D when the terrain does not come) switches the terrain, the hillshade and `getState().mode` and leaves the tilt
   * where the host has it. The map is made once with `center`, `zoom`, `bearing`, a pitch of 60 in 3D and 0 in 2D, and a pitch limit of 85
   * in both modes, so the host's tilt is never clamped in 2D. What is the user's own still works: the built-in zoom and compass buttons
   * and MapLibre's gestures move the camera as they do on any map, so a host that wants none of them passes `controls: false` and
   * decides what each gesture does. It does not apply to a route viewer, whose flyover is a camera: `createRouteViewer` ignores it.
   */
  hostCamera?: boolean;
}

/** What `MapViewer.onStyleLoad` calls its listener with: the map has a style that can take layers and sources. */
export interface StyleLoadEvent {
  /** The viewer's MapLibre map (see `MapViewer.getMap`). */
  map: MapLibreMap;
  /**
   * False for the first style the map has had. True for every later one: a style made again after a lost graphics context or a restart
   * of MapLibre's workers. MapLibre brings back the sources and ordinary layers that were on the map but not a host's custom layer: add
   * it again, guarding each source and layer with `getSource` and `getLayer`.
   */
  reloaded: boolean;
}

/** What `MapViewer.onContextChange` calls its listener with. */
export interface ContextEvent {
  /** 'lost': the browser took the graphics context away (the map is blank; `getState().error.code` is 'webgl_lost'). 'restored': it is back; a style load follows within a few milliseconds. */
  status: 'lost' | 'restored';
  /** The viewer's MapLibre map. */
  map: MapLibreMap;
}

export interface MapInit {
  style: StyleSpecification;
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  maxPitch: number;
  centerClampedToGround: boolean;
  /** The WebGL context's `antialias` (`MapViewerOptions.antialias`). */
  antialias: boolean;
}

/** What the viewer needs from the outside world. The real ones are in `maplibre.ts`. */
export interface ViewerDeps {
  hasWebGl(): boolean;
  createMap(container: HTMLElement, init: MapInit): MapLike;
  /** For tests: a clock the test moves by hand. Defaults to the global timers. */
  timers?: ViewerTimers;
  /** For the flyover: the frame loop and the page's clock. Default: `requestAnimationFrame` and `performance.now`. */
  frames?: { raf(callback: (now: number) => void): unknown; cancelRaf(handle: unknown): void; now(): number };
  /** For the flyover: whether the tab is hidden, and a way to hear it change. Default: `document.visibilityState`. */
  visibility?: { hidden(): boolean; subscribe(listener: () => void): () => void };
  /** For autoplay: true for a visitor who asked for reduced motion. Default: the `prefers-reduced-motion` media query. */
  prefersReducedMotion?(): boolean;
  /** For `theme: 'auto'`: the visitor's system theme and a way to hear it change. Default: the `prefers-color-scheme` media query. */
  systemTheme?: { current(): Theme; subscribe(listener: () => void): () => void };
  /**
   * The colours of the route and of the walked line, read from the element's CSS variables (`--kart3d-route`,
   * `--kart3d-walked`, `--kart3d-accent`) and converted to something MapLibre parses. Called when the route layers are made
   * and on every theme change. Default: the theme's own colours (`MAP_COLOR_DEFAULTS`).
   */
  readMapColors?(element: HTMLElement, theme: Theme): MapColors;
  /**
   * For a host's own marker (`RouteViewerOptions.marker`): makes a MapLibre `Marker` for the map (see `map/hostMarker.ts`). Without it
   * a host marker cannot be drawn and the round marker stays. The real deps in `maplibre.ts` have it.
   */
  createMarker?: MarkerFactory;
  /**
   * For a host's own 3D marker (`marker: { layer }`): makes the MapLibre layer (a `custom` one in the `3d` rendering mode) whose callbacks
   * are the hooks (see `map/hostMarkerLayer.ts`). Without it, or without `mercator`, a layer marker cannot be drawn and the round marker
   * stays. The real deps in `maplibre.ts` have both.
   */
  createMarkerLayer?: MarkerLayerFactory;
  /** For a host's own 3D marker: a place in the map's own (mercator) space, with the size of a metre there. The real one is MapLibre's `MercatorCoordinate`. */
  mercator?: MercatorFn;
  /** For the elevation profile: fetches one terrain tile and returns its pixels unchanged (see `terrain/browserTiles.ts`), or null. Without it the profile can only use the route's own heights. */
  fetchTerrainTile?(tile: TileId, url: string, signal?: AbortSignal): Promise<TileImage | null>;
  /** Draws credits, status messages and (when `controls`) the rail and the dock. Returns a function that removes them. */
  mountUi(viewer: MapViewer, element: HTMLElement, strings: Strings, options: MountOptions): () => void;
}

/**
 * What the interface's zoom and compass buttons use. Each move asks the map as the user's own (`by` is the event that asked,
 * which becomes the move's `originalEvent`), so a flyover under way lets go of the camera (it goes on playing, «Følg» shows), as it does for a drag.
 * The zoom buttons are the exception while the flyover's camera follows: a press changes the follow distance instead (`setFollowZoom`).
 * Everything does nothing without a map and after `destroy()`. While the graphics context is lost the calls still reach the
 * map, which starts the move and finishes it when the context is back (see `MapLike`).
 */
export interface CameraControls {
  zoomIn(by: unknown): void;
  zoomOut(by: unknown): void;
  /** Turns the map north up and keeps its tilt. */
  resetNorth(by: unknown): void;
  /** The map's bearing in degrees, 0 = north up (0 without a map). */
  bearing(): number;
  /** Calls the listener with the new bearing whenever it changes, whatever moved the camera (a gesture, the flyover). Returns the unsubscribe function. */
  onBearing(listener: (bearing: number) => void): () => void;
}

/** What `mountUi` is given besides the viewer. */
export interface MountOptions {
  controls: boolean;
  /** Whether the rail has a full-screen button (`MapViewerOptions.fullscreen`). Undefined: it has. Only read with `controls`. */
  fullscreen?: boolean;
  /** Whether the interface draws its own credits line (`MapViewerOptions.credits`). Undefined: it does. */
  credits?: boolean;
  /** Whether the elevation profile starts shown (`RouteViewerOptions.profile`). Undefined: shown, unless the container is short. Only a route viewer has a profile. */
  profile?: boolean;
  /** Whether the dock has the button that shows and hides the profile (`RouteViewerOptions.profileToggle`). Undefined: it has. */
  profileToggle?: boolean;
  /** Whether the route card is drawn (`RouteViewerOptions.routeCard`). Undefined: it is. Only a route viewer has a card. */
  routeCard?: boolean;
  camera: CameraControls;
  /**
   * The interface tells the viewer how much of the map it covers: `fit` reads `read()` each time to leave the route clear of
   * it. Pass `null` to take it back (the interface is gone). Headless (`controls: false`) has no interface and gives none.
   */
  coverage(read: (() => Insets) | null): void;
  /**
   * Calls the listener whenever the theme is applied or asked for again: when it changes, and on `setTheme` with the value
   * already on show (the host's palette may have changed). Not a state event: the state does not change then. Returns the unsubscribe function.
   */
  onThemeRefresh(listener: () => void): () => void;
  /**
   * Calls the listener whenever a route viewer's route is replaced or cleared (the route card follows it), with the new route
   * readable through `getRoute()` and the flyover's length up to date, and before the camera fits on it. Never called by a
   * viewer that has no routes. Returns the unsubscribe function.
   */
  onRouteChange(listener: () => void): () => void;
}

export interface ViewerTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface FitOptions {
  /** Default true. False jumps without animating. */
  animate?: boolean;
  /**
   * Space left around the bounds, in pixels. Default: with the built-in controls, the part of each side they cover plus a
   * margin, so the bounds lie in the part of the map nobody covers; without them (`controls: false`) 60 (`DEFAULT_FIT_PADDING_PX`).
   * A number given here is at most a quarter of the map's shorter side.
   */
  padding?: number;
}

type Events = { state: ViewerState };
/** The hooks a host has on the map itself (`onStyleLoad`, `onContextChange`); kept apart from `Events` so a subclass's `on` is not widened. */
type MapHooks = { style: StyleLoadEvent; context: ContextEvent };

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
  private readonly element: HTMLElement;
  private readonly readMapColors: NonNullable<ViewerDeps['readMapColors']> | null;
  private readonly systemTheme: NonNullable<ViewerDeps['systemTheme']>;
  private themeSetting: ThemeSetting;
  private unsubscribeSystem: (() => void) | null = null;
  private readonly themeRefreshListeners = new Set<() => void>();
  private readonly routeChangeListeners = new Set<() => void>();
  private readonly mapHooks: Emitter<MapHooks> = createEmitter<MapHooks>();
  /** How many `style.load` the map has had: the first is the style it was made with, the rest are `reloaded`. */
  private styleLoads = 0;
  private readonly hostCamera: boolean;
  private readonly mercator: ViewerDeps['mercator'];
  /**
   * The map has a style that can be changed right now: false until the first `style.load`, and from a lost graphics context until
   * the style is back. MapLibre throws before the first. During the second `setPaintProperty` does nothing, `setSky` and
   * `addSource` make a new empty style (and fire `style.load` for it), and most other style calls throw: none is made then.
   */
  protected styleLive = false;
  /** The mode or the basemap was chosen while the style was not live, and the next `style.load` has to put it on the map. */
  private modePending = false;
  private basemapPending = false;
  /** How much of the map the interface covers, as the interface last said (`MountOptions.coverage`); null with no interface. */
  private coverage: (() => Insets) | null = null;

  /** `profile`, `profileToggle` and `routeCard` are options of the route viewer (`RouteViewerOptions`); the interface is made here, so they come through this constructor. */
  constructor(element: HTMLElement, options: MapViewerOptions & { profile?: boolean; profileToggle?: boolean; routeCard?: boolean } = {}, deps: ViewerDeps) {
    this.strings = resolveStrings(options.strings);
    this.sources = options.sources ?? DEFAULT_SOURCES;
    this.timers = deps.timers ?? globalTimers;
    this.element = element;
    this.readMapColors = deps.readMapColors ?? null;
    this.hostCamera = options.hostCamera === true;
    this.mercator = deps.mercator;
    this.systemTheme = deps.systemTheme ?? pageSystemTheme();
    this.themeSetting = normaliseThemeSetting(options.theme);
    const basemap = options.basemap ?? DEFAULT_BASEMAP;
    // Checked before anything is made, so a typo costs nothing and leaks nothing.
    assertKnownBasemap(this.sources, basemap);
    const mode: ViewMode = options.mode ?? '3d';
    const theme = this.resolveTheme();
    this.state = { basemap, mode, theme, terrain: mode === '3d' ? 'loading' : 'off', ready: false };
    this.followSystem();
    for (const id of Object.keys(this.sources.basemaps)) this.basemapSources.add(basemapIds(id).source);

    let map: MapLike | null = null;
    if (deps.hasWebGl()) {
      try {
        map = deps.createMap(element, {
          style: buildStyle(this.sources, { basemap, mode, theme }),
          center: options.center ?? DEFAULT_CENTER,
          zoom: options.zoom ?? DEFAULT_ZOOM,
          pitch: mode === '3d' ? DEFAULT_PITCH : 0,
          bearing: options.bearing ?? 0,
          maxPitch: mode === '3d' || this.hostCamera ? MAX_PITCH_3D : 0,
          centerClampedToGround: true,
          antialias: options.antialias === true,
        });
      } catch {
        map = null; // the browser has WebGL but would not give this page a context
      }
    }
    if (map) {
      this.map = map;
      this.listen(map);
      this.syncStall();
    } else {
      this.state = { ...this.state, mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: this.strings.webglMissing } };
    }
    this.unmountUi = deps.mountUi(this, element, this.strings, {
      controls: options.controls ?? true,
      fullscreen: options.fullscreen ?? true,
      credits: options.credits,
      profile: options.profile,
      profileToggle: options.profileToggle,
      routeCard: options.routeCard,
      camera: this.cameraControls(),
      coverage: (read) => {
        this.coverage = read;
      },
      onThemeRefresh: (listener) => {
        this.themeRefreshListeners.add(listener);
        return () => this.themeRefreshListeners.delete(listener);
      },
      onRouteChange: (listener) => {
        this.routeChangeListeners.add(listener);
        return () => this.routeChangeListeners.delete(listener);
      },
    });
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

  /**
   * The viewer's MapLibre map, for a host that draws its own layers, sources and camera on it, or null before the map's style has
   * loaded for the first time (use `onStyleLoad` to be called then), with no WebGL, and after `destroy()`. It is an escape hatch: what
   * you can do with it, and for how long it keeps working, is MapLibre's (the type is the one of the `maplibre-gl` your page has,
   * `^6.21.0`), not kart3d's. kart3d owns the layers and sources whose ids start with `kart3d-`, the terrain, the sky and the basemap
   * layers' paint and visibility: leave those to it (use `setBasemap`, `setMode` and `setTheme`). The one exception: a host that draws its
   * own basemap under a style of its own, with a single basemap in `sources`, may hide that basemap's layer, and kart3d does not show it
   * again. Your own layers and sources are yours,
   * under ids of your own; a custom layer is not brought back by a style made again (`onStyleLoad`). Do not replace the style with
   * `setStyle` (kart3d's layers would go with it). The map is the same object for the viewer's life; do not call `remove()` on it
   * (`destroy()` does).
   */
  getMap(): MapLibreMap | null {
    if (this.destroyed || !this.map || !this.styleReady) return null;
    return this.map as unknown as MapLibreMap;
  }

  /**
   * Calls `listener` whenever the map has a style that can take layers and sources: at once if it has one now, and again after every
   * style that is made later (a lost graphics context that is restored, or a restart of MapLibre's workers), which brings back the
   * sources and ordinary layers you added but not a custom layer. Put your layers on in the listener, each guarded with `getSource` or
   * `getLayer`, and they are there each time. It runs after
   * kart3d's own layers, the theme and, on a route viewer, the route are in place. With no WebGL, or after `destroy()`, it is never
   * called. A listener that throws is logged and never stops the others. Returns the function that removes it.
   */
  onStyleLoad(listener: (event: StyleLoadEvent) => void): () => void {
    if (this.destroyed || !this.map) return () => {};
    const off = this.mapHooks.on('style', listener);
    if (this.styleLive) {
      try {
        listener({ map: this.map as unknown as MapLibreMap, reloaded: this.styleLoads > 1 });
      } catch (error) {
        console.error('kart3d: a listener threw', error);
      }
    }
    return off;
  }

  /**
   * Calls `listener` when the browser takes the map's graphics context away (`status: 'lost'`) and when it gives it back
   * (`'restored'`, also when MapLibre restarts its workers); the same moments that `getState().error` is and stops being
   * `{ code: 'webgl_lost' }`. A restored context is followed within milliseconds by a style load (`onStyleLoad`). A context that does not
   * come back is `'lost'` with no `'restored'`: a host that wants a limit on it keeps its own timer. Returns the function that removes it.
   */
  onContextChange(listener: (event: ContextEvent) => void): () => void {
    if (this.destroyed || !this.map) return () => {};
    return this.mapHooks.on('context', listener);
  }

  /**
   * A `MarkerPose` for a place of the host's own, on the terrain as it is now: what a host's own custom layer needs to draw a model
   * (the same pose `HostMarkerLayer.render` is given for a flyover). Call it from the custom layer's `render`, once per draw, with the
   * matrix MapLibre gives it: `args.defaultProjectionData.mainMatrix`, the 16 numbers from the map's own (mercator) space to clip space.
   * The pose is made for that draw: do not keep it.
   *
   * In 3D the origin stands on the terrain and the result is null while the terrain under it is not known (a marker is never put under the
   * ground; see `PoseTarget.reference`); in 2D the origin is at height 0 and `groundAt` is null. Also null for a place the camera cannot
   * see, a position that is not two finite numbers, and before the style has loaded, with no WebGL and after `destroy()`. Throws a
   * TypeError for a matrix that is not 16 numbers long. It never changes the map.
   */
  poseAt(matrix: ArrayLike<number>, target: PoseTarget): MarkerPose | null {
    if (this.destroyed) return null;
    if (!matrix || matrix.length !== 16) throw new TypeError('kart3d: poseAt needs the map\'s matrix: 16 numbers.');
    const map = this.map;
    const mercator = this.mercator;
    if (!map || !mercator || !this.styleLive) return null;
    const { position, course } = target;
    if (!Array.isArray(position) || !Number.isFinite(position[0]) || !Number.isFinite(position[1]) || !Number.isFinite(course)) return null;
    return makePose({ map, mercator, mode: this.state.mode }, matrix, frameFor(target), target.reference ?? null);
  }

  /**
   * Shows another basemap. Throws a RangeError for an id that is not in the sources; a no-op for the one chosen. While the
   * map has no live style (before it has loaded, or a lost graphics context) `getState()` has the choice at once and the map
   * shows it when the style has loaded.
   */
  setBasemap(id: BasemapId): void {
    assertKnownBasemap(this.sources, id);
    if (this.destroyed || !this.map || id === this.state.basemap) return;
    this.showBasemap(id);
    this.basemapHealth.reset();
    // Only a tile error was about the old basemap: a lost context is still lost.
    this.setState({ basemap: id, error: this.state.error?.code === 'webgl_lost' ? this.state.error : undefined });
  }

  /**
   * Switches between '3d' (terrain on, tilted) and '2d' (flat, terrain off). Asking for '3d' after
   * the terrain failed tries it again. A no-op for the mode already chosen. While the map has no live style the choice is
   * kept as `setBasemap` keeps it.
   */
  setMode(mode: ViewMode): void {
    if (this.destroyed || !this.map || mode === this.state.mode) return;
    this.applyMode(mode);
  }

  /**
   * Sets the theme: 'light', 'dark', or 'auto' to follow the visitor's system setting again (anything else counts as 'auto').
   * The interface, the canvas and the map follow, and `getState().theme` and the `state` event say what is on screen. The
   * style is not rebuilt and no tile is asked for again. Calling it with the value already set reads the `--kart3d-*`
   * variables again, for a host whose palette has changed.
   */
  setTheme(theme: 'auto' | 'light' | 'dark'): void {
    if (this.destroyed) return;
    this.themeSetting = normaliseThemeSetting(theme);
    this.followSystem();
    this.refreshTheme();
  }

  /** Fits the camera on [minLon, minLat, maxLon, maxLat], keeping the current mode's tilt and turning north up. Does nothing with `hostCamera`. */
  fit(bounds: Bounds, options: FitOptions = {}): void {
    if (this.destroyed || !this.map || this.hostCamera) return;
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
    const padding =
      options.padding === undefined && this.coverage
        ? paddingAround(this.coverage(), clientWidth, clientHeight)
        : clampPadding(options.padding ?? DEFAULT_FIT_PADDING_PX, clientWidth, clientHeight);
    this.map.fitBounds([sw, ne], { ...cam, padding });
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
    this.unsubscribeSystem?.();
    this.unsubscribeSystem = null;
    this.themeRefreshListeners.clear();
    this.routeChangeListeners.clear();
    this.mapHooks.clear();
    this.map?.remove();
    this.emitter.clear();
  }

  /** For subclasses: runs first in `destroy()`, while the map still exists. */
  protected onDestroy(): void {}

  /** For subclasses: the colours of the route and the walked line now, from the element's CSS variables (or the theme's own). */
  protected mapColors(): MapColors {
    const theme = this.state.theme;
    return this.readMapColors ? this.readMapColors(this.element, theme) : { ...MAP_COLOR_DEFAULTS[theme] };
  }

  /** For subclasses: the route was replaced or cleared. Tells the interface (the route card), which reads the new route from the subclass. */
  protected notifyRouteChange(): void {
    for (const listener of [...this.routeChangeListeners]) listener();
  }

  /** For subclasses: the map has been given its theme (on a theme change, after every `style.load`): read `mapColors()` again. */
  protected onThemeApplied(): void {}

  /** For subclasses: a zoom button was pressed (`levels` is 1 or -1). True if the subclass took it, and the map is not zoomed. */
  protected interceptZoom(_levels: number): boolean {
    return false;
  }

  /** The zoom and compass the interface asks for. Its moves carry the asking event, so the map sees them as the user's own. */
  private cameraControls(): CameraControls {
    const live = (): MapLike | null => (this.destroyed ? null : this.map);
    return {
      zoomIn: (by) => {
        if (!this.destroyed && this.interceptZoom(1)) return;
        void live()?.zoomIn({}, { originalEvent: by });
      },
      zoomOut: (by) => {
        if (!this.destroyed && this.interceptZoom(-1)) return;
        void live()?.zoomOut({}, { originalEvent: by });
      },
      resetNorth: (by) => void live()?.resetNorth({}, { originalEvent: by }),
      bearing: () => live()?.getBearing() ?? 0,
      onBearing: (listener) => {
        const map = this.map;
        if (!map) return () => {};
        // MapLibre fires `rotate` on every change of the bearing, the flyover's own `jumpTo` included.
        const handler = (): void => listener(map.getBearing());
        map.on('rotate', handler);
        return () => map.off('rotate', handler);
      },
    };
  }

  private resolveTheme(): Theme {
    return this.themeSetting === 'auto' ? this.systemTheme.current() : this.themeSetting;
  }

  /** Listens to the system setting while the theme is 'auto', and to nothing otherwise. */
  private followSystem(): void {
    if (this.themeSetting === 'auto') {
      this.unsubscribeSystem ??= this.systemTheme.subscribe(() => {
        if (!this.destroyed) this.refreshTheme();
      });
    } else {
      this.unsubscribeSystem?.();
      this.unsubscribeSystem = null;
    }
  }

  /** The theme was set or the system changed: state first (the interface sets its attribute from it), then the map, then the canvas. */
  private refreshTheme(): void {
    this.setState({ theme: this.resolveTheme() });
    this.paintMap();
    for (const listener of [...this.themeRefreshListeners]) listener();
  }

  /** Gives the map the colours of the theme on show. Changes paint and sky only: no layer, source or tile is touched. */
  private paintMap(): void {
    const map = this.map;
    if (!map || !this.styleLive) return;
    const theme = MAP_THEMES[this.state.theme];
    map.setPaintProperty(BACKGROUND_LAYER, 'background-color', theme.background);
    for (const [id, basemap] of Object.entries(this.sources.basemaps)) {
      for (const [name, value] of Object.entries(rasterPaintFor(this.state.theme, basemap.keepInDark))) map.setPaintProperty(basemapIds(id).layer, name, value);
    }
    map.setSky({ ...theme.sky }); // MapLibre keeps and returns what it is given: a copy, so MAP_THEMES cannot be changed through the map
    this.onThemeApplied();
  }

  protected setState(patch: Partial<RouteViewerState>): void {
    const next: RouteViewerState = { ...this.state, ...patch };
    if (!next.error) delete next.error;
    const same =
      next.basemap === this.state.basemap &&
      next.mode === this.state.mode &&
      next.theme === this.state.theme &&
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
      // The empty style MapLibre makes for a host's `addSource` while the context is lost is not the map's: it is not live.
      this.styleLive = this.state.error?.code !== 'webgl_lost' || map.getSource(TERRAIN_SOURCE) !== undefined;
      // Counted first, so a listener added while the work below runs is told the same `reloaded` as the others.
      const reloaded = this.styleLoads++ > 0;
      try {
        // A style without kart3d's terrain source (a host's `setStyle`, or that empty one) has none of kart3d's layers or terrain to
        // set: MapLibre would throw, and the work below would be skipped.
        if (map.getSource(TERRAIN_SOURCE)) {
          // After a lost context the terrain of a style made again draws with the lost context's textures (MapLibre 6.21: the old terrain
          // outlives the loss and hands them to the new renderer), so the map comes back as raw terrain tiles. Taking the terrain off
          // frees them. It must happen here, before the first draw of the new style.
          const remake = reloaded && this.state.mode === '3d';
          if (remake) map.setTerrain(null);
          // A style made again is as it was at the loss, and the first one as the viewer was made: a later choice goes on it here.
          if (remake || this.modePending) this.showMode(this.state.mode);
          if (this.basemapPending) this.showBasemap(this.state.basemap);
        }
        // The first style was built in the theme, but the host may have changed it since, and a style MapLibre makes again after a lost context starts from what it had.
        this.paintMap();
        this.onStyleReady();
      } finally {
        // A throw in the work above must not keep the host from hearing that the style is there.
        this.mapHooks.emit('style', { map: map as unknown as MapLibreMap, reloaded });
      }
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
      this.styleLive = false;
      this.setState({ error: { code: 'webgl_lost', message: this.strings.webglLost } });
      this.onContextLost();
      this.mapHooks.emit('context', { status: 'lost', map: map as unknown as MapLibreMap });
    });
    on('webglcontextrestored', () => {
      if (this.state.error?.code === 'webgl_lost') this.setState({ error: undefined });
      this.mapHooks.emit('context', { status: 'restored', map: map as unknown as MapLibreMap });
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

  /** Puts the mode's terrain and hillshade on the style, or leaves that to the next `style.load` when the style is not live. */
  private showMode(mode: ViewMode): void {
    const map = this.map;
    this.modePending = !this.styleLive;
    if (!map || !this.styleLive) return;
    map.setTerrain(mode === '3d' ? { source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION } : null);
    map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', mode === '3d' ? 'visible' : 'none');
  }

  /** Shows the layer of this basemap alone, or leaves that to the next `style.load` when the style is not live. */
  private showBasemap(id: BasemapId): void {
    const map = this.map;
    this.basemapPending = !this.styleLive;
    if (!map || !this.styleLive) return;
    for (const other of Object.keys(this.sources.basemaps)) {
      map.setLayoutProperty(basemapIds(other).layer, 'visibility', other === id ? 'visible' : 'none');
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
      // With `hostCamera` the tilt and its limit are the host's: only the terrain and the hillshade change here.
      if (!this.hostCamera) map.setMaxPitch(MAX_PITCH_3D);
      this.showMode(mode);
      if (!this.hostCamera) map.easeTo({ pitch: DEFAULT_PITCH, duration: EASE_MS });
      this.setState({ mode, terrain });
    } else {
      this.showMode(mode);
      if (!this.hostCamera) {
        map.easeTo({ pitch: 0, duration: EASE_MS });
        // Flat means flat: once the camera has levelled, the user cannot tilt it again. The bearing is kept.
        const handler = (): void => {
          map.off('moveend', handler);
          this.flattenHandler = null;
          map.setMaxPitch(0);
        };
        this.flattenHandler = handler;
        map.on('moveend', handler);
      }
      this.setState({ mode, terrain: terrainOverride ?? (this.state.terrain === 'unavailable' ? 'unavailable' : 'off') });
    }
  }
}

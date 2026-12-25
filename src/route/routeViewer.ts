/**
 * The route viewer: the base map viewer plus one route drawn on it, and the flyover along it.
 *
 * `setRoute` is cheap to call again and again: the layers are added once and only their data
 * changes, so replacing a route never leaks layers, sources or listeners. A route set while the
 * style is not live (not loaded yet, or a lost graphics context) is held and drawn when it has
 * loaded: one pending route, never a queue.
 */

import { validateRoute } from '../core/route.js';
import { assertCursorTarget, buildCursorIndex, resolveCursor } from '../core/cursor.js';
import type { CursorIndex, CursorTarget, RouteCursor } from '../core/cursor.js';
import { createEmitter } from '../map/emitter.js';
import type { Emitter } from '../map/emitter.js';
import { FlyoverController } from '../flyover/FlyoverController.js';
import type { CutEvent, FlyoverFrame, FlyoverProgress, FlyoverSpeed, FlyoverState } from '../flyover/types.js';
import { HostMarkerPlacer, assertHostMarker } from '../map/hostMarker.js';
import type { HostMarker } from '../map/hostMarker.js';
import { HostMarkerLayerPlacer } from '../map/hostMarkerLayer.js';
import { pageFrames, pageReducedMotion, pageVisibility } from '../flyover/env.js';
import { NO_PROFILE, loadProfile } from '../terrain/profileLoader.js';
import type { ProfileInfo } from '../terrain/profileLoader.js';
import type { Bounds, RouteDocument } from '../core/route.js';
import { MapViewer } from '../map/viewer.js';
import type { MapViewerOptions, RouteViewerState, ViewerDeps, ViewerState } from '../map/viewer.js';
import { profileHeightAt } from '../core/profile.js';
import { ROUTE_LAYER_IDS, RouteLayers } from '../map/routeLayers.js';
import { DEFAULT_DRAW_BUDGET, buildRouteFeatures } from '../map/routeFeatures.js';
import type { RouteFeatures } from '../map/routeFeatures.js';

/** The options of `createRouteViewer`: the map viewer's options (all but `hostCamera`: the flyover is the route viewer's camera) and the route. */
export interface RouteViewerOptions extends Omit<MapViewerOptions, 'hostCamera'> {
  /** A route to open on. The viewer opens still, fitted on the whole route. */
  route?: RouteDocument | null;
  /** The most vertices drawn over the whole route (the document itself is kept whole). Default 20 000. */
  drawBudget?: number;
  /**
   * Start the flyover as soon as a route is drawn. Default false: the viewer opens still, on the
   * whole route. Never starts for a visitor who has asked for reduced motion.
   */
  autoplay?: boolean;
  /**
   * Whether the elevation profile starts shown. Default: shown, except in a container lower than 420 px, where it starts hidden
   * (the graph would take too much of a small map). `true` shows it there too; `false` starts it hidden. The visitor can hide
   * and show it with the button in the dock. Hidden, a slim scrub bar stays in its place, so seeking never disappears. Without
   * the built-in controls (`controls: false`) there is neither.
   */
  profile?: boolean;
  /**
   * Whether the dock has the button that shows and hides the profile. Default true. `false` leaves the button (and its `H` key) out, so
   * the visitor cannot change what `profile` started with: `profile: false` with `profileToggle: false` is a viewer with no profile
   * graph at all, only the slim scrub bar (a host that draws its own graph next to the viewer). Without the built-in controls there is no button.
   */
  profileToggle?: boolean;
  /**
   * Whether the route card (the route's title and its figures, top left) is drawn. Default true. `false` leaves it out and the rail, the
   * dock and the status line stay: a host that shows the title and the totals in its own page. Without the built-in controls there is no card.
   */
  routeCard?: boolean;
  /**
   * Your own marker, in place of kart3d's round one: a DOM element kart3d puts on the ground at the playhead, flat on the map and turned
   * to the route's course (`{ element }`), or a 3D thing you draw yourself in the map's WebGL pass (`{ layer }`). See `HostMarker`.
   * Change it later with `setMarker`. Default: none, the round marker.
   */
  marker?: HostMarker | null;
  /**
   * Called for every frame the flyover draws, at the frame rate, with where the marker belongs, and with null when it is hidden: the
   * `frame` event, from the start (a listener added with `on` misses the frame a route given in `route` draws at the start).
   */
  onFrame?: (frame: FlyoverFrame | null) => void;
}

type ExtraEvents = { progress: FlyoverProgress; cut: CutEvent; profile: ProfileInfo; frame: FlyoverFrame | null; cursor: RouteCursor | null };

/** The options of `setRoute`. */
export interface SetRouteOptions {
  /** Fit the camera on the new route. Default true. */
  fit?: boolean;
}

/** The validated copy of a route (segments of fewer than two points dropped, heights made null where missing) and its drawable data. */
interface Prepared {
  valid: RouteDocument | null;
  features: RouteFeatures;
}

/** Validates and turns a route into drawable data. Throws before anything else is touched. */
function prepare(route: RouteDocument | null, drawBudget: number): Prepared {
  const valid = route ? validateRoute(route) : null;
  return { valid, features: buildRouteFeatures(valid, drawBudget) };
}

/**
 * A map viewer with a route drawn on the terrain, the flyover along it and the elevation profile.
 * Make one with `createRouteViewer`; the class itself is exported as a type only. It has every
 * method of the map viewer (`getState`, `setBasemap`, `setMode`, `fit`, `destroy` ...) and the ones
 * below. The flyover methods do nothing in a browser without WebGL, where there is no map.
 */
export class RouteViewer extends MapViewer {
  private route: RouteDocument | null = null;
  private features: RouteFeatures | null = null;
  private layers: RouteLayers | null = null;
  private drawn = false;
  private readonly drawBudget: number;
  private flyover: FlyoverController | null = null;
  /** Places the host's own marker; made with the flyover, so only a viewer with a map has one. */
  private hostMarker: HostMarkerPlacer | null = null;
  /** Places the host's 3D marker (a layer of the map's own pass); made with the flyover too. At most one of this and `hostMarker` holds a marker. */
  private hostLayer: HostMarkerLayerPlacer | null = null;
  private profile: ProfileInfo = NO_PROFILE;
  private profileAbort: AbortController | null = null;
  /** The validated route the profile is (to be) made of, and whether its load has started. */
  private profileRoute: RouteDocument | null = null;
  private profileStarted = false;
  /** The host's cursor (`setCursor`), and what finds places on the current route for it (made on first use, forgotten with the route). */
  private cursor: RouteCursor | null = null;
  private cursorRoute: RouteDocument | null = null;
  private cursorIndex: CursorIndex | null | undefined;
  private autoplay = false;
  private readonly viewerDeps: ViewerDeps;
  /** Made on first use: the interface subscribes while the base class is still constructing, before fields exist. */
  private declare extraEmitter?: Emitter<ExtraEvents>;
  /** Set when anyone asks for the profile (`getProfile`, a `profile` listener, the built-in profile): terrain tiles are fetched only then. Declared, not initialised, for the same reason. */
  private declare profileWanted?: boolean;

  constructor(element: HTMLElement, options: RouteViewerOptions = {}, deps: ViewerDeps) {
    // Bad input must throw before a map and a UI exist, or they would be left behind.
    const drawBudget = options.drawBudget ?? DEFAULT_DRAW_BUDGET;
    const initial = prepare(options.route ?? null, drawBudget);
    assertHostMarker(options.marker);
    // The flyover is this viewer's camera: `hostCamera` is a map viewer's option and is ignored here, also from plain JavaScript.
    super(element, { ...options, hostCamera: false }, deps);
    this.drawBudget = drawBudget;
    this.autoplay = options.autoplay ?? false;
    this.viewerDeps = deps;
    if (options.onFrame) this.extra.on('frame', options.onFrame);
    if (this.map) {
      this.layers = new RouteLayers(this.map, () => this.mapColors());
      this.hostMarker = new HostMarkerPlacer(this.map, deps.createMarker);
      this.hostLayer = new HostMarkerLayerPlacer(this.map, {
        createLayer: deps.createMarkerLayer,
        mercator: deps.mercator,
        mode: () => this.getState().mode,
        referenceHeight: (metres) => profileHeightAt(this.profile?.data ?? null, metres),
        // The host's layer threw and was dropped: the round marker comes back, where the flyover is.
        onDropped: () => {
          if (this.destroyed) return;
          this.layers?.setPositionMarkerShown(!this.markerActive);
          this.flyover?.refreshFrame();
        },
      });
      this.applyMarker(options.marker ?? null);
      this.startFlyover(this.map, this.layers, deps);
    }
    if (options.route) this.show(options.route, initial.valid, initial.features, true);
  }

  private get extra(): Emitter<ExtraEvents> {
    return (this.extraEmitter ??= createEmitter<ExtraEvents>());
  }

  private startFlyover(map: NonNullable<RouteViewer['map']>, layers: RouteLayers, deps: ViewerDeps): void {
    const frames = deps.frames ?? pageFrames();
    const controller = new FlyoverController({
      map,
      raf: frames.raf,
      cancelRaf: frames.cancelRaf,
      now: frames.now,
      visibility: deps.visibility ?? pageVisibility(),
      sink: layers,
      getMode: () => this.getState().mode,
      showWholeRoute: () => this.fitRoute(),
      referenceHeight: (metres) => profileHeightAt(this.profile?.data ?? null, metres),
      showAtStart: () => this.hostMarker?.showAtStart === true || this.hostLayer?.showAtStart === true,
      // Only a DOM marker needs it: the round marker is drawn by the map itself, in the same draw as the camera, and so is a layer marker
      // (a pose is made in each draw from the place the frame left, so it is in step by construction).
      drawNow: () => {
        // The DOM marker is placed in this frame, so the canvas must show this frame's camera too, and the map's own draw (asked for
        // by the camera move) can come a frame late: once a draw has ended clean, MapLibre asks for the next one inside a frame
        // callback, which runs a frame later. `redraw` draws now and cancels that request, so there is still one draw per frame.
        if (!this.hostMarker?.active) return;
        try {
          map.redraw();
        } catch {
          // A map that cannot draw now (a style half loaded): the frame goes on, the next draw is the map's own.
        }
      },
    });
    controller.on('state', (flyover) => this.setState({ flyover }));
    controller.on('progress', (p) => this.extra.emit('progress', p));
    controller.on('cut', (c) => this.extra.emit('cut', c));
    controller.on('frame', (frame) => {
      // The host's element first, so a listener that reads it hears it where the frame puts it.
      if (frame) this.hostMarker?.place(frame);
      else this.hostMarker?.hide();
      // A layer marker is drawn by the map at its next draw, from this frame's place; this asks for that draw.
      if (frame) this.hostLayer?.place(frame);
      else this.hostLayer?.hide();
      this.extra.emit('frame', frame);
    });
    this.flyover = controller;
    this.setState({ flyover: controller.getSnapshot() });
  }

  /** A copy of the current state, with the flyover's discrete state on a viewer that has a map. */
  override getState(): RouteViewerState {
    return super.getState() as RouteViewerState;
  }

  /** Subscribes to `state` (with the flyover's discrete state), `progress` (throttled), `frame` (every drawn frame, null when the marker is hidden), `cut` (a gap is crossed), `profile` and `cursor` (the host's cursor moved or was cleared). Returns the unsubscribe function. */
  override on(event: 'state', listener: (payload: RouteViewerState) => void): () => void;
  override on(event: 'progress', listener: (payload: FlyoverProgress) => void): () => void;
  override on(event: 'frame', listener: (payload: FlyoverFrame | null) => void): () => void;
  override on(event: 'cut', listener: (payload: CutEvent) => void): () => void;
  override on(event: 'profile', listener: (payload: ProfileInfo) => void): () => void;
  override on(event: 'cursor', listener: (payload: RouteCursor | null) => void): () => void;
  override on(event: 'state' | 'progress' | 'frame' | 'cut' | 'profile' | 'cursor', listener: (payload: never) => void): () => void {
    if (event === 'state') return super.on('state', listener as (payload: ViewerState) => void);
    // Someone wants the profile: start it first, so the listener hears the changes after this moment (read the current one with getProfile()).
    if (event === 'profile') this.ensureProfile();
    return this.extra.on(event, listener as never);
  }

  /** Removes a listener added with `on` (the function `on` returned does the same). */
  override off(event: 'state', listener: (payload: RouteViewerState) => void): void;
  override off(event: 'progress', listener: (payload: FlyoverProgress) => void): void;
  override off(event: 'frame', listener: (payload: FlyoverFrame | null) => void): void;
  override off(event: 'cut', listener: (payload: CutEvent) => void): void;
  override off(event: 'profile', listener: (payload: ProfileInfo) => void): void;
  override off(event: 'cursor', listener: (payload: RouteCursor | null) => void): void;
  override off(event: 'state' | 'progress' | 'frame' | 'cut' | 'profile' | 'cursor', listener: (payload: never) => void): void {
    if (event === 'state') super.off('state', listener as (payload: ViewerState) => void);
    else this.extra.off(event, listener as never);
  }

  // ------------------------------------------------------------------------------ the flyover

  /** The flyover as it is now (the `state` event carries it only when something discrete changes), or null without a map. */
  getFlyover(): FlyoverState | null {
    return this.flyover?.getState() ?? null;
  }

  /** «Spill av»: flies the camera along the route from where the playhead is (from the start, at the end). Does nothing without a route. */
  play(): void {
    if (this.contextLost) return;
    this.flyover?.play();
  }

  /** Pauses the flyover where it is. «Spill av» or `play()` carries on from the same metre. */
  pause(): void {
    this.flyover?.pause();
  }

  /**
   * «Følg»: the user moved the map during the flyover and it went on without them; this brings the camera back to the marker in about
   * a second, with the flyover still playing (nothing is held or skipped), and rides on. Does nothing while the camera already
   * follows, or while the flyover is not playing (`play()` returns to the rig itself).
   */
  follow(): void {
    if (this.contextLost) return;
    this.flyover?.follow();
  }

  /**
   * North up in a 2D flyover (`true`), or the map turning with the route (`false`, the default). The built-in compass does this
   * while a 2D flyover plays with the camera following. A flyover under way turns the map over about a second and plays on; the
   * choice lasts for the viewer's life (pause, stop, seek, `setRoute` and `setMode` keep it) and has no effect in 3D.
   * `getState().flyover.northUp` says which is on.
   */
  setNorthUp(northUp: boolean): void {
    this.flyover?.setNorthUp(northUp);
  }

  /**
   * How far behind the marker the flyover's camera rides, in zoom levels from the preset's own distance (0, the default; positive is
   * closer, negative further out, within -3 and 3, `FOLLOW_ZOOM_MIN` and `FOLLOW_ZOOM_MAX`): in 3D the distance behind and above the
   * marker is divided by 2^n (the drive preset's growth with speed and `clearance_m` hold, on top of it), in 2D `zoom2d` plus n. It is
   * what a zoom the user makes does while the camera follows (the flyover plays, or is paused part way with the camera on the rig); the
   * built-in reset button and `setFollowZoom(0)` put it back. The choice lasts for the viewer's life (pause, stop, seek, `setRoute` and
   * `setMode` keep it) and «Følg» and `play()` come back at it. `getState().flyover.zoomOffset` says what it is. Throws a `TypeError`
   * for a value that is not a finite number; does nothing after `destroy()`.
   */
  setFollowZoom(offset: number): void {
    if (typeof offset !== 'number' || !Number.isFinite(offset)) throw new TypeError(`kart3d: the follow zoom must be a finite number, got ${String(offset)}.`);
    this.flyover?.setFollowZoom(offset);
  }

  /** The rail's zoom buttons: while the camera follows, a press is a step of the follow distance and not a map zoom. */
  protected override interceptZoom(levels: number): boolean {
    return this.flyover?.zoomStep(levels) ?? false;
  }

  /**
   * Your own marker in place of the round one, or the round one back with `null`: a DOM element kart3d puts at the playhead on every
   * frame, on the ground, flat on the map and turned to the route's course, or a 3D `layer` you draw in the map's own WebGL pass
   * (`HostMarker`). Takes the one before off the map. Throws a `TypeError` for anything but `null` or an object with exactly one of an
   * `element` and a `layer`, and leaves things as they were then. A marker set while the flyover is paused or idle is placed at once
   * (at the playhead, or with `showAtStart` at the start of the route). Does nothing without a map.
   */
  setMarker(marker: HostMarker | null): void {
    assertHostMarker(marker);
    if (this.destroyed || !this.hostMarker || !this.hostLayer) return;
    this.applyMarker(marker ?? null);
    this.flyover?.refreshFrame();
  }

  /** A host marker of either kind is set and can be drawn: the round marker is left out. */
  private get markerActive(): boolean {
    return this.hostMarker?.active === true || this.hostLayer?.active === true;
  }

  /** Gives the marker (validated) to the placer of its kind and the other none, leaves the round marker out while one holds it, and puts a layer on the map. */
  private applyMarker(marker: HostMarker | null): void {
    this.hostMarker?.set(marker);
    this.hostLayer?.set(marker);
    this.layers?.setPositionMarkerShown(!this.markerActive);
    this.syncMarkerLayer();
  }

  /** The host's layer on the map, if there is one and it is not there yet (after the route's own layers: it goes under the cursor's). */
  private syncMarkerLayer(): void {
    if (this.drawn && this.styleReady) this.hostLayer?.sync(ROUTE_LAYER_IDS.cursor);
  }

  /** The graphics context is lost: the flyover is paused and may not run (or move the camera) until the browser gives it back. */
  private get contextLost(): boolean {
    return this.getState().error?.code === 'webgl_lost';
  }

  /** Back to the start and to the whole-route view. Also clears the host's cursor (`setCursor`). */
  stop(): void {
    this.flyover?.stop();
    this.applyCursor(null);
  }

  /**
   * A cursor the host moves: a second marker on the route, unlike the position marker (smaller, another colour), and a tick at the same
   * distance on the elevation profile, for a host that draws its own graph next to the viewer and wants the place under its pointer
   * shown. The target is a distance in metres along the route, `{ distance }` (clamped to the route, as `seek` clamps), or a `[lon, lat]`
   * (snapped to the nearest place on the route). `null` removes it. The camera, the playhead and the playback are never touched, and
   * nothing is drawn, nothing moves, when there is no route. A `[lon, lat]` further than `CURSOR_MAX_OFFSET_M` (200 m) from the route,
   * or a NaN, is not a place on the route: nothing is drawn, and a cursor that was there is cleared. `setRoute()` and `stop()` clear it;
   * play, pause, a detached camera, a host marker, 2D and 3D and a theme change leave it where it is (the theme recolours it). Throws a
   * `TypeError` for anything but `null`, `{ distance: number }` or `[number, number]`, and leaves the cursor as it was then. Cheap enough
   * to call on every pointer move (the same place twice is not drawn twice).
   */
  setCursor(target: CursorTarget | null): void {
    assertCursorTarget(target);
    if (this.destroyed) return;
    this.applyCursor(target === null ? null : resolveCursor(this.cursorFinder(), target));
  }

  /** The host's cursor as drawn (`distance` along the route and its `position`, after any snapping or clamping), or null. A copy. */
  getCursor(): RouteCursor | null {
    const c = this.cursor;
    return c ? { distance: c.distance, position: [c.position[0], c.position[1]] } : null;
  }

  /** Finds places on the current route; made on the first cursor, and again for the next route. Null without a route or with one that has no length. */
  private cursorFinder(): CursorIndex | null {
    if (this.cursorIndex === undefined) this.cursorIndex = this.cursorRoute ? buildCursorIndex(this.cursorRoute) : null;
    return this.cursorIndex;
  }

  private applyCursor(next: RouteCursor | null): void {
    const prev = this.cursor;
    if (prev === next || (prev && next && prev.distance === next.distance && prev.position[0] === next.position[0] && prev.position[1] === next.position[1])) return;
    this.cursor = next;
    this.layers?.setCursor(next ? [next.position[0], next.position[1]] : null);
    this.extra.emit('cursor', this.getCursor());
  }

  /** Moves the playhead to a distance in metres along the route (clamped), and the camera with it. */
  seek(metres: number): void {
    if (this.contextLost) return;
    this.flyover?.seek(metres);
  }

  /** The flyover's speed: 0.5, 1 (the default), 2, 4 or 8 times the base rate. Throws a RangeError for any other number. Kept when the route changes. */
  setSpeed(speed: FlyoverSpeed): void {
    this.flyover?.setSpeed(speed);
  }

  /** The elevation profile: 'ready' with data, 'loading' while terrain tiles come, 'unavailable' if they cannot be had, 'none' without a route. */
  getProfile(): ProfileInfo {
    // Asking is what starts the terrain load (when the route needs it): a viewer nobody asks the profile of fetches no tiles for it.
    this.ensureProfile();
    return this.profile ?? NO_PROFILE; // the interface may ask while the base class is still being constructed
  }

  /** The route as it was given, not the simplified drawing. */
  getRoute(): RouteDocument | null {
    return this.route;
  }

  /**
   * Shows a route, replacing the one before, or clears it with null. Throws a `RouteError` for a
   * document that is not valid; the old route stays as it was then. Never joins segments.
   */
  setRoute(route: RouteDocument | null, options: SetRouteOptions = {}): void {
    if (this.destroyed) return;
    // Everything that can throw happens first: a failure leaves the old route as it was.
    const { valid, features } = prepare(route, this.drawBudget);
    this.show(route, valid, features, options.fit !== false);
  }

  /**
   * `original` is what the host gave (`getRoute()` returns it); everything else works on `valid`, the validated copy
   * that the drawing is made from too, so segment indices, gaps and heights mean the same to the layers, the flyover and the profile.
   */
  private show(original: RouteDocument | null, valid: RouteDocument | null, features: RouteFeatures, fit: boolean): void {
    this.route = original;
    this.features = features;
    this.drawn = false;
    // The cursor was a place on the old route: it goes, and the next one is looked up on this one.
    this.cursorRoute = valid;
    this.cursorIndex = undefined;
    this.applyCursor(null);
    this.flyover?.setRoute(valid);
    this.startProfile(valid);
    this.notifyRouteChange(); // the route card; before the fit below, which leaves the route clear of it
    if (!this.layers) return; // no WebGL: the route is kept, nothing can be drawn
    // Fit first, then draw: drawing may start the flyover (autoplay), which eases to its own camera; a fit after that would cancel the ease.
    if (features.bounds && fit) this.fit(features.bounds, { animate: false });
    this.draw();
  }

  /** «Vis hele ruta»: fits the whole route in view. A flyover under way goes on with the camera detached, as for the user's own move, so «Følg» shows. */
  fitRoute(): void {
    const bounds = this.features?.bounds;
    if (this.destroyed || !bounds) return;
    this.flyover?.userMoved();
    this.fit(bounds);
  }

  protected override onStyleReady(): void {
    const drawnBefore = this.drawn;
    this.draw();
    this.layers?.syncPositionMarker(); // a visibility set while the map had no style
    // After `draw`, which empties the walked line and the position: a seek may have moved the playhead while the map could not show it.
    this.flyover?.syncDrawing();
    // A style made again (a lost graphics context): its sources start empty, and the cursor may have been set or cleared meanwhile. A
    // drawing just made has written the cursor (`RouteLayers.set`), so it is not written twice.
    if (drawnBefore) this.layers?.syncCursor();
    // A custom layer is not brought back with the style (it was taken off when the context was lost): put the host's layer on again.
    this.syncMarkerLayer();
  }

  /** The theme changed (or was asked for again): the route and the walked line take the colours the host's variables give now. */
  protected override onThemeApplied(): void {
    this.layers?.refreshColors();
  }

  /** A new route: forget the old profile; make the new one at once if someone is asking for profiles, else when someone does. */
  private startProfile(route: RouteDocument | null): void {
    this.profileAbort?.abort();
    this.profileAbort = null;
    this.profileStarted = false;
    this.profileRoute = route;
    if (this.profile.status !== 'none') this.setProfile(NO_PROFILE);
    if (route && this.profileWanted) this.ensureProfile();
  }

  private ensureProfile(): void {
    this.profileWanted = true;
    const route = this.profileRoute;
    // During the base class's constructor nothing is initialised yet; with no map there is nothing to fly or to read tiles for.
    if (!route || this.profileStarted || this.destroyed || !this.map) return;
    this.profileStarted = true;
    const abort = new AbortController();
    this.profileAbort = abort;
    const load = loadProfile(route, this.getSources().terrain, this.viewerDeps.fetchTerrainTile, abort.signal);
    this.setProfile(load.initial);
    void load.later?.then((info) => {
      if (info && !abort.signal.aborted && this.profileAbort === abort) this.setProfile(info);
    });
  }

  private setProfile(info: ProfileInfo): void {
    this.profile = info;
    this.extra.emit('profile', info);
  }

  protected override onContextLost(): void {
    this.flyover?.pause();
  }

  protected override onDestroy(): void {
    this.profileAbort?.abort();
    this.profileAbort = null;
    this.flyover?.destroy();
    this.flyover = null;
    this.hostMarker?.destroy(); // the host's element is taken off the map before the map is removed
    this.hostMarker = null;
    this.hostLayer?.destroy(); // the host's layer is taken off the map (and its `remove` called) before the route's layers and the map go
    this.hostLayer = null;
    this.cursor = null;
    this.cursorRoute = null;
    this.cursorIndex = undefined;
    this.extraEmitter?.clear();
    this.layers?.destroy();
    this.layers = null;
    this.features = null;
  }

  private draw(): void {
    // Not on a map without a live style (not loaded yet, or a lost graphics context): the next `style.load` draws.
    if (!this.styleLive || !this.layers || !this.features || this.drawn) return;
    this.layers.set(this.features);
    this.drawn = true;
    this.syncMarkerLayer(); // the route's layers are there now: the host's layer goes in under the cursor's
    if (this.autoplay && this.features.bounds && !this.contextLost && !(this.viewerDeps.prefersReducedMotion ?? pageReducedMotion)()) this.flyover?.play();
  }

  /** [minLon, minLat, maxLon, maxLat] of the current route (of the original, not the simplified drawing), or null. */
  getBounds(): Bounds | null {
    return this.features?.bounds ?? null;
  }
}

/**
 * The flyover: plays the camera along a route.
 *
 * - Progress is METRES along the route, kept by the core `Clock` and advanced by elapsed time, so
 *   playback is the same at 30 and 120 fps. One `requestAnimationFrame` loop exists per
 *   controller: play, pause, seek and speed change the clock, they never start a second loop, and
 *   nothing is scheduled while nothing plays. The clock only ever sees the timestamps the loop
 *   (or a test) hands in, so the same timestamps give the same positions.
 * - The rig (resampled route, heading at each point) is built once per route. Each frame computes
 *   a pose (`core/cameraPath.ts`) and applies it with calculateCameraOptionsFromTo + jumpTo.
 * - A gap between segments is a cut: the camera is held, the view fades (the `cut` event; the UI
 *   draws the fade), jumps to the start of the next segment, and plays on. It never flies the
 *   straight line across.
 * - A move the user starts (a `movestart` with an `originalEvent`, a wheel notch, or the host's call
 *   to `userMoved`) DETACHES the camera: the flyover goes on (the playhead, the marker, the walked
 *   line, `progress`) and from then on does not touch the camera, so the user can look around while
 *   the marker moves on. `following` says which it is; «Følg» (`follow()`) blends the camera back to
 *   the rig WITHOUT holding the playhead (the rig moves while the camera comes back, so a plain
 *   ease would land behind it: see `cameraBlend.ts`). `play()` always returns to the rig, eased
 *   with the playhead held, whether or not the map moved while paused. Our own jumpTo raises
 *   `movestart` too, without an `originalEvent`: that is not the user. A hidden tab, a lost
 *   graphics context and failing frames still pause.
 * - EXCEPT a zoom while the camera follows (it plays, or is paused with the camera on the rig): that
 *   does not detach. It changes the follow distance (`zoomOffset`: a factor of 2^-n on the preset's
 *   `back_m` and `above_m` in 3D, n levels on `zoom2d` in 2D), which lasts until `setFollowZoom(0)`.
 *   See `onMoveStart` and `onZoomStart`, and "A zoom while the camera follows" in docs/architecture.md.
 * - The marker is moved every frame (one point); the walked line (a source of lines, one per
 *   segment) about 4 times a second. Redrawing a line-gradient every frame cost 41 ms against 23
 *   ms for none under 8x CPU throttling (docs/performance.md).
 *
 * Everything outside (the map, the frame loop, the clock of the page, visibility) is injected.
 */

import { Clock } from '../core/clock.js';
import { buildRig, computePose, newPoseState, walkedPath } from '../core/cameraPath.js';
import type { GroundFn, PoseState, Rig } from '../core/cameraPath.js';
import { presetFor } from '../core/presets.js';
import type { Preset } from '../core/presets.js';
import type { RouteDocument } from '../core/route.js';
import { blendCamera, cameraFromOptions, cameraToOptions, easeInOut, northUpBearing, unwrapHeading } from './cameraBlend.js';
import type { BlendCamera } from './cameraBlend.js';
import { createEmitter } from '../map/emitter.js';
import type { MapLike } from '../map/mapLike.js';
import { EMPTY_LINES } from '../map/routeFeatures.js';
import type { LineCollection } from '../map/routeFeatures.js';
import { CUT_MS, DEFAULT_SPEED, EASE_MS, FOLLOW_ZOOM_MAX, FOLLOW_ZOOM_MIN, FOLLOW_ZOOM_TAU_S, MAX_FRAME_FAILURES, PROGRESS_INTERVAL_MS, SPEEDS, WALKED_INTERVAL_MS } from './types.js';
import type { CutEvent, FlyoverFrame, FlyoverProgress, FlyoverSnapshot, FlyoverSpeed, FlyoverState } from './types.js';

/** The whole route takes this many seconds per kilometre at 1x, within the limits below. */
export const FLYOVER_SECONDS_PER_KM = 16;
/** The shortest and the longest time the whole route takes at 1x, in seconds. */
export const FLYOVER_MIN_DURATION_S = 60;
export const FLYOVER_MAX_DURATION_S = 300;
/** The longest step a frame's low-passes take, as for the clock. */
const MAX_DT_S = 0.1;

/** How long the whole route takes at 1x, in seconds: `FLYOVER_SECONDS_PER_KM` per km, between the minimum and the maximum. */
export function flyoverDuration_s(length_m: number): number {
  return Math.min(FLYOVER_MAX_DURATION_S, Math.max(FLYOVER_MIN_DURATION_S, (length_m / 1000) * FLYOVER_SECONDS_PER_KM));
}

/** How long after a wheel notch a zoom the map starts counts as the user's even when its event carries no browser event (a notch starts it from a timeout). */
const WHEEL_WINDOW_MS = 600;
/** A follow distance this close to the preset's own is the preset's own (a wheel does not land on exactly 0). */
const ZOOM_SNAP = 0.02;

/** The follow distance as it is stored: clamped to the limits, and 0 when it is within `ZOOM_SNAP` of it. */
function normalizeZoomOffset(offset: number): number {
  const clamped = Math.min(FOLLOW_ZOOM_MAX, Math.max(FOLLOW_ZOOM_MIN, offset));
  return Math.abs(clamped) < ZOOM_SNAP ? 0 : clamped;
}

/** A browser event of two fingers or more: a pinch, which zooms (and may drift) and is not a drag. */
function isPinch(event: unknown): boolean {
  const touches = typeof event === 'object' && event !== null ? (event as { touches?: { length?: unknown } }).touches : undefined;
  return typeof touches?.length === 'number' && touches.length >= 2;
}

/** What `read` returns if it is a finite number; null if it is anything else (the map answers null, NaN or throws while a style is half loaded). */
function finiteOrNull(read: () => number | null | undefined): number | null {
  try {
    const value = read();
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** `frame` carries null when the marker is hidden. */
type Events = { state: FlyoverSnapshot; progress: FlyoverProgress; cut: CutEvent; frame: FlyoverFrame | null };

export interface FlyoverSink {
  setPosition(lonLat: [number, number] | null): void;
  setWalked(lines: LineCollection): void;
}

export interface FlyoverDeps {
  map: MapLike;
  raf(callback: (now: number) => void): unknown;
  cancelRaf(handle: unknown): void;
  /** Milliseconds, on the same clock as the timestamps `raf` hands to its callback (performance.now). */
  now(): number;
  visibility?: { hidden(): boolean; subscribe(listener: () => void): () => void };
  /** Where the marker and the walked line are drawn. */
  sink: FlyoverSink;
  getMode(): '2d' | '3d';
  /** What stop returns to. */
  showWholeRoute(): void;
  /** Ease length in ms. Default `EASE_MS`; 0 skips the ease (tests). */
  easeMs?: number;
  /**
   * Whether a marker is wanted at the start of the route while nothing plays (a host's own marker, `HostMarker.showAtStart`). Asked
   * whenever the playhead is back at the start (a new route, a stop) and by `refreshFrame()`. Default: no, the marker is hidden then.
   */
  showAtStart?(): boolean;
  /**
   * Called at the end of every frame that moved the camera: the place to draw the map now, so that something placed in this frame
   * (a host's DOM marker) and the canvas reach the screen together. The map's own draw, asked for by the camera move, can run in
   * the next animation frame (after a draw that ended clean, MapLibre asks for the next one inside a frame callback) or, when it
   * ran earlier in this one, have shown the frame before: the element would be a frame ahead of the canvas (about 12 px at 8x,
   * measured). Default: nothing.
   */
  drawNow?(): void;
  /**
   * The height at a metre along the route from another source (the elevation profile, when it has loaded), used
   * when the route has no height of its own and the map does not know the ground. Null if there is none.
   */
  referenceHeight?(metres: number): number | null;
}

type Phase = 'idle' | 'easing' | 'playing' | 'cut' | 'paused' | 'ended';

export class FlyoverController {
  private readonly deps: FlyoverDeps;
  private readonly emitter = createEmitter<Events>();
  private readonly easeMs: number;
  private readonly disposers: Array<() => void> = [];

  private destroyed = false;
  private rig: Rig | null = null;
  private clock: Clock | null = null;
  private preset: Preset = presetFor(undefined);
  private duration = FLYOVER_MIN_DURATION_S;
  private speed: FlyoverSpeed = DEFAULT_SPEED;
  private phase: Phase = 'idle';
  /** The camera rides the rig; false from the user's move to `follow()` or `play()`. Whenever it is false `cameraOnRig` is too. */
  private following = true;
  /** «Følg» under way: the user's camera, mixed into the rig's over `easeMs` from the first frame that draws it. */
  private blend: { from: BlendCamera | null; startedAt: number | null } | null = null;
  /** North up in a 2D flyover (`setNorthUp`). The viewer's choice: nothing but `setNorthUp` changes it, not a stop, a seek or a new route. */
  private northUp = false;
  /** How far the 2D camera has turned from the route's heading to north: 0 turns with the route, 1 is north up. Runs to the choice over `easeMs`. */
  private northWeight = 0;
  /** The route's heading as a continuous number while the map is part of the way to north (see `unwrapHeading`); null when it is at either end. */
  private northUnwrapped: number | null = null;
  /** The follow distance in zoom levels (`setFollowZoom`, a zoom made while following). The viewer's choice: nothing but those and the reset change it. */
  private zoomOffset = 0;
  /** What the camera is drawn at: runs to `zoomOffset` over `FOLLOW_ZOOM_TAU_S` while the flyover plays, so a change is not a jump. */
  private zoomShown = 0;
  /** The map zoom of the camera the rig drew last (or is easing to): what a zoom the user makes is measured from. */
  private rigZoom: number | null = null;
  /** A move of the user's has started and the events that say what kind it is (`dragstart`, `zoomstart`, ...) have not come: see `onMoveStart`. */
  private pendingMove = false;
  /** A zoom of the user's is under way with the camera following: it carries the camera until it ends, and its zoom becomes `zoomOffset`. */
  private zooming: { baseOffset: number; baseZoom: number } | null = null;
  /** Until this time (ms) a zoom the map starts is the user's, whether or not its event says so: a wheel notch has just been seen. */
  private wheelUntil = -Infinity;
  /** True while this controller itself starts a move of the camera, so the events it raises are not taken for the user's. */
  private ownMove = false;
  /** `stop` fits the whole route through the host, which calls `userMoved`: that is not a detach. */
  private ignoreUserMoves = false;
  private loop: unknown = null;
  private lastFrame: number | null = null;
  private poseState: PoseState = newPoseState();
  private seg = 0;
  private position: [number, number] | null = null;
  private altitude: number | null = null;
  private heading: number | null = null;
  /** The direction of the route at the playhead (see `Rig.courseAt`), from the last render; not the camera's. */
  private course: number | null = null;
  /** True when the camera is where the rig put it (and in the mode it was put there in). */
  private cameraOnRig = false;
  private cameraMode: '2d' | '3d' = '3d';
  private easeEnd = 0;
  private cut: { start: number; boundary: number; from: number; jumped: boolean } | null = null;
  private lastWalked = -Infinity;
  private lastProgress = -Infinity;
  private lastStateKey = '';
  private failures = 0;
  private failed = false;
  private warned = false;

  constructor(deps: FlyoverDeps) {
    this.deps = deps;
    this.easeMs = deps.easeMs ?? EASE_MS;
    type Moved = { originalEvent?: unknown } | undefined;
    const listen = (type: string, handler: (event: Moved) => void): void => {
      deps.map.on(type, handler);
      this.disposers.push(() => deps.map.off(type, handler));
    };
    // MapLibre fires `movestart` BEFORE it knows what kind of move it is (then `dragstart`, `zoomstart`, `rotatestart`, `pitchstart`,
    // in the same call), so what a move of the user's does to the camera is decided on those.
    listen('movestart', (event) => this.onMoveStart(event));
    listen('dragstart', (event) => this.onKindStart('drag', event));
    listen('rotatestart', (event) => this.onKindStart('rotate', event));
    listen('pitchstart', (event) => this.onKindStart('pitch', event));
    listen('zoomstart', (event) => this.onZoomStart(event));
    listen('zoom', () => this.onZoom());
    listen('zoomend', () => this.onZoomEnd());
    listen('moveend', () => this.onMoveEnd());
    // A single wheel notch moves the map without an originalEvent (MapLibre starts it from a timeout), so listen for the wheel itself.
    const onWheel = (): void => this.onWheel();
    const canvas = deps.map.getCanvasContainer?.();
    canvas?.addEventListener('wheel', onWheel, { passive: true });
    if (canvas) this.disposers.push(() => canvas.removeEventListener('wheel', onWheel));
    if (deps.visibility) this.disposers.push(deps.visibility.subscribe(() => this.onVisibility()));
  }

  // ------------------------------------------------------------------------------------ events

  on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): () => void {
    return this.emitter.on(event, listener);
  }

  getState(): FlyoverState {
    const clock = this.clock;
    return {
      hasRoute: this.rig !== null,
      playing: this.isActive(),
      following: this.following,
      northUp: this.northUp,
      zoomOffset: this.zoomOffset,
      ended: this.phase === 'ended',
      speed: this.speed,
      length_m: this.rig?.length_m ?? 0,
      progress_m: clock?.position ?? 0,
      duration_s: this.rig ? this.duration : 0,
      preset: this.preset.name,
      position: this.position ? [this.position[0], this.position[1]] : null,
      altitude: this.altitude,
      failed: this.failed,
    };
  }

  /** The discrete part of the state: what the `state` event carries. */
  getSnapshot(): FlyoverSnapshot {
    const { progress_m: _p, position: _pos, altitude: _alt, ...snapshot } = this.getState();
    return snapshot;
  }

  getProgress(): FlyoverProgress {
    const length = this.rig?.length_m ?? 0;
    const progress = this.clock?.position ?? 0;
    return {
      progress_m: progress,
      fraction: length > 0 ? progress / length : 0,
      position: this.position ? [this.position[0], this.position[1]] : null,
      altitude: this.altitude,
      heading: this.heading,
      course: this.course,
    };
  }

  // ------------------------------------------------------------------------------------ route

  /** A new route (or none): playback stops and starts again from 0 when asked. The speed is kept. */
  setRoute(route: RouteDocument | null): void {
    if (this.destroyed) return;
    this.cancelLoop();
    this.phase = 'idle';
    this.following = true;
    this.blend = null;
    this.cut = null;
    this.resetPlayhead();
    this.rig = null;
    this.clock = null;
    this.failures = 0;
    this.failed = false;
    if (route) {
      this.preset = presetFor(route.activity);
      const rig = buildRig(route, { headingWindow_m: this.preset.headingWindow_m });
      if (rig.length_m > 0) {
        this.rig = rig;
        this.duration = flyoverDuration_s(rig.length_m);
        this.clock = new Clock({ length: rig.length_m, rate: rig.length_m / this.duration, speed: this.speed });
      }
    }
    this.deps.sink.setPosition(null);
    this.deps.sink.setWalked(EMPTY_LINES);
    this.emitIdleFrame();
    this.emitState();
    this.emitProgress();
  }

  /**
   * Tells the `frame` listeners where the marker belongs now, when no frame is drawing it: at the playhead where one was drawn (a
   * pause, the end, a seek), at the start of the route if the host asked for that (`showAtStart`), else hidden. Nothing happens while
   * the flyover is active (its next frame says it). The host's marker calls this when it is set or cleared.
   */
  refreshFrame(): void {
    if (this.destroyed || this.isActive()) return;
    if (this.position) this.emitFrame(this.clock?.position ?? 0);
    else this.emitIdleFrame();
  }

  /**
   * Writes the marker and the walked line of the playhead to the sink again: what was written while the map had no live style, or
   * before the route was drawn on it (a seek then), is not on the map. Emits nothing.
   */
  syncDrawing(): void {
    if (this.destroyed) return;
    this.deps.sink.setPosition(this.position);
    this.drawWalked();
  }

  // ------------------------------------------------------------------------------------ controls

  play(): void {
    const { rig, clock } = this;
    if (this.destroyed || !rig || !clock || this.isActive() || this.deps.visibility?.hidden()) return;
    const now = this.deps.now();
    if (this.phase === 'ended' || clock.position >= rig.length_m) {
      clock.seek(0);
      this.resetPlayhead(false);
      this.lastWalked = -Infinity;
    }
    // Always back on the rig: eased when the camera is not on it (moved while paused, or detached before the pause), else at once.
    this.settleNorth();
    this.following = true;
    this.blend = null;
    this.failures = 0;
    this.failed = false;
    this.lastFrame = null;
    if (this.easeMs > 0 && (!this.cameraOnRig || this.cameraMode !== this.deps.getMode())) {
      this.easeToRig(clock.position);
      this.phase = 'easing';
      this.easeEnd = now + this.easeMs;
    } else {
      clock.play(now);
      this.phase = 'playing';
    }
    this.ensureLoop();
    this.emitState();
  }

  /**
   * «Følg»: while the flyover plays with the camera detached, brings the camera back to the rig in about `EASE_MS` and rides on.
   * The playhead is not held: the camera is blended into the rig's own camera frame by frame, so it lands on the rig where the
   * rig is, with no stop and no jump. The camera to blend from is read on the first blend frame, not here: a move of the user's
   * that is still easing (a zoom button, the fit, inertia) has gone on until then, and the first frame must start from where it is.
   * Does nothing while following, or while nothing plays (`play()` returns to the rig itself).
   */
  follow(): void {
    if (this.destroyed || !this.rig || !this.clock || this.following || !this.isActive()) return;
    this.following = true;
    this.blend = this.easeMs > 0 ? { from: null, startedAt: null } : null;
    this.emitState();
  }

  /**
   * North up in a 2D flyover: `true` keeps the camera following the marker with the map's north up, `false` turns the map with the
   * route again (the default). While a 2D flyover plays with the camera on the rig the map turns over about `EASE_MS`, the playhead
   * never stops. During the ease to the rig at the start of `play()` the ease is started again towards the new camera. In any
   * other state nothing is being drawn to turn, so the choice is taken at once: a camera that was on the rig is then not on it any
   * more in 2D, and the next `play()` eases to it (a detached camera comes back through `follow()`'s blend). The choice lasts for
   * the controller's life: pause, stop, seek, `setRoute` and a change of mode leave it alone; in 3D it has no effect.
   */
  setNorthUp(northUp: boolean): void {
    if (this.destroyed || this.northUp === northUp) return;
    this.northUp = northUp;
    const mode = this.deps.getMode();
    const easing = this.phase === 'easing';
    if (this.isActive() && this.following && mode === '2d' && this.easeMs > 0 && !easing) {
      // Turning: `render` moves the weight towards the choice, a frame at a time.
    } else {
      this.snapNorth();
      if (mode === '2d') {
        if (easing && this.following && this.clock) {
          // The ease to the rig has the old bearing in it: start it again to the new camera, the playhead still held for it.
          this.easeToRig(this.clock.position);
          this.easeEnd = this.deps.now() + this.easeMs;
        } else {
          this.cameraOnRig = false;
        }
      }
    }
    this.emitState();
  }

  /** The turn to north is at the choice (0 or 1) at once, and the direction of a turn is forgotten. */
  private snapNorth(): void {
    this.northWeight = this.northUp ? 1 : 0;
    this.northUnwrapped = null;
  }

  /** Nothing more will be drawn for now (a pause, the end, a failure): a turn that was half way is finished, and the camera is not on the rig. */
  private settleNorth(): void {
    const target = this.northUp ? 1 : 0;
    if (this.northWeight === target) return;
    this.snapNorth();
    this.cameraOnRig = false;
  }

  /**
   * How far the camera rides from the marker, in zoom levels from the preset's own distance (0): a positive number is closer, a
   * negative one further out, clamped to `FOLLOW_ZOOM_MIN`..`FOLLOW_ZOOM_MAX`. In 3D one level halves (or doubles) the camera's
   * distance behind and above the marker (`clearance_m` and the drive preset's growth with speed hold, on top of it); in 2D it is
   * `zoom2d` plus the number. A flyover that plays moves the camera to the new distance over about a third of a second; one paused
   * part way with the camera on the rig eases there over `EASE_MS`. Otherwise (at the start on the whole route, at the end, with the
   * camera let go) only the number is kept, for the next time the camera follows. It lasts for the controller's life, like `northUp`.
   * Throws a TypeError for a value that is not a finite number.
   */
  setFollowZoom(offset: number): void {
    if (typeof offset !== 'number' || !Number.isFinite(offset)) throw new TypeError(`kart3d: the follow zoom must be a finite number, got ${String(offset)}.`);
    if (this.destroyed) return;
    const next = normalizeZoomOffset(offset);
    if (next === this.zoomOffset) return;
    this.zoomOffset = next;
    if (this.zoomFollows() && !this.zooming) this.zoomChanged();
    else if (!this.zooming) this.zoomShown = next;
    this.emitState();
  }

  /**
   * One step of the follow distance for a zoom button: true if it took it (the camera follows, so the press is the follow distance's
   * and not a plain map zoom), false if the map should zoom as it does for anyone.
   */
  zoomStep(levels: number): boolean {
    if (this.destroyed || !this.zoomFollows() || this.zooming) return false;
    this.setFollowZoom(this.zoomOffset + levels);
    return true;
  }

  /**
   * True while a zoom the user makes is the follow distance's: the flyover plays (also the ease at its start and a cut) with the camera
   * on the rig, or it is paused part way with the camera on the rig. At the start on the whole route, at the end, after a stop and with
   * the camera let go a zoom is the map's own, and detaches as it always did.
   */
  private zoomFollows(): boolean {
    if (!this.rig || !this.clock || !this.following) return false;
    return this.isActive() || (this.phase === 'paused' && this.cameraOnRig);
  }

  /** `zoomOffset` changed while the camera follows: a playing flyover draws it from the next frame; the others have no frame, so the camera goes there. */
  private zoomChanged(): void {
    const clock = this.clock;
    if (!clock) return;
    if (this.phase === 'easing') {
      this.zoomShown = this.zoomOffset;
      // The ease to the rig has the old distance in it: start it again to the new camera, the playhead still held for it.
      this.easeToRig(clock.position);
      this.easeEnd = this.deps.now() + this.easeMs;
    } else if (this.phase === 'paused') {
      this.zoomShown = this.zoomOffset;
      this.easeToRig(clock.position);
    }
  }

  pause(): void {
    this.pauseInternal();
  }

  stop(): void {
    if (this.destroyed) return;
    this.cancelLoop();
    const clock = this.clock;
    if (clock) {
      clock.pause(this.deps.now());
      clock.seek(0);
    }
    this.phase = 'idle';
    this.blend = null;
    this.cut = null;
    this.resetPlayhead();
    this.deps.sink.setPosition(null);
    this.deps.sink.setWalked(EMPTY_LINES);
    this.emitIdleFrame();
    // The fit goes through the host and calls `userMoved`: after a stop the flyover is back on the rig's side, not detached.
    this.ignoreUserMoves = true;
    try {
      this.deps.showWholeRoute();
    } finally {
      this.ignoreUserMoves = false;
    }
    this.following = true;
    this.emitState();
    this.emitProgress();
  }

  /**
   * Moves the playhead to `metres` (clamped), the marker and the walked line with it, and the camera too. Playing carries on
   * from there. The exception: while the flyover plays and the user has the camera (not following), the camera is left alone.
   */
  seek(metres: number): void {
    const { rig, clock } = this;
    if (this.destroyed || !rig || !clock || typeof metres !== 'number' || Number.isNaN(metres)) return;
    const now = this.deps.now();
    const wasActive = this.isActive();
    this.cut = null;
    if (!wasActive || this.following) {
      // The camera jumps to the rig below: it is on it, and a blend that was under way is over.
      this.following = true;
      this.blend = null;
    }
    clock.seek(metres);
    this.poseState = newPoseState();
    this.seg = rig.segmentIndexAt(clock.position);
    this.lastFrame = null;
    this.render(clock.position, now, 0, undefined, true);
    if (clock.state === 'ended') {
      this.finish();
      return;
    }
    if (wasActive) {
      if (clock.state !== 'playing') clock.play(now);
      this.phase = 'playing';
      this.ensureLoop();
    } else {
      this.phase = clock.position > 0 ? 'paused' : 'idle';
    }
    this.emitState();
  }

  setSpeed(speed: FlyoverSpeed): void {
    if (!SPEEDS.includes(speed)) throw new RangeError(`The speed must be one of ${SPEEDS.join(', ')}, got ${String(speed)}.`);
    if (this.destroyed) return;
    this.speed = speed;
    this.clock?.setSpeed(speed, this.deps.now());
    this.emitState();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelLoop();
    for (const dispose of this.disposers.splice(0)) dispose();
    this.emitter.clear();
    this.rig = null;
    this.clock = null;
  }

  // ------------------------------------------------------------------------------------ the loop

  /**
   * Back to the start of the route: the camera filters, the segment and "the camera is on the rig" are
   * forgotten, and by default so is the playhead's position (the marker is not drawn until the next frame).
   */
  private resetPlayhead(forgetPosition = true): void {
    this.poseState = newPoseState();
    this.seg = 0;
    this.cameraOnRig = false;
    if (forgetPosition) {
      this.position = null;
      this.altitude = null;
      this.heading = null;
      this.course = null;
    }
  }

  /** The rig and the clock of the current route; only called while one is playing. */
  private parts(): { rig: Rig; clock: Clock } {
    if (!this.rig || !this.clock) throw new Error('kart3d: the flyover has no route.');
    return { rig: this.rig, clock: this.clock };
  }

  private isActive(): boolean {
    return this.phase === 'easing' || this.phase === 'playing' || this.phase === 'cut';
  }

  private ensureLoop(): void {
    if (this.loop === null && !this.destroyed) this.loop = this.deps.raf((now) => this.frame(now));
  }

  private cancelLoop(): void {
    if (this.loop !== null) {
      this.deps.cancelRaf(this.loop);
      this.loop = null;
    }
  }

  /** One frame at timestamp `now` (ms). The loop calls it; so do tests, with timestamps of their own. */
  frame(now: number): void {
    this.loop = null;
    // A move of the user's that has had its start events and turned out to be no zoom has let go of the camera by now.
    this.resolvePendingMove();
    if (this.destroyed || !this.rig || !this.clock || !this.isActive()) return;
    const dt = this.lastFrame === null ? 0 : Math.min(MAX_DT_S, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    // The next frame is asked for BEFORE this one moves the camera. Animation frames run in the order they were asked for, and the
    // camera move asks the map to draw: asked for first, the flyover's next frame runs before the map's draw, which then shows the
    // camera this frame set (see `drawNow`, which then draws it at once: the one draw of the frame). Asked for last, the map's draw
    // would run first and show the frame before. A frame that ends the flyover takes the request back.
    this.ensureLoop();
    // The whole frame is guarded (the camera, the marker, the walked line, the listeners): an exception must neither end the
    // loop while the state says "playing", nor go on failing silently at 60 Hz. A frame that fails is skipped; five in a row pause.
    try {
      if (this.phase === 'easing') {
        if (now >= this.easeEnd) {
          this.clock.play(now);
          this.phase = 'playing';
          this.lastFrame = null;
        }
      } else if (this.phase === 'cut') {
        this.stepCut(now, dt);
      } else {
        this.stepPlaying(now, dt);
      }
      this.failures = 0;
    } catch (error) {
      this.frameFailed(error, now);
    }
    if (!this.isActive()) this.cancelLoop();
  }

  private frameFailed(error: unknown, now: number): void {
    this.failures++;
    if (this.failures < MAX_FRAME_FAILURES) return;
    this.failed = true;
    if (!this.warned) {
      this.warned = true;
      console.warn('kart3d: the flyover paused itself after frames kept failing.', error);
    }
    // Stop by hand: the usual pause draws, and drawing is what is failing.
    try {
      this.clock?.pause(now);
    } catch {
      // The clock is plain arithmetic; a throw here is not worth more than the pause below.
    }
    this.cancelLoop();
    this.cut = null;
    this.phase = 'paused';
    this.settleNorth();
    try {
      this.emitFrame(this.clock?.position ?? 0);
      this.emitState();
    } catch {
      // A state listener's problem; the emitter already guards listeners.
    }
  }

  private stepPlaying(now: number, dt: number): void {
    const { rig, clock } = this.parts();
    const before = this.seg;
    const position = clock.tick(now);
    const segment = rig.segmentIndexAt(position);
    if (segment > before && this.following) {
      this.startCut(now, dt, before);
      return;
    }
    // Over a gap while the user has the camera: the marker crosses it and the playhead does not wait. The fade hides a camera
    // that jumps, and the camera is not jumping, so no cut is made (and no `cut` event is sent).
    if (segment !== before) this.poseState = newPoseState();
    this.seg = segment;
    this.render(position, now, dt);
    if (clock.state === 'ended') this.finish();
  }

  private startCut(now: number, dt: number, from: number): void {
    const { rig, clock } = this.parts();
    const boundary = (rig.segments[from + 1] as { start_m: number }).start_m;
    // Hold the playhead at the end of the segment it was on; the time that overshot into the gap is dropped.
    clock.seek(boundary);
    clock.pause(now);
    this.phase = 'cut';
    this.cut = { start: now, boundary, from, jumped: false };
    this.render(boundary, now, dt, from);
    const end = rig.at(boundary, from);
    const start = rig.at(boundary, from + 1);
    this.emitter.emit('cut', { at_m: boundary, duration_ms: CUT_MS, from: [end.lon, end.lat], to: [start.lon, start.lat] });
    this.emitState();
  }

  private stepCut(now: number, dt: number): void {
    const { rig, clock } = this.parts();
    const cut = this.cut;
    if (!cut) {
      this.phase = 'playing';
      return;
    }
    const elapsed = now - cut.start;
    if (!cut.jumped && elapsed >= CUT_MS / 2) {
      cut.jumped = true;
      this.poseState = newPoseState();
      this.seg = rig.segmentIndexAt(cut.boundary);
      this.render(cut.boundary, now, 0, undefined, true);
    } else {
      this.render(cut.boundary, now, dt, cut.jumped ? undefined : cut.from);
    }
    if (elapsed >= CUT_MS) {
      this.cut = null;
      clock.play(now);
      this.phase = 'playing';
      this.emitState();
    }
  }

  private finish(): void {
    this.cancelLoop();
    this.phase = 'ended';
    this.blend = null;
    this.settleNorth();
    this.flushDrawing(this.deps.now(), true);
    this.emitFrame(this.clock?.position ?? 0); // the last frame said playing: this one says it does not any more
    this.emitState();
  }

  // ------------------------------------------------------------------------------------ pausing

  private pauseInternal(): boolean {
    if (this.destroyed || !this.isActive() || !this.clock) return false;
    const now = this.deps.now();
    this.clock.pause(now);
    this.cancelLoop();
    const cut = this.cut;
    this.cut = null;
    if (this.blend) {
      // Paused half way through «Følg»: the camera is between the user's and the rig's, so it is on neither. The next play eases it to the rig.
      this.blend = null;
      this.following = false;
      this.cameraOnRig = false;
    }
    if (cut && this.rig) {
      // Paused in the middle of a cut: the playhead is at the start of the next segment from here on, so playing does not cut again.
      this.seg = this.rig.segmentIndexAt(cut.boundary);
      this.poseState = newPoseState();
      if (!cut.jumped) this.cameraOnRig = false;
    }
    this.phase = this.clock.state === 'ended' ? 'ended' : 'paused';
    this.settleNorth();
    this.flushDrawing(now, true);
    this.emitFrame(this.clock.position);
    this.emitState();
    return true;
  }

  private onMoveStart(event: { originalEvent?: unknown } | undefined): void {
    // Our own jumpTo and easeTo raise movestart too, with no originalEvent. Only the user's moves have one.
    if (!event || !event.originalEvent || this.ownMove) return;
    // While the camera follows, what kind of move it is decides (a zoom changes the follow distance, anything else lets go): the
    // events that say it come in the same call, and a move that turns out to be none of them lets go at the next frame or at its end.
    if (this.zoomFollows()) this.pendingMove = true;
    else this.userMoved();
  }

  /** A drag, a rotate or a tilt of the user's lets go of the camera. A pinch's own drift (two fingers or more) is not a drag. */
  private onKindStart(kind: 'drag' | 'rotate' | 'pitch', event: { originalEvent?: unknown } | undefined): void {
    if (!event || !event.originalEvent || this.ownMove) return;
    if (kind === 'drag' && isPinch(event.originalEvent) && (this.pendingMove || this.zooming)) return;
    this.userMoved();
  }

  /** A wheel notch: while the camera follows it is a zoom (the map's zoom that follows is the user's), else it lets go as it always did. */
  private onWheel(): void {
    if (this.zoomFollows()) this.wheelUntil = this.deps.now() + WHEEL_WINDOW_MS;
    else this.userMoved();
  }

  /** The map started a zoom. The user's, with the camera following: it carries the camera until it ends. */
  private onZoomStart(event: { originalEvent?: unknown } | undefined): void {
    if (this.ownMove) return;
    const users = Boolean(event?.originalEvent) || this.deps.now() < this.wheelUntil;
    if (!users) return;
    this.pendingMove = false;
    if (!this.zoomFollows()) {
      this.userMoved();
      return;
    }
    if (this.zooming) return;
    const map = this.deps.map;
    // Measured from the rig's camera, or from where the camera is while «Følg» is still bringing it back.
    const baseZoom = this.blend ? finiteOrNull(() => map.getZoom()) : (this.rigZoom ?? finiteOrNull(() => map.getZoom()));
    if (baseZoom === null) {
      this.userMoved();
      return;
    }
    this.zooming = { baseOffset: this.zoomShown, baseZoom };
    this.cameraOnRig = false;
    this.blend = null;
    if (this.phase === 'easing' && this.clock) {
      // The ease to the rig is the user's to stop (MapLibre stops it for a gesture): the playhead, held for it, runs from here.
      this.clock.play(this.deps.now());
      this.phase = 'playing';
      this.lastFrame = null;
    }
  }

  /** The zoom moved: the follow distance is where it is, within the limits, so the next frame and the end of the gesture start from it. */
  private onZoom(): void {
    const zooming = this.zooming;
    if (!zooming) return;
    const zoom = finiteOrNull(() => this.deps.map.getZoom());
    if (zoom === null) return;
    this.zoomOffset = normalizeZoomOffset(zooming.baseOffset + (zoom - zooming.baseZoom));
  }

  /** The zoom ended: the camera goes back on the rig at the distance it ended on (blended while the flyover plays, eased while it is paused). */
  private onZoomEnd(): void {
    const zooming = this.zooming;
    if (!zooming) return;
    this.onZoom();
    this.zooming = null;
    this.zoomShown = this.zoomOffset;
    const clock = this.clock;
    if (this.following && clock) {
      if (this.isActive()) this.blend = this.easeMs > 0 ? { from: null, startedAt: null } : null;
      else if (this.phase === 'paused') this.easeToRig(clock.position);
    }
    this.emitState();
  }

  /** A move of the user's ended with no kind that keeps the camera following: it let go of it. */
  private onMoveEnd(): void {
    this.resolvePendingMove();
  }

  private resolvePendingMove(): void {
    if (!this.pendingMove) return;
    this.pendingMove = false;
    this.userMoved();
  }

  /**
   * Something other than the flyover moved the camera: the user (a drag, a wheel, a touch) or the host («Vis hele ruta»).
   * The camera is detached: a flight that is playing goes on (playhead, marker, walked line, `progress`) and does not touch the
   * camera again until `follow()`; one that is not playing stays as it is and its next `play()` eases back to the rig.
   */
  userMoved(): void {
    if (this.destroyed || this.ignoreUserMoves) return;
    this.pendingMove = false;
    if (this.zooming) {
      // A zoom that went on to a drag, a rotate or a tilt: the distance it had reached stays the chosen one, and the camera is the user's.
      this.zooming = null;
      this.zoomShown = this.zoomOffset;
      this.emitState();
    }
    // A wheel sends one of these per notch: when already detached there is nothing more to do.
    if (!this.following) return;
    this.following = false;
    this.cameraOnRig = false;
    this.blend = null;
    if (this.phase === 'easing' && this.clock) {
      // The ease to the rig is the user's to stop (MapLibre stops it for a gesture): the playhead, held for it, runs from here.
      this.clock.play(this.deps.now());
      this.phase = 'playing';
      this.lastFrame = null;
    }
    this.emitState();
  }

  /** The camera on screen, for the blend to start from; null if the map will not say (a style half loaded, no context). */
  private readCamera(): BlendCamera | null {
    try {
      const map = this.deps.map;
      const centre = map.getCenter();
      return cameraFromOptions({ center: [centre.lng, centre.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), elevation: map.getCenterElevation() });
    } catch {
      return null;
    }
  }

  private onVisibility(): void {
    if (this.destroyed || !this.deps.visibility?.hidden()) return;
    this.pauseInternal();
  }

  // ------------------------------------------------------------------------------------ drawing

  private groundAt: GroundFn = (lon, lat) => finiteOrNull(() => this.deps.map.queryTerrainElevation([lon, lat]));

  private reference(position: number): number | null {
    return finiteOrNull(() => this.deps.referenceHeight?.(position));
  }

  private poseAt(position: number, dt: number, segment?: number) {
    const { rig, clock } = this.parts();
    const p = rig.at(position, segment);
    const pose = computePose(
      {
        target: { lon: p.lon, lat: p.lat, ele: p.ele },
        heading: p.heading,
        preset: this.preset,
        speed_mps: clock.rate * clock.speed,
        ground: this.groundAt,
        reference_m: p.ele === null ? this.reference(position) : null,
        distance_factor: 2 ** -this.zoomShown,
        dt_s: dt,
      },
      this.poseState,
    );
    return { p, pose };
  }

  /** The 2D camera's bearing: the route's heading, north (0), or part of the way, with the side of the turn fixed where it starts. */
  private bearing2d(heading: number): number {
    if (this.northWeight <= 0) {
      this.northUnwrapped = null;
      return heading;
    }
    if (this.northWeight >= 1) {
      this.northUnwrapped = null;
      return 0;
    }
    this.northUnwrapped = unwrapHeading(this.northUnwrapped, heading);
    return northUpBearing(this.northUnwrapped, this.northWeight);
  }

  /** The rig's camera for a pose. Remembers its zoom: a zoom the user makes is measured from it (`zoomOffset`). */
  private cameraFor(pose: ReturnType<FlyoverController['poseAt']>['pose'], mode: '2d' | '3d') {
    const camera =
      mode === '2d'
        ? { center: [pose.target.lon, pose.target.lat], bearing: this.bearing2d(pose.heading), pitch: 0, zoom: this.preset.zoom2d + this.zoomShown }
        : this.deps.map.calculateCameraOptionsFromTo([pose.camera.lon, pose.camera.lat], pose.camera.alt, [pose.target.lon, pose.target.lat], pose.target.alt);
    this.rigZoom = typeof camera.zoom === 'number' && Number.isFinite(camera.zoom) ? camera.zoom : null;
    return camera;
  }

  private easeToRig(position: number): void {
    this.poseState = newPoseState();
    this.zoomShown = this.zoomOffset;
    const mode = this.deps.getMode();
    const { pose } = this.poseAt(position, 0, this.seg);
    this.ownMove = true;
    try {
      this.deps.map.easeTo({ ...this.cameraFor(pose, mode), duration: this.easeMs });
      this.cameraOnRig = true;
      this.cameraMode = mode;
    } catch {
      // No ease then: the first frame jumps to the rig.
    } finally {
      this.ownMove = false;
    }
  }

  /** Moves the distance the camera is drawn at towards the chosen one: over `FOLLOW_ZOOM_TAU_S` while the flyover plays, at once for a render that is not a frame of it (a seek, the first frame). */
  private stepZoom(dt: number): void {
    const target = this.zoomOffset;
    if (this.zoomShown === target) return;
    if (dt <= 0 || this.easeMs <= 0 || !this.isActive()) {
      this.zoomShown = target;
      return;
    }
    const next = this.zoomShown + (target - this.zoomShown) * (1 - Math.exp(-dt / FOLLOW_ZOOM_TAU_S));
    this.zoomShown = Math.abs(target - next) < 0.001 ? target : next;
  }

  /**
   * The camera to draw this frame: the rig's, or while «Følg» is blending, the user's camera mixed into it. The weight runs 0 to 1
   * over `easeMs` from the first frame drawn; at 1 the rig's own camera is returned untouched, so nothing jumps when the blend ends.
   */
  private blended<T extends { center?: unknown; zoom?: number; bearing?: number; pitch?: number; elevation?: number }>(rigCamera: T, now: number): T {
    const blend = this.blend;
    if (!blend) return rigCamera;
    if (blend.startedAt === null) {
      blend.startedAt = now;
      blend.from = this.readCamera();
    }
    const t = (now - blend.startedAt) / this.easeMs;
    const to = cameraFromOptions(rigCamera);
    if (t >= 1 || !to || !blend.from) {
      this.blend = null;
      return rigCamera;
    }
    return { ...rigCamera, ...cameraToOptions(blendCamera(blend.from, to, easeInOut(t))) };
  }

  /**
   * Moves the 2D camera's turn towards the choice by `dt` seconds of the ease. A render that is not part of a running flyover (a
   * seek while paused or idle), one in 3D (nothing to turn) and one with no ease are at the choice at once.
   */
  private stepNorth(dt: number, mode: '2d' | '3d'): void {
    const target = this.northUp ? 1 : 0;
    if (this.northWeight === target) return;
    if (!this.isActive() || mode === '3d' || this.easeMs <= 0) {
      this.snapNorth();
      return;
    }
    const step = (dt * 1000) / this.easeMs;
    this.northWeight = target > this.northWeight ? Math.min(target, this.northWeight + step) : Math.max(target, this.northWeight - step);
  }

  private render(position: number, now: number, dt: number, segment?: number, force = false): void {
    const mode = this.deps.getMode();
    this.stepNorth(dt, mode);
    if (!this.zooming) this.stepZoom(dt);
    const { p, pose } = this.poseAt(position, dt, segment);
    // The pose is worked out detached too (the marker, the heading and the camera filters go on), but the camera is only touched while
    // following, and not while the user's zoom carries it (the map's own zoom is what the user sees; the frame after it ends blends back).
    let cameraMoved = false;
    if (this.following && !this.zooming) {
      this.ownMove = true;
      try {
        const rigCamera = this.cameraFor(pose, mode);
        this.deps.map.jumpTo(this.blended(rigCamera, now));
        this.cameraOnRig = this.blend === null;
        this.cameraMode = mode;
        cameraMoved = true;
      } catch {
        // MapLibre refuses some cameras (one at the target itself) and throws while a style is half loaded.
        // Skip this frame: an exception here would end the loop and leave the flyover "playing" and frozen.
      } finally {
        this.ownMove = false;
      }
    }
    this.position = [p.lon, p.lat];
    this.altitude = mode === '3d' ? pose.camera.alt : null;
    this.heading = pose.heading;
    this.course = this.parts().rig.courseAt(position, p.segment);
    this.deps.sink.setPosition(this.position);
    this.emitFrame(position);
    this.flushDrawing(now, force);
    if (cameraMoved) this.deps.drawNow?.();
  }

  /** A `frame` for the playhead at `position` metres, from what the last render left: where it is, its heading, whether it plays. */
  private emitFrame(position: number): void {
    const { rig, clock } = this;
    if (!rig || !clock || !this.position || this.heading === null || this.course === null) return;
    this.emitter.emit('frame', {
      progress_m: position,
      fraction: rig.length_m > 0 ? position / rig.length_m : 0,
      position: [this.position[0], this.position[1]],
      heading: this.heading,
      course: this.course,
      speed_mps: clock.rate * clock.speed,
      playing: this.isActive(),
    });
  }

  /**
   * The playhead is back at the start and no frame has drawn it: at the start of the route if the host wants the marker there, else
   * hidden. The round marker is not part of this (it stays hidden), and neither are `progress` and the state's `position`: they say
   * "no frame yet" as before.
   */
  private emitIdleFrame(): void {
    const { rig, clock } = this;
    if (!rig || !clock || !this.deps.showAtStart?.()) {
      this.emitter.emit('frame', null);
      return;
    }
    const start = rig.at(0, 0);
    this.emitter.emit('frame', {
      progress_m: 0,
      fraction: 0,
      position: [start.lon, start.lat],
      heading: start.heading,
      course: rig.courseAt(0, 0),
      speed_mps: clock.rate * clock.speed,
      playing: false,
    });
  }

  /** The walked line (about 4 Hz) and the progress event (about 10 Hz); `force` draws now. */
  private flushDrawing(now: number, force: boolean): void {
    const rig = this.rig;
    const clock = this.clock;
    if (!rig || !clock) return;
    if (force || now - this.lastWalked >= WALKED_INTERVAL_MS) {
      this.lastWalked = now;
      this.drawWalked();
    }
    if (force || now - this.lastProgress >= PROGRESS_INTERVAL_MS) {
      this.lastProgress = now;
      this.emitProgress();
    }
  }

  /** The line as far as the playhead has come; empty at the start and without a route. */
  private drawWalked(): void {
    const lines = this.rig && this.clock ? walkedPath(this.rig, this.clock.position) : [];
    this.deps.sink.setWalked(
      lines.length === 0
        ? EMPTY_LINES
        : { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } }] },
    );
  }

  private emitProgress(): void {
    this.emitter.emit('progress', this.getProgress());
  }

  /** Emits `state` when something other than the playhead changed. */
  private emitState(): void {
    const s = this.getSnapshot();
    const key = JSON.stringify([s.hasRoute, s.playing, s.following, s.northUp, s.zoomOffset, s.ended, s.speed, s.length_m, s.duration_s, s.preset, s.failed]);
    if (key === this.lastStateKey) return;
    this.lastStateKey = key;
    this.emitter.emit('state', s);
  }
}

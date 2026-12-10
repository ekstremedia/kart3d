/**
 * The flyover's public types and the timing constants its controller, the interface and the
 * tests share. No code runs here beyond the constants.
 */

import type { PresetName } from '../core/presets.js';

/** The playback speeds `setSpeed` accepts. */
export const SPEEDS = [0.5, 1, 2, 4, 8] as const;
/** A playback speed: 0.5, 1, 2, 4 or 8 times the base rate. */
export type FlyoverSpeed = (typeof SPEEDS)[number];
/** The speed a flyover starts at, and the one the interface shows before it knows better. */
export const DEFAULT_SPEED: FlyoverSpeed = 1;

/** The easing back to the rig, in ms: at play after a manual move, a stop or a change of mode, and the blend «Følg» makes. */
export const EASE_MS = 800;
/**
 * The follow distance's limits, in zoom levels from the preset's own distance (`FlyoverState.zoomOffset`): at most this many levels
 * further out (3D: 2^3 = 8 times as far behind and above; 2D: `zoom2d` less 3) and this many closer in. A zoom level is a factor of
 * two in distance in 3D, as it is for the map.
 */
export const FOLLOW_ZOOM_MIN = -3;
export const FOLLOW_ZOOM_MAX = 3;
/** The time constant of the camera's move to a new follow distance while the flyover plays, in seconds. */
export const FOLLOW_ZOOM_TAU_S = 0.3;
/** A cut: the view fades out and in over this long, and jumps half way. */
export const CUT_MS = 500;
/** The walked line is redrawn at most this often (about 4 times a second). */
export const WALKED_INTERVAL_MS = 250;
/** The `progress` event is sent at most this often. */
export const PROGRESS_INTERVAL_MS = 100;
/** This many frames in a row that throw pause the flyover. */
export const MAX_FRAME_FAILURES = 5;

/**
 * The flyover as it is now: what `getFlyover()` returns. The `state` event carries only its
 * discrete part, `FlyoverSnapshot`.
 */
export interface FlyoverState {
  /** The viewer has a route with some length to fly. */
  hasRoute: boolean;
  /** Playing, including the ease at the start and a cut. */
  playing: boolean;
  /**
   * The camera rides the rig (the flyover's own camera). True from the start. It becomes false when the user moves the map (a
   * drag, a rotate, a tilt, «Vis hele ruta», the compass; and a zoom too, unless the camera follows: see `zoomOffset`), in any
   * state, and when the flyover is paused part
   * way through the return of `follow()` (the camera is then on neither). It becomes true again on `follow()`, on `play()`, on a
   * `seek()` made in a state other than playing-and-detached (the camera jumps to the rig), on `stop()` and on `setRoute()`.
   * While it is false and the flyover plays, the playhead, the marker and the walked line go on and the camera is left alone:
   * show «Følg» when `playing && !following`.
   */
  following: boolean;
  /**
   * North is up in a 2D flyover: the camera follows the marker with its bearing at 0 instead of turning with the route
   * (`setNorthUp`, the compass during a 2D flyover). False from the start. It is the viewer's choice and lasts: through pause,
   * stop, seek, a new route and a change of mode. In 3D it has no effect on the camera.
   */
  northUp: boolean;
  /**
   * The follow distance the viewer chose, in zoom levels from the preset's own distance: 0 is the preset's, a positive number is
   * closer (3D: the camera's distance behind and above the marker is divided by 2^n; 2D: `zoom2d` plus n), a negative one further
   * out, between `FOLLOW_ZOOM_MIN` and `FOLLOW_ZOOM_MAX`. A zoom the user makes while the camera follows (the flyover plays, or is
   * paused part way with the camera on the rig) changes it instead of letting go of the camera; `setFollowZoom` sets it. It lasts for
   * the viewer's life (pause, seek, stop, a new route, 2D and 3D) until it is set back to 0, like `northUp`. A change from a gesture
   * emits `state` when the gesture has ended, not for each wheel notch.
   */
  zoomOffset: number;
  /** The playhead reached the end. */
  ended: boolean;
  speed: FlyoverSpeed;
  /** Horizontal length of the route in metres (gaps have none). */
  length_m: number;
  /** Metres along the route. */
  progress_m: number;
  /** How long the whole route takes at 1x. */
  duration_s: number;
  /** The camera preset chosen from the route's activity. */
  preset: PresetName;
  /** [lon, lat] of the playhead, or null before the first frame and after stop. */
  position: [number, number] | null;
  /** The camera's height in metres above sea level (null in a flat map and before the first frame). */
  altitude: number | null;
  /** Five frames in a row failed and the flyover paused itself. `play()` tries again. */
  failed: boolean;
}

/**
 * What the `state` event and `RouteViewerState.flyover` carry: only the discrete facts. The playhead
 * (`progress_m`, `position`, `altitude`) changes every frame, so it comes from the `progress` event
 * and `getFlyover()`, never from a state that is only re-emitted when something discrete changes.
 */
export type FlyoverSnapshot = Omit<FlyoverState, 'progress_m' | 'position' | 'altitude'>;

/** The payload of the `progress` event: sent at most about 10 times a second while the flyover plays. */
export interface FlyoverProgress {
  /** Metres along the route. */
  progress_m: number;
  /** 0 to 1. */
  fraction: number;
  /** [lon, lat] of the playhead, or null before the first frame and after stop. */
  position: [number, number] | null;
  /** The camera's height in metres above sea level, or null in a flat map. */
  altitude: number | null;
  /**
   * The flyover CAMERA's heading in degrees, 0 = north: a smoothed look-ahead (a mean over 200 m, 1000 m on a drive or a transit trip, low-passed over
   * a third of a second), which is what the map's bearing follows while the camera follows. It is not the direction of the line under
   * the playhead: for that read `course`. Only in this event, not in `getFlyover()`.
   */
  heading: number | null;
  /**
   * The direction the route runs at the playhead in degrees, 0 = north: the chord from 25 m behind to 25 m ahead along the same
   * segment (never across a gap), the same whether the flyover plays, is paused or was seeked, and whatever the map's bearing is. It
   * is what a marker of your own points along. Null before the first frame and after stop, like `position`.
   */
  course: number | null;
}

/**
 * The payload of the `frame` event (and of the `onFrame` option): where the marker belongs, sent for every frame the flyover
 * draws, at the frame rate (the `progress` event is throttled to about 10 a second). `null` instead of a frame says the marker is
 * hidden: before the first frame, after `stop()` and after a new route, and with no route, always. With a host marker that has
 * `showAtStart` a frame with `playing: false` at the first point comes in place of the `null` after `stop()` and after a new route.
 * The event is sent whether or not a host marker is set; only the viewer's own placing of the element needs one.
 */
export interface FlyoverFrame {
  /** Metres along the route. */
  progress_m: number;
  /** 0 to 1. */
  fraction: number;
  /** [lon, lat] of the playhead. */
  position: [number, number];
  /**
   * The flyover camera's heading in degrees, 0 = north, whatever the map's bearing is: a smoothed look-ahead (a mean over 200 m, over
   * 1000 m on a drive or a transit trip, low-passed over a third of a second). The map's bearing follows it while the camera follows, and it is not the
   * direction of the line under the playhead in a bend or at the ends of the route: for that read `course`.
   */
  heading: number;
  /**
   * The direction the route runs at the playhead in degrees, 0 = north, whatever the map's bearing is: the chord from 25 m behind to
   * 25 m ahead along the same segment (never across a gap; at a segment's start the chord ahead, at its end the chord behind). A
   * marker of your own points along it, and kart3d turns a marker with `turn` to it. It does not wait for the camera: the same in a
   * pause, after a seek in either direction, with the camera let go, in 2D with north up, and at the start and the end of the route.
   */
  course: number;
  /** How fast the playhead moves along the route while it runs, in metres per second: the base pace times the playback speed. Also set in a frame drawn while paused; use `playing`. */
  speed_mps: number;
  /** The flyover is playing (including a cut). `false` in a frame drawn while it is not: the start of the route, a seek while paused, the pause and the end. */
  playing: boolean;
}

/** The payload of the `cut` event: a gap in the route is being crossed. */
export interface CutEvent {
  /** Metres along the route where the gap is. */
  at_m: number;
  /** The whole fade, out and in, in milliseconds. The jump is half way. */
  duration_ms: number;
  /** Where the camera was looking, and where it will look. */
  from: [number, number];
  to: [number, number];
}

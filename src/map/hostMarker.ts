/**
 * A host's own marker: a DOM element the host made, which kart3d puts at the playhead in place of its round marker.
 *
 * kart3d only places it. It sits on the ground (on the terrain in 3D), lies flat on the map, is turned to the route's heading
 * (unless the host asked to do the turning itself), moves smoothly (no rounding to whole pixels) and is dimmed where the terrain
 * hides it, all by MapLibre's own `Marker`, which this file reaches through `MarkerFactory`: the real one is made in `maplibre.ts`,
 * and tests pass a fake, so nothing here needs MapLibre.
 *
 * The element's content, its classes and its inline style are the host's. What placing needs is added and taken off again when the
 * marker is cleared: MapLibre's marker classes and the element's `transform` and `opacity` (the latter two are the placing and the
 * dimming). The host must not give the element a CSS transition on those two, or the marker would lag.
 */

import type { FlyoverFrame } from '../flyover/types.js';
import type { MapLike } from './mapLike.js';

/** What the host gives `marker` (option, prop) and `setMarker`. */
export interface HostMarker {
  /**
   * The element to place. Make it with `document.createElement` or a template and do not put it in the page yourself: kart3d moves it
   * into the map and takes it out again when the marker is cleared or the viewer destroyed (it does not put it back). Size it with
   * CSS; it is centred on the playhead.
   */
  element: HTMLElement;
  /**
   * Turn the element to the route's heading (default true): it is rotated clockwise by the heading, relative to the map, so a map that
   * turns with the route (a flyover in 3D, or in 2D) keeps it pointing up the screen and north up keeps it pointing where the route goes.
   * `false` leaves the turning to the host, who reads `heading` in the frames: the element is still flat on the map and north up,
   * and a rotation of `heading` degrees on something inside it is the same turn.
   */
  turn?: boolean;
  /**
   * Show the marker at the start of the route while nothing plays (default false): before the first play, after `stop()` and after
   * `setRoute()`, at the route's first point, turned to its first heading, and the host's frames say `playing: false`. At the end of a
   * flyover it stays at the end, as it does for a pause. Without it the marker is hidden then, like the round marker.
   */
  showAtStart?: boolean;
}

/** Both alignments of the marker: to the map, not to the screen. */
export const HOST_MARKER_ALIGNMENT = 'map';

/** What `MarkerFactory` is asked to make: the options MapLibre's `Marker` is made with. The alignment and the subpixel placing are not the host's to choose. */
export interface MarkerInit {
  element: HTMLElement;
  /** The rotation is relative to the map, so a map that turns takes the marker with it. */
  rotationAlignment: typeof HOST_MARKER_ALIGNMENT;
  /** The marker lies in the plane of the map and tilts with it, instead of standing up facing the camera. */
  pitchAlignment: typeof HOST_MARKER_ALIGNMENT;
  /** No rounding to whole pixels: a marker moving a little each frame would otherwise stutter. */
  subpixelPositioning: true;
}

/** The part of a MapLibre `Marker` that kart3d uses. The marker is made for one map, and is not on it until `show()`. */
export interface MarkerLike {
  setLngLat(lngLat: [number, number]): unknown;
  /** Degrees clockwise, relative to the map. */
  setRotation(degrees: number): unknown;
  /** Puts the element on the map (in its canvas container). `setLngLat` has been called first. */
  show(): unknown;
  /** Takes the element off the map and out of the page. A `show()` puts it back. */
  remove(): unknown;
}

/** Makes a marker for `map`. Without one in the viewer's dependencies a host marker cannot be drawn, and the round marker stays. */
export type MarkerFactory = (map: MapLike, init: MarkerInit) => MarkerLike;

/** The class names MapLibre puts on a marker's element start with this. */
const MAPLIBRE_MARKER_CLASS_PREFIX = 'maplibregl-marker';

/** What the element looked like before it was a marker, to put back what placing changed and nothing else. */
interface Untouched {
  classes: Set<string>;
  transform: string;
  opacity: string;
}

interface Placed {
  host: HostMarker;
  turn: boolean;
  marker: MarkerLike;
  untouched: Untouched;
  onMap: boolean;
  /** The heading the marker was last turned to, so a frame that does not change it does not ask for a second update. */
  heading: number | null;
}

/** Whether `value` looks like a DOM element (nodeType 1), which is all `marker.element` is checked for. */
export function isElement(value: unknown): value is HTMLElement {
  return typeof value === 'object' && value !== null && (value as { nodeType?: unknown }).nodeType === 1;
}

/** Throws a `TypeError` for a host marker that is not `null`, `undefined` or an object with an `element`. Called before anything is made. */
export function assertHostMarker(marker: unknown): asserts marker is HostMarker | null | undefined {
  if (marker === null || marker === undefined) return;
  if (typeof marker !== 'object' || !isElement((marker as { element?: unknown }).element)) {
    throw new TypeError('kart3d: marker must be null or an object with an `element` that is a DOM element.');
  }
}

/** Places the host's element at each frame. One per route viewer; it holds at most one element at a time. */
export class HostMarkerPlacer {
  private placed: Placed | null = null;
  private warned = false;

  /** When the map last drew, on the page's clock (`now`); only kept while a marker is set. */
  private drawnAt = Number.NEGATIVE_INFINITY;
  private readonly onRender = (): void => {
    this.drawnAt = this.now();
  };

  /** `now` is the page's clock in milliseconds, the one an animation frame's timestamp is on (`performance.now`). */
  constructor(
    private readonly map: MapLike,
    private readonly createMarker: MarkerFactory | undefined,
    private readonly now: () => number = () => 0,
  ) {}

  /** The map has drawn at or after `since` (an animation frame's timestamp): in that frame it drew before the caller did. */
  drawnSince(since: number): boolean {
    return this.drawnAt >= since;
  }

  /** A host marker is set and can be drawn: kart3d's own round marker is left out. */
  get active(): boolean {
    return this.placed !== null;
  }

  /** The host asked for the marker at the start of the route while nothing plays. */
  get showAtStart(): boolean {
    return this.placed?.host.showAtStart === true;
  }

  /** Sets the marker, replacing the one before (its element is taken off the map and given back as it was), or clears it with null. */
  set(host: HostMarker | null): void {
    this.release();
    if (!host || !this.createMarker) return;
    const { element } = host;
    const untouched: Untouched = { classes: new Set(element.classList), transform: element.style.transform, opacity: element.style.opacity };
    const marker = this.createMarker(this.map, {
      element,
      rotationAlignment: HOST_MARKER_ALIGNMENT,
      pitchAlignment: HOST_MARKER_ALIGNMENT,
      subpixelPositioning: true,
    });
    this.placed = { host, turn: host.turn !== false, marker, untouched, onMap: false, heading: null };
    this.drawnAt = Number.NEGATIVE_INFINITY;
    this.map.on('render', this.onRender);
  }

  /** Puts the element at the frame's position, turned to its heading (unless the host turns it), and on the map if it was off. */
  place(frame: FlyoverFrame): void {
    const placed = this.placed;
    if (!placed) return;
    this.guarded(() => {
      placed.marker.setLngLat(frame.position);
      if (placed.turn && placed.heading !== frame.heading) {
        placed.marker.setRotation(frame.heading);
        placed.heading = frame.heading;
      }
      // After the position: a marker with no position cannot be put on the map.
      if (!placed.onMap) {
        placed.marker.show();
        placed.onMap = true;
      }
    });
  }

  /** Takes the element off the map until the next frame (before the first frame, after a stop). */
  hide(): void {
    const placed = this.placed;
    if (!placed?.onMap) return;
    placed.onMap = false;
    this.guarded(() => placed.marker.remove());
  }

  /** Takes the element off the map and clears the marker. */
  destroy(): void {
    this.release();
  }

  private release(): void {
    const placed = this.placed;
    if (!placed) return;
    this.placed = null;
    this.map.off('render', this.onRender);
    this.guarded(() => placed.marker.remove());
    const { element } = placed.host;
    const { untouched } = placed;
    for (const name of [...element.classList]) {
      if (name.startsWith(MAPLIBRE_MARKER_CLASS_PREFIX) && !untouched.classes.has(name)) element.classList.remove(name);
    }
    element.style.transform = untouched.transform;
    element.style.opacity = untouched.opacity;
  }

  /** A marker that throws (a map that is half loaded, one that has lost its context) must not end a frame: once is told, the rest is quiet. */
  private guarded(action: () => void): void {
    try {
      action();
    } catch (error) {
      if (this.warned) return;
      this.warned = true;
      console.warn('kart3d: the host marker could not be placed.', error);
    }
  }
}

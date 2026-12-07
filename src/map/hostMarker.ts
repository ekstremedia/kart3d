/**
 * A host's own marker: a DOM element the host made, which kart3d puts at the playhead in place of its round marker.
 *
 * kart3d only places it. It sits on the ground (on the terrain in 3D), lies flat on the map, is turned to the route's course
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
   * Turn the element to the route's course (default true): it is rotated clockwise by `course`, the direction the line runs at the
   * playhead (the chord from 25 m behind to 25 m ahead), relative to the map. The map's bearing follows the camera's own, smoother
   * heading, so in a bend the element turns against the screen, on a straight stretch it points up the screen, and it lies along the
   * line at the start and at the end of the route. `false` leaves the turning to the host, who reads `course` in the frames: the
   * element is still flat on the map and north up, and a rotation of `course` degrees on something inside it is the same turn.
   */
  turn?: boolean;
  /**
   * Show the marker at the start of the route while nothing plays (default false): before the first play, after `stop()` and after
   * `setRoute()`, at the route's first point, turned to the direction of the first stretch of line, and the host's frames say `playing: false`. At the end of a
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
  /** The course the marker was last turned to, so a frame that does not change it does not ask for a second update. */
  course: number | null;
}

/** Whether `value` looks like a DOM element (nodeType 1), which is all `marker.element` is checked for. */
export function isElement(value: unknown): value is HTMLElement {
  return typeof value === 'object' && value !== null && (value as { nodeType?: unknown }).nodeType === 1;
}

/**
 * Throws a `TypeError` for a host marker that is not `null`, `undefined` or an object with an `element` that is a DOM element, and
 * for a `turn` or `showAtStart` that is given and is not a boolean (a string such as `'false'` would otherwise count as true or
 * false by accident). Called before anything is made.
 */
export function assertHostMarker(marker: unknown): asserts marker is HostMarker | null | undefined {
  if (marker === null || marker === undefined) return;
  if (typeof marker !== 'object' || !isElement((marker as { element?: unknown }).element)) {
    throw new TypeError('kart3d: marker must be null or an object with an `element` that is a DOM element.');
  }
  for (const name of ['turn', 'showAtStart'] as const) {
    const value = (marker as Record<string, unknown>)[name];
    if (value !== undefined && typeof value !== 'boolean') {
      throw new TypeError(`kart3d: marker.${name} must be a boolean when it is given.`);
    }
  }
}

/** What `markerFactory` needs of a MapLibre `Marker`: the class itself satisfies it, a test's fake does too. */
export interface RawMarker {
  setLngLat(lngLat: [number, number]): unknown;
  setRotation(degrees: number): unknown;
  addTo(map: MapLike): unknown;
  remove(): unknown;
}

/**
 * The `MarkerFactory` over a constructor of real markers, with ONE marker per element: a MapLibre `Marker` puts two listeners
 * on its element that it never takes off (a press must not drag the map), so a marker made anew for the same element at every
 * `setMarker` would pile them up. The marker is kept for its element (weakly) and used again; what its constructor put on the
 * element (`maplibregl-marker` and the anchor class), which `HostMarkerPlacer` takes off when the marker is cleared, is put back,
 * and the rotation starts from 0 as in a new marker.
 */
export function markerFactory(construct: (init: MarkerInit) => RawMarker): MarkerFactory {
  const made = new WeakMap<HTMLElement, { marker: RawMarker; classes: string[] }>();
  return (map, init) => {
    const { element } = init;
    let entry = made.get(element);
    if (entry) {
      for (const name of entry.classes) element.classList.add(name);
      entry.marker.setRotation(0);
    } else {
      const before = new Set(element.classList);
      const marker = construct(init);
      entry = { marker, classes: [...element.classList].filter((name) => !before.has(name)) };
      made.set(element, entry);
    }
    const { marker } = entry;
    return {
      setLngLat: (lngLat) => marker.setLngLat(lngLat),
      setRotation: (degrees) => marker.setRotation(degrees),
      show: () => marker.addTo(map),
      remove: () => marker.remove(),
    };
  };
}

/** Places the host's element at each frame. One per route viewer; it holds at most one element at a time. */
export class HostMarkerPlacer {
  private placed: Placed | null = null;
  private warned = false;

  constructor(
    private readonly map: MapLike,
    private readonly createMarker: MarkerFactory | undefined,
  ) {}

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
    let marker: MarkerLike;
    try {
      marker = this.createMarker(this.map, {
        element,
        rotationAlignment: HOST_MARKER_ALIGNMENT,
        pitchAlignment: HOST_MARKER_ALIGNMENT,
        subpixelPositioning: true,
      });
    } catch (error) {
      // A marker that cannot be made must not take the viewer down with it (this runs in its constructor): the round marker stays,
      // and whatever the factory put on the element before it threw is taken off again.
      this.restore(element, untouched);
      console.warn('kart3d: the host marker could not be made; the round marker stays.', error);
      return;
    }
    this.placed = { host, turn: host.turn !== false, marker, untouched, onMap: false, course: null };
  }

  /** Puts the element at the frame's position, turned to its course (unless the host turns it), and on the map if it was off. */
  place(frame: FlyoverFrame): void {
    const placed = this.placed;
    if (!placed) return;
    this.guarded(() => {
      placed.marker.setLngLat(frame.position);
      if (placed.turn && placed.course !== frame.course) {
        placed.marker.setRotation(frame.course);
        placed.course = frame.course;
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
    this.guarded(() => placed.marker.remove());
    this.restore(placed.host.element, placed.untouched);
  }

  /** Gives the element back as it was before it was a marker: MapLibre's classes off, its own `transform` and `opacity` back. */
  private restore(element: HTMLElement, untouched: Untouched): void {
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

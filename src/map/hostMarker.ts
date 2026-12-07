/**
 * A host's own marker, in place of the round marker at the playhead. Two kinds, exactly one given: a DOM element the host made
 * (`element`, placed here), or a 3D thing the host draws in the map's own WebGL pass (`layer`, placed by `hostMarkerLayer.ts`).
 *
 * For an element, kart3d only places it. It sits on the ground (on the terrain in 3D), lies flat on the map, is turned to the route's course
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

/**
 * What the host gives `marker` (option, prop) and `setMarker`: exactly one of `element` (a DOM element kart3d places) and `layer`
 * (a 3D thing the host draws in the map's own WebGL pass). Both, or neither, is a `TypeError`.
 */
export interface HostMarker {
  /**
   * The element to place. Make it with `document.createElement` or a template and do not put it in the page yourself: kart3d moves it
   * into the map and takes it out again when the marker is cleared or the viewer destroyed (it does not put it back). Size it with
   * CSS; it is centred on the playhead.
   */
  element?: HTMLElement;
  /**
   * A 3D thing the host draws itself, in the map's WebGL pass: on the terrain, hidden behind ridges, in the same draw as the map.
   * kart3d gives it a pose at each draw and ships no model. See `HostMarkerLayer`.
   */
  layer?: HostMarkerLayer;
  /**
   * Turn the element to the route's course (default true): it is rotated clockwise by `course`, the direction the line runs at the
   * playhead (the chord from 25 m behind to 25 m ahead), relative to the map. The map's bearing follows the camera's own, smoother
   * heading, so in a bend the element turns against the screen, on a straight stretch it points up the screen, and it lies along the
   * line at the start and at the end of the route. `false` leaves the turning to the host, who reads `course` in the frames: the
   * element is still flat on the map and north up, and a rotation of `course` degrees on something inside it is the same turn.
   * For an `element` only: a `layer` is given the course in its pose and turns itself.
   */
  turn?: boolean;
  /**
   * Show the marker at the start of the route while nothing plays (default false): before the first play, after `stop()` and after
   * `setRoute()`, at the route's first point, turned to the direction of the first stretch of line, and the host's frames say `playing: false`. At the end of a
   * flyover it stays at the end, as it does for a pause. Without it the marker is hidden then, like the round marker. Both kinds.
   */
  showAtStart?: boolean;
}

/**
 * A 3D thing of the host's, drawn in the map's own WebGL pass (MapLibre's `3d` rendering mode, so the map's depth buffer hides it
 * behind ridges). kart3d owns the map layer and calls these. Mercator only: kart3d sets no globe projection. Making, drawing and
 * freeing the GL objects is the host's job; kart3d ships no model, no light and no rule for size or tilt.
 */
export interface HostMarkerLayer {
  /**
   * The place to make GL objects (shaders, buffers). Called when the layer is put on the map, and again after a restored graphics
   * context or a style made again, each time after a `remove`. `host.repaint()` asks for a draw of the map (a blink while paused,
   * say). A throw is warned once and the layer marker is dropped: the round marker comes back.
   */
  add?(gl: WebGL2RenderingContext, host: { repaint(): void }): void;
  /**
   * The place to free what `add` made. Called when the layer leaves the map (the marker is cleared or replaced, the viewer is
   * destroyed) and when the map has lost its graphics context, then with a context that is lost: it must not throw. A throw is caught
   * and warned once.
   */
  remove?(gl: WebGL2RenderingContext): void;
  /**
   * Draws the thing. Called in the map's 3D pass at EVERY draw of the map while the marker is shown, with a pose made for that draw
   * from the last frame's place: so it is right while the camera is let go and moves, while paused and while parked. On entry depth
   * testing is on (less or equal), depth writing is on, blending is on (premultiplied alpha) and culling is off; the map sets its own
   * state again afterwards, so the host may leave GL as it likes. A throw is warned once and the layer marker is dropped.
   */
  render(gl: WebGL2RenderingContext, pose: MarkerPose): void;
}

/** Where the marker stands in one draw of the map: what `HostMarkerLayer.render` is given. Made for that draw; do not keep it. */
export interface MarkerPose {
  /**
   * Model metres to clip space, ready for `gl.uniformMatrix4fv`: the model's x is to the right of the course, y forward along it, z up,
   * the origin on the ground at the playhead, the model level (it does not tilt with the slope) and at life size (one unit is one
   * metre). Float32, composed in doubles from the map's own matrix, so a marker at zoom 20 does not shake. A face that is
   * counter-clockwise from outside in the model is counter-clockwise on screen: `frontFace(CCW)` with `cullFace(BACK)` is right.
   */
  matrix: Float32Array;
  /** Metres per CSS pixel at the marker in this draw's camera: for a fixed size on the screen (`pixels * metersPerPixel` metres). */
  metersPerPixel: number;
  /**
   * The ground's height at a place in the marker's own frame, `forward_m` along the course and `right_m` to its right, in metres,
   * minus the height at the origin: what to lift or tilt a wheel by. Reads the map's terrain at that place now. Null where the
   * terrain there is not known (in 2D, or a tile that has not loaded).
   */
  groundAt(forward_m: number, right_m: number): number | null;
  /** [lon, lat] of the origin. */
  position: [number, number];
  /** The direction of the line at the playhead, degrees clockwise from north (the frame's `course`). */
  course: number;
  /** The map's bearing in this draw, degrees. */
  cameraBearing: number;
  /** The map's pitch in this draw, degrees (0 flat, up to 85). */
  cameraPitch: number;
  /**
   * '3d': the origin is on the terrain, and `render` is not called while the terrain under the playhead is not known (a marker is never
   * drawn under the ground). '2d': the origin is at height 0 and `groundAt` is always null.
   */
  mode: '2d' | '3d';
  /** The frame this pose was made from (progress, speed, whether it plays), as the `frame` event has it. */
  frame: FlyoverFrame;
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

/** A host marker of the element kind: the one this file places. */
type ElementMarker = HostMarker & { element: HTMLElement };

/** Whether a (validated) host marker is the element kind. */
export function isElementMarker(host: HostMarker | null | undefined): host is ElementMarker {
  return !!host && host.element !== undefined;
}

/** Whether a (validated) host marker is the layer kind. */
export function isLayerMarker(host: HostMarker | null | undefined): host is HostMarker & { layer: HostMarkerLayer } {
  return !!host && host.layer !== undefined;
}

interface Placed {
  host: ElementMarker;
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
 * Throws a `TypeError` for a host marker that is not `null`, `undefined` or an object with exactly one of an `element` that is a DOM
 * element and a `layer` that is an object with a `render` function (and an `add` and a `remove` that are functions, if given), and
 * for a `turn` or `showAtStart` that is given and is not a boolean (a string such as `'false'` would otherwise count as true or
 * false by accident). Called before anything is made.
 */
export function assertHostMarker(marker: unknown): asserts marker is HostMarker | null | undefined {
  if (marker === null || marker === undefined) return;
  const shape = 'marker must be null or an object with exactly one of `element` (a DOM element) and `layer` (an object with a `render` function).';
  if (typeof marker !== 'object') throw new TypeError(`kart3d: ${shape}`);
  const { element, layer } = marker as { element?: unknown; layer?: unknown };
  if (element !== undefined && layer !== undefined) throw new TypeError(`kart3d: marker has both an \`element\` and a \`layer\`: ${shape}`);
  if (element === undefined && layer === undefined) throw new TypeError(`kart3d: ${shape}`);
  if (element !== undefined && !isElement(element)) throw new TypeError(`kart3d: marker.element must be a DOM element. ${shape}`);
  if (layer !== undefined) {
    const parts = layer as { render?: unknown; add?: unknown; remove?: unknown } | null;
    if (typeof layer !== 'object' || parts === null || typeof parts.render !== 'function') {
      throw new TypeError('kart3d: marker.layer must be an object with a `render` function.');
    }
    for (const name of ['add', 'remove'] as const) {
      if (parts[name] !== undefined && typeof parts[name] !== 'function') throw new TypeError(`kart3d: marker.layer.${name} must be a function when it is given.`);
    }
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

  /**
   * Sets the marker, replacing the one before (its element is taken off the map and given back as it was), or clears it with null.
   * A marker of the layer kind is not this class's: it clears the element, as null does (`HostMarkerLayerPlacer` takes the layer).
   */
  set(host: HostMarker | null): void {
    this.release();
    if (!isElementMarker(host) || !this.createMarker) return;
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

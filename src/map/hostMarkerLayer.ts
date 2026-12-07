/**
 * A host's own 3D marker: a thing the host draws itself in the map's WebGL pass (`marker: { layer }`), standing on the terrain at the
 * playhead. kart3d ships no model; it owns the map layer and hands the host a pose.
 *
 * The layer is one MapLibre `custom` layer in the `3d` rendering mode (so the map's depth buffer hides it behind a ridge), put after
 * the route's lines and circles and before the cursor's circle. Its callbacks are `MarkerLayerHooks`, which the real factory in
 * `maplibre.ts` wires to MapLibre's `onAdd`, `onRemove` and `render`; tests pass a fake factory, so nothing here needs MapLibre.
 *
 * What was seen on the real map (MapLibre 6.21): a custom layer is drawn only when the map is (`triggerRepaint`); a lost graphics
 * context calls its `onRemove` with the dead context and does NOT bring the layer back with the restored style, so it is put on the
 * map again at the next style load; a throw from `onAdd` still leaves the layer registered and a throw from `render` is thrown again
 * at every draw, so the hooks never let the host's throw through; `render` is given two arguments and the map's matrix as a
 * `Float64Array` (not assumed: anything array-like does).
 *
 * A pose is made at every draw from the last frame's place (see `core/markerPose.ts`), so the marker is right when the camera moves
 * and no frame comes (free look), while paused and while parked. In 3D it is not drawn while the terrain under the playhead is not
 * known: the map answers 0 for a tile that has not loaded, and a marker is never drawn under the ground.
 */

import { composePose, knownGround, offsetLngLat } from '../core/markerPose.js';
import type { MercatorPoint } from '../core/markerPose.js';
import type { FlyoverFrame } from '../flyover/types.js';
import { isLayerMarker } from './hostMarker.js';
import type { HostMarker, HostMarkerLayer, MarkerPose } from './hostMarker.js';
import type { MapLike } from './mapLike.js';

/** The id of the map layer kart3d makes for a layer marker. */
export const HOST_MARKER_LAYER_ID = 'kart3d-host-marker';

/** What the map layer's three callbacks do. The real factory calls these from MapLibre's `onAdd`, `onRemove` and `render`. */
export interface MarkerLayerHooks {
  /** The layer is on the map. */
  add(gl: WebGL2RenderingContext): void;
  /** The layer left the map, or the map lost its context (then `gl` is a lost one). */
  remove(gl: WebGL2RenderingContext): void;
  /** The map is drawing the layer: `main` is its matrix from the map's own (mercator) space to clip space, a `Float32Array` or a `Float64Array`. */
  render(gl: WebGL2RenderingContext, main: ArrayLike<number>): void;
}

/** Makes the map layer (the object `addLayer` takes) for `id`. The real one is in `maplibre.ts`. */
export type MarkerLayerFactory = (id: string, hooks: MarkerLayerHooks) => unknown;

/** A place in the map's own space with the size of a metre there. The real one is MapLibre's `MercatorCoordinate`. */
export type MercatorFn = (lngLat: [number, number], altitude_m: number) => MercatorPoint;

/** What the placer needs of the viewer. */
export interface LayerPlacerDeps {
  createLayer: MarkerLayerFactory | undefined;
  mercator: MercatorFn | undefined;
  /** The viewer's mode now. */
  mode(): '2d' | '3d';
  /** The route's (or the profile's) height at a distance along it, to believe a terrain reading of 0 at the coast; null if unknown. */
  referenceHeight(progress_m: number): number | null;
  /** The host's layer threw and was dropped: the viewer brings the round marker back. */
  onDropped(): void;
}

interface Placed {
  host: HostMarker & { layer: HostMarkerLayer };
  /** The context the host's `add` was given, until its `remove` has been called with it. */
  gl: WebGL2RenderingContext | null;
  /** The host threw: it is not called again, and it is dropped as soon as the map is done with the draw it threw in. */
  broken: boolean;
  /** Left the viewer (cleared, replaced, destroyed): the hooks of a layer MapLibre is still taking off only free what the host made. */
  gone: boolean;
}

/** Places a host's layer marker. One per route viewer; it holds at most one layer at a time. */
export class HostMarkerLayerPlacer {
  private placed: Placed | null = null;
  private frame: FlyoverFrame | null = null;
  private warned = false;

  constructor(
    private readonly map: MapLike,
    private readonly deps: LayerPlacerDeps,
  ) {}

  /** A layer marker is set and can be drawn: kart3d's own round marker is left out. */
  get active(): boolean {
    return this.placed !== null && !this.placed.broken;
  }

  /** The host asked for the marker at the start of the route while nothing plays. */
  get showAtStart(): boolean {
    return this.active && this.placed?.host.showAtStart === true;
  }

  /**
   * Sets the marker, replacing the one before (taken off the map, its `remove` called), or clears it with null or an element marker. It
   * is on the map after the next `sync`. The same `layer` object as the one in place is kept as it is (no `remove`, no `add`, the frame
   * stays): only `showAtStart` is read again from the new marker.
   */
  set(host: HostMarker | null): void {
    // The same layer again (the page changed `showAtStart`, or gave a new marker object round the same layer): it stays on the map and is
    // not rebuilt, only the setting moves. A layer that threw stays dropped until the host gives a different one.
    const placed = this.placed;
    if (placed && !placed.broken && !placed.gone && isLayerMarker(host) && host.layer === placed.host.layer && this.deps.createLayer && this.deps.mercator) {
      placed.host = host;
      return;
    }
    this.release();
    this.frame = null;
    if (!isLayerMarker(host) || !this.deps.createLayer || !this.deps.mercator) return;
    this.warned = false;
    this.placed = { host, gl: null, broken: false, gone: false };
  }

  /**
   * Puts the layer on the map when it is not there: the first time, and after a lost graphics context or a style made again, which
   * leave the route's layers and not this one. `before` is the layer it goes under (the cursor's), so the cursor stays on top and the
   * route's draped layers are not split; nothing happens until that layer is on the map. Safe to call as often as is wanted.
   */
  sync(before: string): void {
    const placed = this.placed;
    const createLayer = this.deps.createLayer;
    if (!placed || placed.broken || !createLayer) return;
    try {
      if (this.map.getLayer(HOST_MARKER_LAYER_ID) || !this.map.getLayer(before)) return;
      // A context the host was given and that the map has not taken it back from: free it now, so `add` always follows a `remove`.
      this.free(placed);
      this.map.addLayer(createLayer(HOST_MARKER_LAYER_ID, this.hooksFor(placed)), before);
    } catch (error) {
      this.warn('kart3d: the host marker layer could not be put on the map.', error);
    }
  }

  /** The last frame's place; the next draw of the map uses it. Asks for that draw. */
  place(frame: FlyoverFrame): void {
    this.frame = frame;
    if (this.active) this.repaint();
  }

  /** Nothing is drawn until the next frame (before the first frame, after a stop). Asks for a draw that erases it. */
  hide(): void {
    if (this.frame === null) return;
    this.frame = null;
    if (this.active) this.repaint();
  }

  /** Takes the layer off the map and clears the marker. */
  destroy(): void {
    this.release();
    this.frame = null;
  }

  /** The host's own request (`host.repaint()`) and the one for a new frame: a draw of the map in its next animation frame. */
  private repaint(): void {
    try {
      this.map.triggerRepaint();
    } catch {
      // A map that cannot draw now (no style, no context): the next draw is the map's own.
    }
  }

  private hooksFor(placed: Placed): MarkerLayerHooks {
    return {
      add: (gl) => {
        if (placed.gone || placed.broken) return;
        placed.gl = gl;
        try {
          placed.host.layer.add?.(gl, { repaint: () => this.repaint() });
        } catch (error) {
          this.fail(placed, 'add', error);
        }
      },
      remove: (gl) => {
        if (placed.gl === null) return; // `add` was never called (or has been undone): nothing of the host's to free
        placed.gl = null;
        this.callRemove(placed, gl);
      },
      render: (gl, main) => {
        const frame = this.frame;
        if (placed.gone || placed.broken || !frame) return;
        const pose = this.poseFor(frame, main);
        if (!pose) return;
        try {
          placed.host.layer.render(gl, pose);
        } catch (error) {
          this.fail(placed, 'render', error);
        }
      },
    };
  }

  /** The pose for this draw, or null where nothing is to be drawn: terrain not known in 3D (never under the ground), or a place the camera cannot see. */
  private poseFor(frame: FlyoverFrame, main: ArrayLike<number>): MarkerPose | null {
    const { mercator, mode: modeNow, referenceHeight } = this.deps;
    if (!mercator) return null;
    const mode = modeNow();
    const reference = referenceHeight(frame.progress_m);
    let ground = 0;
    if (mode === '3d') {
      const known = knownGround(this.terrainAt(frame.position), reference);
      if (known === null) return null;
      ground = known;
    }
    const at = mercator(frame.position, ground);
    const { matrix, metersPerPixel } = composePose(main, at, frame.course, this.map.getContainer().clientWidth);
    if (!Number.isFinite(metersPerPixel)) return null; // behind the camera, or a matrix that is not one
    return {
      matrix,
      metersPerPixel,
      groundAt: (forward_m, right_m) => {
        if (mode === '2d') return null;
        const height = knownGround(this.terrainAt(offsetLngLat(at, frame.course, forward_m, right_m)), reference);
        return height === null ? null : height - ground;
      },
      position: [frame.position[0], frame.position[1]],
      course: frame.course,
      cameraBearing: this.map.getBearing(),
      cameraPitch: this.map.getPitch(),
      mode,
      frame,
    };
  }

  /** The map's terrain height at a place, read now (never kept: it changes with the zoom as finer tiles come), or null. */
  private terrainAt(lngLat: [number, number]): number | null {
    try {
      return this.map.queryTerrainElevation(lngLat);
    } catch {
      return null;
    }
  }

  private release(): void {
    const placed = this.placed;
    if (!placed) return;
    this.placed = null;
    placed.gone = true;
    try {
      if (this.map.getLayer(HOST_MARKER_LAYER_ID)) this.map.removeLayer(HOST_MARKER_LAYER_ID); // calls the hooks' `remove`
    } catch (error) {
      this.warn('kart3d: the host marker layer could not be taken off the map.', error);
    }
    this.free(placed); // the map was not able to (no style): the host still frees what it made, with the context it was given
  }

  /** Calls the host's `remove` with the context it was given, if it was given one and has not freed it. */
  private free(placed: Placed): void {
    const gl = placed.gl;
    if (gl === null) return;
    placed.gl = null;
    this.callRemove(placed, gl);
  }

  private callRemove(placed: Placed, gl: WebGL2RenderingContext): void {
    try {
      placed.host.layer.remove?.(gl);
    } catch (error) {
      this.warn('kart3d: the host marker layer\'s `remove` threw.', error);
    }
  }

  /**
   * The host's `add` or `render` threw: it is told once, not called again, and dropped once the map has finished the draw it is in
   * (taking a layer off in the middle of the map's own draw is left alone). The round marker comes back through `onDropped`.
   */
  private fail(placed: Placed, where: 'add' | 'render', error: unknown): void {
    this.warn(`kart3d: the host marker layer's \`${where}\` threw; the layer marker is dropped and the round marker is back.`, error);
    placed.broken = true;
    queueMicrotask(() => {
      if (this.placed !== placed) return;
      this.release();
      this.frame = null;
      this.deps.onDropped();
    });
  }

  /** What the host's code did must not end a frame or the map's draw: the first is told, the rest are quiet. */
  private warn(message: string, error: unknown): void {
    if (this.warned) return;
    this.warned = true;
    console.warn(message, error);
  }
}

/**
 * The part of a MapLibre map that kart3d uses, as an interface. The viewer and the route layers
 * are written against this, so they can be tested in plain Node with a fake map that records
 * every call. The real `maplibregl.Map` satisfies it.
 */

// `any` below follows MapLibre's own broad signatures: this is the narrow side of the seam.

export interface MapSourceLike {
  setData(data: any): unknown;
}

/** What `jumpTo` and `easeTo` take: the camera, and for `easeTo` how long it takes. */
export interface CameraOptionsLike {
  center?: any;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  elevation?: number;
  duration?: number;
  [key: string]: any;
}

export interface MapLike {
  addSource(id: string, spec: any): unknown;
  getSource(id: string): MapSourceLike | undefined | any;
  removeSource(id: string): unknown;
  addLayer(layer: any, before?: string): unknown;
  getLayer(id: string): unknown;
  removeLayer(id: string): unknown;
  setLayoutProperty(layer: string, name: string, value: any): unknown;
  /**
   * Changes one paint property at run time; the style is not reloaded and no tile is asked for again. MapLibre 6.21 throws
   * "Style is not done loading." before `style.load`, does nothing while the graphics context is lost (the map has no style
   * then; `setSky` is different, see below), and for a layer that is not there or a colour its parser rejects (`color-mix()`, `var()`) raises an `error` event
   * with no `sourceId` and changes nothing. A colour it reads: hex, `rgb()`, `rgba()`, `oklch()`, `color()`.
   */
  setPaintProperty(layer: string, name: string, value: any): unknown;
  /**
   * Replaces the sky and fog of the style. It throws before `style.load`, like `setPaintProperty`. While the graphics
   * context is lost it does NOT do nothing: the map has no style then, so MapLibre makes a new empty one (and fires
   * `style.load` for it, synchronously). Call it only while the style is live. MapLibre keeps and returns the object
   * it is given, so pass a copy. A partial object leaves the other properties unset, not as they were.
   */
  setSky(sky: any): unknown;

  on(type: string, listener: (event: any) => void): unknown;
  once(type: string, listener: (event: any) => void): unknown;
  off(type: string, listener: (event: any) => void): unknown;

  setTerrain(terrain: { source: string; exaggeration: number } | null): unknown;
  setMaxPitch(pitch: number): unknown;
  getPitch(): number;
  getBearing(): number;
  /** The camera as it is on screen now (a user's move included), the other half of `jumpTo`: the flyover reads it when «Følg» starts blending back to its own camera. */
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  /** Metres above sea level of the centre point; with terrain MapLibre keeps it up to date as the map moves. */
  getCenterElevation(): number;
  easeTo(options: CameraOptionsLike): unknown;
  jumpTo(options: CameraOptionsLike): unknown;
  /** The camera that looks from `from` at height `fromAlt` (metres above sea level) to `to` at `toAlt`. Use with `jumpTo` once per frame. */
  calculateCameraOptionsFromTo(from: [number, number], fromAlt: number, to: [number, number], toAlt: number): CameraOptionsLike;
  /**
   * Metres above sea level at [lon, lat] (terrain exaggeration is 1). MapLibre 6.21 returns null ONLY when terrain is off.
   * For a point whose tile has not loaded it answers a coarse height from a parent tile, or 0: so a 0 is "not known",
   * not "sea level", unless something else says the ground is near sea level (core/cameraPath.ts, `SEA_LEVEL_M`).
   */
  queryTerrainElevation(lngLat: [number, number]): number | null;
  fitBounds(
    bounds: [[number, number], [number, number]],
    options: { padding?: number | { top: number; right: number; bottom: number; left: number }; pitch?: number; bearing?: number; duration?: number; maxZoom?: number },
  ): unknown;
  /**
   * One zoom level in or out, eased over about half a second, from where the camera is when called (a second press during
   * the ease starts from the zoom it has reached, so two quick presses end less than two levels away). `eventData` is added
   * to every event of the move: with an `originalEvent` the `movestart` looks like the user's own (that is how the flyover
   * knows to pause), without one it looks programmatic. Seen on MapLibre 6.21: they return the map and never throw, before
   * the first load (nothing moves) and during a lost graphics context, where the move starts (`movestart`, `zoomstart`),
   * does not end and nothing changes until the context is back, when it finishes (`move`, `zoom`, `zoomend`, `moveend`) with
   * its change (seen on the real map, each call alone). At the zoom limit the events fire and the zoom does not change.
   */
  zoomIn(options?: CameraOptionsLike, eventData?: { originalEvent?: unknown }): unknown;
  zoomOut(options?: CameraOptionsLike, eventData?: { originalEvent?: unknown }): unknown;
  /**
   * Eases the bearing to 0 over a second and keeps the pitch (what the compass asks for). Same events, return value and
   * `eventData` rule as `zoomIn`. It fires `rotate` on the way, also when it is the flyover's own `jumpTo` that turns the
   * camera: `on('rotate')` is how the compass follows the bearing. `rotatestart` and `rotateend` fire only when the bearing
   * changes: with the bearing already 0 it is `movestart`, `move`, `moveend`. During a lost graphics context it starts
   * (`movestart`, and `rotatestart` if it turns) and finishes when the context is back, like `zoomIn`.
   */
  resetNorth(options?: CameraOptionsLike, eventData?: { originalEvent?: unknown }): unknown;
  /**
   * Draws the map now, in the middle of the caller's own frame, and drops the draw that `jumpTo` had asked for next frame (no second
   * one is made). Without it a DOM element placed in the same frame as a camera move is shown with the canvas of the frame before: the
   * map draws in its own animation frame, which runs ahead of the flyover's. MapLibre 6.21's `redraw()` does nothing while the map
   * has no style (a lost graphics context) and returns the map.
   */
  redraw(): unknown;
  /**
   * Asks for one more draw of the map in its next animation frame: a custom layer is drawn only when the map is. Any number of calls
   * before that frame are one draw. MapLibre 6.21 returns nothing, and does not throw while the graphics context is lost (seen on the
   * real map, both). The viewer calls it for a layer marker when the playhead moves and nothing else would draw.
   */
  triggerRepaint(): void;
  getContainer(): { clientWidth: number; clientHeight: number };
  /** The element the map's own gestures listen on (wheel, touch, mouse). */
  getCanvasContainer(): { addEventListener(type: string, listener: (event: any) => void, options?: any): void; removeEventListener(type: string, listener: (event: any) => void, options?: any): void };
  remove(): void;
}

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

  on(type: string, listener: (event: any) => void): unknown;
  once(type: string, listener: (event: any) => void): unknown;
  off(type: string, listener: (event: any) => void): unknown;

  setTerrain(terrain: { source: string; exaggeration: number } | null): unknown;
  setMaxPitch(pitch: number): unknown;
  getPitch(): number;
  getBearing(): number;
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
  addControl(control: any, position?: string): unknown;
  getContainer(): { clientWidth: number; clientHeight: number };
  /** The element the map's own gestures listen on (wheel, touch, mouse). */
  getCanvasContainer(): { addEventListener(type: string, listener: (event: any) => void, options?: any): void; removeEventListener(type: string, listener: (event: any) => void, options?: any): void };
  remove(): void;
}

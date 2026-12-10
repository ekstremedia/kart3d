/**
 * `kart3d`: the base. A MapLibre map with Kartverket's maps on real terrain, a basemap switch,
 * 2D/3D, credits and an honest state. Routes and the route viewer are in `kart3d/route`.
 *
 * Public: the factory, the option, state and event types, and the source and string defaults a
 * host may want to start from. The viewer class is exported as a type only; how it is built is
 * not part of the API.
 */
export { createMapViewer } from './map/createMapViewer.js';
export type { MapViewer, MapViewerOptions, ViewerState, ViewerError, ViewMode, TerrainStatus, FitOptions, StyleLoadEvent, ContextEvent, PoseTarget } from './map/viewer.js';
export type { MarkerPose } from './map/hostMarker.js';
export type { FlyoverFrame } from './flyover/types.js';
export { BASEMAPS, DEFAULT_SOURCES, TERRAIN } from './map/sources.js';
export type { BasemapId, BasemapSource, TerrainSource, SourcesConfig } from './map/sources.js';
export { nb, en } from './ui/strings.js';
export type { Strings } from './ui/strings.js';

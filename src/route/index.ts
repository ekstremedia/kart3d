/**
 * `kart3d/route`: routes and the route viewer, plus the route model and the GPX parser, which
 * have no DOM and run anywhere (Node and a worker too).
 *
 * Public: the factory (`createRouteViewer`), the option, state and event types (the flyover's
 * included), the route model, the GPX parser and its errors. The viewer class is exported as a
 * type only. The elevation profile is part of the viewer's interface: a host with its own layout
 * passes `controls: false` and draws from `getProfile()` and the `profile` and `progress` events.
 *
 * Everything else under `src/core` (geometry, the playback clock, the camera) is internal.
 */
export { createRouteViewer } from './createRouteViewer.js';
export type { RouteViewer, RouteViewerOptions, SetRouteOptions } from './routeViewer.js';
export type { FitOptions, MapViewerOptions, ViewerState, RouteViewerState, ViewerError, ViewMode, TerrainStatus, StyleLoadEvent, ContextEvent, PoseTarget } from '../map/viewer.js';
export type { FlyoverState, FlyoverSnapshot, FlyoverProgress, FlyoverFrame, FlyoverSpeed, CutEvent } from '../flyover/types.js';
export type { HostMarker, HostMarkerLayer, MarkerPose } from '../map/hostMarker.js';
export type { CursorTarget, RouteCursor } from '../core/cursor.js';
export type { PresetName } from '../core/presets.js';
export type { ProfileInfo, ProfileStatus } from '../terrain/profileLoader.js';
export type { HeightSourceKind, ProfileData } from '../core/profile.js';
export type { BasemapId, BasemapSource, SourcesConfig, TerrainSource } from '../map/sources.js';
export type { Strings } from '../ui/strings.js';
export { nb, en } from '../ui/strings.js';

export { RouteError, routeBounds, validateRoute } from '../core/route.js';
export type {
  Activity,
  Bounds,
  Coord,
  EleSource,
  RouteDocument,
  RouteErrorCode,
  RoutePoint,
  RoutePointKind,
  RouteSegment,
  RouteStats,
} from '../core/route.js';
export { GpxError, MAX_GPX_SIZE, parseGpx } from '../core/gpx.js';
export type { GpxErrorCode } from '../core/gpx.js';
export { routeLength } from '../core/geometry.js';
export { parseGpxInWorker } from '../worker/parseGpxInWorker.js';

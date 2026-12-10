/**
 * A `MarkerPose` for one draw of the map: where a model stands in the map's own coordinates, on the terrain as it is now. Shared by the
 * layer marker (`hostMarkerLayer.ts`, which gets its place from the flyover) and by `MapViewer.poseAt`, which a host calls with a place
 * of its own from its own custom layer. Reads the map; touches nothing of it.
 */

import { composePose, knownGround, offsetLngLat } from '../core/markerPose.js';
import type { FlyoverFrame } from '../flyover/types.js';
import type { MarkerPose } from './hostMarker.js';
import type { MercatorFn } from './hostMarkerLayer.js';
import type { MapLike } from './mapLike.js';

/** Where a pose is wanted: what `MapViewer.poseAt` takes besides the map's matrix. */
export interface PoseTarget {
  /** [lon, lat] of the model's origin. */
  position: [number, number];
  /** The direction the model points, degrees clockwise from north (0 = north). */
  course: number;
  /**
   * The ground's height here in metres, if the host knows it (a GPS altitude, a route's height), to believe a terrain reading of 0.
   * The map answers 0 for a tile that has not loaded, so in 3D a reading of 0 counts only where this is within 5 m of sea level; without
   * it, a place at sea level gives no pose until the map answers with something other than 0. Default: unknown.
   */
  reference?: number | null;
  /**
   * What the host's layer reads of `pose.frame`, over these defaults: `progress_m` 0, `fraction` 0, `heading` the course, `speed_mps` 0,
   * `playing` false. `position` and `course` are always the two above. kart3d reads nothing else of it.
   */
  frame?: Partial<Omit<FlyoverFrame, 'position' | 'course'>>;
}

/** What `makePose` needs from the viewer: the map, a mercator place, and the mode now. */
export interface PoseContext {
  map: MapLike;
  mercator: MercatorFn;
  mode: '2d' | '3d';
}

/** The map's terrain height at a place, read now (never kept: it changes with the zoom as finer tiles come), or null. */
function terrainAt(map: MapLike, lngLat: [number, number]): number | null {
  try {
    return map.queryTerrainElevation(lngLat);
  } catch {
    return null;
  }
}

/**
 * The pose for one draw: `main` is the map's matrix from its own (mercator) space to clip space, as a custom layer's `render` is given it.
 * Null where nothing is to be drawn: in 3D the terrain under the place is not known (a marker is never put under the ground), or the
 * place is one the camera cannot see (behind it, or a matrix that is not one).
 */
export function makePose(context: PoseContext, main: ArrayLike<number>, frame: FlyoverFrame, reference: number | null): MarkerPose | null {
  const { map, mercator, mode } = context;
  let ground = 0;
  if (mode === '3d') {
    const known = knownGround(terrainAt(map, frame.position), reference);
    if (known === null) return null;
    ground = known;
  }
  const at = mercator(frame.position, ground);
  const { matrix, metersPerPixel } = composePose(main, at, frame.course, map.getContainer().clientWidth);
  if (!Number.isFinite(metersPerPixel)) return null; // behind the camera, or a matrix that is not one
  return {
    matrix,
    metersPerPixel,
    groundAt: (forward_m, right_m) => {
      if (mode === '2d') return null;
      const height = knownGround(terrainAt(map, offsetLngLat(at, frame.course, forward_m, right_m)), reference);
      return height === null ? null : height - ground;
    },
    position: [frame.position[0], frame.position[1]],
    course: frame.course,
    cameraBearing: map.getBearing(),
    cameraPitch: map.getPitch(),
    mode,
    frame,
  };
}

/** The frame a pose for a host's own place carries (see `PoseTarget.frame`). */
export function frameFor(target: PoseTarget): FlyoverFrame {
  return {
    progress_m: 0,
    fraction: 0,
    heading: target.course,
    speed_mps: 0,
    playing: false,
    ...target.frame,
    position: [target.position[0], target.position[1]],
    course: target.course,
  };
}

/**
 * The maths of a layer marker's pose: where a host's 3D model stands, in the map's own coordinates, and what its matrix is. Pure
 * numbers in, numbers out. The map side (`map/hostMarkerLayer.ts`) reads the camera's matrix, the mercator position and the terrain
 * from the real map and hands them here, so this file needs nothing of it.
 *
 * The map's own space is mercator: x runs east and y runs SOUTH over the world as 0 to 1, z is up in the same unit (a metre is
 * `scale` of it, and `scale` depends on the latitude). `main` is the matrix from that space to clip space.
 *
 * The model's own space is the host's: metres, x to the right of the course, y forward along it, z up, the origin on the ground at the
 * playhead, level. The matrix composed here is model metres to clip space. Its two mirrors (the model's y is north-ish and the map's
 * is south, then the map's own flip) cancel: a face that is counter-clockwise from outside in the model is counter-clockwise on screen.
 */

import { SEA_LEVEL_M } from './cameraPath.js';

const RAD = Math.PI / 180;

/** A place in the map's own space: `x` and `y` in 0 to 1 over the world, `z` the height in the same unit, `scale` the unit's size of a metre here. */
export interface MercatorPoint {
  x: number;
  y: number;
  z: number;
  /** How much of the unit one metre is, at this latitude. */
  scale: number;
}

/** A 4 x 4 product `a * b` of two column-major matrices, in doubles. */
export function multiplyMatrices(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += (a[k * 4 + row] as number) * (b[col * 4 + k] as number);
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

/**
 * The model matrix: the host's metres (x right, y forward along `course`, z up) to the map's own space, with the origin at `at`. A
 * metre is `at.scale` long in all three axes (z is not exaggerated). `course` is degrees clockwise from north.
 */
export function modelMatrix(at: MercatorPoint, course: number): Float64Array {
  const h = course * RAD;
  const s = Math.sin(h) * at.scale;
  const c = Math.cos(h) * at.scale;
  // Right = [cos h, -sin h] and forward = [sin h, cos h] in east and north; the map's y is south, so the north parts are negated.
  // prettier-ignore
  return Float64Array.of(
    c, s, 0, 0,
    s, -c, 0, 0,
    0, 0, at.scale, 0,
    at.x, at.y, at.z, 1,
  );
}

/** What a draw needs of the position: the matrix to clip space and the size of a metre on the screen. */
export interface ComposedPose {
  /** Model metres to clip space (a `Float32Array` made once from doubles). */
  matrix: Float32Array;
  /** Metres per CSS pixel at the marker. */
  metersPerPixel: number;
}

/**
 * `main` (the map's matrix from its own space to clip space) times the model matrix, multiplied in doubles and rounded once at the
 * end, so a marker at zoom 20 (a metre is about 0.01 pixel of the world) does not shake. `cssWidth` is the map's width in CSS pixels.
 *
 * The size on the screen is the length of `main`'s first row over the point's `w`, times half the width: the clip-space x per unit
 * at that point, which is right anywhere on the screen at any tilt (the perspective makes a metre near the camera longer).
 */
export function composePose(main: ArrayLike<number>, at: MercatorPoint, course: number, cssWidth: number): ComposedPose {
  const mvp = multiplyMatrices(main, modelMatrix(at, course));
  const m = (i: number): number => main[i] as number;
  const w = m(3) * at.x + m(7) * at.y + m(11) * at.z + m(15);
  const pixelsPerMetre = (Math.hypot(m(0), m(4), m(8)) / w) * (cssWidth / 2) * at.scale;
  const metersPerPixel = Number.isFinite(pixelsPerMetre) && pixelsPerMetre > 0 ? 1 / pixelsPerMetre : NaN;
  return { matrix: Float32Array.from(mvp), metersPerPixel };
}

/** [lon, lat] of a place in the map's own space (the inverse of the projection the map uses). */
export function lngLatOf(x: number, y: number): [number, number] {
  return [x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD];
}

/**
 * [lon, lat] of the place `forward_m` along the course and `right_m` to the right of it from `at`, flat on the ground (a few tens of
 * metres: the scale is the one at `at`).
 */
export function offsetLngLat(at: MercatorPoint, course: number, forward_m: number, right_m: number): [number, number] {
  const h = course * RAD;
  const east = forward_m * Math.sin(h) + right_m * Math.cos(h);
  const north = forward_m * Math.cos(h) - right_m * Math.sin(h);
  return lngLatOf(at.x + east * at.scale, at.y - north * at.scale);
}

/**
 * A terrain reading that can be believed, or null. The map answers 0 (not null) for a tile that has not loaded, so a 0 counts only
 * where `reference`, the route's own height (or the elevation profile's) at the playhead, is within `SEA_LEVEL_M` of sea level, as
 * the flyover's camera decides (`core/cameraPath.ts`). Null stays null (terrain off), and so does anything that is not a number.
 */
export function knownGround(reading: number | null, reference: number | null): number | null {
  if (reading === null || !Number.isFinite(reading)) return null;
  if (reading === 0 && !(reference !== null && Number.isFinite(reference) && Math.abs(reference) <= SEA_LEVEL_M)) return null;
  return reading;
}

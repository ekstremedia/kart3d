/**
 * Blending the camera the user left to the camera of the rig, for «Følg». The flyover goes on playing while the user looks
 * elsewhere, so the rig's camera moves under the ease: an `easeTo` to "where the rig is now" would end behind it and jump. Instead
 * the controller computes the rig's camera every frame (as it always does) and mixes the user's camera into it with a weight
 * that goes from 0 to 1 over the ease; at 1 the camera is the rig's exactly, so nothing jumps when the plain per-frame camera takes
 * over. Pure arithmetic; no map is touched here.
 */

/** A camera as the blend knows it. Degrees, metres and MapLibre's zoom; `elevation` is the height of the centre above sea level. */
export interface BlendCamera {
  lon: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
  /** Absent when either end does not know it: the blend then leaves the elevation to the map. */
  elevation?: number;
}

/** Smoothstep: 0 at 0, 1 at 1, no speed at either end, so the blend neither starts nor lands with a jolt. */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** The bearing between `from` and `to` by the short way round (350 to 10 passes 0, not 180), in degrees. */
export function mixBearing(from: number, to: number, weight: number): number {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return from + delta * weight;
}

/** `degrees` as the same direction in (-180, 180]. */
function wrap180(degrees: number): number {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/**
 * The route's heading as one continuous number across frames. The first call (`previous` null) gives the heading in (-180, 180]:
 * the side of north the turn goes by is chosen there, once. Every later call gives the representation of the heading nearest
 * `previous`, so a heading that crosses due south (179 to 181) or due north (359 to 1) goes on as 179, 180, 181 or -1, 0, 1 and
 * never jumps by 360.
 */
export function unwrapHeading(previous: number | null, heading: number): number {
  return previous === null ? wrap180(heading) : previous + wrap180(heading - previous);
}

/**
 * The bearing of a 2D flyover's camera between "turns with the route" and "north up": `unwrapped` is the route's heading from
 * `unwrapHeading`, `weight` runs 0 (the bearing is the heading) to 1 (the bearing is 0, exactly), and the bearing is the heading
 * scaled down by the eased weight. Because the heading is unwrapped, the direction of the turn is fixed when it starts and a
 * heading that crosses 180 or 0 in the middle of it cannot flip the map. The weight itself runs linearly in time, so a press that
 * is reversed half way turns back from where the map is.
 */
export function northUpBearing(unwrapped: number, weight: number): number {
  if (weight <= 0) return unwrapped;
  if (weight >= 1) return 0;
  return (1 - easeInOut(weight)) * unwrapped;
}

const mix = (from: number, to: number, weight: number): number => from + (to - from) * weight;

/** The camera `weight` (0 to 1) of the way from `from` to `to`. The centre is mixed in longitude and latitude: the two are never far apart on one route. */
export function blendCamera(from: BlendCamera, to: BlendCamera, weight: number): BlendCamera {
  const blended: BlendCamera = {
    lon: mix(from.lon, to.lon, weight),
    lat: mix(from.lat, to.lat, weight),
    zoom: mix(from.zoom, to.zoom, weight),
    bearing: mixBearing(from.bearing, to.bearing, weight),
    pitch: mix(from.pitch, to.pitch, weight),
  };
  if (from.elevation !== undefined && to.elevation !== undefined) blended.elevation = mix(from.elevation, to.elevation, weight);
  return blended;
}

/** The camera in an options object's own words (`center` as [lon, lat] or {lng, lat}), or null if one of its numbers is missing or not finite. */
export function cameraFromOptions(options: { center?: unknown; zoom?: number; bearing?: number; pitch?: number; elevation?: number }): BlendCamera | null {
  const center = options.center;
  let lon: unknown;
  let lat: unknown;
  if (Array.isArray(center)) [lon, lat] = center;
  else if (center && typeof center === 'object') {
    const c = center as { lng?: unknown; lon?: unknown; lat?: unknown };
    lon = c.lng ?? c.lon;
    lat = c.lat;
  }
  const numbers = [lon, lat, options.zoom, options.bearing, options.pitch];
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const camera: BlendCamera = { lon: lon as number, lat: lat as number, zoom: options.zoom as number, bearing: options.bearing as number, pitch: options.pitch as number };
  if (typeof options.elevation === 'number' && Number.isFinite(options.elevation)) camera.elevation = options.elevation;
  return camera;
}

/** A camera as `jumpTo` takes it. */
export function cameraToOptions(camera: BlendCamera): { center: [number, number]; zoom: number; bearing: number; pitch: number; elevation?: number } {
  const options: { center: [number, number]; zoom: number; bearing: number; pitch: number; elevation?: number } = {
    center: [camera.lon, camera.lat],
    zoom: camera.zoom,
    bearing: camera.bearing,
    pitch: camera.pitch,
  };
  if (camera.elevation !== undefined) options.elevation = camera.elevation;
  return options;
}

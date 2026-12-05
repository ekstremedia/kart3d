/**
 * Makes the elevation profile of a route, with ONE height source (core/profile.ts): the route's
 * own heights when every point has one, otherwise the terrain model read through the sampler.
 *
 * The route's own heights are ready at once. The terrain needs tiles, so it answers later; if the
 * tiles cannot be had (host blocked, no way to fetch) the profile is `unavailable`, which is a
 * small note in the interface and never an error: the flyover does not depend on it.
 */

import { chooseHeightSource, defaultProfileStep, profileData, profileSamplePoints } from '../core/profile.js';
import type { ProfileData } from '../core/profile.js';
import { routeLength } from '../core/geometry.js';
import type { RouteDocument } from '../core/route.js';
import type { TileId, TileImage } from '../core/terrain.js';
import type { TerrainSource } from '../map/sources.js';
import { TerrainSampler, chooseSamplerZoom } from './sampler.js';

/** 'none': no route. 'loading': terrain tiles are on their way. 'ready': `data` is there. 'unavailable': the heights could not be had. */
export type ProfileStatus = 'none' | 'loading' | 'ready' | 'unavailable';

/** The elevation profile of the current route: what `getProfile()` returns and the `profile` event carries. */
export interface ProfileInfo {
  status: ProfileStatus;
  /** Set when `status` is 'ready'. */
  data: ProfileData | null;
}

export const NO_PROFILE: ProfileInfo = { status: 'none', data: null };

export interface ProfileLoad {
  /** What there is right now. */
  initial: ProfileInfo;
  /** Set when the terrain is needed: resolves with the final info (never rejects; an abort resolves with `null`). */
  later: Promise<ProfileInfo | null> | null;
}

export function loadProfile(
  route: RouteDocument,
  terrain: TerrainSource,
  fetchTile: ((tile: TileId, url: string, signal?: AbortSignal) => Promise<TileImage | null>) | undefined,
  signal: AbortSignal,
): ProfileLoad {
  if (chooseHeightSource(route) === 'route') {
    return { initial: { status: 'ready', data: profileData(route, { kind: 'route' }) }, later: null };
  }
  if (!fetchTile) return { initial: { status: 'unavailable', data: null }, later: null };

  const length = routeLength(route);
  const step = defaultProfileStep(length);
  const points = profileSamplePoints(route, step).map((p): [number, number] => [p.lon, p.lat]);
  const sampler = new TerrainSampler({
    tilesUrl: terrain.tiles,
    encoding: terrain.encoding,
    zoom: Math.min(terrain.maxzoom, chooseSamplerZoom(points)),
    fetchTile,
  });
  const later = sampler.load(points, signal).then(
    (result): ProfileInfo => {
      if (result.loaded === 0) return { status: 'unavailable', data: null };
      return { status: 'ready', data: profileData(route, { kind: 'terrain', heightAt: (lon, lat) => sampler.heightAt(lon, lat) }, { stepM: step }) };
    },
    (): ProfileInfo | null => (signal.aborted ? null : { status: 'unavailable', data: null }),
  );
  return { initial: { status: 'loading', data: null }, later };
}

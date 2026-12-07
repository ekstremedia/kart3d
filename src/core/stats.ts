/**
 * Numbers about a route: length, ascent, descent, highest point, duration.
 *
 * Cheap and honest, not a fitness-app algorithm. Heights from a GPS are noisy, so ascent and
 * descent ignore changes smaller than a threshold. A host that has better numbers can put them
 * in `RouteDocument.stats` instead.
 */

import { segmentLength } from './geometry.js';
import type { ProfileData } from './profile.js';
import type { RouteDocument, RouteStats } from './route.js';

export interface StatsOptions {
  /**
   * Smallest height change in metres that counts towards ascent or descent. Default 3.
   * A change is measured from the last height that counted, so slow real climbs still add up.
   */
  threshold?: number;
}

export const DEFAULT_ASCENT_THRESHOLD_M = 3;

/** Ascent, descent and the highest height of one run of heights, with the threshold rule above. `restart()` begins a new run (a segment). */
function heightTally(threshold: number) {
  let ref: number | null = null;
  const tally = { ascent: 0, descent: 0, max: -Infinity };
  return {
    tally,
    restart(): void {
      ref = null;
    },
    add(ele: number): void {
      if (ele > tally.max) tally.max = ele;
      if (ref === null) {
        ref = ele;
      } else if (ele - ref >= threshold) {
        tally.ascent += ele - ref;
        ref = ele;
      } else if (ref - ele >= threshold) {
        tally.descent += ref - ele;
        ref = ele;
      }
    },
  };
}

function checkedThreshold(options: StatsOptions): number {
  const threshold = options.threshold ?? DEFAULT_ASCENT_THRESHOLD_M;
  if (!Number.isFinite(threshold) || threshold < 0) {
    throw new RangeError(`threshold must be a finite number of 0 or more, got ${String(threshold)}.`);
  }
  return threshold;
}

/**
 * Ascent, descent and the highest point of an elevation profile, by the same rule as `computeStats` (changes under the threshold do not
 * count, measured from the last height that counted). A `null` height is a break in the profile (a gap between segments, or a place
 * the terrain had no height for): the run starts again after it, so nothing is counted across it. `null` when the profile has no height
 * at all. Only the three height figures; the distance is not here.
 */
export function profileHeightStats(profile: ProfileData, options: StatsOptions = {}): Pick<RouteStats, 'ascent_m' | 'descent_m' | 'max_alt_m'> | null {
  const walk = heightTally(checkedThreshold(options));
  for (const h of profile.heights_m) {
    if (typeof h !== 'number' || !Number.isFinite(h)) walk.restart();
    else walk.add(h);
  }
  const { ascent, descent, max } = walk.tally;
  return max === -Infinity ? null : { ascent_m: ascent, descent_m: descent, max_alt_m: max };
}

/**
 * Computes stats from the coordinates and times of a route.
 *
 * - `distance_m` is the horizontal length (haversine) summed over segments; the gap between
 *   segments counts for nothing.
 * - `max_alt_m`, `ascent_m` and `descent_m` are left out when no point has a height. Each
 *   segment is walked on its own, null heights are skipped.
 * - `duration_s` is the span between the earliest and the latest timestamp, left out without times.
 */
export function computeStats(route: RouteDocument, options: StatsOptions = {}): RouteStats {
  const walk = heightTally(checkedThreshold(options));
  const stats: RouteStats = { distance_m: 0 };

  let minTime = Infinity;
  let maxTime = -Infinity;

  for (const segment of route.segments) {
    stats.distance_m = (stats.distance_m ?? 0) + segmentLength(segment.coords);

    walk.restart();
    for (const coord of segment.coords) {
      const ele = coord[2];
      if (ele === null) continue;
      walk.add(ele);
    }

    if (segment.times) {
      for (const t of segment.times) {
        if (t === null) continue;
        if (t < minTime) minTime = t;
        if (t > maxTime) maxTime = t;
      }
    }
  }

  if (walk.tally.max !== -Infinity) {
    stats.max_alt_m = walk.tally.max;
    stats.ascent_m = walk.tally.ascent;
    stats.descent_m = walk.tally.descent;
  }
  if (minTime !== Infinity) stats.duration_s = (maxTime - minTime) / 1000;
  return stats;
}

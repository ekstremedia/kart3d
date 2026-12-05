/**
 * Numbers about a route: length, ascent, descent, highest point, duration.
 *
 * Cheap and honest, not a fitness-app algorithm. Heights from a GPS are noisy, so ascent and
 * descent ignore changes smaller than a threshold. A host that has better numbers can put them
 * in `RouteDocument.stats` instead.
 */

import { segmentLength } from './geometry.js';
import type { RouteDocument, RouteStats } from './route.js';

export interface StatsOptions {
  /**
   * Smallest height change in metres that counts towards ascent or descent. Default 3.
   * A change is measured from the last height that counted, so slow real climbs still add up.
   */
  threshold?: number;
}

export const DEFAULT_ASCENT_THRESHOLD_M = 3;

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
  const threshold = options.threshold ?? DEFAULT_ASCENT_THRESHOLD_M;
  if (!Number.isFinite(threshold) || threshold < 0) {
    throw new RangeError(`threshold must be a finite number of 0 or more, got ${String(threshold)}.`);
  }
  const stats: RouteStats = { distance_m: 0 };

  let maxAlt = -Infinity;
  let ascent = 0;
  let descent = 0;
  let minTime = Infinity;
  let maxTime = -Infinity;

  for (const segment of route.segments) {
    stats.distance_m = (stats.distance_m ?? 0) + segmentLength(segment.coords);

    let ref: number | null = null;
    for (const coord of segment.coords) {
      const ele = coord[2];
      if (ele === null) continue;
      if (ele > maxAlt) maxAlt = ele;
      if (ref === null) {
        ref = ele;
      } else if (ele - ref >= threshold) {
        ascent += ele - ref;
        ref = ele;
      } else if (ref - ele >= threshold) {
        descent += ref - ele;
        ref = ele;
      }
    }

    if (segment.times) {
      for (const t of segment.times) {
        if (t === null) continue;
        if (t < minTime) minTime = t;
        if (t > maxTime) maxTime = t;
      }
    }
  }

  if (maxAlt !== -Infinity) {
    stats.max_alt_m = maxAlt;
    stats.ascent_m = ascent;
    stats.descent_m = descent;
  }
  if (minTime !== Infinity) stats.duration_s = (maxTime - minTime) / 1000;
  return stats;
}

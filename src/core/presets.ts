/**
 * The camera presets of the flyover, as data. One row per kind of trip; each row's values are
 * asserted in `test/core/presets.test.ts`, and the table with the reasons is in
 * docs/architecture.md.
 *
 * All distances are metres. `back_m` is how far behind the route position the camera sits along
 * the smoothed heading, `above_m` how far above the terrain at the route position,
 * `clearance_m` the least height above the terrain under the camera itself, and
 * `headingWindow_m` how far ahead of the position the heading is averaged.
 */

import type { Activity } from './route.js';

export type PresetName = 'foot' | 'drive';

export interface PresetGrowth {
  /** At or below this speed over the ground (m/s) the preset has its plain values. */
  refSpeed_mps: number;
  /** Above it the distances are multiplied by (speed / refSpeed) ^ exponent... */
  exponent: number;
  /** ...up to this factor. */
  maxFactor: number;
}

export interface Preset {
  name: PresetName;
  back_m: number;
  above_m: number;
  clearance_m: number;
  headingWindow_m: number;
  /** null: fixed values. Only the drive preset grows. */
  growth: PresetGrowth | null;
  /** The map zoom of the flyover when the map is flat (2D, or no terrain). */
  zoom2d: number;
}

export const PRESETS: Record<PresetName, Preset> = {
  // Walk, run, bike, ski, other. Camera 350 m behind and 180 m up looks down at about 63 degrees (atan(350 / 180)).
  foot: { name: 'foot', back_m: 350, above_m: 180, clearance_m: 30, headingWindow_m: 200, growth: null, zoom2d: 15 },
  // Drive, transit. Starts at 900 m / 450 m and grows with the speed over the ground: a flyover moves a lot
  // of tiles, and at a few hundred metres a second a low camera cannot keep up (docs/performance.md, "Tile traffic").
  drive: {
    name: 'drive',
    back_m: 900,
    above_m: 450,
    clearance_m: 60,
    headingWindow_m: 1000,
    growth: { refSpeed_mps: 100, exponent: 0.5, maxFactor: 3 },
    zoom2d: 12.5,
  },
};

/** walk, run, bike, ski, other and an unknown or missing activity fly like a foot trip; drive and transit like a drive. */
export function presetFor(activity: Activity | undefined): Preset {
  return activity === 'drive' || activity === 'transit' ? PRESETS.drive : PRESETS.foot;
}

/** How much `back_m` and `above_m` are multiplied by at this speed over the ground (metres per second). 1 for a preset that does not grow. */
export function presetScale(preset: Preset, speed_mps: number): number {
  const growth = preset.growth;
  if (!growth || !Number.isFinite(speed_mps) || speed_mps <= growth.refSpeed_mps) return 1;
  return Math.min(growth.maxFactor, (speed_mps / growth.refSpeed_mps) ** growth.exponent);
}

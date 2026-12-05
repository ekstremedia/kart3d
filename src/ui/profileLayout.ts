/**
 * The arithmetic of the elevation profile, with no DOM: where each sample goes on the canvas,
 * the axis ticks and their labels, which distance a tap or a drag means, and what the arrow keys
 * do. `profile.ts` only draws what this returns, so the logic is tested in plain Node.
 */

import type { ProfileData } from '../core/profile.js';

export interface ProfileBox {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
  /**
   * The height from the top of the box that the unit label occupies (it is drawn at y 0). A height tick whose label would
   * reach into it is left out, so the two never overlap. Default 0: nothing reserved.
   */
  unitBand?: number;
}

/** Half the height of a tick label, in px: the label is centred on its tick. */
const LABEL_HALF_HEIGHT = 6;

export interface Tick {
  /** The value (kilometres or metres). */
  value: number;
  /** The pixel position: x for the distance axis, y for the height axis. */
  x: number;
  y: number;
  label: string;
}

export interface ProfileLayout {
  plot: { left: number; top: number; width: number; height: number };
  length_m: number;
  yMin: number;
  yMax: number;
  x(distance_m: number): number;
  y(height_m: number): number;
  /** One polyline per stretch with heights: a gap or a missing height ends one and starts the next. Never a line across a break. */
  paths: Array<Array<[number, number]>>;
  xTicks: Tick[];
  yTicks: Tick[];
}

/** About `target` tick values in [min, max], at 1, 2 or 5 times a power of ten. */
export function niceTicks(min: number, max: number, target: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return [];
  if (max === min) return [min];
  const raw = (max - min) / Math.max(1, target);
  const exponent = Math.floor(Math.log10(raw));
  const f = raw / 10 ** exponent;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * 10 ** exponent;
  const out: number[] = [];
  const first = Math.ceil(min / step - 1e-9);
  for (let i = first; i * step <= max + step * 1e-9; i++) {
    out.push(Number((i * step).toPrecision(12)));
    if (out.length > 100) break;
  }
  return out;
}

/** Kilometres for the axis: one decimal under 10 km, whole above, no trailing ".0". */
export function formatKm(metres: number): string {
  const km = metres / 1000;
  if (km >= 10) return String(Math.round(km));
  return String(Number(km.toFixed(1)));
}

export function formatHeight(metres: number): string {
  return String(Math.round(metres));
}

export function layoutProfile(data: ProfileData, box: ProfileBox): ProfileLayout {
  const plot = {
    left: box.padLeft,
    top: box.padTop,
    width: Math.max(1, box.width - box.padLeft - box.padRight),
    height: Math.max(1, box.height - box.padTop - box.padBottom),
  };
  const length = Math.max(0, data.length_m);
  const x = (d: number): number => plot.left + (length > 0 ? (Math.min(length, Math.max(0, d)) / length) * plot.width : 0);

  // A little room above and below, so the line does not sit on the frame. A flat route still has a range.
  let lo = data.min_m;
  let hi = data.max_m;
  if (hi - lo < 1) {
    lo -= 5;
    hi += 5;
  }
  const room = (hi - lo) * 0.06;
  const yMin = lo - room;
  const yMax = hi + room;
  const y = (h: number): number => plot.top + (1 - (h - yMin) / (yMax - yMin)) * plot.height;

  const paths: Array<Array<[number, number]>> = [];
  let current: Array<[number, number]> = [];
  for (let i = 0; i < data.distances_m.length; i++) {
    const h = data.heights_m[i];
    if (h === null || h === undefined) {
      if (current.length > 0) paths.push(current);
      current = [];
    } else {
      current.push([x(data.distances_m[i] as number), y(h)]);
    }
  }
  if (current.length > 0) paths.push(current);

  const xTicks = niceTicks(0, length / 1000, 5).map((km): Tick => ({ value: km, x: x(km * 1000), y: plot.top + plot.height, label: formatKm(km * 1000) }));
  const yTicks = (data.heights_m.some((h) => h !== null) ? niceTicks(yMin, yMax, 3) : [])
    .filter((h) => h >= yMin && h <= yMax)
    .map((h): Tick => ({ value: h, x: plot.left, y: y(h), label: formatHeight(h) }))
    .filter((t) => t.y - LABEL_HALF_HEIGHT >= (box.unitBand ?? 0));

  return { plot, length_m: length, yMin, yMax, x, y, paths, xTicks, yTicks };
}

/** The distance a pixel position means, clamped to the route. A position that is not a number is the start. */
export function distanceAtX(layout: ProfileLayout, px: number): number {
  if (!Number.isFinite(px) || layout.length_m <= 0) return 0;
  const t = (px - layout.plot.left) / layout.plot.width;
  return Math.min(layout.length_m, Math.max(0, t * layout.length_m));
}

/**
 * What a key does on the profile slider, in metres: arrows 1 % of the route (10 % with shift),
 * Page up and down 10 %, Home and End the ends (as -Infinity and Infinity, to be clamped). null for any other key.
 */
export function keyboardDelta(key: string, shift: boolean, length_m: number): number | null {
  const small = length_m * (shift ? 0.1 : 0.01);
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return small;
    case 'ArrowLeft':
    case 'ArrowDown':
      return -small;
    case 'PageUp':
      return length_m * 0.1;
    case 'PageDown':
      return -length_m * 0.1;
    case 'Home':
      return -Infinity;
    case 'End':
      return Infinity;
    default:
      return null;
  }
}

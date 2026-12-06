/**
 * The arithmetic of the elevation profile, with no DOM: where each sample goes on the canvas,
 * the axis ticks and their labels, the texts the slider and the readout say, which distance a tap
 * or a drag means, and what the arrow keys do. `profile.ts` and `profileDraw.ts` only show what
 * this returns, so the logic is tested in plain Node.
 */

import type { ProfileData } from '../core/profile.js';
import { formatHeight, formatKm, formatKmTick } from './format.js';
import type { Strings } from './strings.js';

export interface ProfileBox {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
  /** The character between the whole and the decimals of the kilometre labels (`Strings.decimalSeparator`). */
  decimalSeparator: string;
}

/** The least distance (px) between the labels of the lowest and the highest height: closer than this, only the highest is labelled. */
const MIN_LABEL_GAP = 14;
/** The least step (km) between the labels on the distance axis: the labels do not go finer than 0.1 km. */
const MIN_KM_STEP = 0.1;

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
  /** Kilometres along the route. */
  xTicks: Tick[];
  /** The highest and the lowest height of the route (the lowest left out where it would sit on the highest): what the profile spans, readable. */
  yTicks: Tick[];
}

/** What a pixel position needs to mean a distance: where the track starts and how wide it is, and how long the route is. A `ProfileLayout` is one. */
export interface Span {
  plot: { left: number; width: number };
  length_m: number;
}

/** About `target` tick values in [min, max], at 1, 2 or 5 times a power of ten, never closer than `minStep`. */
export function niceTicks(min: number, max: number, target: number, minStep = 0): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return [];
  if (max === min) return [min];
  const raw = (max - min) / Math.max(1, target);
  const exponent = Math.floor(Math.log10(raw));
  const f = raw / 10 ** exponent;
  const step = Math.max(minStep, (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * 10 ** exponent);
  const out: number[] = [];
  const first = Math.ceil(min / step - 1e-9);
  for (let i = first; i * step <= max + step * 1e-9; i++) {
    out.push(Number((i * step).toPrecision(12)));
    if (out.length > 100) break;
  }
  return out;
}

type TextStrings = Pick<Strings, 'unitKm' | 'unitM' | 'decimalSeparator' | 'profileHeightLabel'>;

/** What a screen reader says for the slider: «0,4 km / 5 km, høyde 312 m». The height is left out where the profile has none. */
export function valueText(strings: TextStrings, progress_m: number, length_m: number, height_m: number | null): string {
  const km = `${formatKm(progress_m, strings.decimalSeparator)} ${strings.unitKm} / ${formatKm(length_m, strings.decimalSeparator)} ${strings.unitKm}`;
  return height_m === null ? km : `${km}, ${strings.profileHeightLabel} ${formatHeight(height_m)} ${strings.unitM}`;
}

/** The small readout over the finger or the pointer: «2,4 km · 312 m». Distance and height, never a time. */
export function readoutText(strings: TextStrings, distance_m: number, height_m: number | null): string {
  const km = `${formatKm(distance_m, strings.decimalSeparator)} ${strings.unitKm}`;
  return height_m === null ? km : `${km} · ${formatHeight(height_m)} ${strings.unitM}`;
}

/** The canvas height (px) for a profile this wide: lower on a narrow container, so a phone keeps its map. 0 (not measured yet) counts as narrow. */
export function profileHeight(width: number): number {
  if (width < 400) return 72;
  if (width < 560) return 84;
  return 100;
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

  // The labels have one decimal under 10 km, so ticks closer than 0.1 km would repeat one another (a 120 m route: 0, 0, 0, 0,1 ...).
  const xTicks = niceTicks(0, length / 1000, 5, MIN_KM_STEP).map((km): Tick => ({ value: km, x: x(km * 1000), y: plot.top + plot.height, label: formatKmTick(km * 1000, box.decimalSeparator) }));
  const yTicks: Tick[] = [];
  if (data.heights_m.some((h) => h !== null)) {
    const tick = (h: number): Tick => ({ value: h, x: plot.left, y: y(h), label: formatHeight(h) });
    const highest = tick(data.max_m);
    yTicks.push(highest);
    if (data.min_m < data.max_m) {
      const lowest = tick(data.min_m);
      if (lowest.y - highest.y >= MIN_LABEL_GAP) yTicks.push(lowest);
    }
  }

  return { plot, length_m: length, yMin, yMax, x, y, paths, xTicks, yTicks };
}

/** The distance a pixel position means, clamped to the route. A position that is not a number is the start. */
export function distanceAtX(layout: Span, px: number): number {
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

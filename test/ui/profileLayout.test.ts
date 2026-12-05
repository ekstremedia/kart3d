import { describe, expect, it } from 'vitest';
import { distanceAtX, formatHeight, formatKm, keyboardDelta, layoutProfile, niceTicks } from '../../src/ui/profileLayout.js';
import type { ProfileData } from '../../src/core/profile.js';

const data = (overrides: Partial<ProfileData> = {}): ProfileData => ({
  length_m: 4000,
  source: 'route',
  distances_m: [0, 1000, 2000, 2000, 3000, 4000],
  heights_m: [100, 150, 120, null, 300, 250],
  min_m: 100,
  max_m: 300,
  ...overrides,
});
const BOX = { width: 500, height: 100, padLeft: 40, padRight: 10, padTop: 10, padBottom: 20 };

describe('niceTicks', () => {
  it('rounds to 1, 2, 5 times a power of ten, within the range', () => {
    expect(niceTicks(0, 4, 4)).toEqual([0, 1, 2, 3, 4]);
    expect(niceTicks(0, 18, 4)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(100, 300, 4)).toEqual([100, 150, 200, 250, 300]);
    expect(niceTicks(0, 0.7, 4)).toEqual([0, 0.2, 0.4, 0.6]);
  });

  it('is a single tick for an empty range, and never loops for bad input', () => {
    expect(niceTicks(5, 5, 4)).toEqual([5]);
    expect(niceTicks(Number.NaN, 5, 4)).toEqual([]);
    expect(niceTicks(0, Infinity, 4)).toEqual([]);
  });
});

describe('formatting', () => {
  it('kilometres with one decimal under 10 km, none above', () => {
    expect(formatKm(0)).toBe('0');
    expect(formatKm(1500)).toBe('1.5');
    expect(formatKm(12_400)).toBe('12');
    expect(formatKm(2000)).toBe('2');
  });

  it('heights in whole metres', () => {
    expect(formatHeight(123.6)).toBe('124');
    expect(formatHeight(-4.2)).toBe('-4');
  });
});

describe('layoutProfile', () => {
  const layout = layoutProfile(data(), BOX);

  it('maps distance to x and height to y inside the plot, with low heights at the bottom', () => {
    expect(layout.plot).toEqual({ left: 40, top: 10, width: 450, height: 70 });
    expect(layout.x(0)).toBe(40);
    expect(layout.x(4000)).toBe(490);
    expect(layout.x(2000)).toBe(265);
    expect(layout.y(layout.yMin)).toBeCloseTo(80, 9);
    expect(layout.y(layout.yMax)).toBeCloseTo(10, 9);
    expect(layout.y(300)).toBeLessThan(layout.y(100));
  });

  it('covers the heights with a little room, so the line does not touch the frame', () => {
    expect(layout.yMin).toBeLessThan(100);
    expect(layout.yMax).toBeGreaterThan(300);
  });

  it('splits the path at every break: the gap is two lines, never a line across', () => {
    expect(layout.paths).toHaveLength(2);
    expect(layout.paths[0]).toHaveLength(3);
    expect(layout.paths[1]).toHaveLength(2);
    expect(layout.paths[0]?.at(-1)?.[0]).toBe(layout.x(2000));
    expect(layout.paths[1]?.[0]?.[0]).toBe(layout.x(3000));
  });

  it('a lone point between two breaks still draws (as a dot)', () => {
    const l = layoutProfile(data({ distances_m: [0, 100, 100, 200, 200, 300], heights_m: [5, null, 7, null, 9, 9], min_m: 5, max_m: 9 }), BOX);
    expect(l.paths.map((p) => p.length)).toEqual([1, 1, 2]);
  });

  it('has ticks with labels: kilometres along, metres up', () => {
    expect(layout.xTicks.map((t) => t.label)).toEqual(['0', '1', '2', '3', '4']);
    expect(layout.xTicks[1]?.x).toBe(layout.x(1000));
    expect(layout.yTicks.length).toBeGreaterThanOrEqual(2);
    for (const t of layout.yTicks) {
      expect(t.y).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(t.y).toBeLessThanOrEqual(80 + 1e-9);
    }
  });

  it('keeps the height labels clear of the unit label in the top corner: no tick label reaches into the band the unit is drawn in', () => {
    // The real box of the profile (pad top 8) and a route of 100 to 300 m: the 300 tick sits at the very top of the plot.
    const box = { width: 400, height: 84, padLeft: 38, padRight: 10, padTop: 8, padBottom: 18 };
    const withoutBand = layoutProfile(data(), box);
    expect(withoutBand.yTicks.some((t) => t.y - 6 < 12)).toBe(true); // this is what overlapped the «m»
    const l = layoutProfile(data(), { ...box, unitBand: 12 });
    expect(l.yTicks.length).toBeGreaterThanOrEqual(2);
    for (const t of l.yTicks) expect(t.y - 6).toBeGreaterThanOrEqual(12);
    // Without a band nothing changes.
    expect(layoutProfile(data(), BOX).yTicks).toEqual(layoutProfile(data(), { ...BOX, unitBand: 0 }).yTicks);
  });

  it('a flat route (all heights equal) still has a range, and no heights at all has none to draw', () => {
    const flat = layoutProfile(data({ heights_m: [50, 50, 50, null, 50, 50], min_m: 50, max_m: 50 }), BOX);
    expect(flat.yMax).toBeGreaterThan(flat.yMin);
    const none = layoutProfile(data({ heights_m: [null, null, null, null, null, null], min_m: 0, max_m: 0 }), BOX);
    expect(none.paths).toEqual([]);
  });

  it('a route of zero length does not divide by zero', () => {
    const l = layoutProfile(data({ length_m: 0, distances_m: [0], heights_m: [10], min_m: 10, max_m: 10 }), BOX);
    expect(Number.isFinite(l.x(0))).toBe(true);
  });

  it('a box too small for its padding still gives a plot of at least 1 px', () => {
    const l = layoutProfile(data(), { width: 20, height: 10, padLeft: 40, padRight: 10, padTop: 10, padBottom: 20 });
    expect(l.plot.width).toBeGreaterThanOrEqual(1);
    expect(l.plot.height).toBeGreaterThanOrEqual(1);
  });
});

describe('distanceAtX: where a tap or a drag lands', () => {
  const layout = layoutProfile(data(), BOX);
  it('is the inverse of x, clamped to the route', () => {
    expect(distanceAtX(layout, 265)).toBeCloseTo(2000, 6);
    expect(distanceAtX(layout, 40)).toBe(0);
    expect(distanceAtX(layout, -100)).toBe(0);
    expect(distanceAtX(layout, 9999)).toBe(4000);
    expect(distanceAtX(layout, Number.NaN)).toBe(0);
  });
});

describe('keyboardDelta: the arrow keys on the slider', () => {
  it('a small step, a big step with shift, the ends, and nothing for other keys', () => {
    expect(keyboardDelta('ArrowRight', false, 10_000)).toBe(100);
    expect(keyboardDelta('ArrowUp', false, 10_000)).toBe(100);
    expect(keyboardDelta('ArrowLeft', false, 10_000)).toBe(-100);
    expect(keyboardDelta('ArrowDown', false, 10_000)).toBe(-100);
    expect(keyboardDelta('ArrowRight', true, 10_000)).toBe(1000);
    expect(keyboardDelta('PageDown', false, 10_000)).toBe(-1000);
    expect(keyboardDelta('PageUp', false, 10_000)).toBe(1000);
    expect(keyboardDelta('Home', false, 10_000)).toBe(-Infinity);
    expect(keyboardDelta('End', false, 10_000)).toBe(Infinity);
    expect(keyboardDelta('a', false, 10_000)).toBeNull();
  });
});

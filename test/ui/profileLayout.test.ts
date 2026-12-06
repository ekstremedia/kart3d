import { describe, expect, it } from 'vitest';
import { distanceAtX, keyboardDelta, layoutProfile, niceTicks, profileHeight, readoutText, valueText } from '../../src/ui/profileLayout.js';
import type { ProfileData } from '../../src/core/profile.js';
import { en, nb } from '../../src/ui/strings.js';

const data = (overrides: Partial<ProfileData> = {}): ProfileData => ({
  length_m: 4000,
  source: 'route',
  distances_m: [0, 1000, 2000, 2000, 3000, 4000],
  heights_m: [100, 150, 120, null, 300, 250],
  min_m: 100,
  max_m: 300,
  ...overrides,
});
const BOX = { width: 500, height: 100, padLeft: 40, padRight: 10, padTop: 10, padBottom: 20, decimalSeparator: '.' };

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

describe('the profile\'s texts', () => {
  it('the slider\'s value: distance over length, then the height with its word, with the language\'s separator and the same precision as the card', () => {
    expect(valueText(nb, 400, 5000, 312.4)).toBe('0,4 km / 5,0 km, høyde 312 m');
    expect(valueText(en, 2500, 10_000, 98.6)).toBe('2.5 km / 10 km, elevation 99 m');
  });

  it('has no height where the profile has none (a gap, no data), and never anything time-shaped', () => {
    expect(valueText(nb, 0, 5000, null)).toBe('0,0 km / 5,0 km');
    expect(valueText(nb, 400, 5000, 312)).not.toMatch(/:|\bs\b|\bmin\b|sek/);
  });

  it('the readout: distance and height, or the distance alone', () => {
    expect(readoutText(nb, 2400, 312.4)).toBe('2,4 km · 312 m');
    expect(readoutText(en, 2400, 312.4)).toBe('2.4 km · 312 m');
    expect(readoutText(nb, 2400, null)).toBe('2,4 km');
    expect(readoutText(nb, 5000, 300)).toBe('5,0 km · 300 m');
  });
});

describe('profileHeight', () => {
  it('is lower on a narrow container, and never changes by a pixel for the same width', () => {
    expect(profileHeight(320)).toBeLessThan(profileHeight(500));
    expect(profileHeight(500)).toBeLessThan(profileHeight(900));
    expect(profileHeight(374)).toBe(profileHeight(374));
  });

  it('is a whole number of pixels, with room for a plot, also for a width that is not known yet', () => {
    for (const w of [0, 100, 374, 400, 640, 5000]) {
      expect(Number.isInteger(profileHeight(w))).toBe(true);
      expect(profileHeight(w)).toBeGreaterThanOrEqual(60);
    }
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

  it('has ticks with labels: kilometres along, with the separator of the language', () => {
    expect(layout.xTicks.map((t) => t.label)).toEqual(['0', '1', '2', '3', '4']);
    expect(layout.xTicks[1]?.x).toBe(layout.x(1000));
    const short = layoutProfile(data({ length_m: 1500, distances_m: [0, 1500], heights_m: [100, 300] }), { ...BOX, decimalSeparator: ',' });
    expect(short.xTicks.map((t) => t.label)).toContain('0,2');
  });

  it('never repeats a kilometre label, however short the route: no finer than 0,1 km', () => {
    const route = (length_m: number) => layoutProfile(data({ length_m, distances_m: [0, length_m], heights_m: [100, 300] }), { ...BOX, decimalSeparator: ',' });
    const labels = (length_m: number) => route(length_m).xTicks.map((t) => t.label);
    expect(labels(40)).toEqual(['0']);
    expect(labels(120)).toEqual(['0', '0,1']);
    expect(labels(300)).toEqual(['0', '0,1', '0,2', '0,3']);
    expect(labels(5000)).toEqual(['0', '1', '2', '3', '4', '5']);
    expect(labels(80_000)).toEqual(['0', '20', '40', '60', '80']);
    for (const length_m of [40, 120, 300, 640, 999, 1500, 5000, 9990, 12_000, 80_000]) {
      const l = labels(length_m);
      expect(new Set(l).size, `${length_m} m: ${l.join(' ')}`).toBe(l.length);
    }
  });

  it('keeps the ticks at their place when it reaches no finer than 0,1 km', () => {
    const l = layoutProfile(data({ length_m: 300, distances_m: [0, 300], heights_m: [100, 300] }), BOX);
    expect(l.xTicks.map((t) => t.x)).toEqual([0, 100, 200, 300].map((m) => l.x(m)));
  });

  it('labels the lowest and the highest height of the route, each at its own place on the axis', () => {
    expect(layout.yTicks.map((t) => t.label)).toEqual(['300', '100']);
    expect(layout.yTicks[0]?.y).toBeCloseTo(layout.y(300), 9);
    expect(layout.yTicks[1]?.y).toBeCloseTo(layout.y(100), 9);
    for (const t of layout.yTicks) {
      expect(t.y).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(t.y).toBeLessThanOrEqual(80 + 1e-9);
    }
  });

  it('rounds the labels to whole metres, and drops the lowest when it would sit on the highest', () => {
    const rounded = layoutProfile(data({ heights_m: [100.4, 150, 120, null, 300.6, 250], min_m: 100.4, max_m: 300.6 }), BOX);
    expect(rounded.yTicks.map((t) => t.label)).toEqual(['301', '100']);
    // A plot only 10 px high: the two labels would overlap.
    const near = layoutProfile(data({ heights_m: [100, 101, 102, null, 103, 101], min_m: 100, max_m: 103 }), { ...BOX, height: 40 });
    expect(near.yTicks.map((t) => t.label)).toEqual(['103']);
  });

  it('a flat route has one height label, and a route with no heights has none', () => {
    expect(layoutProfile(data({ heights_m: [50, 50, 50, null, 50, 50], min_m: 50, max_m: 50 }), BOX).yTicks.map((t) => t.label)).toEqual(['50']);
    expect(layoutProfile(data({ heights_m: [null, null, null, null, null, null], min_m: 0, max_m: 0 }), BOX).yTicks).toEqual([]);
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
    const l = layoutProfile(data(), { width: 20, height: 10, padLeft: 40, padRight: 10, padTop: 10, padBottom: 20, decimalSeparator: '.' });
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

  it('works on any span with a left edge, a width and a length: the scrub bar has no plot', () => {
    const bar = { plot: { left: 12, width: 376 }, length_m: 8000 };
    expect(distanceAtX(bar, 12)).toBe(0);
    expect(distanceAtX(bar, 200)).toBeCloseTo(4000, 6);
    expect(distanceAtX(bar, 388)).toBe(8000);
    expect(distanceAtX({ plot: { left: 12, width: 376 }, length_m: 0 }, 200)).toBe(0);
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

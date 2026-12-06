import { describe, expect, it } from 'vitest';
import { simplifyRoute, resampleRoute, routeLength } from '../../src/core/geometry.js';
import { MAX_GPX_SIZE, parseGpx } from '../../src/core/gpx.js';
import { generateGpx } from '../helpers/generate-gpx.js';

// The real numbers are in docs/performance.md. The limits here are deliberately loose (about
// 20 to 100 times what a laptop needs) so a slow CI machine does not make this flaky; they
// only catch something going badly wrong, like an accidental quadratic loop.
const CASES: Array<[points: number, limitMs: number]> = [
  [2_000, 2_000],
  [20_000, 5_000],
  [100_000, 15_000],
];

describe('GPX import of generated files', () => {
  it.each(CASES)('%i points parse well within the size limit and the time limit', (points, limitMs) => {
    const text = generateGpx(points);
    expect(text.length).toBeLessThan(MAX_GPX_SIZE);

    const runs: number[] = [];
    let route = parseGpx(text); // warm-up, and the result we check
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      route = parseGpx(text);
      runs.push(performance.now() - start);
    }
    runs.sort((a, b) => a - b);
    const median = runs[1] as number;
    console.info(
      `[gpx import] ${points} points, ${(text.length / 1024 / 1024).toFixed(2)} MiB: median ${median.toFixed(0)} ms (runs ${runs.map((r) => r.toFixed(0)).join(', ')})`,
    );

    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords).toHaveLength(points);
    expect(route.segments[0]?.times).toHaveLength(points);
    expect(median).toBeLessThan(limitMs);
  });

  it('keeps the data right at scale: first and last point, height, time', () => {
    const route = parseGpx(generateGpx(20_000));
    const coords = route.segments[0]?.coords ?? [];
    expect(coords[0]?.[2]).toBeCloseTo(40, 1);
    expect(route.segments[0]?.times?.[19_999]).toBe(Date.UTC(2026, 5, 20, 8, 0, 0) + 19_999 * 1000);
    expect(coords[19_999]?.[0]).toBeGreaterThan(10);
  });

  it('rejects input over 20 MiB with a clear error and does not try to parse it', () => {
    const text = generateGpx(10_000) + ' '.repeat(MAX_GPX_SIZE);
    expect(text.length).toBeGreaterThan(MAX_GPX_SIZE);
    const start = performance.now();
    expect(() => parseGpx(text)).toThrowError(/20 MiB/);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('simplifying and resampling 100,000 points is quick too', () => {
    const route = parseGpx(generateGpx(100_000));
    let start = performance.now();
    const simple = simplifyRoute(route, 5_000);
    const simplifyMs = performance.now() - start;
    start = performance.now();
    const even = resampleRoute(route, 25);
    const resampleMs = performance.now() - start;
    console.info(
      `[geometry] 100000 points: simplify to 5000 ${simplifyMs.toFixed(0)} ms, resample every 25 m (${even.segments[0]?.coords.length} points, ${(routeLength(route) / 1000).toFixed(1)} km) ${resampleMs.toFixed(0)} ms`,
    );
    expect(simple.segments[0]?.coords.length).toBeLessThanOrEqual(5_000);
    expect(simplifyMs).toBeLessThan(5_000);
    expect(resampleMs).toBeLessThan(5_000);
  });
});

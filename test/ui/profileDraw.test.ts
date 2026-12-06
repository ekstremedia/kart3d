import { describe, expect, it } from 'vitest';
import { profileHeightAt } from '../../src/core/profile.js';
import type { ProfileData } from '../../src/core/profile.js';
import { THEME_FALLBACKS, drawProfile } from '../../src/ui/profileDraw.js';
import type { ProfileColors, ProfileScene } from '../../src/ui/profileDraw.js';
import { layoutProfile } from '../../src/ui/profileLayout.js';
import type { ProfileLayout } from '../../src/ui/profileLayout.js';
import { canvasSpy } from '../helpers/canvasSpy.js';
import type { CanvasSpy, Point } from '../helpers/canvasSpy.js';

const BOX = { width: 400, height: 84, padLeft: 44, padRight: 10, padTop: 8, padBottom: 18, decimalSeparator: '.' };
const COLORS: ProfileColors = { accent: 'ACCENT', fg: 'FG', muted: 'MUTED', grid: 'GRID', bg: 'BG', cursor: 'CURSOR', font: '11px sans-serif' };
const LABELS = { unitKm: 'km', unitM: 'm' };

const HILL: ProfileData = { length_m: 10_000, source: 'route', distances_m: [0, 5000, 10_000], heights_m: [100, 300, 200], min_m: 100, max_m: 300 };

/** A scene as the profile makes it: the playhead (and a hovering pointer, if any) at the height the profile has there. */
function scene(data: ProfileData, progress_m: number, hover_m: number | null = null, layout: ProfileLayout = layoutProfile(data, BOX)): ProfileScene {
  const markAt = (metres: number) => {
    const h = profileHeightAt(data, metres);
    return { x: layout.x(metres), y: h === null ? null : layout.y(h) };
  };
  return { layout, width: BOX.width, height: BOX.height, dpr: 2, marker: markAt(progress_m), hover: hover_m === null ? null : markAt(hover_m) };
}

function draw(s: ProfileScene): CanvasSpy {
  const spy = canvasSpy();
  drawProfile(spy.ctx, s, COLORS, LABELS);
  return spy;
}

interface Band {
  from: number;
  to: number;
  alpha: number;
}

/** The fills of the area under the line, one list of bands per fill (a fill is wrapped in a save and a restore): where each band starts and ends in x. */
function fillPasses(spy: CanvasSpy): Band[][] {
  const passes: Band[][] = [];
  let current: Band[] | null = null;
  for (const op of spy.ops) {
    if (op.name === 'save') current = [];
    else if (op.name === 'restore' && current) {
      if (current.length > 0) passes.push(current);
      current = null;
    } else if (op.name === 'fillRect' && current && op.fillStyle === 'ACCENT') {
      current.push({ from: op.args[0] as number, to: (op.args[0] as number) + (op.args[2] as number), alpha: op.globalAlpha });
    }
  }
  return passes;
}

/** The polylines the fill areas were clipped to and the line was stroked along. */
function accentPaths(spy: CanvasSpy): Point[][] {
  return spy.ops.filter((op) => op.name === 'clip' || (op.name === 'stroke' && op.strokeStyle === 'ACCENT')).flatMap((op) => op.path);
}

describe('drawProfile: the picture', () => {
  it('is drawn at the pixel ratio: one transform, and the whole canvas cleared first', () => {
    const spy = draw(scene(HILL, 0));
    expect(spy.ops[0]).toMatchObject({ name: 'setTransform', args: [2, 0, 0, 2, 0, 0] });
    expect(spy.ops[1]).toMatchObject({ name: 'clearRect', args: [0, 0, 400, 84] });
  });

  it('fills the area under the line in the accent, fainter all the way down', () => {
    const s = scene(HILL, 0);
    const spy = draw(s);
    const bands = spy.calls('fillRect').filter((op) => op.fillStyle === 'ACCENT');
    expect(bands.length).toBeGreaterThan(5);
    const alphas = bands.map((band) => band.globalAlpha);
    expect(alphas[0]).toBeGreaterThan(alphas.at(-1) as number);
    for (let i = 1; i < alphas.length; i++) expect(alphas[i]).toBeLessThanOrEqual(alphas[i - 1] as number);
    expect(alphas.at(-1)).toBeGreaterThanOrEqual(0);
    // The bands run top to bottom over the plot.
    expect(bands[0]?.args[1]).toBe(s.layout.plot.top);
    expect(Number(bands.at(-1)?.args[1])).toBeLessThan(s.layout.plot.top + s.layout.plot.height);
  });

  it('with the playhead at the start nothing is tinted yet: one fill, not two', () => {
    const spy = draw(scene(HILL, 0));
    expect(spy.calls('fillRect').filter((op) => op.args[1] === scene(HILL, 0).layout.plot.top && op.fillStyle === 'ACCENT')).toHaveLength(1);
  });

  it('tints the part behind the playhead stronger: a second fill that ends at the playhead', () => {
    const s = scene(HILL, 2500);
    const spy = draw(s);
    const [first, walked] = fillPasses(spy);
    expect(first?.every((band) => band.from === s.layout.x(0) && band.to === s.layout.x(10_000))).toBe(true);
    expect(walked?.every((band) => band.from === s.layout.x(0))).toBe(true);
    expect(walked?.every((band) => Math.abs(band.to - s.layout.x(2500)) < 1e-9)).toBe(true);
    // Its top band is stronger than the first pass's.
    const topBands = spy.calls('fillRect').filter((op) => op.args[1] === s.layout.plot.top && op.fillStyle === 'ACCENT');
    expect(topBands).toHaveLength(2);
    expect((topBands[1] as { globalAlpha: number }).globalAlpha).toBeGreaterThan((topBands[0] as { globalAlpha: number }).globalAlpha);
  });

  it('draws the line behind the playhead stronger than the line ahead of it', () => {
    const spy = draw(scene(HILL, 5000));
    const strokes = spy.calls('stroke').filter((op) => op.strokeStyle === 'ACCENT' && (op.path[0]?.length ?? 0) > 2);
    expect(strokes).toHaveLength(2);
    expect((strokes[0] as { globalAlpha: number }).globalAlpha).toBeLessThan(1);
    expect((strokes[1] as { globalAlpha: number }).globalAlpha).toBe(1);
  });

  it('puts quiet grid lines at the highest and the lowest height and labels them in whole metres, with the unit', () => {
    const s = scene(HILL, 0);
    const spy = draw(s);
    const gridYs = spy.calls('stroke').filter((op) => op.strokeStyle === 'GRID').flatMap((op) => op.path.map((p) => p[0]?.[1]));
    expect(gridYs).toContain(s.layout.y(300));
    expect(gridYs).toContain(s.layout.y(100));
    const labels = spy.calls('fillText');
    expect(labels.map((op) => op.args[0])).toEqual(expect.arrayContaining(['300 m', '100 m']));
    expect(labels.find((op) => op.args[0] === '300 m')?.fillStyle).toBe('FG');
  });

  it('labels the kilometres under the axis, with their unit on the first label', () => {
    const spy = draw(scene(HILL, 0));
    const labels = spy.calls('fillText').map((op) => op.args[0]);
    expect(labels).toEqual(expect.arrayContaining(['0 km', '2', '10']));
    expect(labels).not.toContain('2 km');
  });
});

describe('drawProfile: the marker', () => {
  it('is a dot ON THE CURVE at the playhead\'s height, not on the axis', () => {
    const s = scene(HILL, 5000); // the top of the hill: a sample of the line
    const spy = draw(s);
    const dot = spy.calls('arc').at(-1) as { args: number[]; fillStyle: string };
    expect(dot.fillStyle).toBe('ACCENT');
    expect(dot.args[0]).toBeCloseTo(s.layout.x(5000), 9);
    expect(dot.args[1]).toBeCloseTo(s.layout.y(300), 9);
    // The curve really passes there: the same point is on the polyline of the line.
    const onLine = (s.layout.paths[0] as Point[]).some(([x, y]) => Math.abs(x - dot.args[0]!) < 1e-9 && Math.abs(y - dot.args[1]!) < 1e-9);
    expect(onLine).toBe(true);
    expect(dot.args[1]).toBeLessThan(s.layout.plot.top + s.layout.plot.height - 10);
  });

  it('between two samples it is at the height read off the line there', () => {
    const s = scene(HILL, 2500); // half way up the first slope: 200 m
    const dot = draw(s).calls('arc').at(-1) as { args: number[] };
    expect(dot.args[1]).toBeCloseTo(s.layout.y(200), 9);
  });

  it('has a hairline from the dot down to the axis, in the accent', () => {
    const s = scene(HILL, 5000);
    const hair = draw(s).calls('stroke').at(-1);
    expect(hair?.strokeStyle).toBe('ACCENT');
    expect(hair?.path.at(-1)).toEqual([
      [s.layout.x(5000), s.layout.y(300)],
      [s.layout.x(5000), s.layout.plot.top + s.layout.plot.height],
    ]);
  });

  it('has a ring of the surface colour round the dot, so it reads over the fill', () => {
    const arcs = draw(scene(HILL, 5000)).calls('arc');
    expect(arcs.at(-2)?.fillStyle).toBe('BG');
    expect(arcs.at(-2)?.args[2]).toBeGreaterThan(arcs.at(-1)?.args[2] as number);
  });

  it('in a gap, where the profile has no height, there is no dot: only the hairline across the plot', () => {
    const base = scene(HILL, 5000);
    const s = { ...base, marker: { x: base.layout.x(5000), y: null } };
    const spy = draw(s);
    expect(spy.calls('arc')).toHaveLength(0);
    expect(spy.calls('stroke').at(-1)?.path.at(-1)).toEqual([
      [s.layout.x(5000), s.layout.plot.top],
      [s.layout.x(5000), s.layout.plot.top + s.layout.plot.height],
    ]);
  });

  it('a pointer hovering has its own quiet hairline and dot, and none when nothing hovers', () => {
    const s = scene(HILL, 0, 7500);
    const spy = draw(s);
    const hover = spy.calls('stroke').filter((op) => op.strokeStyle === 'MUTED' && op.path.at(-1)?.[0]?.[0] === s.layout.x(7500));
    expect(hover).toHaveLength(1);
    expect(spy.calls('arc').some((op) => op.fillStyle === 'MUTED' && op.args[0] === s.layout.x(7500))).toBe(true);
    expect(draw(scene(HILL, 0)).calls('stroke').some((op) => op.strokeStyle === 'MUTED')).toBe(false);
  });
});

describe('drawProfile: a break is a break', () => {
  // The route has a gap at 4 km, which has no length: one stretch ends at 200 m and the next begins at 300 m at the same x.
  const GAP: ProfileData = {
    length_m: 10_000,
    source: 'route',
    distances_m: [0, 2000, 4000, 4000, 4000, 7000, 10_000],
    heights_m: [100, 150, 200, null, 300, 250, 200],
    min_m: 100,
    max_m: 300,
  };
  // A stretch of 4 km with no height at all in the middle: a wide hole.
  const HOLE: ProfileData = {
    length_m: 10_000,
    source: 'terrain',
    distances_m: [0, 2000, 4000, 6000, 8000, 10_000],
    heights_m: [100, 150, null, null, 250, 300],
    min_m: 100,
    max_m: 300,
  };

  const same = (p: Point, q: Point): boolean => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
  /** True if some polyline has the points `a` and `b` side by side: it goes from one to the other. */
  const joins = (paths: Point[][], a: Point, b: Point): boolean =>
    paths.some((path) => path.some((p, i) => i > 0 && ((same(p, a) && same(path[i - 1] as Point, b)) || (same(p, b) && same(path[i - 1] as Point, a)))));
  /** True if some polyline has a point inside the open range, or points on both sides of it. */
  const crosses = (paths: Point[][], left: number, right: number): boolean =>
    paths.some((path) => {
      const xs = path.map((p) => p[0]);
      return xs.some((x) => x > left + 1e-9 && x < right - 1e-9) || (xs.some((x) => x <= left + 1e-9) && xs.some((x) => x >= right - 1e-9));
    });

  it('no line and no fill from one stretch to the next at a gap', () => {
    const s = scene(GAP, 0);
    const paths = accentPaths(draw(s));
    expect(paths.length).toBeGreaterThanOrEqual(4); // both stretches, filled and stroked
    expect(joins(paths, [s.layout.x(4000), s.layout.y(200)], [s.layout.x(4000), s.layout.y(300)])).toBe(false);
  });

  it('no line and no fill across a hole with no heights', () => {
    const s = scene(HOLE, 0);
    const paths = accentPaths(draw(s));
    expect(paths.length).toBeGreaterThanOrEqual(4);
    expect(crosses(paths, s.layout.x(2000), s.layout.x(8000))).toBe(false);
  });

  it('the checks can fail: drawn from a layout that does bridge the break, they see it', () => {
    const hole = layoutProfile(HOLE, BOX);
    const bridged = { ...hole, paths: [[...(hole.paths[0] as Point[]), ...(hole.paths[1] as Point[])]] };
    expect(crosses(accentPaths(draw(scene(HOLE, 0, null, bridged))), hole.x(2000), hole.x(8000))).toBe(true);
    const gap = layoutProfile(GAP, BOX);
    const joined = { ...gap, paths: [[...(gap.paths[0] as Point[]), ...(gap.paths[1] as Point[])]] };
    expect(joins(accentPaths(draw(scene(GAP, 0, null, joined))), [gap.x(4000), gap.y(200)], [gap.x(4000), gap.y(300)])).toBe(true);
  });
});

describe('drawProfile: the fill is only drawn where there is something to fill', () => {
  // Two stretches (0 to 4 km and 4 to 10 km, no length between them), and one with a hole between 2 and 8 km.
  const TWO: ProfileData = { length_m: 10_000, source: 'route', distances_m: [0, 2000, 4000, 4000, 4000, 7000, 10_000], heights_m: [100, 150, 200, null, 300, 250, 200], min_m: 100, max_m: 300 };
  const HOLE: ProfileData = { length_m: 10_000, source: 'terrain', distances_m: [0, 2000, 4000, 6000, 8000, 10_000], heights_m: [100, 150, null, null, 250, 300], min_m: 100, max_m: 300 };

  /** True if every band lies within one of the stretches' x ranges. */
  const within = (bands: Band[], layout: ProfileLayout): boolean =>
    bands.every((band) => layout.paths.some((path) => band.from >= (path[0] as Point)[0] - 1e-9 && band.to <= (path[path.length - 1] as Point)[0] + 1e-9));

  it('no band reaches outside the stretch it fills, so a route with many gaps does not fill the plot once per stretch', () => {
    for (const data of [TWO, HOLE]) {
      const s = scene(data, 5000);
      const passes = fillPasses(draw(s));
      expect(passes.length).toBeGreaterThanOrEqual(2);
      for (const pass of passes) expect(within(pass, s.layout)).toBe(true);
      // And the work is a share of the plot, not one full-width pass per stretch and per tint.
      const painted = passes.flat().reduce((sum, band) => sum + (band.to - band.from), 0);
      const bands = passes.flat().length;
      expect(painted / bands).toBeLessThan(s.layout.plot.width * 0.75);
    }
  });

  it('the tinted fill ends at the playhead or at the stretch\'s end, whichever comes first, and stretches ahead of the playhead have none', () => {
    const s = scene(TWO, 2000); // inside the first stretch
    const passes = fillPasses(draw(s));
    const tinted = passes.filter((pass) => pass[0] && pass[0].alpha > 0.3 + 1e-9);
    expect(tinted).toHaveLength(1);
    expect(tinted[0]?.every((band) => band.from === s.layout.x(0) && Math.abs(band.to - s.layout.x(2000)) < 1e-9)).toBe(true);
    const later = scene(TWO, 8000); // past the first stretch, inside the second
    const both = fillPasses(draw(later)).filter((pass) => pass[0] && pass[0].alpha > 0.3 + 1e-9);
    expect(both).toHaveLength(2);
    expect(both[0]?.every((band) => band.to === later.layout.x(4000))).toBe(true); // the first stretch is walked to its end
    expect(both[1]?.every((band) => Math.abs(band.to - later.layout.x(8000)) < 1e-9)).toBe(true);
  });

  it('the check can fail: a band across the whole plot, as every stretch used to get, is outside the stretches', () => {
    const s = scene(HOLE, 5000);
    const { left, width } = s.layout.plot;
    expect(within([{ from: left, to: left + width, alpha: 0.3 }], s.layout)).toBe(false);
  });
});

describe('drawProfile: the host\'s cursor', () => {
  const withCursor = (s: ProfileScene, metres: number | null): ProfileScene => {
    if (metres === null) return { ...s, cursor: null };
    const h = profileHeightAt(HILL, metres);
    return { ...s, cursor: { x: s.layout.x(metres), y: h === null ? null : s.layout.y(h) } };
  };
  const ticks = (spy: CanvasSpy) => spy.calls('stroke').filter((op) => op.strokeStyle === 'CURSOR');

  it('is a tick through the whole plot at the distance, in the cursor colour', () => {
    const s = withCursor(scene(HILL, 0), 7500);
    const tick = ticks(draw(s)).find((op) => (op.path[0]?.length ?? 0) === 2 && op.path[0]?.[0]?.[0] === s.layout.x(7500));
    expect(tick?.path[0]).toEqual([
      [s.layout.x(7500), s.layout.plot.top],
      [s.layout.x(7500), s.layout.plot.top + s.layout.plot.height],
    ]);
  });

  it('has an open ring on the curve at that height, apart from the playhead\'s solid dot', () => {
    const s = withCursor(scene(HILL, 0), 7500);
    const spy = draw(s);
    const rings = spy.calls('arc').filter((op) => op.args[0] === s.layout.x(7500));
    expect(rings).toHaveLength(2); // the surface behind it, and the ring itself
    expect(rings[0]?.fillStyle).toBe('BG');
    expect(rings[1]?.args[1]).toBeCloseTo(s.layout.y(250), 9);
    expect(spy.calls('arc').at(-1)?.args[0]).toBeCloseTo(s.layout.x(0), 9); // the playhead's dot is last, on top
    expect(ticks(spy).length).toBeGreaterThanOrEqual(2); // the tick and the ring's stroke
  });

  it('is drawn under the playhead: where the two meet the playhead\'s hairline is the last stroke', () => {
    const s = withCursor(scene(HILL, 5000), 5000);
    const spy = draw(s);
    expect(spy.calls('stroke').at(-1)?.strokeStyle).toBe('ACCENT');
  });

  it('in a gap, with no height there, it is the tick alone', () => {
    const base = scene(HILL, 0);
    const spy = draw({ ...base, cursor: { x: base.layout.x(3000), y: null } });
    expect(spy.calls('arc').filter((op) => op.args[0] === base.layout.x(3000))).toHaveLength(0);
    expect(ticks(spy)).toHaveLength(1);
  });

  it('with no cursor, or none given at all, nothing of it is drawn', () => {
    expect(ticks(draw(withCursor(scene(HILL, 0), null)))).toHaveLength(0);
    expect(ticks(draw(scene(HILL, 0)))).toHaveLength(0);
  });
});

describe('the canvas\'s colours', () => {
  it('the fallbacks have a surface colour per theme, different in the two', () => {
    expect(THEME_FALLBACKS.light.bg).not.toBe(THEME_FALLBACKS.dark.bg);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SPACING_M, DEFAULT_THRESHOLD_M, PrepareError, prepare } from '../../src/cli/prepare.js';
import { routeLength } from '../../src/core/geometry.js';
import { GpxError } from '../../src/core/gpx.js';
import type { TileId, TileImage } from '../../src/core/terrain.js';
import { M_PER_DEG_LAT, syntheticTile } from '../helpers/syntheticTerrain.js';

// The known terrain of these tests: a plane that rises 120 m over the 2002 m between lat 59.28 and 59.298
// (the slope runs north), 100 m at the start. `bump` adds a wave of +-1 m every ~40 m: peak to peak 2 m,
// which is what 1 m terrain data is full of and which must never count as climbing.
const LAT0 = 59.28;
const LAT1 = 59.298;
const LENGTH_M = (LAT1 - LAT0) * M_PER_DEG_LAT; // 2001.5 m
const CLIMB_M = 120;
const hill = (lon: number, lat: number): number => 100 + (CLIMB_M * (lat - LAT0)) / (LAT1 - LAT0);
const bump = (lon: number, lat: number): number => Math.sin((lat * M_PER_DEG_LAT * 2 * Math.PI) / 40);
const bumpyHill = (lon: number, lat: number): number => hill(lon, lat) + bump(lon, lat);
const bumpyFlat = (lon: number, lat: number): number => 100 + bump(lon, lat);

function provider(height: (lon: number, lat: number) => number) {
  const fetchTile = vi.fn(async (tile: TileId, _url: string): Promise<TileImage | null> => syntheticTile(tile, height));
  return fetchTile;
}

interface GpxSeg {
  from: number;
  to: number;
  lon?: number;
}
/** GPX text: one trkseg per entry, a point every ~100 m, with times, a heart rate extension, a waypoint and no <ele>. */
function gpx(segs: GpxSeg[] = [{ from: LAT0, to: LAT1 }]): string {
  const parts = ['<?xml version="1.0"?>\n<gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">'];
  parts.push('<metadata><name>Known hill</name></metadata><wpt lat="59.281" lon="10.15"><name>Home</name></wpt><trk><name>Known hill</name>');
  for (const seg of segs) {
    parts.push('<trkseg>');
    const n = Math.max(2, Math.round(((seg.to - seg.from) * M_PER_DEG_LAT) / 100) + 1);
    for (let i = 0; i < n; i++) {
      const lat = seg.from + ((seg.to - seg.from) * i) / (n - 1);
      parts.push(`<trkpt lat="${lat.toFixed(6)}" lon="${(seg.lon ?? 10.15).toFixed(6)}"><time>2026-06-20T08:${String(i % 60).padStart(2, '0')}:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${120 + i}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`);
    }
    parts.push('</trkseg>');
  }
  parts.push('</trk></gpx>');
  return parts.join('\n');
}

describe('prepare: a route with a known climb (success criterion 8)', () => {
  it('gives the length, the climb and the highest point of the known hill', async () => {
    const { route, summary } = await prepare(gpx(), {}, { fetchTile: provider(bumpyHill) });
    expect(route.eleSource).toBe('terrain');
    expect(route.stats?.distance_m).toBeCloseTo(LENGTH_M, 0);
    // 120 m of real climb. The +-1 m wave can add or hide at most a couple of metres at the two ends.
    expect(route.stats?.ascent_m).toBeGreaterThan(CLIMB_M - 3.5);
    expect(route.stats?.ascent_m).toBeLessThan(CLIMB_M + 3.5);
    expect(route.stats?.descent_m).toBeLessThan(3.5);
    // The top of the hill is 220 m, with a wave of up to 1 m on it.
    expect(route.stats?.max_alt_m).toBeGreaterThan(219);
    expect(route.stats?.max_alt_m).toBeLessThan(221.5);
    expect(summary.distance_m).toBe(route.stats?.distance_m);
    expect(summary.ascent_m).toBe(route.stats?.ascent_m);
    expect(summary.max_alt_m).toBe(route.stats?.max_alt_m);
  });

  it('puts the terrain height on every point, with the right shape at the first and last', async () => {
    const { route } = await prepare(gpx(), {}, { fetchTile: provider(hill) });
    const coords = route.segments[0]?.coords ?? [];
    expect(coords).toHaveLength(21);
    for (const c of coords) expect(c[2]).not.toBeNull();
    expect(coords[0]?.[2]).toBeCloseTo(100, 0);
    expect(coords[coords.length - 1]?.[2]).toBeCloseTo(220, 0);
    // Positions are as in the file, to the metre.
    expect(coords[0]?.[0]).toBeCloseTo(10.15, 6);
    expect(coords[0]?.[1]).toBeCloseTo(LAT0, 6);
  });

  it('does not count the +-1 m bumps of a flat route as climbing', async () => {
    const { route } = await prepare(gpx(), {}, { fetchTile: provider(bumpyFlat) });
    expect(route.stats?.ascent_m).toBe(0);
    expect(route.stats?.descent_m).toBe(0);
    expect(route.stats?.max_alt_m).toBeGreaterThan(99);
  });

  it('would count them as climbing with no threshold: the threshold is what makes the number honest', async () => {
    const { route } = await prepare(gpx(), { thresholdM: 0, spacingM: 5 }, { fetchTile: provider(bumpyFlat) });
    expect(route.stats?.ascent_m).toBeGreaterThan(40);
  });

  it('keeps positions and heights only: no times, no start time, no extension, no waypoint', async () => {
    const { route } = await prepare(gpx(), {}, { fetchTile: provider(hill) });
    const text = JSON.stringify(route);
    expect(Object.keys(route).sort()).toEqual(['eleSource', 'segments', 'stats', 'title', 'version']);
    expect(route.title).toBe('Known hill');
    expect(route.segments[0]).not.toHaveProperty('times');
    expect(text).not.toMatch(/times|startedAt|gpxtpx|hr|Home|points/);
  });

  it('trim removes the requested metres from both ends and the climb with them', async () => {
    const full = await prepare(gpx(), {}, { fetchTile: provider(hill) });
    const trimmed = await prepare(gpx(), { trimStartM: 500, trimEndM: 300 }, { fetchTile: provider(hill) });
    expect(routeLength(trimmed.route)).toBeCloseTo(routeLength(full.route) - 800, 1);
    expect(trimmed.route.stats?.distance_m).toBeCloseTo((full.route.stats?.distance_m as number) - 800, 1);
    // 1200 of 2002 m of a constant slope.
    expect(trimmed.route.stats?.ascent_m).toBeGreaterThan((CLIMB_M * 1200) / LENGTH_M - 3.5);
    expect(trimmed.route.stats?.ascent_m).toBeLessThan((CLIMB_M * 1200) / LENGTH_M + 3.5);
    expect(trimmed.route.stats?.max_alt_m).toBeCloseTo(100 + (CLIMB_M * 1700) / LENGTH_M, 0);
    // The cut start is where the route now begins, with a terrain height.
    expect(trimmed.route.segments[0]?.coords[0]?.[1]).toBeCloseTo(LAT0 + 500 / M_PER_DEG_LAT, 5);
    expect(trimmed.route.segments[0]?.coords[0]?.[2]).toBeCloseTo(100 + (CLIMB_M * 500) / LENGTH_M, 0);
  });

  it('keeps a gap between two segments as two segments, and fetches nothing for the gap', async () => {
    // Two pieces of the hill, 800 m apart along it; the second one is 100 km east, far from any tile of the first.
    const fetchTile = provider(hill);
    const { route, summary } = await prepare(
      gpx([{ from: LAT0, to: LAT0 + 0.004 }, { from: LAT0 + 0.01, to: LAT0 + 0.014, lon: 11.9 }]),
      {},
      { fetchTile },
    );
    expect(route.segments).toHaveLength(2);
    expect(summary.segments).toBe(2);
    const xs = new Set(fetchTile.mock.calls.map(([tile]) => tile.x));
    expect(xs.size).toBe(2);
    expect(fetchTile.mock.calls.length).toBe(summary.tiles.needed);
    // Heights of the two pieces are each their own: the first rises 100 to 127 m, the second 167 to 193 m.
    expect(route.segments[1]?.coords[0]?.[2]).toBeGreaterThan(160);
    // The climb between the pieces (40 m) is not walked, so it is not counted: 2 x 26.7 m, not 93 m.
    expect(route.stats?.ascent_m).toBeGreaterThan(46);
    expect(route.stats?.ascent_m).toBeLessThan(58);
    expect(route.stats?.descent_m).toBeLessThan(3.5);
  });

  it('gives the descent of a route that goes down the known hill, and no ascent', async () => {
    const { route } = await prepare(gpx([{ from: LAT1, to: LAT0 }]), {}, { fetchTile: provider(bumpyHill) });
    expect(route.stats?.descent_m).toBeGreaterThan(CLIMB_M - 3.5);
    expect(route.stats?.descent_m).toBeLessThan(CLIMB_M + 3.5);
    expect(route.stats?.ascent_m).toBeLessThan(3.5);
    expect(route.stats?.max_alt_m).toBeGreaterThan(219);
    expect(route.segments[0]?.coords[0]?.[2]).toBeGreaterThan(219);
  });

  it('fetches each tile once and reports how many it needed, at which zoom', async () => {
    const fetchTile = provider(hill);
    const { summary } = await prepare(gpx(), {}, { fetchTile });
    expect(summary.zoom).toBe(12);
    expect(summary.tiles.needed).toBe(fetchTile.mock.calls.length);
    expect(summary.tiles.loaded).toBe(summary.tiles.needed);
    expect(new Set(fetchTile.mock.calls.map(([tile]) => `${tile.z}/${tile.x}/${tile.y}`)).size).toBe(fetchTile.mock.calls.length);
  });

  it('uses the zoom and the tile address it is given', async () => {
    const fetchTile = provider(hill);
    await prepare(gpx(), { zoom: 11, terrain: { tiles: 'http://self.example/{z}/{x}/{y}.webp', tileSize: 512, maxzoom: 14, encoding: 'terrarium', attribution: '' } }, { fetchTile });
    for (const [tile, url] of fetchTile.mock.calls) {
      expect(tile.z).toBe(11);
      expect(url).toBe(`http://self.example/11/${tile.x}/${tile.y}.webp`);
    }
  });

  it('documents its two constants: 20 m between samples, 3 m of hysteresis', () => {
    expect(DEFAULT_SPACING_M).toBe(20);
    expect(DEFAULT_THRESHOLD_M).toBe(3);
  });
});

describe('prepare: what goes wrong', () => {
  it('reports the terrain as unavailable when no tile can be had', async () => {
    const err = await prepare(gpx(), {}, { fetchTile: async () => null }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PrepareError);
    expect((err as PrepareError).code).toBe('terrain_unavailable');
    expect((err as PrepareError).message).toMatch(/terrain/i);
  });

  it('refuses a half-finished answer: one missing tile means no ascent is printed', async () => {
    let first = true;
    const fetchTile = async (tile: TileId): Promise<TileImage | null> => {
      if (first) {
        first = false;
        throw new Error('network down');
      }
      return syntheticTile(tile, hill);
    };
    const route = gpx([{ from: LAT0, to: LAT0 + 0.004 }, { from: LAT0, to: LAT0 + 0.004, lon: 11.9 }]);
    const err = await prepare(route, {}, { fetchTile }).catch((e: unknown) => e);
    expect((err as PrepareError).code).toBe('terrain_unavailable');
    expect((err as PrepareError).message).toMatch(/1 of 2/);
  });

  it('passes a GPX error on as it is', async () => {
    await expect(prepare('<gpx></gpx>', {}, { fetchTile: provider(hill) })).rejects.toBeInstanceOf(GpxError);
    await expect(prepare('not xml', {}, { fetchTile: provider(hill) })).rejects.toBeInstanceOf(GpxError);
  });

  it('says so when the trim leaves nothing, before any tile is fetched', async () => {
    const fetchTile = provider(hill);
    const err = await prepare(gpx(), { trimStartM: 1500, trimEndM: 1500 }, { fetchTile }).catch((e: unknown) => e);
    expect((err as PrepareError).code).toBe('invalid_option');
    expect((err as PrepareError).message).toMatch(/leaves nothing/);
    expect(fetchTile).not.toHaveBeenCalled();
  });

  it('rejects options that make no sense', async () => {
    for (const options of [{ spacingM: 0 }, { spacingM: -5 }, { thresholdM: -1 }, { zoom: 40 }, { trimStartM: Number.NaN }]) {
      const err = await prepare(gpx(), options, { fetchTile: provider(hill) }).catch((e: unknown) => e);
      expect((err as PrepareError).code, JSON.stringify(options)).toBe('invalid_option');
    }
  });

  it('refuses a route that would need more tiles than a CLI should fetch at an explicit zoom', async () => {
    const fetchTile = provider(hill);
    const err = await prepare(gpx(), { zoom: 16, maxTiles: 3 }, { fetchTile }).catch((e: unknown) => e);
    expect((err as PrepareError).code).toBe('invalid_option');
    expect((err as PrepareError).message).toMatch(/tiles/);
    expect(fetchTile).not.toHaveBeenCalled();
  });

  it('refuses a route that needs more tiles than allowed even at the lowest zoom it will use, before fetching anything', async () => {
    const fetchTile = provider(hill);
    // Three pieces 10 degrees of longitude apart: no zoom the command steps down to puts them in one tile.
    const route = gpx([{ from: LAT0, to: LAT0 + 0.004 }, { from: LAT0, to: LAT0 + 0.004, lon: 20 }, { from: LAT0, to: LAT0 + 0.004, lon: 30 }]);
    const err = await prepare(route, { maxTiles: 1 }, { fetchTile }).catch((e: unknown) => e);
    expect((err as PrepareError).code).toBe('invalid_option');
    expect((err as PrepareError).message).toMatch(/needs \d+ tiles.*more than the 1 allowed.*shorter route/);
    expect(fetchTile).not.toHaveBeenCalled();
  });

  it('steps down to a lower zoom when it is not told one and the route needs too many tiles', async () => {
    const fetchTile = provider(hill);
    const route = gpx([{ from: LAT0, to: LAT0 + 0.004 }, { from: LAT0, to: LAT0 + 0.004, lon: 10.3 }]);
    const { summary } = await prepare(route, { maxTiles: 1 }, { fetchTile });
    expect(summary.zoom).toBeLessThan(12);
    expect(summary.tiles.needed).toBe(1);
  });
});

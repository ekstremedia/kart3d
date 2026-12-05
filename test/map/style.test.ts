import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { HILLSHADE_LAYER, TERRAIN_SOURCE, basemapIds, buildStyle } from '../../src/map/style.js';

type AnySource = { type: string; maxzoom?: number; tiles?: string[]; tileSize?: number; encoding?: string; attribution?: string };
type AnyLayer = { id: string; type: string; source?: string; layout?: { visibility?: string } };

const style = (mode: '2d' | '3d' = '3d', basemap = 'topo') => buildStyle(DEFAULT_SOURCES, { basemap, mode });
const sources = (s: ReturnType<typeof style>) => s.sources as Record<string, AnySource>;
const layers = (s: ReturnType<typeof style>) => s.layers as AnyLayer[];

describe('buildStyle', () => {
  it('declares every basemap as a raster source with the configured maxzoom', () => {
    const s = style();
    for (const id of Object.keys(DEFAULT_SOURCES.basemaps)) {
      const src = sources(s)[basemapIds(id).source];
      expect(src?.type).toBe('raster');
      expect(src?.maxzoom).toBe(18);
      expect(src?.tileSize).toBe(256);
      expect(src?.tiles).toEqual([DEFAULT_SOURCES.basemaps[id]?.tiles]);
    }
  });

  it('declares the terrain as a raster-dem terrarium source with maxzoom 16', () => {
    const dem = sources(style())[TERRAIN_SOURCE];
    expect(dem).toMatchObject({ type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: 16, tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'] });
  });

  it('puts no attribution on the sources: the credits are drawn by kart3d and shown on every view', () => {
    for (const src of Object.values(sources(style()))) expect(src.attribution).toBeUndefined();
  });

  it('shows only the chosen basemap', () => {
    const visible = layers(style('3d', 'toporaster')).filter((l) => l.type === 'raster' && l.layout?.visibility === 'visible').map((l) => l.id);
    expect(visible).toEqual([basemapIds('toporaster').layer]);
  });

  it('turns terrain on with exaggeration 1 in 3D, and off in 2D', () => {
    expect(style('3d').terrain).toEqual({ source: TERRAIN_SOURCE, exaggeration: 1 });
    expect(style('2d').terrain).toBeUndefined();
  });

  it('has a hillshade layer from the elevation model, visible in 3D only', () => {
    const h3 = layers(style('3d')).find((l) => l.id === HILLSHADE_LAYER);
    const h2 = layers(style('2d')).find((l) => l.id === HILLSHADE_LAYER);
    expect(h3?.type).toBe('hillshade');
    expect(h3?.layout?.visibility).toBe('visible');
    expect(h2?.layout?.visibility).toBe('none');
  });

  it('has sky and fog for the tilted view', () => {
    expect(style().sky).toMatchObject({ 'sky-color': expect.any(String), 'fog-color': expect.any(String) });
  });

  it('falls back to the first basemap when the one asked for is not configured', () => {
    const s = buildStyle(DEFAULT_SOURCES, { basemap: 'nope', mode: '2d' });
    expect(layers(s).filter((l) => l.type === 'raster' && l.layout?.visibility === 'visible').map((l) => l.id)).toEqual([basemapIds('topo').layer]);
  });
});

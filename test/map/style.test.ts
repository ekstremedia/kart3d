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

  it('asks for nothing but tiles from the configured hosts: no glyphs, no sprite, no text layer, no source by address (a strict host\'s font-src and img-src stay shut)', () => {
    for (const mode of ['2d', '3d'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        const s = buildStyle(DEFAULT_SOURCES, { basemap: 'topo', mode, theme });
        expect(s).not.toHaveProperty('glyphs');
        expect(s).not.toHaveProperty('sprite');
        expect(layers(s).map((l) => l.type).filter((t) => t === 'symbol' || t === 'fill-extrusion')).toEqual([]);
        for (const src of Object.values(sources(s))) {
          expect(src).not.toHaveProperty('url'); // a source by address would be a TileJSON fetched from wherever it says
          expect(src.tiles).toHaveLength(1);
          expect(src.tiles?.[0]).toMatch(/^https:\/\/(cache\.kartverket\.no|tiles\.mapterhorn\.com)\//);
        }
      }
    }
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

  it('is the light map by default: the colours it always had, and a basemap with MapLibre\'s own raster defaults', () => {
    const s = style();
    expect(layers(s)[0]).toMatchObject({ id: 'kart3d-background', paint: { 'background-color': '#dfe6ea' } });
    expect(s.sky).toEqual({ 'sky-color': '#9ec8f0', 'horizon-color': '#e8eef4', 'fog-color': '#e8eef4', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.5 });
    expect(buildStyle(DEFAULT_SOURCES, { basemap: 'topo', mode: '3d', theme: 'light' })).toEqual(s);
  });

  it('is a night sky, a dark background and a dimmed basemap in dark, on every basemap, with the same sources and layers', () => {
    const light = style();
    const dark = buildStyle(DEFAULT_SOURCES, { basemap: 'topo', mode: '3d', theme: 'dark' });
    expect(layers(dark)[0]).toMatchObject({ paint: { 'background-color': '#141a26' } });
    expect((dark.sky as Record<string, unknown>)['sky-color']).toBe('#0b1220');
    for (const id of Object.keys(DEFAULT_SOURCES.basemaps)) {
      const layer = layers(dark).find((l) => l.id === basemapIds(id).layer) as unknown as { paint: Record<string, number> };
      expect(layer.paint['raster-brightness-max']).toBeLessThan(1);
      expect(layer.paint['raster-saturation']).toBeLessThan(0);
    }
    expect(layers(dark).map((l) => l.id)).toEqual(layers(light).map((l) => l.id));
    expect(dark.sources).toEqual(light.sources);
    expect(dark.terrain).toEqual(light.terrain);
  });

  it('has no paint transition, so a theme change shows at once on terrain (MapLibre would draw the old look until the camera moves)', () => {
    expect(style('3d').transition).toEqual({ duration: 0, delay: 0 });
    expect(style('2d').transition).toEqual({ duration: 0, delay: 0 });
  });

  it('falls back to the first basemap when the one asked for is not configured', () => {
    const s = buildStyle(DEFAULT_SOURCES, { basemap: 'nope', mode: '2d' });
    expect(layers(s).filter((l) => l.type === 'raster' && l.layout?.visibility === 'visible').map((l) => l.id)).toEqual([basemapIds('topo').layer]);
  });
});

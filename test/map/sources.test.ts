import { describe, expect, it } from 'vitest';
import {
  BASEMAPS,
  DEFAULT_BASEMAP,
  DEFAULT_SOURCES,
  TERRAIN,
  buildCredits,
  type SourcesConfig,
} from '../../src/map/sources.js';

const BASEMAP_IDS = ['topo', 'toporaster', 'topograatone'] as const;

describe('the defaults are frozen', () => {
  it('BASEMAPS, each basemap, TERRAIN and DEFAULT_SOURCES cannot be changed', () => {
    for (const value of [BASEMAPS, BASEMAPS.topo, BASEMAPS.toporaster, BASEMAPS.topograatone, TERRAIN, DEFAULT_SOURCES]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
    // Test files are ES modules, so strict mode applies and a write to a frozen object throws.
    expect(() => {
      (BASEMAPS.topo as { tiles: string }).tiles = 'https://elsewhere.example/{z}/{x}/{y}.png';
    }).toThrow(TypeError);
    expect(() => {
      (TERRAIN as { tiles: string }).tiles = 'https://elsewhere.example/{z}/{x}/{y}.webp';
    }).toThrow(TypeError);
    expect(() => {
      (BASEMAPS as Record<string, unknown>).mine = {};
    }).toThrow(TypeError);
    expect(BASEMAPS.topo.tiles).toContain('cache.kartverket.no');
    expect(TERRAIN.tiles).toContain('tiles.mapterhorn.com');
  });

  it('a host can still build its own sources from them', () => {
    const own: SourcesConfig = { basemaps: { ...BASEMAPS, mine: { ...BASEMAPS.topo, attribution: 'Mine' } }, terrain: { ...TERRAIN, maxzoom: 14 } };
    expect(own.terrain.maxzoom).toBe(14);
    expect(TERRAIN.maxzoom).toBe(16);
  });
});

describe('basemap sources (Kartverket cache)', () => {
  it('offers topo, toporaster and topograatone, topo first', () => {
    expect(BASEMAP_IDS).toEqual(['topo', 'toporaster', 'topograatone']);
    expect(DEFAULT_BASEMAP).toBe('topo');
  });

  it('uses the cache.kartverket.no WMTS template in {z}/{y}/{x} order', () => {
    for (const id of BASEMAP_IDS) {
      expect(BASEMAPS[id].tiles).toBe(
        `https://cache.kartverket.no/v1/wmts/1.0.0/${id}/default/webmercator/{z}/{y}/{x}.png`,
      );
    }
  });

  it('declares maxzoom 18 and 256 px PNG tiles, because z19 answers 400', () => {
    for (const id of BASEMAP_IDS) {
      expect(BASEMAPS[id].maxzoom).toBe(18);
      expect(BASEMAPS[id].tileSize).toBe(256);
    }
  });

  it('credits Kartverket with a link', () => {
    for (const id of BASEMAP_IDS) {
      expect(BASEMAPS[id].attribution).toBe('<a href="https://www.kartverket.no/">© Kartverket</a>');
    }
  });
});

describe('terrain source (Mapterhorn)', () => {
  it('is the Mapterhorn webp terrarium pyramid, declared with maxzoom 16', () => {
    expect(TERRAIN.tiles).toBe('https://tiles.mapterhorn.com/{z}/{x}/{y}.webp');
    expect(TERRAIN.encoding).toBe('terrarium');
    expect(TERRAIN.tileSize).toBe(512);
    expect(TERRAIN.maxzoom).toBe(16);
  });

  it('has no exaggeration setting: terrain is shown at true height', () => {
    expect('exaggeration' in TERRAIN).toBe(false);
  });

  it('credits Mapterhorn with a link and Kartverket, without a language-bound label', () => {
    expect(TERRAIN.attribution).toBe('<a href="https://mapterhorn.com/attribution">Mapterhorn</a>, © Kartverket');
  });
});

describe('buildCredits', () => {
  it('lists the basemap credit and the terrain credit, whatever layer is on show', () => {
    expect(buildCredits()).toEqual([BASEMAPS.topo.attribution, TERRAIN.attribution]);
    expect(buildCredits(undefined, 'toporaster')).toEqual([BASEMAPS.toporaster.attribution, TERRAIN.attribution]);
  });

  it('puts the host\'s label in front of the terrain credit', () => {
    expect(buildCredits(undefined, 'topo', 'Terreng')[1]).toBe(
      'Terreng: <a href="https://mapterhorn.com/attribution">Mapterhorn</a>, © Kartverket',
    );
    expect(buildCredits(undefined, 'topo', 'Terrain')[1]).toMatch(/^Terrain: /);
  });

  it('escapes the host\'s label: it is text, and only the credit strings of the sources are HTML', () => {
    const label = `<img src=x onerror="alert(1)"> & "Terreng" 'x'`;
    expect(buildCredits(undefined, 'topo', label)[1]).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;Terreng&quot; &#39;x&#39;: <a href="https://mapterhorn.com/attribution">Mapterhorn</a>, © Kartverket',
    );
    // The sources' own credit strings are HTML by contract, whatever they hold.
    const custom: SourcesConfig = { basemaps: { topo: { ...BASEMAPS.topo, attribution: '<b>Mine</b>' } }, terrain: { ...TERRAIN, attribution: '<i>Theirs</i>' } };
    expect(buildCredits(custom, 'topo', '<u>L</u>')).toEqual(['<b>Mine</b>', '&lt;u&gt;L&lt;/u&gt;: <i>Theirs</i>']);
  });

  it('skips the basemap credit for an id that is not its own property (no toString)', () => {
    expect(buildCredits(undefined, 'toString')).toEqual([TERRAIN.attribution]);
  });

  it('uses a replaced source configuration, so a host that swaps sources swaps credits too', () => {
    const custom: SourcesConfig = {
      basemaps: { ...BASEMAPS, topo: { ...BASEMAPS.topo, attribution: 'Mine' } },
      terrain: { ...TERRAIN, attribution: 'Their terrain' },
    };
    expect(buildCredits(custom, 'topo')).toEqual(['Mine', 'Their terrain']);
  });
});

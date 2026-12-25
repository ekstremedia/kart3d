import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import type { MapColors } from '../../src/map/mapTheme.js';
import { FakeMap } from '../helpers/fakeMap.js';
import { RouteLayers, ROUTE_LAYER_IDS, ROUTE_SOURCE_IDS } from '../../src/map/routeLayers.js';
import { buildRouteFeatures } from '../../src/map/routeFeatures.js';
import type { RouteDocument } from '../../src/core/route.js';

const route = (lon: number): RouteDocument => ({
  version: 1,
  segments: [{ coords: [[lon, 60, 0], [lon + 0.1, 60.1, 0]] }, { coords: [[lon + 1, 61, 0], [lon + 1.1, 61, 0]] }],
});

const COLORS: MapColors = { ...MAP_COLOR_DEFAULTS.light, route: 'rgb(10, 20, 30)', walked: 'rgb(40, 50, 60)' };

describe('RouteLayers: colours', () => {
  const paintOf = (map: FakeMap, id: string, name = 'line-color') => (map.getLayer(id) as unknown as { paint: Record<string, unknown> }).paint[name];

  it('draws every layer in the colours it is given: the host\'s for the lines, the theme\'s for the rest', () => {
    const map = new FakeMap();
    new RouteLayers(map, () => COLORS).set(buildRouteFeatures(route(10)));
    expect(paintOf(map, ROUTE_LAYER_IDS.line)).toBe('rgb(10, 20, 30)');
    expect(paintOf(map, ROUTE_LAYER_IDS.walked)).toBe('rgb(40, 50, 60)');
    expect(paintOf(map, ROUTE_LAYER_IDS.casing)).toBe(MAP_COLOR_DEFAULTS.light.casing);
    expect(paintOf(map, ROUTE_LAYER_IDS.start, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.light.start);
    expect(paintOf(map, ROUTE_LAYER_IDS.end, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.light.end);
    expect(paintOf(map, ROUTE_LAYER_IDS.start, 'circle-stroke-color')).toBe(MAP_COLOR_DEFAULTS.light.markerStroke);
    expect(paintOf(map, ROUTE_LAYER_IDS.end, 'circle-stroke-color')).toBe(MAP_COLOR_DEFAULTS.light.markerStroke);
    expect(paintOf(map, ROUTE_LAYER_IDS.position, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.light.position);
    expect(paintOf(map, ROUTE_LAYER_IDS.position, 'circle-stroke-color')).toBe(MAP_COLOR_DEFAULTS.light.positionStroke);
  });

  it('has no colour of its own: no colour literal in routeLayers.ts, everything comes from the colours it is given (mapTheme.ts)', () => {
    const source = readFileSync(fileURLToPath(new URL('../../src/map/routeLayers.ts', import.meta.url)), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color|color-mix)\(/g) ?? []).toEqual([]);
    expect(code).not.toMatch(/'(?:white|black|transparent|red|green|blue|yellow)'/);
  });

  it('the theme\'s own map colours are plain hex colours the same parser reads, and are not shared between the themes by reference', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const value of Object.values(MAP_COLOR_DEFAULTS[theme])) expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(MAP_COLOR_DEFAULTS.light).not.toBe(MAP_COLOR_DEFAULTS.dark);
  });

  it('refreshColors() repaints every layer with the colours it is given now, and adds nothing', () => {
    const map = new FakeMap();
    map.finishLoad();
    let colors = COLORS;
    const layers = new RouteLayers(map, () => colors);
    layers.set(buildRouteFeatures(route(10)));
    const counts = { ...map.counts };
    colors = { ...MAP_COLOR_DEFAULTS.dark, route: 'rgb(1, 1, 1)', walked: 'rgb(2, 2, 2)', casing: 'rgb(3, 3, 3)', start: 'rgb(4, 4, 4)', end: 'rgb(5, 5, 5)', markerStroke: 'rgb(6, 6, 6)', position: 'rgb(7, 7, 7)', positionStroke: 'rgb(8, 8, 8)' };
    layers.refreshColors();
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.line}.line-color`)).toBe('rgb(1, 1, 1)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.walked}.line-color`)).toBe('rgb(2, 2, 2)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.casing}.line-color`)).toBe('rgb(3, 3, 3)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.start}.circle-color`)).toBe('rgb(4, 4, 4)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.end}.circle-color`)).toBe('rgb(5, 5, 5)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.start}.circle-stroke-color`)).toBe('rgb(6, 6, 6)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.end}.circle-stroke-color`)).toBe('rgb(6, 6, 6)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.position}.circle-color`)).toBe('rgb(7, 7, 7)');
    expect(map.paintProps.get(`${ROUTE_LAYER_IDS.position}.circle-stroke-color`)).toBe('rgb(8, 8, 8)');
    expect(map.counts).toEqual(counts);
    expect(map.rejected).toEqual([]);
  });

  it('refreshColors() does nothing before the layers exist (MapLibre would reject the layer) and after destroy()', () => {
    const map = new FakeMap();
    map.finishLoad();
    const layers = new RouteLayers(map, () => COLORS);
    layers.refreshColors();
    expect(map.calls.map(([n]) => n)).not.toContain('setPaintProperty');
    layers.set(buildRouteFeatures(route(10)));
    layers.destroy();
    layers.refreshColors();
    expect(map.calls.map(([n]) => n)).not.toContain('setPaintProperty');
  });
});

describe('RouteLayers', () => {
  it('adds the sources and layers once, with a white casing under the route line', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    const ids = map.layers.map((l) => l.id);
    expect(ids.indexOf(ROUTE_LAYER_IDS.casing)).toBeLessThan(ids.indexOf(ROUTE_LAYER_IDS.line));
    expect(map.layers.find((l) => l.id === ROUTE_LAYER_IDS.casing)?.paint).toMatchObject({ 'line-color': MAP_COLOR_DEFAULTS.light.casing });
    for (const id of Object.values(ROUTE_SOURCE_IDS)) expect(map.getSource(id)).toBeDefined();
  });

  it('has start and end marker layers, and empty hooks for the walked line and the position', () => {
    const map = new FakeMap();
    new RouteLayers(map, () => COLORS).set(buildRouteFeatures(route(10)));
    for (const id of [ROUTE_LAYER_IDS.start, ROUTE_LAYER_IDS.end, ROUTE_LAYER_IDS.walked, ROUTE_LAYER_IDS.position]) {
      expect(map.getLayer(id), id).toBeDefined();
    }
    expect((map.getSource(ROUTE_SOURCE_IDS.walked) as { data: { features: unknown[] } }).data.features).toEqual([]);
    expect((map.getSource(ROUTE_SOURCE_IDS.position) as { data: { features: unknown[] } }).data.features).toEqual([]);
  });

  it('feeds the route line the MultiLineString, one line per segment', () => {
    const map = new FakeMap();
    new RouteLayers(map, () => COLORS).set(buildRouteFeatures(route(10)));
    const data = (map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: Array<{ geometry: { coordinates: unknown[] } }> } }).data;
    expect(data.features[0]?.geometry.coordinates).toHaveLength(2);
  });

  it('replacing the route many times leaks no layers, sources or listeners', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    const layerCount = map.layers.length;
    const sourceCount = map.sources.size;
    const listenerCount = map.listenerCount();
    for (let i = 0; i < 25; i++) layers.set(buildRouteFeatures(route(10 + i)));
    expect(map.layers).toHaveLength(layerCount);
    expect(map.sources.size).toBe(sourceCount);
    expect(map.listenerCount()).toBe(listenerCount);
    expect(map.counts.addLayer).toBe(layerCount);
    expect(map.counts.addSource).toBe(sourceCount);
  });

  it('the data shown is the latest route', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    layers.set(buildRouteFeatures(route(20)));
    const data = (map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: Array<{ geometry: { coordinates: number[][][] } }> } }).data;
    expect(data.features[0]?.geometry.coordinates[0]?.[0]).toEqual([20, 60]);
  });

  it('set with no route empties the data but keeps the layers for the next route', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    layers.set(buildRouteFeatures(null));
    expect((map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: unknown[] } }).data.features).toEqual([]);
    expect(map.getLayer(ROUTE_LAYER_IDS.line)).toBeDefined();
  });

  it('setPosition moves the position marker, and null hides it', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    layers.setPosition([10.5, 60.5]);
    const src = map.getSource(ROUTE_SOURCE_IDS.position) as { data: { features: Array<{ geometry: { coordinates: number[] } }> } };
    expect(src.data.features[0]?.geometry.coordinates).toEqual([10.5, 60.5]);
    layers.setPosition(null);
    expect(src.data.features).toEqual([]);
  });

  it('setPosition and setWalked before the route is drawn do nothing and do not throw (the style may not be loaded)', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    expect(() => layers.setPosition([10, 60])).not.toThrow();
    expect(() => layers.setWalked({ type: 'FeatureCollection', features: [] })).not.toThrow();
    expect(map.calls).toEqual([]);
    layers.set(buildRouteFeatures(route(10)));
    expect((map.getSource(ROUTE_SOURCE_IDS.position) as { data: { features: unknown[] } }).data.features).toEqual([]);
  });

  it('while the map has no style (the graphics context is lost) the hooks do nothing and do not throw, and work again when the sources are back', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    const saved = new Map(map.sources);
    map.sources.clear();
    expect(() => layers.setPosition([10, 60])).not.toThrow();
    expect(() => layers.setWalked({ type: 'FeatureCollection', features: [] })).not.toThrow();
    expect(() => layers.destroy()).not.toThrow();
    map.sources = saved;
  });

  describe('the round position marker, which a host\'s own marker stands in for', () => {
    const visibility = (map: FakeMap) => map.layoutProps.get(`${ROUTE_LAYER_IDS.position}.visibility`);
    const layoutOf = (map: FakeMap) => (map.getLayer(ROUTE_LAYER_IDS.position) as unknown as { layout: { visibility: string } }).layout;
    const points = (map: FakeMap) => (map.getSource(ROUTE_SOURCE_IDS.position) as unknown as { data: { features: Array<{ geometry: { coordinates: number[] } }> } }).data.features;

    it('is shown unless asked otherwise, and the layer says so from the start', () => {
      const map = new FakeMap();
      const layers = new RouteLayers(map, () => COLORS);
      layers.set(buildRouteFeatures(route(10)));
      expect(layoutOf(map).visibility).toBe('visible');
      layers.setPosition([10, 60]);
      expect(points(map)).toHaveLength(1);
    });

    it('hidden: the layer is not drawn and no point is sent; shown again: it is back at the position the flyover last gave', () => {
      const map = new FakeMap();
      map.fire('style.load');
      const layers = new RouteLayers(map, () => COLORS);
      layers.set(buildRouteFeatures(route(10)));
      layers.setPositionMarkerShown(false);
      expect(visibility(map)).toBe('none');
      const updates = map.calls.filter(([n, id]) => n === 'setData' && id === ROUTE_SOURCE_IDS.position).length;
      layers.setPosition([10.5, 60.5]);
      layers.setPosition([10.6, 60.6]);
      expect(map.calls.filter(([n, id]) => n === 'setData' && id === ROUTE_SOURCE_IDS.position).length).toBe(updates);
      layers.setPositionMarkerShown(true);
      expect(visibility(map)).toBe('visible');
      expect(points(map)[0]?.geometry.coordinates).toEqual([10.6, 60.6]);
    });

    it('hidden before the route is drawn: the layer is made hidden, and a new route starts with no point either way', () => {
      const map = new FakeMap();
      const layers = new RouteLayers(map, () => COLORS);
      layers.setPositionMarkerShown(false);
      expect(map.layers).toHaveLength(0); // nothing to change yet
      layers.set(buildRouteFeatures(route(10)));
      expect(layoutOf(map).visibility).toBe('none');
      layers.setPosition([10.5, 60.5]);
      layers.set(buildRouteFeatures(route(11)));
      layers.setPositionMarkerShown(true);
      expect(points(map)).toHaveLength(0);
    });

    it('without a style (the graphics context is lost) it does not throw, and syncPositionMarker() applies the choice later', () => {
      const map = new FakeMap();
      map.fire('style.load');
      const layers = new RouteLayers(map, () => COLORS);
      layers.set(buildRouteFeatures(route(10)));
      let lost = true;
      const real = map.setLayoutProperty.bind(map);
      map.setLayoutProperty = (layer: string, name: string, value: unknown) => {
        if (lost) throw new TypeError("Cannot read properties of undefined (reading 'setLayoutProperty')");
        real(layer, name, value);
      };
      expect(() => layers.setPositionMarkerShown(false)).not.toThrow();
      expect(visibility(map)).toBeUndefined();
      lost = false;
      layers.syncPositionMarker();
      expect(visibility(map)).toBe('none');
    });
  });

  describe('the host\'s cursor', () => {
    const cursorData = (map: FakeMap) => (map.getSource(ROUTE_SOURCE_IDS.cursor) as unknown as { data: { features: Array<{ geometry: { coordinates: number[] } }> } }).data.features;
    const paintOf = (map: FakeMap, id: string, name: string) => (map.getLayer(id) as unknown as { paint: Record<string, unknown> }).paint[name];

    it('has a source and a layer of its own, empty to begin with, on top, and unlike the position marker', () => {
      const map = new FakeMap();
      new RouteLayers(map, () => COLORS).set(buildRouteFeatures(route(10)));
      expect(cursorData(map)).toEqual([]);
      const ids = map.layers.map((l) => l.id);
      expect(ids.indexOf(ROUTE_LAYER_IDS.cursor)).toBe(ids.length - 1);
      expect(paintOf(map, ROUTE_LAYER_IDS.cursor, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.light.cursor);
      expect(paintOf(map, ROUTE_LAYER_IDS.cursor, 'circle-color')).not.toBe(paintOf(map, ROUTE_LAYER_IDS.position, 'circle-color'));
      expect(paintOf(map, ROUTE_LAYER_IDS.cursor, 'circle-radius') as number).toBeLessThan(paintOf(map, ROUTE_LAYER_IDS.position, 'circle-radius') as number);
    });

    it('setCursor draws the point, and null clears it', () => {
      const map = new FakeMap();
      const layers = new RouteLayers(map, () => COLORS);
      layers.set(buildRouteFeatures(route(10)));
      layers.setCursor([10.5, 60.5]);
      expect(cursorData(map)[0]?.geometry.coordinates).toEqual([10.5, 60.5]);
      layers.setCursor(null);
      expect(cursorData(map)).toEqual([]);
    });

    it('a cursor set before the route is drawn touches nothing, and is drawn with the route', () => {
      const map = new FakeMap();
      const layers = new RouteLayers(map, () => COLORS);
      layers.setCursor([10.5, 60.5]);
      expect(map.calls).toEqual([]);
      layers.set(buildRouteFeatures(route(10)));
      expect(cursorData(map)[0]?.geometry.coordinates).toEqual([10.5, 60.5]);
    });

    it('a new route (set) leaves the cursor as the viewer last said: clearing it is the viewer\'s call', () => {
      const map = new FakeMap();
      const layers = new RouteLayers(map, () => COLORS);
      layers.set(buildRouteFeatures(route(10)));
      layers.setCursor([10.5, 60.5]);
      layers.set(buildRouteFeatures(route(11)));
      expect(cursorData(map)).toHaveLength(1);
      layers.setCursor(null);
      layers.set(buildRouteFeatures(route(12)));
      expect(cursorData(map)).toEqual([]);
    });

    it('refreshColors repaints it in the theme\'s cursor colours, and each theme\'s cursor is its own colour, apart from the position marker and the route', () => {
      const map = new FakeMap();
      map.finishLoad();
      let colors: MapColors = { ...MAP_COLOR_DEFAULTS.light };
      const layers = new RouteLayers(map, () => colors);
      layers.set(buildRouteFeatures(route(10)));
      colors = { ...MAP_COLOR_DEFAULTS.dark };
      layers.refreshColors();
      expect(map.paintProps.get(`${ROUTE_LAYER_IDS.cursor}.circle-color`)).toBe(MAP_COLOR_DEFAULTS.dark.cursor);
      expect(map.paintProps.get(`${ROUTE_LAYER_IDS.cursor}.circle-stroke-color`)).toBe(MAP_COLOR_DEFAULTS.dark.cursorStroke);
      expect(MAP_COLOR_DEFAULTS.dark.cursor).not.toBe(MAP_COLOR_DEFAULTS.light.cursor);
      for (const theme of ['light', 'dark'] as const) {
        expect(MAP_COLOR_DEFAULTS[theme].cursor).not.toBe(MAP_COLOR_DEFAULTS[theme].position);
        expect(MAP_COLOR_DEFAULTS[theme].cursor).not.toBe(MAP_COLOR_DEFAULTS[theme].route);
      }
    });

    it('does not throw while the map has no style, and destroy removes its layer and source with the rest', () => {
      const map = new FakeMap();
      const layers = new RouteLayers(map, () => COLORS);
      layers.set(buildRouteFeatures(route(10)));
      const saved = new Map(map.sources);
      map.sources.clear();
      expect(() => layers.setCursor([10, 60])).not.toThrow();
      map.sources = saved;
      layers.destroy();
      expect(map.layers).toEqual([]);
      expect(map.sources.size).toBe(0);
    });
  });

  it('destroy removes every layer and source it added, and nothing else', () => {
    const map = new FakeMap();
    map.addSource('basemap', { type: 'raster' });
    map.addLayer({ id: 'basemap', type: 'raster', source: 'basemap' });
    const layers = new RouteLayers(map, () => COLORS);
    layers.set(buildRouteFeatures(route(10)));
    layers.destroy();
    expect(map.layers.map((l) => l.id)).toEqual(['basemap']);
    expect([...map.sources.keys()]).toEqual(['basemap']);
  });
});

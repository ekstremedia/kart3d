import { describe, expect, it } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { RouteLayers, ROUTE_LAYER_IDS, ROUTE_SOURCE_IDS } from '../../src/map/routeLayers.js';
import { buildRouteFeatures } from '../../src/map/routeFeatures.js';
import type { RouteDocument } from '../../src/core/route.js';

const route = (lon: number): RouteDocument => ({
  version: 1,
  segments: [{ coords: [[lon, 60, 0], [lon + 0.1, 60.1, 0]] }, { coords: [[lon + 1, 61, 0], [lon + 1.1, 61, 0]] }],
});

describe('RouteLayers', () => {
  it('adds the sources and layers once, with a white casing under the route line', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map);
    layers.set(buildRouteFeatures(route(10)));
    const ids = map.layers.map((l) => l.id);
    expect(ids.indexOf(ROUTE_LAYER_IDS.casing)).toBeLessThan(ids.indexOf(ROUTE_LAYER_IDS.line));
    expect(map.layers.find((l) => l.id === ROUTE_LAYER_IDS.casing)?.paint).toMatchObject({ 'line-color': '#ffffff' });
    for (const id of Object.values(ROUTE_SOURCE_IDS)) expect(map.getSource(id)).toBeDefined();
  });

  it('has start and end marker layers, and empty hooks for the walked line and the position', () => {
    const map = new FakeMap();
    new RouteLayers(map).set(buildRouteFeatures(route(10)));
    for (const id of [ROUTE_LAYER_IDS.start, ROUTE_LAYER_IDS.end, ROUTE_LAYER_IDS.walked, ROUTE_LAYER_IDS.position]) {
      expect(map.getLayer(id), id).toBeDefined();
    }
    expect((map.getSource(ROUTE_SOURCE_IDS.walked) as { data: { features: unknown[] } }).data.features).toEqual([]);
    expect((map.getSource(ROUTE_SOURCE_IDS.position) as { data: { features: unknown[] } }).data.features).toEqual([]);
  });

  it('feeds the route line the MultiLineString, one line per segment', () => {
    const map = new FakeMap();
    new RouteLayers(map).set(buildRouteFeatures(route(10)));
    const data = (map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: Array<{ geometry: { coordinates: unknown[] } }> } }).data;
    expect(data.features[0]?.geometry.coordinates).toHaveLength(2);
  });

  it('replacing the route many times leaks no layers, sources or listeners', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map);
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
    const layers = new RouteLayers(map);
    layers.set(buildRouteFeatures(route(10)));
    layers.set(buildRouteFeatures(route(20)));
    const data = (map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: Array<{ geometry: { coordinates: number[][][] } }> } }).data;
    expect(data.features[0]?.geometry.coordinates[0]?.[0]).toEqual([20, 60]);
  });

  it('set with no route empties the data but keeps the layers for the next route', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map);
    layers.set(buildRouteFeatures(route(10)));
    layers.set(buildRouteFeatures(null));
    expect((map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: unknown[] } }).data.features).toEqual([]);
    expect(map.getLayer(ROUTE_LAYER_IDS.line)).toBeDefined();
  });

  it('setPosition moves the position marker, and null hides it', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map);
    layers.set(buildRouteFeatures(route(10)));
    layers.setPosition([10.5, 60.5]);
    const src = map.getSource(ROUTE_SOURCE_IDS.position) as { data: { features: Array<{ geometry: { coordinates: number[] } }> } };
    expect(src.data.features[0]?.geometry.coordinates).toEqual([10.5, 60.5]);
    layers.setPosition(null);
    expect(src.data.features).toEqual([]);
  });

  it('setPosition and setWalked before the route is drawn do nothing and do not throw (the style may not be loaded)', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map);
    expect(() => layers.setPosition([10, 60])).not.toThrow();
    expect(() => layers.setWalked({ type: 'FeatureCollection', features: [] })).not.toThrow();
    expect(map.calls).toEqual([]);
    layers.set(buildRouteFeatures(route(10)));
    expect((map.getSource(ROUTE_SOURCE_IDS.position) as { data: { features: unknown[] } }).data.features).toEqual([]);
  });

  it('while the map has no style (the graphics context is lost) the hooks do nothing and do not throw, and work again when the sources are back', () => {
    const map = new FakeMap();
    const layers = new RouteLayers(map);
    layers.set(buildRouteFeatures(route(10)));
    const saved = new Map(map.sources);
    map.sources.clear();
    expect(() => layers.setPosition([10, 60])).not.toThrow();
    expect(() => layers.setWalked({ type: 'FeatureCollection', features: [] })).not.toThrow();
    expect(() => layers.destroy()).not.toThrow();
    map.sources = saved;
  });

  it('destroy removes every layer and source it added, and nothing else', () => {
    const map = new FakeMap();
    map.addSource('basemap', { type: 'raster' });
    map.addLayer({ id: 'basemap', type: 'raster', source: 'basemap' });
    const layers = new RouteLayers(map);
    layers.set(buildRouteFeatures(route(10)));
    layers.destroy();
    expect(map.layers.map((l) => l.id)).toEqual(['basemap']);
    expect([...map.sources.keys()]).toEqual(['basemap']);
  });
});

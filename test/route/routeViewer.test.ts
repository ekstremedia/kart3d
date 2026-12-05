import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import { ROUTE_LAYER_IDS, ROUTE_SOURCE_IDS } from '../../src/map/routeLayers.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import type { RouteDocument } from '../../src/core/route.js';

const doc = (lon: number): RouteDocument => ({
  version: 1,
  segments: [{ coords: [[lon, 60, 0], [lon + 0.1, 60.1, 0]] }, { coords: [[lon + 1, 61, 0], [lon + 1.1, 61, 0]] }],
});

function setup(options: ConstructorParameters<typeof RouteViewer>[1] = {}) {
  const map = new FakeMap();
  const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, createNavigationControl: () => ({}), mountUi: () => () => {} };
  const viewer = new RouteViewer({} as HTMLElement, options, deps);
  return { map, viewer };
}

const fitCalls = (map: FakeMap) => map.calls.filter(([n]) => n === 'fitBounds');
const lineData = (map: FakeMap) => (map.getSource(ROUTE_SOURCE_IDS.line) as { data: { features: Array<{ geometry: { coordinates: number[][][] } }> } }).data;

describe('RouteViewer: setRoute', () => {
  it('waits for the style, then draws the latest route only, once', () => {
    const { map, viewer } = setup();
    const baseline = map.listenerCount();
    viewer.setRoute(doc(10));
    viewer.setRoute(doc(11));
    viewer.setRoute(doc(12));
    expect(map.sources.size).toBe(0);
    expect(map.listenerCount()).toBe(baseline); // the base viewer already listens to style.load: nothing added per call
    map.finishLoad();
    expect(map.getLayer(ROUTE_LAYER_IDS.line)).toBeDefined();
    expect(lineData(map).features[0]?.geometry.coordinates[0]?.[0]).toEqual([12, 60]);
    expect(map.counts.addSource).toBe(Object.keys(ROUTE_SOURCE_IDS).length);
  });

  it('a route in the options is shown when the style loads, and the view opens fitted on it, still', () => {
    const { map } = setup({ route: doc(10) });
    map.finishLoad();
    expect(lineData(map).features).toHaveLength(1);
    expect(fitCalls(map)).toHaveLength(1);
    expect((fitCalls(map)[0] as unknown as [string, unknown, { duration: number }])[2].duration).toBe(0);
  });

  it('draws a route set after the style has loaded at once', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10));
    expect(lineData(map).features).toHaveLength(1);
  });

  it('replacing the route 30 times leaks no layers, sources or listeners', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10));
    const layers = map.layers.length;
    const sources = map.sources.size;
    const listeners = map.listenerCount();
    for (let i = 0; i < 30; i++) viewer.setRoute(doc(11 + i));
    expect(map.layers).toHaveLength(layers);
    expect(map.sources.size).toBe(sources);
    expect(map.listenerCount()).toBe(listeners);
    expect(map.counts.addLayer).toBe(layers);
    expect(lineData(map).features[0]?.geometry.coordinates[0]?.[0]).toEqual([40, 60]);
  });

  it('the second route is fitted too, without animation', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10));
    viewer.setRoute(doc(20));
    expect(fitCalls(map)).toHaveLength(2);
    const last = fitCalls(map)[1] as unknown as [string, [[number, number], [number, number]], { duration: number }];
    expect(last[1][0]).toEqual([20, 60]);
    expect(last[2].duration).toBe(0);
  });

  it('{ fit: false } keeps the camera where it is', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10), { fit: false });
    expect(fitCalls(map)).toHaveLength(0);
  });

  it('setRoute(null) clears the drawing and forgets the route', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10));
    viewer.setRoute(null);
    expect(lineData(map).features).toEqual([]);
    expect(viewer.getRoute()).toBeNull();
    viewer.fitRoute();
    expect(fitCalls(map)).toHaveLength(1); // only the first, from setRoute
  });

  it('keeps the original document, not a simplified copy', () => {
    const { viewer } = setup({ drawBudget: 3 });
    const original = doc(10);
    viewer.setRoute(original);
    expect(viewer.getRoute()).toBe(original);
  });

  it('draws with the budget it was given', () => {
    const many: RouteDocument = {
      version: 1,
      segments: [{ coords: Array.from({ length: 400 }, (_, i): [number, number, number] => [10 + i * 0.001, 60 + Math.sin(i / 4) * 0.01, 0]) }],
    };
    const { map, viewer } = setup({ drawBudget: 50 });
    map.finishLoad();
    viewer.setRoute(many);
    expect(lineData(map).features[0]?.geometry.coordinates[0]?.length).toBeLessThanOrEqual(50);
  });

  it('rejects a document that is not valid, without touching what is drawn', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10));
    const bad = { version: 1, segments: [] } as RouteDocument;
    expect(() => viewer.setRoute(bad)).toThrow();
    expect(lineData(map).features[0]?.geometry.coordinates[0]?.[0]).toEqual([10, 60]);
  });
});

describe('RouteViewer: bad input never leaks a map', () => {
  const make = (options: ConstructorParameters<typeof RouteViewer>[1]) => {
    const map = new FakeMap();
    const createMap = vi.fn(() => map);
    const mountUi = vi.fn(() => () => {});
    const deps: ViewerDeps = { hasWebGl: () => true, createMap, createNavigationControl: () => ({}), mountUi };
    return { create: () => new RouteViewer({} as HTMLElement, options, deps), createMap, mountUi, map };
  };

  it('an invalid route in the options throws before any map or UI exists', () => {
    const { create, createMap, mountUi } = make({ route: { version: 1, segments: [] } });
    expect(() => create()).toThrow(/segment/i);
    expect(createMap).not.toHaveBeenCalled();
    expect(mountUi).not.toHaveBeenCalled();
  });

  it('a bad draw budget throws a RangeError before any map or UI exists', () => {
    const { create, createMap, mountUi } = make({ drawBudget: 0 });
    expect(() => create()).toThrow(RangeError);
    expect(createMap).not.toHaveBeenCalled();
    expect(mountUi).not.toHaveBeenCalled();
  });

  it('an unknown basemap throws before any map or UI exists', () => {
    const { create, createMap } = make({ basemap: 'nope', route: doc(10) });
    expect(() => create()).toThrow(RangeError);
    expect(createMap).not.toHaveBeenCalled();
  });

  it('a route that fails validation in setRoute leaves the stored route as it was', () => {
    const { viewer } = setup();
    const first = doc(10);
    viewer.setRoute(first);
    expect(() => viewer.setRoute({ version: 1, segments: [] })).toThrow();
    expect(viewer.getRoute()).toBe(first);
    expect(viewer.getBounds()).toEqual([10, 60, 11.1, 61]);
  });
});

describe('RouteViewer: fitRoute', () => {
  it('fits the whole route (original bounds), animated', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10), { fit: false });
    viewer.fitRoute();
    const call = fitCalls(map)[0] as unknown as [string, [[number, number], [number, number]], { duration: number }];
    expect(call[1]).toEqual([[10, 60], [11.1, 61]]);
    expect(call[2].duration).toBeGreaterThan(0);
  });
});

describe('RouteViewer: destroy', () => {
  it('removes the route layers and sources before the map, and leaves no listener', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.setRoute(doc(10));
    viewer.destroy();
    expect(map.counts.removeLayer).toBe(Object.keys(ROUTE_LAYER_IDS).length);
    expect(map.counts.removeSource).toBe(Object.keys(ROUTE_SOURCE_IDS).length);
    const names = map.calls.map(([n]) => n);
    expect(names.lastIndexOf('removeSource')).toBeLessThan(names.indexOf('remove'));
    expect(map.listenersAtRemove).toBe(0);
  });

  it('a route set before the style loaded is dropped by destroy: nothing is drawn afterwards', () => {
    const { map, viewer } = setup();
    viewer.setRoute(doc(10));
    viewer.destroy();
    expect(map.counts.addSource).toBe(0);
    expect(map.listenersAtRemove).toBe(0);
  });

  it('setRoute after destroy does nothing', () => {
    const { map, viewer } = setup();
    viewer.destroy();
    const calls = map.calls.length;
    viewer.setRoute(doc(10));
    viewer.fitRoute();
    expect(map.calls.length).toBe(calls);
  });
});

describe('RouteViewer: without WebGL', () => {
  it('keeps the route but draws nothing, and setRoute does not throw', () => {
    const deps: ViewerDeps = { hasWebGl: () => false, createMap: vi.fn(() => new FakeMap()), createNavigationControl: () => ({}), mountUi: () => () => {} };
    const viewer = new RouteViewer({} as HTMLElement, { route: doc(10) }, deps);
    viewer.setRoute(doc(11));
    viewer.fitRoute();
    expect(viewer.getRoute()?.segments[0]?.coords[0]?.[0]).toBe(11);
    expect(viewer.getState().error?.code).toBe('webgl_missing');
  });
});

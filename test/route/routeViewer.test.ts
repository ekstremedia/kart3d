import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames } from '../helpers/fakeFrames.js';
import { RecordingLayer, fakeMarkerLayerFactory, fakeMercator } from '../helpers/fakeMarkerLayer.js';
import { HOST_MARKER_LAYER_ID } from '../../src/map/hostMarkerLayer.js';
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
  const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {} };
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

describe('RouteViewer: the profile option reaches the interface', () => {
  const profileOption = (options: ConstructorParameters<typeof RouteViewer>[1]) => {
    const mountUi = vi.fn<ViewerDeps['mountUi']>(() => () => {});
    new RouteViewer({} as HTMLElement, options, { hasWebGl: () => true, createMap: () => new FakeMap(), mountUi });
    return mountUi.mock.calls[0]?.[3].profile;
  };

  it('says shown, hidden, or nothing (the interface decides by the container\'s height)', () => {
    expect(profileOption({ profile: true })).toBe(true);
    expect(profileOption({ profile: false })).toBe(false);
    expect(profileOption({})).toBeUndefined();
  });
});

describe('RouteViewer: the route card and profile toggle options reach the interface', () => {
  const mountOptions = (options: ConstructorParameters<typeof RouteViewer>[1]) => {
    const mountUi = vi.fn<ViewerDeps['mountUi']>(() => () => {});
    new RouteViewer({} as HTMLElement, options, { hasWebGl: () => true, createMap: () => new FakeMap(), mountUi });
    return mountUi.mock.calls[0]?.[3];
  };

  it('says off for the card and the toggle when the host turned them off', () => {
    const off = mountOptions({ routeCard: false, profileToggle: false, profile: false });
    expect(off).toMatchObject({ routeCard: false, profileToggle: false, profile: false });
  });

  it('says nothing when the host did not choose, which the interface reads as on', () => {
    const dflt = mountOptions({});
    expect(dflt?.routeCard).toBeUndefined();
    expect(dflt?.profileToggle).toBeUndefined();
  });
});

describe('RouteViewer: the interface hears of a new route (the route card)', () => {
  /** What the viewer handed `mountUi`, with a record of what the interface saw each time it was told. */
  function withInterface(options: ConstructorParameters<typeof RouteViewer>[1] = {}) {
    const map = new FakeMap();
    const seen: Array<{ title: string | undefined; fitsSoFar: number }> = [];
    let off: (() => void) | null = null;
    const mountUi: ViewerDeps['mountUi'] = (self, _element, _strings, ui) => {
      off = ui.onRouteChange(() => seen.push({ title: (self as RouteViewer).getRoute()?.title, fitsSoFar: fitCalls(map).length }));
      return () => {};
    };
    const viewer = new RouteViewer({} as HTMLElement, options, { hasWebGl: () => true, createMap: () => map, mountUi });
    return { map, viewer, seen, off: () => off?.() };
  }

  it('is told after every setRoute, with the new route already readable, and before the camera fits (the fit leaves room for the card)', () => {
    const { map, viewer, seen } = withInterface();
    map.finishLoad();
    viewer.setRoute({ ...doc(10), title: 'En' });
    viewer.setRoute({ ...doc(11), title: 'To' });
    expect(seen).toEqual([{ title: 'En', fitsSoFar: 0 }, { title: 'To', fitsSoFar: 1 }]);
  });

  it('is told when the route is cleared, and of a route given in the options', () => {
    const first = withInterface({ route: { ...doc(10), title: 'Fra start' } });
    expect(first.seen.map((s) => s.title)).toEqual(['Fra start']);
    first.viewer.setRoute(null);
    expect(first.seen.map((s) => s.title)).toEqual(['Fra start', undefined]);
  });

  it('is not told of a route that is rejected, nor after the viewer is gone, and the listener can leave', () => {
    const { viewer, seen, off } = withInterface();
    expect(() => viewer.setRoute({ version: 1, segments: [] })).toThrow();
    expect(seen).toHaveLength(0);
    off();
    viewer.setRoute(doc(10));
    expect(seen).toHaveLength(0);
    const gone = withInterface();
    gone.viewer.destroy();
    gone.viewer.setRoute(doc(10));
    expect(gone.seen).toHaveLength(0);
  });

  it('tells a viewer that has no map too: the card does not need WebGL', () => {
    const seen: Array<string | undefined> = [];
    const mountUi: ViewerDeps['mountUi'] = (self, _e, _s, ui) => {
      ui.onRouteChange(() => seen.push((self as RouteViewer).getRoute()?.title));
      return () => {};
    };
    const viewer = new RouteViewer({} as HTMLElement, {}, { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi });
    viewer.setRoute({ ...doc(10), title: 'Uten kart' });
    expect(seen).toEqual(['Uten kart']);
  });
});

describe('RouteViewer: bad input never leaks a map', () => {
  const make = (options: ConstructorParameters<typeof RouteViewer>[1]) => {
    const map = new FakeMap();
    const createMap = vi.fn(() => map);
    const mountUi = vi.fn(() => () => {});
    const deps: ViewerDeps = { hasWebGl: () => true, createMap, mountUi };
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

// While the context is lost MapLibre makes an empty style for a new source, and while the restored one loads it throws.
describe('RouteViewer: while the graphics context is lost, or the restored style is loading', () => {
  const WINDOWS: Array<[name: string, enter: (map: FakeMap) => () => void]> = [
    ['while the context is lost', (map) => {
      map.loseContext();
      return () => map.restoreContext();
    }],
    ['between the restore and style.load', (map) => {
      map.loseContext();
      map.restoreContext('later');
      return () => map.fire('style.load');
    }],
  ];
  const styled = () => {
    const map = new FakeMap();
    const viewer = new RouteViewer({} as HTMLElement, {}, { hasWebGl: () => true, createMap: (_c, init) => map.useStyle(init.style), mountUi: () => () => {} });
    map.finishLoad();
    return { map, viewer };
  };
  const drawing = (map: FakeMap, from: number) => map.calls.slice(from).filter(([n]) => n === 'addSource' || n === 'addLayer' || n === 'setData');
  const startLon = (map: FakeMap) => lineData(map).features[0]?.geometry.coordinates[0]?.[0]?.[0];

  it.each(WINDOWS)('the first route set %s is drawn when the style loads, once', (_name, enter) => {
    const { map, viewer } = styled();
    const leave = enter(map);
    const before = map.calls.length;
    viewer.setRoute(doc(10));
    viewer.setRoute(doc(11));
    expect(drawing(map, before)).toEqual([]);
    leave();
    expect(startLon(map)).toBe(11);
    expect(map.counts.addSource).toBe(Object.keys(ROUTE_SOURCE_IDS).length);
  });

  it.each(WINDOWS)('a route replaced %s is the one on the map afterwards, and a cleared one is gone', (_name, enter) => {
    const { map, viewer } = styled();
    viewer.setRoute(doc(10));
    let leave = enter(map);
    viewer.setRoute(doc(20));
    leave();
    expect(startLon(map)).toBe(20);
    leave = enter(map);
    viewer.setRoute(null);
    leave();
    expect(lineData(map).features).toEqual([]);
  });

  it.each(WINDOWS)('2D chosen %s: the flyover stays where it was, and the map is flat when the style loads', (_name, enter) => {
    const { map, viewer } = styled();
    viewer.setRoute(doc(10));
    const flyover = viewer.getState().flyover;
    const leave = enter(map);
    expect(() => viewer.setMode('2d')).not.toThrow();
    expect(viewer.getState()).toMatchObject({ mode: '2d', flyover });
    leave();
    expect(map.terrain).toBeNull();
    expect(lineData(map).features).toHaveLength(1);
  });

  const dataOf = (map: FakeMap, id: string) => (map.getSource(id) as { data: { features: unknown[] } }).data.features;

  it.each(WINDOWS)('a route replaced or cleared %s takes the drawn cursor with it', (_name, enter) => {
    const { map, viewer } = styled();
    for (const next of [doc(20), null]) {
      viewer.setRoute(doc(10));
      viewer.setCursor({ distance: 1000 });
      expect(dataOf(map, ROUTE_SOURCE_IDS.cursor)).toHaveLength(1);
      const leave = enter(map);
      viewer.setRoute(next);
      leave();
      expect(viewer.getCursor()).toBeNull();
      expect(dataOf(map, ROUTE_SOURCE_IDS.cursor)).toEqual([]);
    }
  });

  // `seek` does nothing while the context is lost: these are the moments it works and the route or its sources are not there.
  const SEEKS: Array<[name: string, run: (map: FakeMap, viewer: RouteViewer) => void]> = [
    ['before the first style.load', (map, viewer) => {
      viewer.setRoute(doc(10));
      viewer.seek(500);
      map.finishLoad();
    }],
    ['on a new route, between the restore and style.load', (map, viewer) => {
      map.finishLoad();
      map.loseContext();
      map.restoreContext('later');
      viewer.setRoute(doc(10));
      viewer.seek(500);
      map.fire('style.load');
    }],
    ['on the route already drawn, between the restore and style.load', (map, viewer) => {
      map.finishLoad();
      viewer.setRoute(doc(10));
      map.loseContext();
      map.restoreContext('later');
      viewer.seek(500);
      map.fire('style.load');
    }],
  ];

  it.each(SEEKS)('the map shows the place a seek %s put the flyover at', (_name, run) => {
    const map = new FakeMap();
    const viewer = new RouteViewer({} as HTMLElement, {}, { hasWebGl: () => true, createMap: (_c, init) => map.useStyle(init.style), mountUi: () => () => {} });
    run(map, viewer);
    expect(viewer.getFlyover()?.progress_m).toBe(500);
    expect(dataOf(map, ROUTE_SOURCE_IDS.position)).toHaveLength(1);
    expect(dataOf(map, ROUTE_SOURCE_IDS.walked)).toHaveLength(1);
  });

  it.each(WINDOWS)('autoplay: a first route set %s starts once it is drawn, and its marker and walked line are on the map', (_name, enter) => {
    const map = new FakeMap();
    const frames = new FakeFrames();
    const viewer = new RouteViewer({} as HTMLElement, { autoplay: true }, {
      hasWebGl: () => true,
      createMap: (_c, init) => map.useStyle(init.style),
      mountUi: () => () => {},
      frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
      prefersReducedMotion: () => false,
    });
    map.finishLoad();
    const leave = enter(map);
    viewer.setRoute(doc(10));
    expect(viewer.getState().flyover?.playing).toBe(false);
    leave();
    expect(viewer.getState().flyover?.playing).toBe(true);
    frames.run(3000);
    expect(dataOf(map, ROUTE_SOURCE_IDS.position)).toHaveLength(1);
    expect(dataOf(map, ROUTE_SOURCE_IDS.walked)).toHaveLength(1);
  });

  it.each(WINDOWS)('a host\'s layer marker goes on under the cursor when a first route set %s is drawn', (_name, enter) => {
    const map = new FakeMap();
    const viewer = new RouteViewer({} as HTMLElement, { marker: { layer: new RecordingLayer(), showAtStart: true } }, {
      hasWebGl: () => true,
      createMap: (_c, init) => map.useStyle(init.style),
      mountUi: () => () => {},
      createMarkerLayer: fakeMarkerLayerFactory().factory,
      mercator: fakeMercator,
    });
    map.finishLoad();
    const leave = enter(map);
    viewer.setRoute(doc(10));
    expect(map.counts.addLayer).toBe(0); // put off: nothing of the route or the marker goes on a style that is not live
    leave();
    const ids = map.layers.map((l) => l.id);
    expect(ids.indexOf(HOST_MARKER_LAYER_ID)).toBe(ids.indexOf(ROUTE_LAYER_IDS.cursor) - 1);
    expect(map.draw()).toBe(1);
  });
});

describe('RouteViewer: without WebGL', () => {
  it('keeps the route but draws nothing, and setRoute does not throw', () => {
    const deps: ViewerDeps = { hasWebGl: () => false, createMap: vi.fn(() => new FakeMap()), mountUi: () => () => {} };
    const viewer = new RouteViewer({} as HTMLElement, { route: doc(10) }, deps);
    viewer.setRoute(doc(11));
    viewer.fitRoute();
    expect(viewer.getRoute()?.segments[0]?.coords[0]?.[0]).toBe(11);
    expect(viewer.getState().error?.code).toBe('webgl_missing');
  });
});

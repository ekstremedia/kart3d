import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import { ROUTE_LAYER_IDS } from '../../src/map/routeLayers.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import type { MapColors, Theme } from '../../src/map/mapTheme.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import type { RouteDocument } from '../../src/core/route.js';
import type { StyleSpecification } from 'maplibre-gl';

const ROUTE: RouteDocument = { version: 1, segments: [{ coords: [[10, 60, 0], [10.1, 60.1, 0]] }] };

function setup(options: ConstructorParameters<typeof RouteViewer>[1] = {}, extra: Partial<ViewerDeps> = {}) {
  const map = new FakeMap();
  const element = {} as HTMLElement;
  const deps: ViewerDeps = {
    hasWebGl: () => true,
    createMap: (_c, init) => map.useStyle(init.style as StyleSpecification),
    mountUi: () => () => {},
    systemTheme: { current: () => 'light', subscribe: () => () => {} },
    ...extra,
  };
  const viewer = new RouteViewer(element, options, deps);
  return { map, viewer, element };
}

const paint = (map: FakeMap, layer: string) => map.paintProps.get(`${layer}.line-color`);

describe('RouteViewer: the route and the walked line take their colours from the element', () => {
  it('reads them from the element, in the theme on show, when the layers are made', () => {
    const readMapColors = vi.fn((_el: HTMLElement, theme: Theme): MapColors => ({ ...MAP_COLOR_DEFAULTS[theme], route: `rgb(1, 1, ${theme === 'dark' ? 2 : 1})`, walked: 'rgb(9, 9, 9)' }));
    const { map, element } = setup({ route: ROUTE, theme: 'dark' }, { readMapColors });
    expect(readMapColors).not.toHaveBeenCalled(); // no layers yet: nothing to colour
    map.finishLoad();
    expect(readMapColors).toHaveBeenCalledWith(element, 'dark');
    expect(paint(map, ROUTE_LAYER_IDS.line)).toBe('rgb(1, 1, 2)');
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe('rgb(9, 9, 9)');
  });

  it("without a reader uses the theme's own defaults, in both themes", () => {
    for (const theme of ['light', 'dark'] as const) {
      const { map } = setup({ route: ROUTE, theme });
      map.finishLoad();
      expect(paint(map, ROUTE_LAYER_IDS.line)).toBe(MAP_COLOR_DEFAULTS[theme].route);
      expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe(MAP_COLOR_DEFAULTS[theme].walked);
    }
  });

  it('reads them again on every theme change, and on setTheme with the value on show (the host\'s palette changed)', () => {
    let palette = 'rgb(1, 2, 3)';
    const readMapColors = vi.fn((): MapColors => ({ ...MAP_COLOR_DEFAULTS.light, route: palette, walked: palette }));
    const { map, viewer } = setup({ route: ROUTE, theme: 'light' }, { readMapColors });
    map.finishLoad();
    expect(paint(map, ROUTE_LAYER_IDS.line)).toBe('rgb(1, 2, 3)');
    palette = 'rgb(4, 5, 6)';
    viewer.setTheme('light');
    expect(paint(map, ROUTE_LAYER_IDS.line)).toBe('rgb(4, 5, 6)');
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe('rgb(4, 5, 6)');
    palette = 'rgb(7, 8, 9)';
    viewer.setTheme('dark');
    expect(readMapColors).toHaveBeenLastCalledWith({}, 'dark');
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe('rgb(7, 8, 9)');
    expect(map.rejected).toEqual([]);
  });

  it('follows the system theme too, when it is auto', () => {
    let dark = false;
    let notify = () => {};
    const { map } = setup(
      { route: ROUTE },
      { systemTheme: { current: () => (dark ? 'dark' : 'light'), subscribe: (l) => ((notify = l), () => {}) } },
    );
    map.finishLoad();
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe(MAP_COLOR_DEFAULTS.light.walked);
    dark = true;
    notify();
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe(MAP_COLOR_DEFAULTS.dark.walked);
  });

  it('sets no layer paint before a route has been drawn, and the first drawing takes the colours then', () => {
    const { map, viewer } = setup({ theme: 'light' });
    map.finishLoad();
    viewer.setTheme('dark');
    expect(map.calls.filter(([n, layer]) => n === 'setPaintProperty' && String(layer).startsWith('kart3d-route'))).toEqual([]);
    viewer.setRoute(ROUTE);
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe(MAP_COLOR_DEFAULTS.dark.walked);
  });

  it('survives a lost graphics context: a theme set meanwhile reaches the route layers on restore', () => {
    const { map, viewer } = setup({ route: ROUTE, theme: 'light' });
    map.finishLoad();
    map.loseContext();
    viewer.setTheme('dark');
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe(MAP_COLOR_DEFAULTS.light.walked); // the map has no style: nothing reached it
    map.restoreContext();
    expect(paint(map, ROUTE_LAYER_IDS.walked)).toBe(MAP_COLOR_DEFAULTS.dark.walked);
    expect(map.rejected).toEqual([]);
  });

  it('leaks no layers, sources or listeners over many theme changes', () => {
    const { map, viewer } = setup({ route: ROUTE, theme: 'light' });
    map.finishLoad();
    const before = { layers: map.layers.length, sources: map.sources.size, listeners: map.listenerCount(), counts: { ...map.counts } };
    for (let i = 0; i < 20; i++) viewer.setTheme(i % 2 ? 'light' : 'dark');
    expect({ layers: map.layers.length, sources: map.sources.size, listeners: map.listenerCount(), counts: { ...map.counts } }).toEqual(before);
  });
});

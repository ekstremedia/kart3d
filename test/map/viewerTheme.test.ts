import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeTimers } from '../helpers/fakeTimers.js';
import { MapViewer, type ViewerDeps, type ViewerState } from '../../src/map/viewer.js';
import { basemapIds } from '../../src/map/style.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import type { SourcesConfig } from '../../src/map/sources.js';
import { MAP_COLOR_DEFAULTS, MAP_THEMES } from '../../src/map/mapTheme.js';
import type { StyleSpecification } from 'maplibre-gl';

/** A system setting the test flips by hand, like the `prefers-color-scheme` media query. */
class FakeSystem {
  value: 'light' | 'dark' = 'light';
  listeners = new Set<() => void>();
  current = (): 'light' | 'dark' => this.value;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  flip(value: 'light' | 'dark'): void {
    this.value = value;
    for (const l of [...this.listeners]) l();
  }
}

function setup(options: { theme?: unknown; hasWebGl?: boolean; sources?: SourcesConfig } = {}) {
  const map = new FakeMap();
  const system = new FakeSystem();
  const createMap = vi.fn((_container: unknown, init: { style: StyleSpecification }) => map.useStyle(init.style));
  const mountUi = vi.fn((_viewer: unknown, _el: unknown, _strings: unknown, ui: { onThemeRefresh(listener: () => void): () => void }) => {
    const off = ui.onThemeRefresh(() => refreshes.push(viewer.getState().theme));
    return () => off();
  });
  const refreshes: string[] = [];
  const deps: ViewerDeps = {
    hasWebGl: () => options.hasWebGl ?? true,
    createMap,
    mountUi: mountUi as unknown as ViewerDeps['mountUi'],
    timers: new FakeTimers(),
    systemTheme: { current: system.current, subscribe: system.subscribe },
  };
  const viewer = new MapViewer({} as HTMLElement, { theme: options.theme as never, ...(options.sources ? { sources: options.sources } : {}) }, deps);
  const states: ViewerState[] = [];
  viewer.on('state', (s) => states.push(s));
  const initialStyle = () => (createMap.mock.calls[0] as unknown as [unknown, { style: StyleSpecification }])[1].style;
  return { map, viewer, system, states, refreshes, mountUi, createMap, initialStyle };
}

const BASEMAP_LAYERS = Object.keys(DEFAULT_SOURCES.basemaps).map((id) => basemapIds(id).layer);

describe('MapViewer theme: the option', () => {
  it('is auto by default and follows the system setting at the start', () => {
    expect(setup().viewer.getState().theme).toBe('light');
    const dark = (() => {
      const map = new FakeMap();
      const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, systemTheme: { current: () => 'dark', subscribe: () => () => {} } };
      return new MapViewer({} as HTMLElement, {}, deps);
    })();
    expect(dark.getState().theme).toBe('dark');
  });

  it("'light' and 'dark' are taken as they are, whatever the system says", () => {
    const light = setup({ theme: 'light' });
    light.system.value = 'dark';
    expect(light.viewer.getState().theme).toBe('light');
    expect(setup({ theme: 'dark' }).viewer.getState().theme).toBe('dark');
  });

  it.each(['purple', '', null, 7, 'DARK'])('treats the unknown value %j as auto', (value) => {
    const s = setup({ theme: value as never });
    expect(s.viewer.getState().theme).toBe('light');
    s.system.flip('dark');
    expect(s.viewer.getState().theme).toBe('dark');
  });

  it('builds the first style in the resolved theme, so a dark map never flashes light', () => {
    const light = setup({ theme: 'light' }).initialStyle();
    const dark = setup({ theme: 'dark' }).initialStyle();
    expect(light.layers[0]).toMatchObject({ id: 'kart3d-background', paint: { 'background-color': '#dfe6ea' } });
    expect(dark.layers[0]).toMatchObject({ id: 'kart3d-background', paint: { 'background-color': '#141a26' } });
    expect(dark.sky).toMatchObject({ 'sky-color': '#0b1220', 'horizon-color': '#2a3550', 'fog-color': '#1b2233' });
    for (const id of BASEMAP_LAYERS) {
      expect(dark.layers.find((l) => l.id === id)).toMatchObject({ paint: { 'raster-brightness-max': 0.62, 'raster-saturation': -0.25, 'raster-contrast': 0.08 } });
      expect(light.layers.find((l) => l.id === id)).toMatchObject({ paint: { 'raster-brightness-max': 1, 'raster-saturation': 0, 'raster-contrast': 0 } });
    }
  });
});

describe('MapViewer theme: setTheme', () => {
  it('changes the state, once, and does not touch the style', () => {
    const { viewer, map, states } = setup({ theme: 'light' });
    map.finishLoad();
    states.length = 0;
    const adds = { ...map.counts };
    viewer.setTheme('dark');
    expect(viewer.getState().theme).toBe('dark');
    expect(states.map((s) => s.theme)).toEqual(['dark']);
    expect(map.counts).toEqual(adds);
    expect(map.calls.map(([name]) => name)).not.toContain('setStyle');
  });

  it('with the value on show fires no state event but tells the interface to read its colours again', () => {
    const { viewer, map, states, refreshes } = setup({ theme: 'dark' });
    map.finishLoad();
    states.length = 0;
    viewer.setTheme('dark');
    viewer.setTheme('dark');
    expect(states).toEqual([]);
    expect(refreshes).toEqual(['dark', 'dark']);
  });

  it('tells the interface after the state has changed, so it reads the new theme', () => {
    const { viewer, map, refreshes } = setup({ theme: 'light' });
    map.finishLoad();
    viewer.setTheme('dark');
    expect(refreshes).toEqual(['dark']);
  });

  it('does nothing after destroy()', () => {
    const { viewer, map, states, refreshes } = setup({ theme: 'light' });
    map.finishLoad();
    viewer.destroy();
    states.length = 0;
    refreshes.length = 0;
    viewer.setTheme('dark');
    expect(viewer.getState().theme).toBe('light');
    expect(states).toEqual([]);
    expect(refreshes).toEqual([]);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('with no WebGL still updates the state and the interface, and makes no map', () => {
    const { viewer, states, refreshes, createMap } = setup({ theme: 'light', hasWebGl: false });
    viewer.setTheme('dark');
    expect(createMap).not.toHaveBeenCalled();
    expect(viewer.getState()).toMatchObject({ theme: 'dark', error: { code: 'webgl_missing' } });
    expect(states.map((s) => s.theme)).toEqual(['dark']);
    expect(refreshes).toEqual(['dark']);
  });
});

describe("MapViewer theme: 'auto' follows the system", () => {
  it('changes the theme when the system does, one state event each, and not otherwise', () => {
    const { viewer, system, states, refreshes } = setup();
    system.flip('dark');
    expect(viewer.getState().theme).toBe('dark');
    system.flip('dark'); // the system said the same again
    system.flip('light');
    expect(states.map((s) => s.theme)).toEqual(['dark', 'light']);
    expect(refreshes).toEqual(['dark', 'dark', 'light']);
  });

  it('listens only while the setting is auto', () => {
    const { viewer, system } = setup();
    expect(system.listeners.size).toBe(1);
    viewer.setTheme('dark');
    expect(system.listeners.size).toBe(0);
    system.flip('light');
    expect(viewer.getState().theme).toBe('dark');
    viewer.setTheme('auto');
    expect(system.listeners.size).toBe(1);
    expect(viewer.getState().theme).toBe('light'); // the system's own
  });

  it('setTheme(auto) again and again leaves exactly one subscription', () => {
    const { viewer, system } = setup();
    expect(system.listeners.size).toBe(1);
    viewer.setTheme('auto');
    viewer.setTheme('auto');
    expect(system.listeners.size).toBe(1);
    viewer.setTheme('dark');
    viewer.setTheme('auto');
    viewer.setTheme('auto');
    expect(system.listeners.size).toBe(1);
    system.flip('dark');
    expect(viewer.getState().theme).toBe('dark');
  });

  it('never listens when the host fixed the theme', () => {
    expect(setup({ theme: 'dark' }).system.listeners.size).toBe(0);
  });

  it('stops listening on destroy(), and a late system change does nothing', () => {
    const { viewer, system, states, map } = setup();
    map.finishLoad();
    viewer.destroy();
    expect(system.listeners.size).toBe(0);
    states.length = 0;
    system.flip('dark');
    expect(states).toEqual([]);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('works with no WebGL too', () => {
    const { viewer, system } = setup({ hasWebGl: false });
    system.flip('dark');
    expect(viewer.getState().theme).toBe('dark');
  });
});

describe('MapViewer theme: the map follows', () => {
  const paint = (map: FakeMap, layer: string, name: string) => map.paintProps.get(`${layer}.${name}`);

  it('paints the night sky, the dark background and a dimmed basemap on EVERY basemap, the hidden ones too', () => {
    const { viewer, map } = setup({ theme: 'light' });
    map.finishLoad();
    viewer.setTheme('dark');
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#141a26');
    expect(map.sky).toEqual({
      'sky-color': '#0b1220',
      'horizon-color': '#2a3550',
      'fog-color': '#1b2233',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.5,
    });
    expect(BASEMAP_LAYERS.length).toBeGreaterThan(1);
    for (const id of BASEMAP_LAYERS) {
      expect(paint(map, id, 'raster-brightness-max')).toBe(0.62);
      expect(paint(map, id, 'raster-saturation')).toBe(-0.25);
      expect(paint(map, id, 'raster-contrast')).toBe(0.08);
    }
  });

  it('restores the original light look exactly when the theme goes back', () => {
    const { viewer, map, initialStyle } = setup({ theme: 'light' });
    const original = initialStyle();
    map.finishLoad();
    viewer.setTheme('dark');
    viewer.setTheme('light');
    expect(map.sky).toEqual(original.sky);
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#dfe6ea');
    for (const id of BASEMAP_LAYERS) {
      const layer = original.layers.find((l) => l.id === id) as unknown as { paint: Record<string, number> };
      for (const [name, value] of Object.entries(layer.paint)) expect(paint(map, id, name), `${id} ${name}`).toBe(value);
    }
  });

  it('asks for no tile again: it adds, removes and reloads nothing', () => {
    const { viewer, map } = setup({ theme: 'light' });
    map.finishLoad();
    const before = map.calls.length;
    viewer.setTheme('dark');
    viewer.setTheme('light');
    const names = new Set(map.calls.slice(before).map(([name]) => name));
    expect([...names].sort()).toEqual(['setPaintProperty', 'setSky']);
  });

  it('survives a basemap switch and a 2D/3D switch: nothing resets the paint, and the switches change only layout', () => {
    const { viewer, map } = setup({ theme: 'dark' });
    map.finishLoad();
    const applied = map.calls.filter(([name]) => name === 'setPaintProperty' || name === 'setSky').length;
    viewer.setBasemap('toporaster');
    viewer.setMode('2d');
    viewer.setMode('3d');
    expect(map.calls.filter(([name]) => name === 'setPaintProperty' || name === 'setSky').length).toBe(applied);
    for (const id of BASEMAP_LAYERS) expect(paint(map, id, 'raster-brightness-max')).toBe(0.62);
  });

  it('applies nothing before the style has loaded (MapLibre would throw), then the latest theme after style.load', () => {
    const { viewer, map } = setup({ theme: 'light' });
    expect(() => viewer.setTheme('dark')).not.toThrow();
    expect(map.calls.filter(([name]) => name === 'setPaintProperty' || name === 'setSky')).toEqual([]);
    map.finishLoad();
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#141a26');
    expect(map.sky).toMatchObject({ 'sky-color': '#0b1220' });
  });

  it('applies the theme again after every style.load', () => {
    const { map } = setup({ theme: 'dark' });
    map.finishLoad();
    map.paintProps.clear();
    map.sky = undefined;
    map.fire('style.load');
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#141a26');
    expect(map.sky).toMatchObject({ 'sky-color': '#0b1220' });
  });

  it('keeps dark through a lost and restored graphics context, and a theme set meanwhile is applied on restore', () => {
    const { viewer, map } = setup({ theme: 'dark' });
    map.finishLoad();
    map.loseContext();
    const calls = map.calls.length;
    viewer.setTheme('light'); // the map has no style: nothing may be sent to it
    expect(map.calls.slice(calls).filter(([name]) => name === 'setPaintProperty' || name === 'setSky')).toEqual([]);
    expect(viewer.getState().theme).toBe('light');
    map.restoreContext();
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#dfe6ea');
    expect(map.sky).toMatchObject({ 'sky-color': '#9ec8f0' });
    expect(map.rejected).toEqual([]);
  });

  it('raises no error event on the map in either theme', () => {
    const { viewer, map } = setup({ theme: 'light' });
    map.finishLoad();
    viewer.setTheme('dark');
    viewer.setTheme('light');
    expect(map.rejected).toEqual([]);
    expect(viewer.getState().error).toBeUndefined();
  });

  it('applies nothing and calls nothing when there is no map, and the state still changes', () => {
    const { viewer, map, createMap, states } = setup({ hasWebGl: false });
    expect(() => viewer.setTheme('dark')).not.toThrow();
    expect(createMap).not.toHaveBeenCalled();
    expect(map.calls).toEqual([]); // the map the test holds was never given to the viewer, and nothing reached any other
    expect(viewer.getState().theme).toBe('dark');
    expect(states.map((s) => s.theme)).toEqual(['dark']);
  });

  it('never calls setSky while the graphics context is lost: MapLibre would make a new, empty style for it (and fire style.load)', () => {
    const { viewer, map } = setup({ theme: 'dark' });
    map.finishLoad();
    map.loseContext();
    const sent = map.calls.length;
    viewer.setTheme('light');
    viewer.setTheme('auto');
    viewer.setTheme('dark');
    viewer.setTheme('dark'); // the same value re-reads the variables: still nothing may be sent
    expect(map.skyCallsWhileLost).toBe(0);
    expect(map.calls.slice(sent).filter(([name]) => name === 'setSky' || name === 'setPaintProperty')).toEqual([]);
    map.restoreContext();
    expect(map.skyCallsWhileLost).toBe(0);
    expect(map.layers.length).toBeGreaterThan(0); // the style was never replaced by an empty one
    expect(map.sky).toMatchObject({ 'sky-color': '#0b1220' });
  });

  it('the fake models the trap the guard is for: a setSky while lost makes an empty style and fires style.load', () => {
    const map = new FakeMap();
    map.finishLoad();
    map.loseContext();
    let loads = 0;
    map.on('style.load', () => loads++);
    map.setSky({ 'sky-color': '#123456' });
    expect(map.skyCallsWhileLost).toBe(1);
    expect(loads).toBe(1);
    expect(map.layers).toEqual([]);
  });

  it('applies the theme set between webglcontextrestored and style.load on style.load, and throws nothing before it', () => {
    const { viewer, map } = setup({ theme: 'dark' });
    map.finishLoad();
    map.loseContext();
    map.restoreContext('later'); // restored, the style is still loading: a paint call would throw "Style is not done loading."
    const sent = map.calls.length;
    expect(() => viewer.setTheme('light')).not.toThrow();
    expect(map.calls.slice(sent).filter(([name]) => name === 'setPaintProperty' || name === 'setSky')).toEqual([]);
    expect(viewer.getState()).toMatchObject({ theme: 'light' });
    expect(viewer.getState().error).toBeUndefined(); // webglcontextrestored cleared the message
    map.fire('style.load');
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#dfe6ea');
    expect(map.sky).toMatchObject({ 'sky-color': '#9ec8f0' });
    expect(map.rejected).toEqual([]);
  });

  it('is the same when style.load comes before webglcontextrestored', () => {
    const { viewer, map } = setup({ theme: 'dark' });
    map.finishLoad();
    map.loseContext();
    viewer.setTheme('light');
    map.restoreContext('before');
    expect(paint(map, 'kart3d-background', 'background-color')).toBe('#dfe6ea');
    expect(map.sky).toMatchObject({ 'sky-color': '#9ec8f0' });
    expect(map.rejected).toEqual([]);
  });

  it('hands MapLibre a copy of the sky: changing what it kept changes nothing in MAP_THEMES', () => {
    const before = JSON.stringify(MAP_THEMES);
    const { viewer, map } = setup({ theme: 'light' });
    map.finishLoad();
    viewer.setTheme('dark');
    const given = map.calls.filter(([name]) => name === 'setSky').at(-1)?.[1] as Record<string, unknown>;
    expect(given).toEqual(MAP_THEMES.dark.sky);
    expect(given).not.toBe(MAP_THEMES.dark.sky);
    given['sky-color'] = 'rebelliousred';
    (map.sky as Record<string, unknown>)['fog-color'] = 'rebelliousred';
    expect(JSON.stringify(MAP_THEMES)).toBe(before);
    viewer.setTheme('light');
    viewer.setTheme('dark');
    expect(map.sky).toMatchObject({ 'sky-color': '#0b1220', 'fog-color': '#1b2233' });
  });

  it('keeps the theme tables frozen all the way down', () => {
    for (const table of [MAP_THEMES, MAP_COLOR_DEFAULTS]) {
      expect(Object.isFrozen(table)).toBe(true);
      for (const theme of Object.values(table)) {
        expect(Object.isFrozen(theme)).toBe(true);
        for (const value of Object.values(theme)) if (typeof value === 'object') expect(Object.isFrozen(value)).toBe(true);
      }
    }
  });
});

describe('MapViewer theme: a basemap that keeps its own look in the dark theme (keepInDark)', () => {
  const OWN = 'kart3d-basemap-night';
  const DIMMED = { 'raster-brightness-max': 0.62, 'raster-saturation': -0.25, 'raster-contrast': 0.08 };
  const DEFAULTS = { 'raster-brightness-max': 1, 'raster-saturation': 0, 'raster-contrast': 0 };
  const sources: SourcesConfig = {
    ...DEFAULT_SOURCES,
    basemaps: {
      ...DEFAULT_SOURCES.basemaps,
      night: { tiles: 'https://tiles.example/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 18, attribution: 'Example', keepInDark: true },
      dayOnly: { tiles: 'https://tiles.example/day/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 18, attribution: 'Example', keepInDark: false },
    },
  };
  const paints = (map: FakeMap, layer: string) => ({
    'raster-brightness-max': map.paintProps.get(`${layer}.raster-brightness-max`),
    'raster-saturation': map.paintProps.get(`${layer}.raster-saturation`),
    'raster-contrast': map.paintProps.get(`${layer}.raster-contrast`),
  });

  it('the first style in dark: the source with the field has MapLibre\'s own paint, one without it (or with false) is dimmed', () => {
    const style = setup({ theme: 'dark', sources }).initialStyle();
    const paintOf = (id: string) => (style.layers.find((l) => l.id === id) as unknown as { paint: Record<string, number> }).paint;
    expect(paintOf(OWN)).toEqual(DEFAULTS);
    expect(paintOf('kart3d-basemap-topo')).toEqual(DIMMED);
    expect(paintOf('kart3d-basemap-dayOnly')).toEqual(DIMMED);
  });

  it('in the light theme nothing differs: every basemap has the defaults', () => {
    const style = setup({ theme: 'light', sources }).initialStyle();
    for (const id of ['kart3d-basemap-topo', OWN, 'kart3d-basemap-dayOnly']) {
      expect((style.layers.find((l) => l.id === id) as unknown as { paint: unknown }).paint).toEqual(DEFAULTS);
    }
  });

  it('a theme switch applies it, both ways, to every basemap the hidden ones too', () => {
    const { viewer, map } = setup({ theme: 'light', sources });
    map.finishLoad();
    viewer.setTheme('dark');
    expect(paints(map, OWN)).toEqual(DEFAULTS);
    expect(paints(map, 'kart3d-basemap-topo')).toEqual(DIMMED);
    expect(paints(map, 'kart3d-basemap-dayOnly')).toEqual(DIMMED);
    viewer.setTheme('light');
    expect(paints(map, OWN)).toEqual(DEFAULTS);
    expect(paints(map, 'kart3d-basemap-topo')).toEqual(DEFAULTS);
    viewer.setTheme('dark');
    expect(paints(map, OWN)).toEqual(DEFAULTS);
    expect(paints(map, 'kart3d-basemap-topo')).toEqual(DIMMED);
    expect(map.rejected).toEqual([]);
  });

  it('a basemap switch in dark shows each layer with its own paint, and changes no paint', () => {
    const { viewer, map } = setup({ theme: 'dark', sources });
    map.finishLoad();
    const applied = map.calls.filter(([name]) => name === 'setPaintProperty').length;
    viewer.setBasemap('night');
    expect(map.layoutProps.get(`${OWN}.visibility`)).toBe('visible');
    expect(map.layoutProps.get('kart3d-basemap-topo.visibility')).toBe('none');
    expect(paints(map, OWN)).toEqual(DEFAULTS);
    viewer.setBasemap('topo');
    expect(map.layoutProps.get(`${OWN}.visibility`)).toBe('none');
    expect(paints(map, 'kart3d-basemap-topo')).toEqual(DIMMED);
    expect(map.calls.filter(([name]) => name === 'setPaintProperty').length).toBe(applied);
  });

  it('the theme follows the system with the field too, and a lost style that is made again has it', () => {
    const { viewer, map, system } = setup({ theme: 'auto', sources });
    map.finishLoad();
    system.flip('dark');
    expect(paints(map, OWN)).toEqual(DEFAULTS);
    expect(paints(map, 'kart3d-basemap-topo')).toEqual(DIMMED);
    viewer.setBasemap('night');
    map.loseContext();
    map.restoreContext();
    expect(paints(map, OWN)).toEqual(DEFAULTS);
  });

  it('the three shipped basemaps do not carry it: they are dimmed in dark, as before', () => {
    for (const source of Object.values(DEFAULT_SOURCES.basemaps)) expect(source.keepInDark).toBeUndefined();
  });
});

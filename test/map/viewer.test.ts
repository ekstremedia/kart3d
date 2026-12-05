import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeTimers } from '../helpers/fakeTimers.js';
import { MapViewer, DEFAULT_PITCH, type ViewerDeps, type ViewerState } from '../../src/map/viewer.js';
import { HILLSHADE_LAYER, TERRAIN_SOURCE, basemapIds } from '../../src/map/style.js';
import { nb } from '../../src/ui/strings.js';

function setup(overrides: Partial<ViewerDeps> = {}, options: ConstructorParameters<typeof MapViewer>[1] = {}) {
  const map = new FakeMap();
  const createMap = vi.fn(() => map);
  const unmount = vi.fn();
  const mountUi = vi.fn(() => unmount);
  const timers = new FakeTimers();
  const createNavigationControl = vi.fn(() => ({ nav: true }));
  const deps: ViewerDeps = { hasWebGl: () => true, createMap, createNavigationControl, mountUi, timers, ...overrides };
  const element = {} as HTMLElement;
  const viewer = new MapViewer(element, options, deps);
  const states: ViewerState[] = [];
  viewer.on('state', (s) => states.push(s));
  return { map, viewer, createMap, createNavigationControl, mountUi, unmount, states, element, timers };
}

const terrainError = (map: FakeMap, n = 1) => {
  for (let i = 0; i < n; i++) map.fire('error', { sourceId: TERRAIN_SOURCE, error: new Error('Failed to fetch') });
};
const basemapError = (map: FakeMap, id = 'topo', n = 1) => {
  for (let i = 0; i < n; i++) map.fire('error', { sourceId: basemapIds(id).source, error: new Error('Failed to fetch') });
};

describe('MapViewer: start', () => {
  it('opens in 3D on the Kartverket topo map with terrain loading and no error', () => {
    const { viewer } = setup();
    expect(viewer.getState()).toEqual({ basemap: 'topo', mode: '3d', terrain: 'loading', ready: false });
  });

  it('builds a tilted 3D map: terrain in the style, pitch ~60, maxPitch 85, centre clamped to ground', () => {
    const { createMap } = setup();
    const init = (createMap.mock.calls[0] as unknown as [unknown, Record<string, unknown>])[1];
    expect(init.pitch).toBe(DEFAULT_PITCH);
    expect(init.maxPitch).toBe(85);
    expect(init.centerClampedToGround).toBe(true);
    expect((init.style as { terrain?: unknown }).terrain).toEqual({ source: TERRAIN_SOURCE, exaggeration: 1 });
  });

  it('honours basemap and mode options: a 2D start is flat with no terrain and maxPitch 0', () => {
    const { createMap, viewer } = setup({}, { basemap: 'toporaster', mode: '2d' });
    const init = (createMap.mock.calls[0] as unknown as [unknown, Record<string, unknown>])[1];
    expect(init.pitch).toBe(0);
    expect(init.maxPitch).toBe(0);
    expect((init.style as { terrain?: unknown }).terrain).toBeUndefined();
    expect(viewer.getState()).toMatchObject({ basemap: 'toporaster', mode: '2d', terrain: 'off' });
  });

  it('is ready when the map has loaded, and says so', () => {
    const { map, viewer, states } = setup();
    map.finishLoad();
    expect(viewer.getState().ready).toBe(true);
    expect(states.at(-1)?.ready).toBe(true);
  });

  it('mounts the UI with the viewer, the Norwegian strings and the controls flag', () => {
    const { mountUi, viewer } = setup({}, { controls: false, strings: { fitRoute: 'Zoom' } });
    expect(mountUi).toHaveBeenCalledOnce();
    const args = mountUi.mock.calls[0] as unknown as [MapViewer, HTMLElement, typeof nb, { controls: boolean }];
    expect(args[0]).toBe(viewer);
    expect(args[2]).toEqual({ ...nb, fitRoute: 'Zoom' });
    expect(args[3]).toEqual({ controls: false });
  });

  it('controls default to on', () => {
    const { mountUi } = setup();
    expect((mountUi.mock.calls[0] as unknown as unknown[])[3]).toEqual({ controls: true });
  });
});

describe('MapViewer: WebGL missing', () => {
  it('makes no map, never claims 3D, and says why', () => {
    const { viewer, createMap, mountUi } = setup({ hasWebGl: () => false });
    expect(createMap).not.toHaveBeenCalled();
    expect(viewer.getState()).toEqual({
      basemap: 'topo',
      mode: '2d',
      terrain: 'unavailable',
      ready: false,
      error: { code: 'webgl_missing', message: nb.webglMissing },
    });
    expect(mountUi).toHaveBeenCalledOnce();
  });

  it('every method is a harmless no-op, and destroy still unmounts the UI', () => {
    const { viewer, unmount } = setup({ hasWebGl: () => false });
    viewer.setMode('3d');
    viewer.setBasemap('toporaster');
    viewer.fit([10, 60, 11, 61]);
    expect(viewer.getState().mode).toBe('2d');
    viewer.destroy();
    expect(unmount).toHaveBeenCalledOnce();
  });

  it('a map that throws while being created (context lost at birth) takes the same path', () => {
    const { viewer } = setup({
      createMap: () => {
        throw new Error('Failed to initialize WebGL');
      },
    });
    expect(viewer.getState().error?.code).toBe('webgl_missing');
    expect(viewer.getState().mode).toBe('2d');
  });
});

describe('MapViewer: 2D and 3D', () => {
  it('2D: terrain off, hillshade hidden, flat, bearing kept, and tilting disabled once the flattening ends', () => {
    const { map, viewer, states } = setup();
    map.bearing = 33;
    viewer.setMode('2d');
    expect(map.terrain).toBeNull();
    expect(map.layoutProps.get(`${HILLSHADE_LAYER}.visibility`)).toBe('none');
    expect(map.pitch).toBe(0);
    expect(map.bearing).toBe(33);
    expect(states.at(-1)).toMatchObject({ mode: '2d', terrain: 'off' });
    expect(map.maxPitch).toBe(85); // still animating: not clamped yet
    map.fire('moveend');
    expect(map.maxPitch).toBe(0);
  });

  it('3D: terrain on at exaggeration 1, hillshade visible, tilted ~60, maxPitch 85', () => {
    const { map, viewer } = setup({}, { mode: '2d' });
    viewer.setMode('3d');
    expect(map.terrain).toEqual({ source: TERRAIN_SOURCE, exaggeration: 1 });
    expect(map.layoutProps.get(`${HILLSHADE_LAYER}.visibility`)).toBe('visible');
    expect(map.maxPitch).toBe(85);
    expect(map.pitch).toBe(DEFAULT_PITCH);
    expect(viewer.getState()).toMatchObject({ mode: '3d', terrain: 'loading' });
  });

  it('going back to 3D before the flattening ended cancels the pending clamp', () => {
    const { map, viewer } = setup();
    const baseline = map.listenerCount();
    viewer.setMode('2d');
    viewer.setMode('3d');
    map.fire('moveend');
    expect(map.maxPitch).toBe(85);
    expect(map.listenerCount()).toBe(baseline);
  });

  it('setting the mode it already has changes and emits nothing', () => {
    const { map, viewer, states } = setup();
    const before = map.calls.length;
    viewer.setMode('3d');
    expect(map.calls.length).toBe(before);
    expect(states).toHaveLength(0);
  });
});

describe('MapViewer: terrain failure', () => {
  it('one or two failed terrain tiles are not a failure', () => {
    const { map, viewer } = setup();
    terrainError(map, 2);
    expect(viewer.getState().terrain).toBe('loading');
    expect(viewer.getState().mode).toBe('3d');
  });

  it('three failures in a row: terrain unavailable, the map falls back to flat 2D and stays usable', () => {
    const { map, viewer, states } = setup();
    terrainError(map, 3);
    const s = viewer.getState();
    expect(s.terrain).toBe('unavailable');
    expect(s.mode).toBe('2d');
    expect(s.error).toBeUndefined();
    expect(map.terrain).toBeNull();
    expect(map.pitch).toBe(0);
    expect(states.at(-1)?.terrain).toBe('unavailable');
    viewer.setBasemap('toporaster');
    expect(viewer.getState().basemap).toBe('toporaster');
  });

  it('never announces 3D with unavailable terrain, not even for a moment', () => {
    const { map, states } = setup();
    terrainError(map, 3);
    expect(states.filter((st) => st.mode === '3d' && st.terrain === 'unavailable')).toEqual([]);
    expect(states.at(-1)).toMatchObject({ mode: '2d', terrain: 'unavailable' });
  });

  it('a tile arriving marks the terrain ok', () => {
    const { map, viewer } = setup();
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: {} });
    expect(viewer.getState().terrain).toBe('ok');
  });

  it('errors from other sources never count against the terrain', () => {
    const { map, viewer } = setup();
    map.fire('error', { sourceId: 'kart3d-route', error: new Error('x') });
    map.fire('error', { error: new Error('no source at all') });
    map.fire('error', { sourceId: TERRAIN_SOURCE.replace('terrain', 'other'), error: new Error('x') });
    expect(viewer.getState().terrain).toBe('loading');
    expect(viewer.getState().error).toBeUndefined();
  });

  it('asking for 3D again after a failure retries the terrain, and fails back to 2D if it fails again', () => {
    const { map, viewer } = setup();
    terrainError(map, 3);
    viewer.setMode('3d');
    expect(viewer.getState()).toMatchObject({ mode: '3d', terrain: 'loading' });
    expect(map.terrain).toEqual({ source: TERRAIN_SOURCE, exaggeration: 1 });
    terrainError(map, 3);
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'unavailable' });
  });

  it('a later success after a failure while still in 3D clears the failure (a blip)', () => {
    const { map, viewer } = setup();
    terrainError(map, 2);
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: {} });
    terrainError(map, 2);
    expect(viewer.getState().terrain).toBe('ok');
    expect(viewer.getState().mode).toBe('3d');
  });
});

describe('MapViewer: basemap', () => {
  it('shows only the chosen basemap layer', () => {
    const { map, viewer, states } = setup();
    viewer.setBasemap('topograatone');
    expect(map.layoutProps.get(`${basemapIds('topograatone').layer}.visibility`)).toBe('visible');
    expect(map.layoutProps.get(`${basemapIds('topo').layer}.visibility`)).toBe('none');
    expect(map.layoutProps.get(`${basemapIds('toporaster').layer}.visibility`)).toBe('none');
    expect(states.at(-1)?.basemap).toBe('topograatone');
  });

  it('refuses a basemap that is not configured', () => {
    const { viewer } = setup();
    expect(() => viewer.setBasemap('osm')).toThrow(RangeError);
  });

  it('three failing tiles in a row put a visible tile error in the state, and a tile clears it', () => {
    const { map, viewer } = setup();
    basemapError(map, 'topo', 3);
    expect(viewer.getState().error).toEqual({ code: 'tiles_failed', message: nb.tilesFailed });
    map.fire('sourcedata', { sourceId: basemapIds('topo').source, tile: {} });
    expect(viewer.getState().error).toBeUndefined();
  });

  it('switching basemap forgets the old basemap failures', () => {
    const { map, viewer } = setup();
    basemapError(map, 'topo', 3);
    viewer.setBasemap('toporaster');
    expect(viewer.getState().error).toBeUndefined();
  });

  it('a basemap tile error does not touch the terrain state', () => {
    const { map, viewer } = setup();
    basemapError(map, 'topo', 5);
    expect(viewer.getState().terrain).toBe('loading');
  });
});

describe('MapViewer: state events', () => {
  it('emits only when something changed, with a copy the host cannot use to change the viewer', () => {
    const { viewer, states } = setup();
    viewer.setBasemap('topo');
    expect(states).toHaveLength(0);
    viewer.setBasemap('toporaster');
    expect(states).toHaveLength(1);
    const s = states[0] as ViewerState;
    s.basemap = 'hacked';
    expect(viewer.getState().basemap).toBe('toporaster');
  });
});

describe('MapViewer: fit and destroy', () => {
  it('fit() fits the bounds with padding, max zoom, the mode pitch and north up', () => {
    const { map, viewer } = setup();
    viewer.fit([10, 60, 11, 61]);
    const call = map.calls.find(([n]) => n === 'fitBounds') as unknown as [string, unknown, Record<string, unknown>];
    expect(call[1]).toEqual([[10, 60], [11, 61]]);
    expect(call[2]).toMatchObject({ pitch: DEFAULT_PITCH, bearing: 0, maxZoom: 17 });
    viewer.setMode('2d');
    map.calls.length = 0;
    viewer.fit([10, 60, 11, 61], { animate: false });
    const flat = map.calls.find(([n]) => n === 'fitBounds') as unknown as [string, unknown, Record<string, unknown>];
    expect(flat[2]).toMatchObject({ pitch: 0, duration: 0 });
  });

  it('destroy removes every listener it added before removing the map, once', () => {
    const { map, viewer, unmount } = setup();
    viewer.destroy();
    expect(map.listenersAtRemove).toBe(0);
    expect(map.calls.filter(([n]) => n === 'remove')).toHaveLength(1);
    expect(unmount).toHaveBeenCalledOnce();
    viewer.destroy();
    expect(map.calls.filter(([n]) => n === 'remove')).toHaveLength(1);
  });

  it('after destroy the viewer ignores calls and tells no one', () => {
    const { map, viewer, states } = setup();
    viewer.destroy();
    const calls = map.calls.length;
    viewer.setMode('2d');
    viewer.setBasemap('toporaster');
    expect(map.calls.length).toBe(calls);
    expect(states).toHaveLength(0);
  });

  it('destroy with a flattening still pending leaves no listener behind', () => {
    const { map, viewer } = setup();
    viewer.setMode('2d');
    viewer.destroy();
    expect(map.listenersAtRemove).toBe(0);
  });
});

describe('MapViewer: an errored tile is not a success (404)', () => {
  it('a terrain tile that arrives with state "errored" does not mark the terrain ok', () => {
    const { map, viewer } = setup();
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'errored' } });
    expect(viewer.getState().terrain).toBe('loading');
  });

  it('and it does not reset the failure count either', () => {
    const { map, viewer } = setup();
    terrainError(map, 2);
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'errored' } });
    terrainError(map, 1);
    expect(viewer.getState()).toMatchObject({ terrain: 'unavailable', mode: '2d' });
  });

  it('an errored basemap tile does not clear a tile error', () => {
    const { map, viewer } = setup();
    basemapError(map, 'topo', 3);
    map.fire('sourcedata', { sourceId: basemapIds('topo').source, tile: { state: 'errored' } });
    expect(viewer.getState().error?.code).toBe('tiles_failed');
  });

  it('a loaded tile still counts', () => {
    const { map, viewer } = setup();
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'loaded' } });
    expect(viewer.getState().terrain).toBe('ok');
  });
});

describe('MapViewer: the starting basemap is checked before anything is made', () => {
  it('an unknown basemap option throws a RangeError and makes no map', () => {
    const map = new FakeMap();
    const createMap = vi.fn(() => map);
    const mountUi = vi.fn(() => () => {});
    const deps: ViewerDeps = { hasWebGl: () => true, createMap, createNavigationControl: () => ({}), mountUi };
    expect(() => new MapViewer({} as HTMLElement, { basemap: 'osm' }, deps)).toThrow(RangeError);
    expect(createMap).not.toHaveBeenCalled();
    expect(mountUi).not.toHaveBeenCalled();
  });

  it.each(['toString', 'constructor', '__proto__', 'hasOwnProperty'])('rejects the inherited name %s, in the constructor and in setBasemap', (name) => {
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => new FakeMap(), createNavigationControl: () => ({}), mountUi: () => () => {} };
    expect(() => new MapViewer({} as HTMLElement, { basemap: name }, deps)).toThrow(RangeError);
    const { viewer } = setup();
    expect(() => viewer.setBasemap(name)).toThrow(RangeError);
  });

  it('custom sources without a topo and no basemap option: a RangeError, not a crash later', () => {
    const { basemaps, terrain } = { basemaps: { mine: { tiles: 'https://x/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 17, attribution: 'x' } }, terrain: setup().viewer.getSources().terrain };
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => new FakeMap(), createNavigationControl: () => ({}), mountUi: () => () => {} };
    expect(() => new MapViewer({} as HTMLElement, { sources: { basemaps, terrain } }, deps)).toThrow(RangeError);
    const viewer = new MapViewer({} as HTMLElement, { sources: { basemaps, terrain }, basemap: 'mine' }, deps);
    expect(viewer.getState().basemap).toBe('mine');
  });

  it('is checked even when WebGL is missing', () => {
    const deps: ViewerDeps = { hasWebGl: () => false, createMap: () => new FakeMap(), createNavigationControl: () => ({}), mountUi: () => () => {} };
    expect(() => new MapViewer({} as HTMLElement, { basemap: 'osm' }, deps)).toThrow(RangeError);
  });
});

describe('MapViewer: the navigation control', () => {
  it('is added bottom-right with controls on', () => {
    const { map, createNavigationControl } = setup();
    expect(createNavigationControl).toHaveBeenCalledOnce();
    expect(map.controls).toEqual([{ control: { nav: true }, position: 'bottom-right' }]);
  });

  it('is left out with controls: false', () => {
    const { map, createNavigationControl } = setup({}, { controls: false });
    expect(createNavigationControl).not.toHaveBeenCalled();
    expect(map.controls).toEqual([]);
  });
});

describe('MapViewer: fit padding is clamped to the container', () => {
  const padding = (map: FakeMap): number => {
    const call = map.calls.find(([n]) => n === 'fitBounds') as unknown as [string, unknown, { padding?: number }];
    return call[2].padding as number;
  };

  it('keeps 60 px in a big container', () => {
    const { map, viewer } = setup();
    viewer.fit([10, 60, 11, 61]);
    expect(padding(map)).toBe(60);
  });

  it('shrinks to a quarter of the shorter side in a small container', () => {
    const { map, viewer } = setup();
    map.containerSize = { clientWidth: 300, clientHeight: 100 };
    viewer.fit([10, 60, 11, 61]);
    expect(padding(map)).toBe(25);
  });

  it('is 0, never negative, in a container with no size (hidden)', () => {
    const { map, viewer } = setup();
    map.containerSize = { clientWidth: 0, clientHeight: 0 };
    viewer.fit([10, 60, 11, 61], { padding: -5 });
    expect(padding(map)).toBe(0);
  });

  it('a padding asked for is clamped the same way', () => {
    const { map, viewer } = setup();
    map.containerSize = { clientWidth: 400, clientHeight: 400 };
    viewer.fit([10, 60, 11, 61], { padding: 500 });
    expect(padding(map)).toBe(100);
  });
});

describe('MapViewer: terrain exaggeration is always 1', () => {
  const crooked = (): ConstructorParameters<typeof MapViewer>[1] => {
    const base = setup().viewer.getSources();
    return { sources: { ...base, terrain: { ...base.terrain, exaggeration: 1.5 } as typeof base.terrain } };
  };

  it('in the style the map starts with', () => {
    const { createMap } = setup({}, crooked());
    const init = (createMap.mock.calls[0] as unknown as [unknown, { style: { terrain?: { exaggeration: number } } }])[1];
    expect(init.style.terrain?.exaggeration).toBe(1);
  });

  it('when 3D is switched on later', () => {
    const { map, viewer } = setup({}, { ...crooked(), mode: '2d' });
    viewer.setMode('3d');
    expect(map.terrain).toEqual({ source: TERRAIN_SOURCE, exaggeration: 1 });
  });
});

describe('MapViewer: terrain state "off", and a loading that does not invent failures', () => {
  it('is off in 2D, loading in 3D, ok when a tile arrives, and off again in 2D', () => {
    const { map, viewer } = setup({}, { mode: '2d' });
    expect(viewer.getState().terrain).toBe('off');
    viewer.setMode('3d');
    expect(viewer.getState().terrain).toBe('loading');
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'loaded' } });
    expect(viewer.getState().terrain).toBe('ok');
    viewer.setMode('2d');
    expect(viewer.getState().terrain).toBe('off');
  });

  it('back in 3D after a success it is ok at once (cached tiles raise no new event)', () => {
    const { map, viewer } = setup();
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'loaded' } });
    viewer.setMode('2d');
    viewer.setMode('3d');
    expect(viewer.getState().terrain).toBe('ok');
  });

  it('in 2D, stray terrain tile events change nothing', () => {
    const { map, viewer } = setup({}, { mode: '2d' });
    terrainError(map, 5);
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'loaded' } });
    expect(viewer.getState().terrain).toBe('off');
  });

  it('after a failure and the fall back to 2D it stays unavailable, not off', () => {
    const { map, viewer } = setup();
    terrainError(map, 3);
    expect(viewer.getState().terrain).toBe('unavailable');
    viewer.setMode('2d');
    expect(viewer.getState().terrain).toBe('unavailable');
  });

  it('3D with some failed tile events and nothing settling for 15 s: unavailable, 2D', () => {
    const { map, viewer, timers } = setup();
    terrainError(map, 1);
    timers.advance(14_999);
    expect(viewer.getState().terrain).toBe('loading');
    timers.advance(2);
    expect(viewer.getState()).toMatchObject({ terrain: 'unavailable', mode: '2d' });
    expect(map.terrain).toBeNull();
  });

  it('3D with no events at all for 15 s: still loading, nothing invented', () => {
    const { viewer, timers } = setup();
    timers.advance(60_000);
    expect(viewer.getState()).toMatchObject({ terrain: 'loading', mode: '3d' });
  });

  it('the 15 s count restarts when the view changes', () => {
    const { map, viewer, timers } = setup();
    terrainError(map, 1);
    timers.advance(10_000);
    map.fire('moveend');
    timers.advance(10_000);
    expect(viewer.getState().terrain).toBe('loading');
    timers.advance(5_001);
    expect(viewer.getState().terrain).toBe('unavailable');
  });

  it('a tile settling stops the clock', () => {
    const { map, viewer, timers } = setup();
    terrainError(map, 1);
    map.fire('sourcedata', { sourceId: TERRAIN_SOURCE, tile: { state: 'loaded' } });
    expect(timers.pending()).toBe(0);
    timers.advance(60_000);
    expect(viewer.getState().terrain).toBe('ok');
  });

  it('switching to 2D stops the clock, and destroy leaves no timer', () => {
    const { viewer, timers } = setup();
    expect(timers.pending()).toBe(1);
    viewer.setMode('2d');
    expect(timers.pending()).toBe(0);
    viewer.setMode('3d');
    expect(timers.pending()).toBe(1);
    viewer.destroy();
    expect(timers.pending()).toBe(0);
  });

  it('a 2D start has no clock', () => {
    const { timers } = setup({}, { mode: '2d' });
    expect(timers.pending()).toBe(0);
  });
});

describe('MapViewer: a lost WebGL context', () => {
  it('says so plainly, in the state, and says nothing once the context is back', () => {
    const { map, viewer, states } = setup();
    map.fire('webglcontextlost');
    expect(viewer.getState().error).toEqual({ code: 'webgl_lost', message: nb.webglLost });
    expect(states.at(-1)?.error?.code).toBe('webgl_lost');
    map.fire('webglcontextrestored');
    expect(viewer.getState().error).toBeUndefined();
  });

  it('does not throw, and does not hide a tile error that came before', () => {
    const { map, viewer } = setup();
    basemapError(map, 'topo', 3);
    expect(viewer.getState().error?.code).toBe('tiles_failed');
    expect(() => map.fire('webglcontextlost')).not.toThrow();
    expect(viewer.getState().error?.code).toBe('webgl_lost');
    map.fire('webglcontextrestored');
    expect(viewer.getState().error).toBeUndefined();
  });

  it('after destroy the events are no longer listened to', () => {
    const { map, viewer } = setup();
    viewer.destroy();
    expect(map.listenersAtRemove).toBe(0);
  });
});

describe('MapViewer: shared defaults stay shared and unchanged', () => {
  it('a host that tries to change the default sources cannot, so the next viewer is unaffected', () => {
    const first = setup().viewer.getSources();
    expect(() => {
      (first.basemaps.topo as { tiles: string }).tiles = 'https://elsewhere.example/{z}/{y}/{x}.png';
    }).toThrow(TypeError);
    const second = setup().viewer.getSources();
    expect(second.basemaps.topo?.tiles).toContain('cache.kartverket.no');
  });

  it('strings are the viewer\'s own copy: changing them leaves the next viewer and the shipped words alone', () => {
    const first = setup().viewer.getStrings();
    first.play = 'Changed';
    expect(setup().viewer.getStrings().play).toBe(nb.play);
    expect(nb.play).toBe('Spill av');
  });
});

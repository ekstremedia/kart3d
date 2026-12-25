import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeTimers } from '../helpers/fakeTimers.js';
import { MapViewer, DEFAULT_PITCH, type MountOptions, type ViewerDeps, type ViewerState } from '../../src/map/viewer.js';
import { HILLSHADE_LAYER, TERRAIN_SOURCE, basemapIds } from '../../src/map/style.js';
import { nb } from '../../src/ui/strings.js';

function setup(overrides: Partial<ViewerDeps> = {}, options: ConstructorParameters<typeof MapViewer>[1] = {}) {
  const map = new FakeMap();
  const createMap = vi.fn(() => map);
  const unmount = vi.fn();
  const mountUi = vi.fn(() => unmount);
  const timers = new FakeTimers();
  const deps: ViewerDeps = { hasWebGl: () => true, createMap, mountUi, timers, ...overrides };
  const element = {} as HTMLElement;
  const viewer = new MapViewer(element, options, deps);
  const states: ViewerState[] = [];
  viewer.on('state', (s) => states.push(s));
  return { map, viewer, createMap, mountUi, unmount, states, element, timers };
}

/** What the viewer handed `mountUi` besides itself (the interface's camera and coverage hooks). */
const uiOptions = (mountUi: ReturnType<typeof setup>['mountUi']): MountOptions => (mountUi.mock.calls[0] as unknown as [unknown, unknown, unknown, MountOptions])[3];

const terrainError = (map: FakeMap, n = 1) => {
  for (let i = 0; i < n; i++) map.fire('error', { sourceId: TERRAIN_SOURCE, error: new Error('Failed to fetch') });
};
const basemapError = (map: FakeMap, id = 'topo', n = 1) => {
  for (let i = 0; i < n; i++) map.fire('error', { sourceId: basemapIds(id).source, error: new Error('Failed to fetch') });
};

describe('MapViewer: start', () => {
  it('opens in 3D on the Kartverket topo map with terrain loading and no error', () => {
    const { viewer } = setup();
    expect(viewer.getState()).toEqual({ basemap: 'topo', mode: '3d', theme: 'light', terrain: 'loading', ready: false });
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
    expect(args[3]).toEqual({ controls: false, fullscreen: true, camera: expect.any(Object), coverage: expect.any(Function), onThemeRefresh: expect.any(Function), onRouteChange: expect.any(Function) });
  });

  it('controls default to on', () => {
    const { mountUi } = setup();
    expect(uiOptions(mountUi).controls).toBe(true);
  });

  it('the full-screen button is on by default, and the fullscreen option turns it off', () => {
    expect(uiOptions(setup().mountUi).fullscreen).toBe(true);
    expect(uiOptions(setup({}, { fullscreen: false }).mountUi).fullscreen).toBe(false);
  });
});

describe('MapViewer: WebGL missing', () => {
  it('makes no map, never claims 3D, and says why', () => {
    const { viewer, createMap, mountUi } = setup({ hasWebGl: () => false });
    expect(createMap).not.toHaveBeenCalled();
    expect(viewer.getState()).toEqual({
      basemap: 'topo',
      mode: '2d',
      theme: 'light',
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
    map.fire('style.load');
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
    map.fire('style.load');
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
    map.fire('style.load');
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
    map.fire('style.load');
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
    const deps: ViewerDeps = { hasWebGl: () => true, createMap, mountUi };
    expect(() => new MapViewer({} as HTMLElement, { basemap: 'osm' }, deps)).toThrow(RangeError);
    expect(createMap).not.toHaveBeenCalled();
    expect(mountUi).not.toHaveBeenCalled();
  });

  it.each(['toString', 'constructor', '__proto__', 'hasOwnProperty'])('rejects the inherited name %s, in the constructor and in setBasemap', (name) => {
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => new FakeMap(), mountUi: () => () => {} };
    expect(() => new MapViewer({} as HTMLElement, { basemap: name }, deps)).toThrow(RangeError);
    const { viewer } = setup();
    expect(() => viewer.setBasemap(name)).toThrow(RangeError);
  });

  it('custom sources without a topo and no basemap option: a RangeError, not a crash later', () => {
    const { basemaps, terrain } = { basemaps: { mine: { tiles: 'https://x/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 17, attribution: 'x' } }, terrain: setup().viewer.getSources().terrain };
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => new FakeMap(), mountUi: () => () => {} };
    expect(() => new MapViewer({} as HTMLElement, { sources: { basemaps, terrain } }, deps)).toThrow(RangeError);
    const viewer = new MapViewer({} as HTMLElement, { sources: { basemaps, terrain }, basemap: 'mine' }, deps);
    expect(viewer.getState().basemap).toBe('mine');
  });

  it('is checked even when WebGL is missing', () => {
    const deps: ViewerDeps = { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi: () => () => {} };
    expect(() => new MapViewer({} as HTMLElement, { basemap: 'osm' }, deps)).toThrow(RangeError);
  });
});

describe('MapViewer: the camera the interface is given (zoom and compass of the rail)', () => {
  const click = { type: 'click' };

  it('zooms one level in or out, as the user\'s own move (the move carries the event that asked)', () => {
    const { map, mountUi } = setup();
    const { camera } = uiOptions(mountUi);
    const starts: unknown[] = [];
    map.on('movestart', (e: { originalEvent?: unknown }) => starts.push(e.originalEvent));
    map.zoom = 9;
    camera.zoomIn(click);
    expect(map.zoom).toBe(10);
    camera.zoomOut(click);
    camera.zoomOut(click);
    expect(map.zoom).toBe(8);
    expect(starts).toEqual([click, click, click]);
  });

  it('turns north up and keeps the tilt', () => {
    const { map, mountUi } = setup();
    const { camera } = uiOptions(mountUi);
    map.bearing = 70;
    map.pitch = 55;
    camera.resetNorth(click);
    expect(map.bearing).toBe(0);
    expect(map.pitch).toBe(55);
  });

  it('says the bearing, and tells a listener when it changes (the flyover\'s own turns too), until it lets go', () => {
    const { map, mountUi } = setup();
    const { camera } = uiOptions(mountUi);
    expect(camera.bearing()).toBe(0);
    const heard: number[] = [];
    const off = camera.onBearing((b) => heard.push(b));
    map.jumpTo({ bearing: 40 });
    map.jumpTo({ bearing: 40 }); // no change, no event (as on the real map)
    map.easeTo({ bearing: 10 });
    expect(heard).toEqual([40, 10]);
    expect(camera.bearing()).toBe(10);
    off();
    map.jumpTo({ bearing: 90 });
    expect(heard).toEqual([40, 10]);
    expect(map.listeners.has('rotate')).toBe(false); // the listener is gone from the map, not just ignored
  });

  it('reaches the map during a lost graphics context, throws nothing, and the real map starts the move and finishes it when the context is back', () => {
    const { map, mountUi } = setup();
    const { camera } = uiOptions(mountUi);
    const seen: string[] = [];
    for (const type of ['movestart', 'zoomstart', 'rotatestart', 'move', 'zoomend', 'rotateend', 'moveend']) map.on(type, () => seen.push(type));
    map.zoom = 9;
    map.bearing = 20;
    map.loseContext();
    expect(() => {
      camera.zoomIn(click);
    }).not.toThrow();
    expect(map.zoom).toBe(9);
    expect(seen).toEqual(['movestart', 'zoomstart']); // started, not finished
    seen.length = 0;
    expect(() => camera.resetNorth(click)).not.toThrow();
    expect(map.bearing).toBe(20);
    expect(seen).toEqual(['movestart', 'rotatestart']);
  });

  it('finishes a zoom and a turn that began in a lost context when the context is back', () => {
    const { map, mountUi } = setup();
    const { camera } = uiOptions(mountUi);
    const seen: string[] = [];
    for (const type of ['move', 'zoomend', 'rotateend', 'moveend']) map.on(type, () => seen.push(type));
    map.zoom = 9;
    map.loseContext();
    camera.zoomIn(click);
    map.restoreContext();
    expect(map.zoom).toBe(10);
    expect(seen).toEqual(['move', 'zoomend', 'moveend']);
    seen.length = 0;
    map.bearing = 20;
    map.loseContext();
    camera.resetNorth(click);
    expect(map.bearing).toBe(20);
    map.restoreContext();
    expect(map.bearing).toBe(0);
    expect(seen).toEqual(['move', 'rotateend', 'moveend']);
  });

  it('turning north with the bearing already 0 is a move that changes nothing: no rotate events, as on the real map', () => {
    const { map, mountUi } = setup();
    const { camera } = uiOptions(mountUi);
    const seen: string[] = [];
    for (const type of ['movestart', 'rotatestart', 'move', 'rotateend', 'moveend']) map.on(type, () => seen.push(type));
    camera.resetNorth(click);
    expect(seen).toEqual(['movestart', 'move', 'moveend']);
  });

  it('is inert without a map (no WebGL) and after destroy', () => {
    const mountUi = vi.fn(() => () => {});
    const none = new MapViewer({} as HTMLElement, {}, { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi });
    const camera = (mountUi.mock.calls[0] as unknown as [unknown, unknown, unknown, MountOptions])[3].camera;
    expect(() => {
      camera.zoomIn(click);
      camera.zoomOut(click);
      camera.resetNorth(click);
      camera.onBearing(() => {})();
    }).not.toThrow();
    expect(camera.bearing()).toBe(0);
    none.destroy();

    const { map, viewer, mountUi: mount2 } = setup();
    const live = uiOptions(mount2).camera;
    viewer.destroy();
    map.callsAfterRemove.length = 0;
    live.zoomIn(click);
    live.resetNorth(click);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('is there with controls: false too, and no control is added to the map either way', () => {
    const off = setup({}, { controls: false });
    expect(uiOptions(off.mountUi).controls).toBe(false);
    expect(uiOptions(off.mountUi).camera).toBeDefined();
    const on = setup({}, { controls: true });
    off.viewer.destroy();
    on.viewer.destroy();
    // MapLibre's own zoom and compass control is not used: no call on the map ever mentions a control, with or without ours.
    for (const { map } of [off, on]) {
      expect(map.calls.map(([name]) => name).filter((name) => /control/i.test(name))).toEqual([]);
      expect(map.calls.length).toBeGreaterThan(0); // the map was used, so the check above looked at something
    }
  });
});

describe('MapViewer: fit leaves room for the interface', () => {
  const padding = (map: FakeMap) => (map.calls.find(([n]) => n === 'fitBounds') as unknown as [string, unknown, { padding?: unknown }])[2].padding;

  it('without an interface that reports what it covers, the padding is the same 60 px as before (headless)', () => {
    const { map, viewer } = setup({}, { controls: false });
    viewer.fit([10, 60, 11, 61]);
    expect(padding(map)).toBe(60);
  });

  it('pads each side by what the interface covers there, plus a margin, read at the time of the fit', () => {
    const { map, viewer, mountUi } = setup();
    let covered = { top: 0, right: 56, bottom: 190, left: 0 };
    uiOptions(mountUi).coverage(() => covered);
    viewer.fit([10, 60, 11, 61]);
    expect(padding(map)).toEqual({ top: 24, right: 80, bottom: 214, left: 24 });
    covered = { top: 40, right: 0, bottom: 100, left: 0 };
    viewer.fit([10, 60, 11, 61]);
    expect((map.calls.filter(([n]) => n === 'fitBounds')[1] as unknown as [string, unknown, { padding: unknown }])[2].padding).toEqual({ top: 64, right: 24, bottom: 124, left: 24 });
  });

  it('never asks for more than the map has: the room left is at least 40 % of each side', () => {
    const { map, viewer, mountUi } = setup();
    map.containerSize = { clientWidth: 400, clientHeight: 300 };
    uiOptions(mountUi).coverage(() => ({ top: 100, right: 300, bottom: 400, left: 0 }));
    viewer.fit([10, 60, 11, 61]);
    const p = padding(map) as { top: number; right: number; bottom: number; left: number };
    expect(p.left + p.right).toBeLessThanOrEqual(400 * 0.6 + 1e-6);
    expect(p.top + p.bottom).toBeLessThanOrEqual(300 * 0.6 + 1e-6);
    expect(Math.min(p.top, p.right, p.bottom, p.left)).toBeGreaterThanOrEqual(0);
  });

  it('a padding the caller asked for wins over the interface\'s, and keeps its clamp', () => {
    const { map, viewer, mountUi } = setup();
    uiOptions(mountUi).coverage(() => ({ top: 0, right: 56, bottom: 190, left: 0 }));
    viewer.fit([10, 60, 11, 61], { padding: 10 });
    expect(padding(map)).toBe(10);
  });

  it('stops asking the interface once it is gone (unmount hands null back)', () => {
    const { map, viewer, mountUi } = setup();
    const { coverage } = uiOptions(mountUi);
    const read = vi.fn(() => ({ top: 0, right: 56, bottom: 190, left: 0 }));
    coverage(read);
    coverage(null);
    viewer.fit([10, 60, 11, 61]);
    expect(read).not.toHaveBeenCalled();
    expect(padding(map)).toBe(60);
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
    map.fire('style.load');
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

/** A viewer on a fake map that has the style it was made with from `style.load` on, as the real map does. */
function withStyle(options: ConstructorParameters<typeof MapViewer>[1] = {}) {
  const map = new FakeMap();
  const timers = new FakeTimers();
  let style: Parameters<FakeMap['useStyle']>[0] = {};
  const viewer = new MapViewer({} as HTMLElement, options, {
    hasWebGl: () => true,
    createMap: (_container, init) => map.useStyle((style = init.style)),
    mountUi: () => () => {},
    timers,
  });
  const states: ViewerState[] = [];
  viewer.on('state', (s) => states.push(s));
  return { map, viewer, timers, states, style };
}

// MapLibre keeps the terrain through a lost context and drapes the restored map with the dead context's textures (see `FakeMap.drapesDead`).
describe('MapViewer: the terrain after a lost WebGL context', () => {
  const TERRAIN = { source: TERRAIN_SOURCE, exaggeration: 1 };
  const terrainCalls = (map: FakeMap, from = 0) => map.calls.slice(from).filter(([name]) => name === 'setTerrain').map(([, terrain]) => terrain);

  it('leaves the first style alone', () => {
    const { map } = withStyle();
    map.finishLoad();
    expect(map.terrain).toEqual(TERRAIN);
    expect(terrainCalls(map)).toEqual([]);
  });

  it.each(['after', 'before', 'later'] as const)('in 3D is taken off and set again on the restored style, before the host hears of it (style.load %s)', (order) => {
    const { map, viewer } = withStyle();
    map.finishLoad();
    const seen: boolean[] = [];
    viewer.onStyleLoad(() => seen.push(map.drapesDead));
    for (let loss = 1; loss <= 2; loss++) {
      const before = map.calls.length;
      map.loseContext();
      expect(terrainCalls(map, before)).toEqual([]); // the map has no style: nothing may be sent to it
      map.restoreContext(order);
      if (order === 'later') {
        expect(terrainCalls(map, before)).toEqual([]);
        map.fire('style.load');
      }
      expect(map.drapesDead).toBe(false);
      expect(terrainCalls(map, before)).toEqual([null, TERRAIN]);
      expect(map.terrain).toEqual(TERRAIN);
    }
    expect(seen).toEqual([false, false, false]);
    expect(viewer.getState()).toMatchObject({ mode: '3d' });
  });

  it('is left alone on a style with no terrain source (a host replaced the style): the theme, the route hook and the host are still served', () => {
    let ready = 0;
    class Probe extends MapViewer {
      protected override onStyleReady(): void {
        ready++;
      }
    }
    const map = new FakeMap();
    const viewer = new Probe({} as HTMLElement, { theme: 'dark' }, {
      hasWebGl: () => true,
      createMap: (_container, init) => map.useStyle(init.style),
      mountUi: () => () => {},
      timers: new FakeTimers(),
    });
    map.finishLoad();
    const hooks: boolean[] = [];
    viewer.onStyleLoad(({ reloaded }) => hooks.push(reloaded));
    // The host's style has none of kart3d's sources and no terrain.
    map.sources.clear();
    map.terrain = null;
    map.sky = undefined;
    const before = map.calls.length;
    expect(() => map.fire('style.load')).not.toThrow();
    expect(terrainCalls(map, before)).toEqual([]);
    expect(map.sky).toMatchObject({ 'sky-color': '#0b1220' }); // the theme was painted
    expect(ready).toBe(2);
    expect(hooks).toEqual([false, true]);
  });

  it('is set anew on a style made again after a restart of the workers, with the context alive', () => {
    const { map, viewer } = withStyle();
    map.finishLoad();
    const before = map.calls.length;
    expect(() => map.restartWorkers()).not.toThrow();
    expect(terrainCalls(map, before)).toEqual([null, TERRAIN]);
    expect(map.terrain).toEqual(TERRAIN);
    expect(map.drapesDead).toBe(false);
    expect(viewer.getState()).toMatchObject({ mode: '3d' });
    expect(viewer.getState().error).toBeUndefined();
  });

  it('the fake refuses what MapLibre refuses: no style while lost, not loaded after a restore, a source the style lacks', () => {
    const { map } = withStyle();
    map.finishLoad();
    expect(() => map.setTerrain({ source: 'nope', exaggeration: 1 })).toThrow('there exists no source with ID: nope');
    expect(map.terrain).toEqual(TERRAIN);
    map.loseContext();
    expect(() => map.setTerrain(null)).toThrow(TypeError);
    map.restoreContext('later');
    expect(() => map.setTerrain(null)).toThrow('Style is not done loading.');
  });

  it('in 2D is left off', () => {
    const { map, viewer } = withStyle({ mode: '2d' });
    map.finishLoad();
    map.loseContext();
    map.restoreContext();
    expect(terrainCalls(map)).toEqual([]);
    expect(map.terrain).toBeNull();
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'off' });
  });
});

// MapLibre throws on a change of terrain or of a layer's layout while it has no live style. The choice is in the state at once.
describe('MapViewer: the mode and the basemap chosen while the style is not live', () => {
  /** Each puts the map where its style cannot be changed, and returns what brings the style (back). */
  const WINDOWS: Array<[name: string, enter: (map: FakeMap) => () => void]> = [
    ['right after the viewer is made, before the first style.load', (map) => () => map.finishLoad()],
    ['while the graphics context is lost', (map) => {
      map.finishLoad();
      map.loseContext();
      return () => map.restoreContext();
    }],
    // A normal restore cannot give this order (MapLibre loads the restored style a frame later): the viewer's defence.
    ['while lost, on a restore where style.load comes before the restored event', (map) => {
      map.finishLoad();
      map.loseContext();
      return () => map.restoreContext('before');
    }],
    ['after the restore, before the restored style has loaded', (map) => {
      map.finishLoad();
      map.loseContext();
      map.restoreContext('later');
      return () => map.fire('style.load');
    }],
  ];

  const visible = (map: FakeMap, id: string) => {
    const layer = map.layers.find((l) => l.id === id) as { layout?: { visibility?: string } } | undefined;
    return (map.layoutProps.get(`${id}.visibility`) ?? layer?.layout?.visibility) !== 'none';
  };
  const onScreen = (map: FakeMap) => ({
    terrain: map.terrain !== null,
    hillshade: visible(map, HILLSHADE_LAYER),
    basemaps: ['topo', 'toporaster', 'topograatone'].filter((id) => visible(map, basemapIds(id).layer)),
  });
  const styleCalls = (map: FakeMap, from: number) => map.calls.slice(from).filter(([name]) => name === 'setTerrain' || name === 'setLayoutProperty');

  it.each(WINDOWS)('2D and another basemap %s: no throw, the state has both at once, the map shows them when the style loads', (_name, enter) => {
    const { map, viewer, states } = withStyle();
    const leave = enter(map);
    const error = viewer.getState().error;
    states.length = 0;
    const before = map.calls.length;
    expect(() => {
      viewer.setMode('2d');
      viewer.setBasemap('toporaster');
    }).not.toThrow();
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'off', basemap: 'toporaster' });
    expect(viewer.getState().error).toEqual(error); // a basemap chosen while the context is lost does not say it is back
    expect(states.map((s) => [s.mode, s.basemap])).toEqual([['2d', 'topo'], ['2d', 'toporaster']]);
    expect(styleCalls(map, before)).toEqual([]);
    leave();
    expect(onScreen(map)).toEqual({ terrain: false, hillshade: false, basemaps: ['toporaster'] });
    expect(map.pitch).toBe(0);
    map.fire('moveend');
    expect(map.maxPitch).toBe(0);
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'off', basemap: 'toporaster' });
    expect(viewer.getState().error).toBeUndefined();
  });

  it.each(WINDOWS)('3D on a viewer made in 2D (the mode option) %s: the camera tilts (after the restore, when lost), terrain and hillshade when the style loads', (_name, enter) => {
    const { map, viewer } = withStyle({ mode: '2d' });
    const leave = enter(map);
    expect(() => viewer.setMode('3d')).not.toThrow();
    expect(viewer.getState()).toMatchObject({ mode: '3d', terrain: 'loading' });
    expect(map.maxPitch).toBe(85);
    expect(map.pitch).toBe(map.contextLost ? 0 : DEFAULT_PITCH);
    leave();
    expect(map.pitch).toBe(DEFAULT_PITCH);
    expect(onScreen(map)).toMatchObject({ terrain: true, hillshade: true });
    expect(map.drapesDead).toBe(false);
  });

  it.each(WINDOWS)('several calls in a row %s: the last of each wins, and is put on the map once', (_name, enter) => {
    const { map, viewer } = withStyle();
    const leave = enter(map);
    for (const mode of ['2d', '3d', '2d', '3d'] as const) viewer.setMode(mode);
    for (const id of ['toporaster', 'topo', 'topograatone']) viewer.setBasemap(id);
    const before = map.calls.length;
    leave();
    expect(viewer.getState()).toMatchObject({ mode: '3d', basemap: 'topograatone' });
    expect(onScreen(map)).toEqual({ terrain: true, hillshade: true, basemaps: ['topograatone'] });
    expect(styleCalls(map, before).filter(([name]) => name === 'setTerrain').length).toBeLessThanOrEqual(2); // off and on
    expect(map.drapesDead).toBe(false);
    map.fire('moveend');
    expect(map.maxPitch).toBe(85); // no flattening left over from a 2D on the way
    const after = map.calls.length;
    map.loseContext();
    map.restoreContext();
    expect(styleCalls(map, after).filter(([name]) => name === 'setLayoutProperty' && name.includes('basemap'))).toEqual([]);
    expect(onScreen(map).basemaps).toEqual(['topograatone']);
  });

  it('a context that never comes back: the state keeps the choice, and destroy() leaves nothing behind', () => {
    const { map, viewer, timers } = withStyle();
    map.finishLoad();
    map.loseContext();
    viewer.setMode('2d');
    viewer.setBasemap('toporaster');
    timers.advance(60_000);
    expect(viewer.getState()).toMatchObject({ mode: '2d', basemap: 'toporaster', error: { code: 'webgl_lost' } });
    expect(() => viewer.destroy()).not.toThrow();
    expect(map.listenersAtRemove).toBe(0);
    expect(map.callsAfterRemove).toEqual([]);
    expect(timers.pending()).toBe(0);
  });

  it('destroy() before the first style.load, with a choice waiting, leaves nothing behind', () => {
    const { map, viewer } = withStyle();
    viewer.setMode('2d');
    expect(() => viewer.destroy()).not.toThrow();
    expect(map.listenersAtRemove).toBe(0);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('the 15 s stall timer giving up on the terrain while the context is lost: no throw, flat when the style is back, and 3D can be asked for again', () => {
    const { map, viewer, timers } = withStyle();
    map.finishLoad();
    terrainError(map, 1);
    map.loseContext();
    expect(() => timers.advance(15_001)).not.toThrow();
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_lost' } });
    map.restoreContext();
    expect(onScreen(map)).toMatchObject({ terrain: false, hillshade: false });
    map.loseContext();
    expect(() => viewer.setMode('3d')).not.toThrow(); // the retry, asked for while lost
    expect(viewer.getState()).toMatchObject({ mode: '3d', terrain: 'loading' });
    map.restoreContext();
    expect(onScreen(map)).toMatchObject({ terrain: true, hillshade: true });
  });

  it('terrain tiles failing before the first style.load fall back to 2D without a throw', () => {
    const { map, viewer } = withStyle();
    expect(() => terrainError(map, 3)).not.toThrow();
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'unavailable' });
    map.finishLoad();
    expect(onScreen(map)).toMatchObject({ terrain: false, hillshade: false });
  });

  it('with hostCamera the camera and its pitch limit stay the host\'s, then as when the style is live', () => {
    const { map, viewer } = withStyle({ hostCamera: true });
    map.finishLoad();
    map.loseContext();
    const before = map.calls.length;
    viewer.setMode('2d');
    map.restoreContext();
    expect(map.calls.slice(before).filter(([name]) => ['easeTo', 'jumpTo', 'fitBounds', 'setMaxPitch'].includes(name))).toEqual([]);
    expect(onScreen(map)).toMatchObject({ terrain: false, hillshade: false });
  });

  it('on the empty style MapLibre makes for a host\'s addSource or a setSky while lost: no throw, and the restored style gets the choice', () => {
    const { map, viewer, style } = withStyle();
    map.finishLoad();
    map.loseContext();
    map.setSky({}); // as `addSource` does: a new, empty style with its own `style.load`
    expect(() => {
      viewer.setMode('2d');
      viewer.setBasemap('toporaster');
    }).not.toThrow();
    map.useStyle(style); // what MapLibre restores: the style as it was at the loss
    map.restoreContext();
    expect(onScreen(map)).toEqual({ terrain: false, hillshade: false, basemaps: ['toporaster'] });
  });

  it('after a restart of MapLibre\'s workers, a choice made between its two events is on the new style', () => {
    const { map, viewer } = withStyle();
    map.finishLoad();
    viewer.onContextChange(({ status }) => {
      if (status === 'lost') viewer.setMode('2d');
      else viewer.setBasemap('toporaster');
    });
    expect(() => map.restartWorkers()).not.toThrow();
    expect(onScreen(map)).toEqual({ terrain: false, hillshade: false, basemaps: ['toporaster'] });
  });

  it('the fake holds an ease back while the context is lost, as MapLibre does, unless it has no duration', () => {
    const { map } = withStyle();
    map.finishLoad();
    map.loseContext();
    map.easeTo({ pitch: 10, duration: 0 });
    expect(map.pitch).toBe(10);
    map.easeTo({ pitch: 40, duration: 600 });
    expect(map.pitch).toBe(10);
    map.restoreContext();
    expect(map.pitch).toBe(40);
  });

  it('the fake refuses a layout change where MapLibre does: before the first style.load, while lost, and until the restored style has loaded', () => {
    const { map } = withStyle();
    const hide = () => map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', 'none');
    expect(hide).toThrow('Style is not done loading.');
    expect(() => map.setTerrain(null)).toThrow('Style is not done loading.');
    map.finishLoad();
    expect(hide).not.toThrow();
    map.loseContext();
    expect(hide).toThrow(TypeError);
    map.restoreContext('later');
    expect(hide).toThrow('Style is not done loading.');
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

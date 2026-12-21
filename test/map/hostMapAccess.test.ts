// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeMap, IDENTITY_MATRIX } from '../helpers/fakeMap.js';
import { fakeMercator } from '../helpers/fakeMarkerLayer.js';
import { MapViewer } from '../../src/map/viewer.js';
import type { ContextEvent, MapViewerOptions, StyleLoadEvent, ViewerDeps } from '../../src/map/viewer.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import { HILLSHADE_LAYER, TERRAIN_SOURCE } from '../../src/map/style.js';
import { ROUTE_LAYER_IDS, ROUTE_SOURCE_IDS } from '../../src/map/routeLayers.js';
import type { RouteDocument } from '../../src/core/route.js';

function setup(options: MapViewerOptions = {}, extra: Partial<ViewerDeps> = {}) {
  const map = new FakeMap();
  map.terrainHeight = () => 100;
  const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, mercator: fakeMercator, ...extra };
  const viewer = new MapViewer({} as HTMLElement, options, deps);
  return { map, viewer, deps };
}

/** Everything the viewer did to the camera: these calls move it or change what it may do. */
const CAMERA_CALLS = ['easeTo', 'jumpTo', 'fitBounds', 'setMaxPitch', 'zoomIn', 'zoomOut', 'resetNorth', 'setTransformCameraUpdate'];
const cameraCalls = (map: FakeMap): string[] => map.calls.map(([name]) => name).filter((name) => CAMERA_CALLS.includes(name));

afterEach(() => vi.restoreAllMocks());

describe('getMap', () => {
  it('is null until the style has loaded, then the map, the same one every time', () => {
    const { map, viewer } = setup();
    expect(viewer.getMap()).toBeNull();
    map.fire('style.load');
    expect(viewer.getMap()).toBe(map);
    expect(viewer.getMap()).toBe(viewer.getMap());
  });

  it('is null with no WebGL and after destroy()', () => {
    const none = setup({}, { hasWebGl: () => false });
    expect(none.viewer.getMap()).toBeNull();
    const { map, viewer } = setup();
    map.finishLoad();
    viewer.destroy();
    expect(viewer.getMap()).toBeNull();
  });
});

describe('onStyleLoad', () => {
  it('is called at the first style load as not reloaded, and again after every style made later as reloaded', () => {
    const { map, viewer } = setup();
    const seen: StyleLoadEvent[] = [];
    viewer.onStyleLoad((event) => seen.push(event));
    expect(seen).toEqual([]);
    map.finishLoad();
    expect(seen).toEqual([{ map, reloaded: false }]);
    map.loseContext();
    map.restoreContext();
    expect(seen).toEqual([
      { map, reloaded: false },
      { map, reloaded: true },
    ]);
    map.fire('style.load'); // the host's own setStyle
    expect(seen.map((e) => e.reloaded)).toEqual([false, true, true]);
  });

  it('is called at once, as soon as it is added, when the style is already there', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    const seen: boolean[] = [];
    viewer.onStyleLoad((event) => seen.push(event.reloaded));
    expect(seen).toEqual([false]);
    map.loseContext();
    map.restoreContext();
    const late: boolean[] = [];
    viewer.onStyleLoad((event) => late.push(event.reloaded));
    expect(late).toEqual([true]);
  });

  it('is not called at once while the context is lost and there is no style', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    map.loseContext();
    const seen: unknown[] = [];
    viewer.onStyleLoad((event) => seen.push(event));
    expect(seen).toEqual([]);
    map.restoreContext();
    expect(seen).toHaveLength(1);
  });

  it('lets a host put a layer on again after a lost context, when MapLibre has not brought its custom layer back', () => {
    const { map, viewer } = setup();
    const add = vi.fn((m: FakeMap) => m.addLayer({ id: 'host-custom', type: 'custom' }));
    viewer.onStyleLoad(({ map: m }) => add(m as unknown as FakeMap));
    map.finishLoad();
    expect(map.layers.map((l) => l.id)).toContain('host-custom');
    map.loseContext(); // the fake drops custom layers, as MapLibre does
    expect(map.layers.map((l) => l.id)).not.toContain('host-custom');
    map.restoreContext();
    expect(map.layers.map((l) => l.id)).toContain('host-custom');
    expect(add).toHaveBeenCalledTimes(2);
  });

  it('runs after the viewer has the theme on the map, so the host starts from a finished style', () => {
    const { map, viewer } = setup();
    let skyAtCall: unknown = 'not called';
    viewer.onStyleLoad(({ map: m }) => {
      skyAtCall = (m as unknown as FakeMap).sky;
    });
    map.finishLoad();
    expect(skyAtCall).not.toBe('not called');
    expect(skyAtCall).toBeDefined();
  });

  it('stops when the returned function is called, and a listener that throws neither stops the others nor the viewer', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { map, viewer } = setup();
    const first = vi.fn();
    const off = viewer.onStyleLoad(first);
    viewer.onStyleLoad(() => {
      throw new Error('host bug');
    });
    const last = vi.fn();
    viewer.onStyleLoad(last);
    map.finishLoad();
    expect(first).toHaveBeenCalledOnce();
    expect(last).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalled();
    expect(viewer.getState().ready).toBe(true);
    off();
    map.fire('style.load');
    expect(first).toHaveBeenCalledOnce();
    expect(last).toHaveBeenCalledTimes(2);
  });

  it('is not called after destroy(), and a listener added then, or with no WebGL, is never called', () => {
    const { map, viewer } = setup();
    const before = vi.fn();
    viewer.onStyleLoad(before);
    viewer.destroy();
    map.fire('style.load');
    expect(before).not.toHaveBeenCalled();
    const after = vi.fn();
    expect(() => viewer.onStyleLoad(after)()).not.toThrow();
    const none = setup({}, { hasWebGl: () => false });
    const never = vi.fn();
    none.viewer.onStyleLoad(never)();
    expect(after).not.toHaveBeenCalled();
    expect(never).not.toHaveBeenCalled();
  });

  it('leaves no listener on the map behind, and none in the viewer: a listener added before destroy() hears nothing on a later emit', () => {
    const { map, viewer } = setup();
    const style = vi.fn();
    const context = vi.fn();
    viewer.onStyleLoad(style);
    viewer.onContextChange(context);
    const hooks = (viewer as unknown as { mapHooks: { size(): number; emit(event: string, payload: unknown): void } }).mapHooks;
    expect(hooks.size()).toBe(2);
    viewer.destroy();
    expect(map.listenersAtRemove).toBe(0);
    expect(hooks.size()).toBe(0);
    hooks.emit('style', { map, reloaded: false });
    hooks.emit('context', { status: 'lost', map });
    expect(style).not.toHaveBeenCalled();
    expect(context).not.toHaveBeenCalled();
  });

  it('counts the style load before the viewer\'s own work, so a listener added during it is told the same `reloaded` as the others', () => {
    const map = new FakeMap();
    map.terrainHeight = () => 100;
    const seen: boolean[] = [];
    class Late extends MapViewer {
      protected override onStyleReady(): void {
        this.onStyleLoad((event) => seen.push(event.reloaded));
      }
    }
    const viewer = new Late({} as HTMLElement, {}, { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, mercator: fakeMercator });
    map.fire('style.load');
    expect(seen).toEqual([false, false]); // once at once and once with the others, never a wrong `true`
    map.fire('style.load');
    expect(seen.slice(2)).toEqual([true, true, true]); // the one added at the first load, the one added now (at once), and that one again with the others
    viewer.destroy();
  });

  it('tells the host even when the viewer\'s own work for the style throws', () => {
    const map = new FakeMap();
    class Throwing extends MapViewer {
      protected override onStyleReady(): void {
        throw new Error('own work failed');
      }
    }
    const viewer = new Throwing({} as HTMLElement, {}, { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, mercator: fakeMercator });
    const seen: boolean[] = [];
    viewer.onStyleLoad((event) => seen.push(event.reloaded));
    expect(() => map.fire('style.load')).toThrow('own work failed');
    expect(seen).toEqual([false]);
    expect(() => map.fire('style.load')).toThrow('own work failed');
    expect(seen).toEqual([false, true]);
    viewer.destroy();
  });
});

describe('onStyleLoad on a route viewer', () => {
  const route: RouteDocument = {
    version: 1,
    segments: [
      {
        coords: [
          [10, 60, 100],
          [10.01, 60.01, 100],
        ],
      },
    ],
  };

  it('runs after the route\'s layers and sources are in place, also after a lost context makes the style again', () => {
    const map = new FakeMap();
    map.terrainHeight = () => 100;
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, mercator: fakeMercator };
    const viewer = new RouteViewer({} as HTMLElement, { route }, deps);
    const atCall: Array<{ reloaded: boolean; layer: boolean; data: boolean }> = [];
    viewer.onStyleLoad(({ map: m, reloaded }) => {
      const fake = m as unknown as FakeMap;
      atCall.push({ reloaded, layer: fake.layers.some((l) => l.id === ROUTE_LAYER_IDS.line), data: Boolean(fake.getSource(ROUTE_SOURCE_IDS.line)?.data) });
    });
    map.fire('style.load');
    expect(atCall).toEqual([{ reloaded: false, layer: true, data: true }]);
    map.loseContext();
    map.restoreContext(); // MapLibre makes the style again from its snapshot: the route's layers are there, and the viewer has drawn the route into them
    expect(atCall).toEqual([
      { reloaded: false, layer: true, data: true },
      { reloaded: true, layer: true, data: true },
    ]);
    viewer.destroy();
  });

  it('installs no transformCameraUpdate, flyover included, so a host that sets one on a route viewer is the only one who does', () => {
    const map = new FakeMap();
    map.terrainHeight = () => 100;
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, mercator: fakeMercator };
    const viewer = new RouteViewer({} as HTMLElement, { route }, deps);
    map.fire('style.load');
    viewer.play();
    viewer.pause();
    viewer.setMode('2d');
    viewer.setMode('3d');
    expect(map.calls.filter(([name]) => name === 'setTransformCameraUpdate')).toEqual([]);
    expect(map.transformCameraUpdate).toBeNull();
    viewer.destroy();
  });
});

describe('onContextChange', () => {
  it('says lost and restored, with the map, and the state carries the code at the same moments', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    const seen: string[] = [];
    const events: ContextEvent[] = [];
    viewer.onContextChange((event) => {
      events.push(event);
      seen.push(`${event.status}:${viewer.getState().error?.code ?? 'none'}`);
    });
    map.loseContext();
    expect(seen).toEqual(['lost:webgl_lost']);
    expect(viewer.getState().error).toEqual({ code: 'webgl_lost', message: expect.any(String) });
    map.restoreContext();
    expect(seen).toEqual(['lost:webgl_lost', 'restored:none']);
    expect(events.every((event) => event.map === (map as unknown))).toBe(true);
  });

  it('says it for a restart of MapLibre\'s workers too, and a context that does not come back is lost with no restored', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    const seen: string[] = [];
    viewer.onContextChange((event) => seen.push(event.status));
    map.restartWorkers();
    expect(seen).toEqual(['lost', 'restored']);
    map.loseContext();
    expect(seen).toEqual(['lost', 'restored', 'lost']);
  });

  it('keeps the viewer\'s own message (the host\'s `strings` word it), and stops when removed', () => {
    const { map, viewer } = setup({ strings: { webglLost: 'Lost the graphics card' } });
    map.finishLoad();
    const seen = vi.fn();
    const off = viewer.onContextChange(seen);
    map.loseContext();
    expect(viewer.getState().error?.message).toBe('Lost the graphics card');
    off();
    map.restoreContext();
    expect(seen).toHaveBeenCalledOnce();
  });
});

describe('poseAt', () => {
  const here = { position: [10.4, 63.4] as [number, number], course: 90 };

  it('gives a pose on the terrain for a place of the host\'s own, in the layer marker\'s type', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    map.bearing = 20;
    map.pitch = 62;
    const pose = viewer.poseAt(IDENTITY_MATRIX(), here);
    expect(pose).not.toBeNull();
    if (!pose) return;
    const at = fakeMercator(here.position, 100);
    // The identity map matrix: the model's origin lands on the mercator place, standing at the ground's height (100 m).
    expect(pose.matrix[12]).toBeCloseTo(at.x, 6);
    expect(pose.matrix[13]).toBeCloseTo(at.y, 6);
    expect(pose.matrix[14]).toBeCloseTo(at.z, 9);
    expect(pose.position).toEqual(here.position);
    expect(pose.course).toBe(90);
    expect(pose.cameraBearing).toBe(20);
    expect(pose.cameraPitch).toBe(62);
    expect(pose.mode).toBe('3d');
    expect(pose.metersPerPixel).toBeGreaterThan(0);
    expect(pose.matrix).toBeInstanceOf(Float32Array);
  });

  it('turns the model to the course: forward is along it', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    const east = viewer.poseAt(IDENTITY_MATRIX(), { ...here, course: 90 });
    const north = viewer.poseAt(IDENTITY_MATRIX(), { ...here, course: 0 });
    // Column 1 is the model's forward axis in the map's space (x east, y south): east is +x, north is -y.
    expect(east && [Math.sign(east.matrix[4] as number), Math.abs(east.matrix[5] as number) < 1e-9]).toEqual([1, true]);
    expect(north && [Math.abs(north.matrix[4] as number) < 1e-9, Math.sign(north.matrix[5] as number)]).toEqual([true, -1]);
  });

  it('reads the ground now: groundAt is relative to the origin, null where the terrain is not known', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    map.terrainHeight = (lon) => (lon > 10.4 ? 110 : 100); // 10 m higher ahead (east)
    const pose = viewer.poseAt(IDENTITY_MATRIX(), { ...here, course: 90 });
    expect(pose?.groundAt(0, 0)).toBe(0);
    expect(pose?.groundAt(50, 0)).toBe(10);
    expect(pose?.groundAt(-50, 0)).toBe(0);
    map.terrainLoaded = (lon) => lon <= 10.4;
    map.unloadedReading = 0;
    expect(pose?.groundAt(50, 0)).toBeNull();
  });

  it('is null in 3D while the terrain under the place is not known, and a 0 is believed only near sea level by `reference`', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    map.terrainLoaded = () => false;
    map.unloadedReading = 0;
    expect(viewer.poseAt(IDENTITY_MATRIX(), here)).toBeNull();
    expect(viewer.poseAt(IDENTITY_MATRIX(), { ...here, reference: 300 })).toBeNull();
    expect(viewer.poseAt(IDENTITY_MATRIX(), { ...here, reference: 2 })).not.toBeNull();
    expect(viewer.poseAt(IDENTITY_MATRIX(), { ...here, reference: null })).toBeNull();
  });

  it('stands at height 0 in 2D, where groundAt is always null', () => {
    const { map, viewer } = setup({ mode: '2d' });
    map.finishLoad();
    map.terrainHeight = () => null as never;
    const pose = viewer.poseAt(IDENTITY_MATRIX(), here);
    expect(pose?.mode).toBe('2d');
    expect(pose?.matrix[14]).toBe(0);
    expect(pose?.groundAt(10, 0)).toBeNull();
  });

  it('carries the frame the host gives over defaults, and its own position and course', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    const bare = viewer.poseAt(IDENTITY_MATRIX(), here);
    expect(bare?.frame).toEqual({ progress_m: 0, fraction: 0, position: here.position, heading: 90, course: 90, speed_mps: 0, playing: false });
    const given = viewer.poseAt(IDENTITY_MATRIX(), {
      ...here,
      frame: { speed_mps: 22, playing: true, progress_m: 1234, position: [0, 0], course: 5 } as never,
    });
    expect(given?.frame).toMatchObject({ speed_mps: 22, playing: true, progress_m: 1234, position: here.position, course: 90, heading: 90 });
  });

  it('is null for a place that is not two finite numbers, for a course that is not one, and where the camera cannot see', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    expect(viewer.poseAt(IDENTITY_MATRIX(), { position: [NaN, 63], course: 0 })).toBeNull();
    expect(viewer.poseAt(IDENTITY_MATRIX(), { position: [10], course: 0 } as never)).toBeNull();
    expect(viewer.poseAt(IDENTITY_MATRIX(), { position: [10, 63], course: Number.NaN })).toBeNull();
    expect(viewer.poseAt(new Float64Array(16), here)).toBeNull(); // no w: nowhere on screen
  });

  it('is null before the style has loaded, while the context is lost, with no WebGL and after destroy(), and throws for a matrix that is not 16 numbers', () => {
    const { map, viewer } = setup();
    expect(viewer.poseAt(IDENTITY_MATRIX(), here)).toBeNull();
    map.finishLoad();
    expect(viewer.poseAt(IDENTITY_MATRIX(), here)).not.toBeNull();
    expect(() => viewer.poseAt(new Float64Array(15), here)).toThrow(TypeError);
    expect(() => viewer.poseAt(undefined as never, here)).toThrow(TypeError);
    map.loseContext();
    expect(viewer.poseAt(IDENTITY_MATRIX(), here)).toBeNull();
    map.restoreContext();
    expect(viewer.poseAt(IDENTITY_MATRIX(), here)).not.toBeNull();
    viewer.destroy();
    expect(viewer.poseAt(IDENTITY_MATRIX(), here)).toBeNull();
    expect(viewer.poseAt(new Float64Array(15), here)).toBeNull(); // after destroy() it does nothing, a bad matrix included
    expect(viewer.poseAt(undefined as never, here)).toBeNull();
    expect(setup({},{ hasWebGl: () => false }).viewer.poseAt(IDENTITY_MATRIX(), here)).toBeNull();
  });

  it('is null without a mercator in the deps (a viewer made by hand), and never changes the map', () => {
    const noMercator = setup({}, { mercator: undefined });
    noMercator.map.finishLoad();
    expect(noMercator.viewer.poseAt(IDENTITY_MATRIX(), here)).toBeNull();
    const { map, viewer } = setup();
    map.finishLoad();
    const before = map.calls.length;
    viewer.poseAt(IDENTITY_MATRIX(), here)?.groundAt(5, 5);
    const names = new Set(map.calls.slice(before).map(([name]) => name));
    expect([...names].every((name) => name === 'queryTerrainElevation')).toBe(true);
  });

  it('is the pose a custom layer of the host needs: called from its render with the map\'s matrix', () => {
    const { map, viewer } = setup();
    map.finishLoad();
    const poses: Array<ReturnType<typeof viewer.poseAt>> = [];
    map.addLayer({
      id: 'host-car',
      type: 'custom',
      renderingMode: '3d',
      render: (_gl: unknown, args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) => {
        poses.push(viewer.poseAt(args.defaultProjectionData.mainMatrix, here));
      },
    });
    map.draw();
    map.draw();
    expect(poses.map((pose) => pose !== null)).toEqual([true, true]);
  });
});

describe('hostCamera', () => {
  it('leaves the camera alone: setMode both ways, the fall to 2D when the terrain fails, fit() and a style load move nothing', () => {
    const { map, viewer } = setup({ hostCamera: true });
    map.finishLoad();
    map.calls.length = 0;
    viewer.setMode('2d');
    viewer.setMode('3d');
    viewer.fit([10, 60, 11, 61]);
    viewer.fit([10, 60, 11, 61], { animate: false, padding: 10 });
    for (let i = 0; i < 3; i++) map.fire('error', { sourceId: TERRAIN_SOURCE, error: new Error('Failed to fetch') });
    expect(viewer.getState()).toMatchObject({ mode: '2d', terrain: 'unavailable' });
    viewer.setBasemap('toporaster');
    viewer.setTheme('dark');
    map.loseContext();
    map.restoreContext();
    expect(cameraCalls(map)).toEqual([]);
    expect(map.transformCameraUpdate).toBeNull(); // the fake records `setTransformCameraUpdate`, which is among CAMERA_CALLS
    expect(map.calls.filter(([name, type]) => name === 'on' && type === 'moveend')).toEqual([]); // no flatten handler waits for a move
  });

  it('still switches the terrain and the hillshade, and the state tells the truth', () => {
    const { map, viewer } = setup({ hostCamera: true });
    map.finishLoad();
    viewer.setMode('2d');
    expect(map.terrain).toBeNull();
    expect(map.layoutProps.get(`${HILLSHADE_LAYER}.visibility`)).toBe('none');
    expect(viewer.getState().mode).toBe('2d');
    viewer.setMode('3d');
    expect(map.layoutProps.get(`${HILLSHADE_LAYER}.visibility`)).toBe('visible');
    expect(map.terrain).toEqual({ source: TERRAIN_SOURCE, exaggeration: 1 });
    expect(viewer.getState().mode).toBe('3d');
  });

  it('makes the map once with the first view and a pitch limit of 85 in either mode', () => {
    for (const mode of ['2d', '3d'] as const) {
      const inits: Array<Record<string, unknown>> = [];
      setup({ hostCamera: true, mode, center: [10, 63], zoom: 12, bearing: 30 }, { createMap: (_el, init) => (inits.push(init as unknown as Record<string, unknown>), new FakeMap()) });
      expect(inits[0]).toMatchObject({ maxPitch: 85, center: [10, 63], zoom: 12, bearing: 30, pitch: mode === '3d' ? 60 : 0 });
    }
  });

  it('is off by default and only a true counts: the viewer moves its own camera as before', () => {
    for (const hostCamera of [undefined, false, 1 as never, 'yes' as never]) {
      const { map, viewer } = setup({ hostCamera });
      map.finishLoad();
      map.calls.length = 0;
      viewer.setMode('2d');
      viewer.fit([10, 60, 11, 61]);
      expect(cameraCalls(map)).toEqual(['easeTo', 'fitBounds']);
    }
  });

  it('keeps a pitch limit of 0 for a 2D start without it', () => {
    const inits: Array<Record<string, unknown>> = [];
    setup({ mode: '2d' }, { createMap: (_el, init) => (inits.push(init as unknown as Record<string, unknown>), new FakeMap()) });
    expect(inits[0]?.maxPitch).toBe(0);
  });

  it('is ignored by a route viewer, whose flyover is a camera, also when it is passed from plain JavaScript', () => {
    const map = new FakeMap();
    map.finishLoad();
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: () => map, mountUi: () => () => {}, mercator: fakeMercator };
    const route: RouteDocument = {
      version: 1,
      segments: [
        {
          coords: [
            [10, 60, 100],
            [10.01, 60.01, 100],
          ],
        },
      ],
    };
    const viewer = new RouteViewer({} as HTMLElement, { route, hostCamera: true } as never, deps);
    map.fire('style.load');
    viewer.fit([10, 60, 10.01, 60.01]);
    expect(cameraCalls(map)).toContain('fitBounds');
    viewer.destroy();
  });
});

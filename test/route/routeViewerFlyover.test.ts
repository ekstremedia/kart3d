import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import { encodeTerrarium } from '../helpers/encodeTerrarium.js';
import type { TileId, TileImage } from '../../src/core/terrain.js';
import type { MountOptions, RouteViewerState, ViewerDeps } from '../../src/map/viewer.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { FlyoverProgress } from '../../src/flyover/types.js';

const METRES_PER_DEG = 111195.0802;
const line = (lon: number, lat0: number, metres: number, ele: number | null): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, ele]);
const doc = (segments: Coord[][], extra: Partial<RouteDocument> = {}): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })), ...extra });
// Real heights: the first point is lower than the rest (a route whose every height is the same number counts as one with none).
const WITH_ELE = doc([line(10, 60, 3000, 200).map((c, i): Coord => (i === 0 ? [c[0], c[1], 100] : c))]);
const NO_ELE = doc([line(10, 60, 3000, null)]);

const flatTile = (height: number): TileImage => {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  const [r, g, b] = encodeTerrarium(height);
  for (let i = 0; i < 64; i++) data.set([r, g, b, 255], i * 4);
  return { width: 8, height: 8, data };
};

function setup(options: ConstructorParameters<typeof RouteViewer>[1] = {}, extra: Partial<ViewerDeps> = {}) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const visibility = new FakeVisibility();
  const deps: ViewerDeps = {
    hasWebGl: () => true,
    createMap: () => map,
    mountUi: () => () => {},
    frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
    visibility,
    prefersReducedMotion: () => false,
    ...extra,
  };
  const viewer = new RouteViewer({} as HTMLElement, options, deps);
  return { map, viewer, frames, visibility };
}

describe('RouteViewer: the flyover on the viewer', () => {
  it('has flyover fields in its state once a route is set, and none without a map', () => {
    const { viewer } = setup({ route: WITH_ELE });
    const f = viewer.getState().flyover;
    expect(f?.hasRoute).toBe(true);
    expect(f?.playing).toBe(false);
    expect(f?.length_m).toBeCloseTo(3000, 0);
    expect(f?.speed).toBe(1);
    expect(f?.following).toBe(true);
    // The state is the discrete facts only: the playhead is not in it, it would be stale.
    expect(f).not.toHaveProperty('progress_m');
    expect(f).not.toHaveProperty('position');
    expect(f).not.toHaveProperty('altitude');
    expect(viewer.getFlyover()?.progress_m).toBe(0);
    expect(viewer.getFlyover()?.preset).toBe('foot');
    const none = new RouteViewer({} as HTMLElement, { route: WITH_ELE }, { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi: () => () => {} });
    expect(none.getState().flyover).toBeUndefined();
    expect(() => {
      none.play();
      none.pause();
      none.follow();
      none.stop();
      none.seek(5);
      none.setSpeed(2);
    }).not.toThrow();
  });

  it('play, pause, speed, seek and stop work through the viewer, and the state event carries them', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    const states: RouteViewerState[] = [];
    viewer.on('state', (s) => states.push(s));
    viewer.play();
    expect(viewer.getState().flyover?.playing).toBe(true);
    expect(states.at(-1)?.flyover?.playing).toBe(true);
    frames.run(1000);
    expect(viewer.getFlyover()?.progress_m).toBeGreaterThan(0);
    viewer.setSpeed(4);
    expect(viewer.getState().flyover?.speed).toBe(4);
    viewer.pause();
    expect(viewer.getState().flyover?.playing).toBe(false);
    viewer.seek(1000);
    expect(viewer.getFlyover()?.progress_m).toBe(1000);
    const fits = map.calls.filter(([n]) => n === 'fitBounds').length;
    viewer.stop();
    expect(viewer.getFlyover()?.progress_m).toBe(0);
    expect(map.calls.filter(([n]) => n === 'fitBounds').length).toBe(fits + 1); // back to the whole route
  });

  it('progress events are sent while playing', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    const progress: FlyoverProgress[] = [];
    viewer.on('progress', (p) => progress.push(p));
    viewer.play();
    frames.run(2000);
    expect(progress.length).toBeGreaterThan(10);
    expect(progress.at(-1)?.fraction).toBeGreaterThan(0);
  });

  it('the marker and the walked line are drawn on the route layers while it flies', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(3000);
    const position = map.getSource('kart3d-route-position') as { data: { features: unknown[] } };
    const walked = map.getSource('kart3d-route-walked') as { data: { features: unknown[] } };
    expect(position.data.features).toHaveLength(1);
    expect(walked.data.features).toHaveLength(1);
  });

  it('two setRoute calls while playing: progress is 0, and there is still only one loop', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(1000);
    const scheduled = frames.scheduled;
    viewer.setRoute(doc([line(11, 61, 2000, 5)]));
    viewer.setRoute(doc([line(12, 62, 2000, 5)]));
    expect(viewer.getFlyover()?.progress_m).toBe(0);
    expect(viewer.getFlyover()?.playing).toBe(false);
    expect(frames.scheduled).toBe(scheduled);
    expect(frames.pendingCount).toBe(0);
    viewer.play();
    expect(frames.pendingCount).toBe(1);
  });

  it('a hidden tab pauses it', () => {
    const { viewer, frames, map, visibility } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(500);
    visibility.set(true);
    expect(viewer.getFlyover()?.playing).toBe(false);
  });

  it('destroy cancels the loop and removes the viewer\'s listeners; the map is called no more', () => {
    const { viewer, frames, map, visibility } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(500);
    viewer.destroy();
    expect(frames.pendingCount).toBe(0);
    expect(map.listenersAtRemove).toBe(0);
    expect(visibility.listenerCount).toBe(0);
    frames.run(500);
    viewer.play();
    viewer.seek(10);
    viewer.stop();
    viewer.setRoute(WITH_ELE);
    expect(map.callsAfterRemove).toEqual([]);
    expect(frames.pendingCount).toBe(0);
  });

  it('replacing the route 30 times, playing each, leaks no listeners, layers or loops', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    const listeners = map.listenerCount();
    const layers = map.layers.length;
    for (let i = 0; i < 30; i++) {
      viewer.setRoute(doc([line(10 + i * 0.01, 60, 2000, 5)]));
      viewer.play();
      frames.run(100);
    }
    expect(map.listenerCount()).toBe(listeners);
    expect(map.layers).toHaveLength(layers);
    expect(frames.pendingCount).toBe(1);
  });
});

describe('RouteViewer: autoplay', () => {
  it('is off by default: the viewer opens still', () => {
    const { viewer, map, frames } = setup({ route: WITH_ELE });
    map.finishLoad();
    expect(viewer.getFlyover()?.playing).toBe(false);
    expect(frames.pendingCount).toBe(0);
  });

  it('autoplay: true plays once the route is drawn', () => {
    const { viewer, map, frames } = setup({ route: WITH_ELE, autoplay: true });
    expect(viewer.getFlyover()?.playing).toBe(false); // the style has not loaded
    map.finishLoad();
    expect(viewer.getFlyover()?.playing).toBe(true);
    frames.run(500);
    expect(viewer.getFlyover()?.progress_m).toBeGreaterThanOrEqual(0);
  });

  it('never for a visitor who prefers reduced motion', () => {
    const { viewer, map } = setup({ route: WITH_ELE, autoplay: true }, { prefersReducedMotion: () => true });
    map.finishLoad();
    expect(viewer.getFlyover()?.playing).toBe(false);
    // They can still press play themselves.
    viewer.play();
    expect(viewer.getFlyover()?.playing).toBe(true);
  });
});

describe('RouteViewer: the elevation profile and its one height source', () => {
  it('uses the route\'s own heights when every point has one, at once, without fetching anything', () => {
    const fetchTerrainTile = vi.fn(async () => null);
    const { viewer } = setup({ route: WITH_ELE }, { fetchTerrainTile });
    const p = viewer.getProfile();
    expect(p.status).toBe('ready');
    expect(p.data?.source).toBe('route');
    expect(p.data?.max_m).toBe(200);
    expect(fetchTerrainTile).not.toHaveBeenCalled();
  });

  it('samples the terrain for the whole route when any point has no height, then shows it', async () => {
    const fetchTerrainTile = vi.fn(async (_tile: TileId, _url: string) => flatTile(321));
    const { viewer } = setup({ route: NO_ELE }, { fetchTerrainTile });
    const events: string[] = [];
    viewer.on('profile', (e) => events.push(e.status));
    expect(viewer.getProfile().status).toBe('loading');
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    expect(viewer.getProfile().data?.source).toBe('terrain');
    expect(viewer.getProfile().data?.min_m).toBeCloseTo(321, 1);
    expect(events).toEqual(['ready']);
    expect(fetchTerrainTile.mock.calls[0]?.[1]).toMatch(/^https:\/\/tiles\.mapterhorn\.com\/12\/\d+\/\d+\.webp$/);
  });

  it('a mix is never made: one missing height sends the whole profile to the terrain', async () => {
    const mixed = doc([[[10, 60, 100], [10, 60.001, null], [10, 60.002, 100]]]);
    const { viewer } = setup({ route: mixed }, { fetchTerrainTile: async () => flatTile(500) });
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    expect(viewer.getProfile().data?.max_m).toBeCloseTo(500, 1);
    expect(viewer.getProfile().data?.min_m).toBeCloseTo(500, 1);
  });

  it('a host that cannot be reached gives no profile, quietly, and flying still works', async () => {
    const { viewer, frames, map } = setup({ route: NO_ELE }, { fetchTerrainTile: async () => { throw new Error('blocked'); } });
    map.finishLoad();
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('unavailable'));
    expect(viewer.getProfile().data).toBeNull();
    viewer.play();
    frames.run(500);
    expect(viewer.getFlyover()?.playing).toBe(true);
  });

  it('with no way to fetch tiles the profile is unavailable, not an error', () => {
    const { viewer } = setup({ route: NO_ELE });
    expect(viewer.getProfile().status).toBe('unavailable');
  });

  it('a new route while the tiles are still coming: the old answer is dropped, the old fetch aborted', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const signals: Array<AbortSignal | undefined> = [];
    const fetchTerrainTile = vi.fn(async (_t: TileId, _u: string, signal?: AbortSignal) => {
      signals.push(signal);
      await gate;
      return flatTile(111);
    });
    const { viewer } = setup({ route: NO_ELE }, { fetchTerrainTile });
    viewer.getProfile(); // someone wants it: the load starts
    await vi.waitFor(() => expect(signals.length).toBeGreaterThan(0));
    viewer.setRoute(WITH_ELE);
    expect(signals.every((s) => s?.aborted)).toBe(true);
    release();
    await new Promise((r) => setTimeout(r, 10));
    expect(viewer.getProfile().data?.source).toBe('route');
    expect(viewer.getProfile().data?.max_m).toBe(200);
  });

  it('no route, no profile; destroy aborts a profile in flight', async () => {
    let signal: AbortSignal | undefined;
    const fetchTerrainTile = vi.fn(async (_t: TileId, _u: string, s?: AbortSignal) => {
      signal = s;
      return new Promise<TileImage | null>(() => {});
    });
    const { viewer } = setup({ route: NO_ELE }, { fetchTerrainTile });
    viewer.getProfile();
    await vi.waitFor(() => expect(signal).toBeDefined());
    viewer.destroy();
    expect(signal?.aborted).toBe(true);
    const empty = setup();
    expect(empty.viewer.getProfile()).toEqual({ status: 'none', data: null });
  });
});

describe('RouteViewer: the profile loads terrain tiles only when someone needs it', () => {
  const tile = () => vi.fn(async (_t: TileId, _u: string, _s?: AbortSignal) => flatTile(321));

  it('not for a viewer nobody asks the profile of (controls: false, no subscriber), however long it flies', async () => {
    const fetchTerrainTile = tile();
    const { viewer, map, frames } = setup({ route: NO_ELE, controls: false }, { fetchTerrainTile });
    map.finishLoad();
    viewer.play();
    frames.run(2000);
    viewer.setRoute(doc([line(11, 61, 2000, null)]));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchTerrainTile).not.toHaveBeenCalled();
  });

  it('getProfile() starts it, and the profile event reports the result', async () => {
    const fetchTerrainTile = tile();
    const { viewer } = setup({ route: NO_ELE }, { fetchTerrainTile });
    expect(fetchTerrainTile).not.toHaveBeenCalled();
    expect(viewer.getProfile().status).toBe('loading');
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    expect(fetchTerrainTile).toHaveBeenCalled();
  });

  it('subscribing to the profile event starts it, and once wanted, a new route is loaded without another ask', async () => {
    const fetchTerrainTile = tile();
    const { viewer } = setup({ route: NO_ELE }, { fetchTerrainTile });
    const statuses: string[] = [];
    viewer.on('profile', (p) => statuses.push(p.status));
    await vi.waitFor(() => expect(statuses).toEqual(['ready']));
    const calls = fetchTerrainTile.mock.calls.length;
    viewer.setRoute(doc([line(11, 61, 2000, null)]));
    await vi.waitFor(() => expect(fetchTerrainTile.mock.calls.length).toBeGreaterThan(calls));
  });

  it('not without WebGL: no map, nothing to fetch for', async () => {
    const fetchTerrainTile = tile();
    const none = new RouteViewer({} as HTMLElement, { route: NO_ELE }, { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi: () => () => {}, fetchTerrainTile });
    expect(none.getProfile().status).toBe('none');
    none.on('profile', () => {});
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchTerrainTile).not.toHaveBeenCalled();
  });
});

describe('RouteViewer: the flyover and the profile get the validated route', () => {
  // Segment A (1500 m, a height at every point), a one-point segment with no height (validation drops it), segment B, an empty one.
  const dirty = doc([line(10, 60, 1500, 200), [[10.2, 60.5, null]], line(10.5, 61, 1500, 300), []]);

  it('a segment of fewer than two points is not a segment for the flyover either: one cut, to the real start of B, and every number is finite', () => {
    const { viewer, frames, map } = setup({ route: dirty });
    map.finishLoad();
    const cuts: Array<{ to: [number, number]; at_m: number }> = [];
    viewer.on('cut', (c) => cuts.push(c));
    viewer.setSpeed(4);
    viewer.play();
    frames.run(30_000);
    expect(viewer.getFlyover()?.length_m).toBeCloseTo(3000, 0);
    expect(cuts).toHaveLength(1);
    expect(cuts[0]?.to[0]).toBeCloseTo(10.5, 6);
    expect(cuts[0]?.to[1]).toBeCloseTo(61, 6);
    expect(cuts[0]?.at_m).toBeCloseTo(1500, 0);
    expect(viewer.getFlyover()?.ended).toBe(true);
    for (const [name, ...args] of map.calls) if (name === 'calculateCameraOptionsFromTo') expect(JSON.stringify(args)).not.toMatch(/null|NaN/);
  });

  it('getRoute() still returns the document as it was given', () => {
    const { viewer } = setup({ route: dirty });
    expect(viewer.getRoute()).toBe(dirty);
    expect(viewer.getRoute()?.segments).toHaveLength(4);
  });

  it('the profile is made from the valid segments: the dropped point\'s missing height does not push it to the terrain, and it has the one break between A and B', () => {
    const fetchTerrainTile = vi.fn(async () => flatTile(1));
    const { viewer } = setup({ route: dirty }, { fetchTerrainTile });
    const p = viewer.getProfile();
    expect(p.status).toBe('ready');
    expect(p.data?.source).toBe('route');
    expect(fetchTerrainTile).not.toHaveBeenCalled();
    expect(p.data?.heights_m.filter((h) => h === null)).toHaveLength(1);
    expect(p.data?.length_m).toBeCloseTo(3000, 0);
  });
});

describe('RouteViewer: «Vis hele ruta» during a flight', () => {
  it('detaches the camera (so «Følg» shows) and fits; the flyover plays on under the overview', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(1000);
    const fits = map.calls.filter(([n]) => n === 'fitBounds').length;
    const at = viewer.getFlyover()?.progress_m ?? 0;
    viewer.fitRoute();
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getFlyover()?.following).toBe(false);
    expect(viewer.getState().flyover?.following).toBe(false);
    expect(map.calls.filter(([n]) => n === 'fitBounds').length).toBe(fits + 1);
    expect(frames.pendingCount).toBe(1);
    const jumps = map.calls.filter(([n]) => n === 'jumpTo').length;
    frames.run(1000);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBe(jumps);
    expect(viewer.getFlyover()?.progress_m).toBeGreaterThan(at + 40);
    // «Følg» brings the camera back to the marker and nothing stops.
    viewer.follow();
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getFlyover()?.following).toBe(true);
    expect(viewer.getState().flyover?.following).toBe(true);
    frames.run(1500);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBeGreaterThan(jumps + 60);
  });

  it('stop() fits too, and is not mistaken for the user\'s move: the flyover is following after it', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(500);
    viewer.stop();
    expect(viewer.getFlyover()?.following).toBe(true);
    expect(viewer.getFlyover()?.progress_m).toBe(0);
  });
});

describe('RouteViewer: the rail\'s zoom and compass during a flight (the user\'s own moves)', () => {
  /** The camera the viewer hands the interface, taken from the `mountUi` it was made with. */
  function withCamera(route: RouteDocument = WITH_ELE) {
    let camera: MountOptions['camera'] | undefined;
    const mountUi: ViewerDeps['mountUi'] = (_viewer, _element, _strings, options) => {
      camera = options.camera;
      return () => {};
    };
    const s = setup({ route }, { mountUi });
    s.map.finishLoad();
    return { ...s, camera: camera as MountOptions['camera'] };
  }
  const press = { type: 'click' };

  it.each([
    ['zoomIn', 1],
    ['zoomOut', -1],
  ] as const)('%s while the flyover follows changes the camera distance by a level and does not zoom the map or let go of the camera', (name, levels) => {
    const { viewer, frames, map, camera } = withCamera();
    viewer.play();
    frames.run(1000);
    map.calls.length = 0;
    camera[name](press);
    expect(map.calls.filter(([n]) => n === 'zoomIn' || n === 'zoomOut')).toEqual([]);
    expect(viewer.getFlyover()?.following).toBe(true);
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getState().flyover?.zoomOffset).toBe(levels);
    camera[name](press);
    expect(viewer.getState().flyover?.zoomOffset).toBe(2 * levels);
    viewer.setFollowZoom(0);
    expect(viewer.getState().flyover?.zoomOffset).toBe(0);
  });

  it.each(['zoomIn', 'zoomOut'] as const)('%s while the camera is let go is a plain map zoom, and leaves the follow distance alone', (name) => {
    const { viewer, frames, map, camera } = withCamera();
    viewer.play();
    frames.run(1000);
    viewer.fitRoute(); // lets go of the camera
    map.calls.length = 0;
    camera[name](press);
    expect(map.calls.filter(([n]) => n === name)).toHaveLength(1);
    expect(viewer.getState().flyover?.zoomOffset).toBe(0);
    expect(viewer.getFlyover()?.following).toBe(false);
  });

  it.each(['resetNorth'] as const)('%s detaches the camera of a flyover (it plays on, «Følg» shows), and the flyover does not pull the camera back', (name) => {
    const { viewer, frames, map, camera } = withCamera();
    viewer.play();
    frames.run(1000);
    expect(viewer.getFlyover()?.playing).toBe(true);
    const at = viewer.getFlyover()?.progress_m ?? 0;
    camera[name](press);
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getFlyover()?.following).toBe(false);
    expect(viewer.getState().flyover?.following).toBe(false);
    expect(frames.pendingCount).toBe(1);
    const jumps = map.calls.filter(([n]) => n === 'jumpTo').length;
    frames.run(1000);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBe(jumps);
    expect(viewer.getFlyover()?.progress_m).toBeGreaterThan(at + 40);
    // «Følg» brings the camera back, the flyover still playing.
    viewer.follow();
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getFlyover()?.following).toBe(true);
  });

  it('the compass follows the bearing the flyover itself turns the camera to', () => {
    // A route that runs east, so the camera does not look north.
    const east = doc([Array.from({ length: 301 }, (_, i): Coord => [10 + (i * 10) / (METRES_PER_DEG * Math.cos((60 * Math.PI) / 180)), 60, 200])]);
    const { viewer, frames, map, camera } = withCamera(east);
    const heard: number[] = [];
    camera.onBearing((b) => heard.push(b));
    viewer.play();
    frames.run(2000);
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.at(-1)).toBe(map.bearing);
  });

  it('setFollowZoom is the follow distance in the state, throws a TypeError for a bad value, and does nothing after destroy()', () => {
    const { viewer } = withCamera();
    viewer.setFollowZoom(1.5);
    expect(viewer.getState().flyover?.zoomOffset).toBe(1.5);
    expect(viewer.getFlyover()?.zoomOffset).toBe(1.5);
    expect(() => viewer.setFollowZoom(Number.NaN)).toThrow(TypeError);
    expect(() => viewer.setFollowZoom('1' as never)).toThrow(TypeError);
    expect(viewer.getState().flyover?.zoomOffset).toBe(1.5);
    viewer.destroy();
    expect(() => viewer.setFollowZoom(2)).not.toThrow();
  });

  it('the follow distance outlives a new route (setRoute)', () => {
    const { viewer } = withCamera();
    viewer.setFollowZoom(-1);
    viewer.setRoute(WITH_ELE);
    expect(viewer.getState().flyover?.zoomOffset).toBe(-1);
  });

  it('a zoom while the flyover is not running starts nothing', () => {
    const { viewer, frames, camera } = withCamera();
    camera.zoomIn(press);
    expect(viewer.getFlyover()?.playing).toBe(false);
    expect(frames.pendingCount).toBe(0);
  });
});

describe('RouteViewer: north up in a 2D flyover', () => {
  const eastRoute = () => doc([Array.from({ length: 301 }, (_, i): Coord => [10 + (i * 10) / (METRES_PER_DEG * Math.cos((60 * Math.PI) / 180)), 60, 200])]);
  const lastJump = (map: FakeMap) => map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { bearing: number };

  it('is off at first, and setNorthUp is in the state (and the state event) and is read back', () => {
    const { viewer, map } = setup({ route: eastRoute() });
    map.finishLoad();
    const states: RouteViewerState[] = [];
    viewer.on('state', (s) => states.push(s));
    expect(viewer.getState().flyover?.northUp).toBe(false);
    viewer.setNorthUp(true);
    expect(viewer.getState().flyover?.northUp).toBe(true);
    expect(viewer.getFlyover()?.northUp).toBe(true);
    expect(states.at(-1)?.flyover?.northUp).toBe(true);
    viewer.setNorthUp(false);
    expect(viewer.getState().flyover?.northUp).toBe(false);
  });

  it('survives setMode (2D to 3D to 2D) and setRoute, and the 2D flyover is north up again', () => {
    const { viewer, map, frames } = setup({ route: eastRoute(), mode: '2d' });
    map.finishLoad();
    viewer.setNorthUp(true);
    viewer.setMode('3d');
    expect(viewer.getState().flyover?.northUp).toBe(true);
    viewer.setMode('2d');
    expect(viewer.getState().flyover?.northUp).toBe(true);
    viewer.setRoute(eastRoute());
    expect(viewer.getState().flyover?.northUp).toBe(true);
    viewer.play();
    frames.run(3000);
    expect(viewer.getState().mode).toBe('2d');
    expect(lastJump(map).bearing).toBe(0);
  });

  it('survives setMode and setRoute while PLAYING: the flyover goes on or stops as before, and north up is still on', () => {
    const { viewer, map, frames } = setup({ route: eastRoute(), mode: '2d' });
    map.finishLoad();
    viewer.play();
    frames.run(2000);
    viewer.setNorthUp(true);
    frames.run(1500);
    expect(lastJump(map).bearing).toBe(0);
    viewer.setMode('3d');
    frames.run(500);
    expect(viewer.getState().flyover?.playing).toBe(true);
    expect(viewer.getState().flyover?.northUp).toBe(true);
    viewer.setMode('2d');
    frames.run(1000);
    expect(viewer.getState().flyover?.playing).toBe(true);
    expect(viewer.getState().flyover?.northUp).toBe(true);
    expect(lastJump(map).bearing).toBe(0);
    viewer.setRoute(eastRoute());
    expect(viewer.getState().flyover?.playing).toBe(false);
    expect(viewer.getState().flyover?.northUp).toBe(true);
    viewer.play();
    frames.run(3000);
    expect(lastJump(map).bearing).toBe(0);
    expect(viewer.getState().flyover?.northUp).toBe(true);
  });

  it('a 2D flyover turns with the route until it is asked, and its marker\'s heading is the route\'s either way', () => {
    const { viewer, map, frames } = setup({ route: eastRoute(), mode: '2d' });
    map.finishLoad();
    const headings: Array<number | null> = [];
    viewer.on('progress', (p) => headings.push(p.heading));
    viewer.play();
    frames.run(3000);
    expect(Math.abs(lastJump(map).bearing - 90)).toBeLessThan(2);
    viewer.setNorthUp(true);
    frames.run(3000);
    expect(lastJump(map).bearing).toBe(0);
    expect(headings.length).toBeGreaterThan(5);
    for (const heading of headings.slice(1)) expect(Math.abs((heading ?? 0) - 90)).toBeLessThan(2);
  });

  it('without a map it does nothing and does not throw', () => {
    const none = new RouteViewer({} as HTMLElement, { route: WITH_ELE }, { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi: () => () => {} });
    expect(() => none.setNorthUp(true)).not.toThrow();
  });
});

describe('RouteViewer: autoplay when a route is replaced later', () => {
  it('plays the new route, and the camera is fitted before the ease to the rig begins, so the first frame does not jump', () => {
    const { viewer, map, frames } = setup({ route: WITH_ELE, autoplay: true });
    map.finishLoad();
    frames.run(500);
    viewer.setRoute(doc([line(11, 61, 2000, 50)]));
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getFlyover()?.progress_m).toBe(0);
    const names = map.calls.map(([n]) => n);
    expect(names.lastIndexOf('fitBounds')).toBeLessThan(names.lastIndexOf('easeTo'));
    frames.run(2000);
    expect(viewer.getFlyover()?.progress_m).toBeGreaterThan(0);
    expect(frames.pendingCount).toBe(1);
  });

  it('with fit: false the camera is left alone and the flyover still starts (it eases to the rig from where the camera is)', () => {
    const { viewer, map } = setup({ route: WITH_ELE, autoplay: true });
    map.finishLoad();
    const fits = map.calls.filter(([n]) => n === 'fitBounds').length;
    viewer.setRoute(doc([line(11, 61, 2000, 50)]), { fit: false });
    expect(map.calls.filter(([n]) => n === 'fitBounds').length).toBe(fits);
    expect(viewer.getFlyover()?.playing).toBe(true);
  });
});

describe('RouteViewer: a lost WebGL context keeps the flyover off until it is back', () => {
  it('play, follow and seek do nothing while it is lost, and work again when it is restored', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    map.fire('webglcontextlost');
    viewer.play();
    viewer.follow();
    viewer.seek(500);
    expect(viewer.getFlyover()?.playing).toBe(false);
    expect(viewer.getFlyover()?.progress_m).toBe(0);
    expect(frames.pendingCount).toBe(0);
    map.fire('webglcontextrestored');
    viewer.play();
    expect(viewer.getFlyover()?.playing).toBe(true);
    viewer.seek(500);
    expect(viewer.getFlyover()?.progress_m).toBe(500);
  });

  it('autoplay waits too: a context lost when the route is drawn does not start it', () => {
    const { viewer, map } = setup({ route: WITH_ELE, autoplay: true });
    map.fire('webglcontextlost');
    map.finishLoad();
    expect(viewer.getFlyover()?.playing).toBe(false);
  });
});

describe('RouteViewer: a lost WebGL context', () => {
  it('pauses the flyover, and a restored context does not start it again', () => {
    const { viewer, frames, map } = setup({ route: WITH_ELE });
    map.finishLoad();
    viewer.play();
    frames.run(500);
    map.fire('webglcontextlost');
    expect(viewer.getFlyover()?.playing).toBe(false);
    expect(viewer.getState().error?.code).toBe('webgl_lost');
    map.fire('webglcontextrestored');
    expect(viewer.getFlyover()?.playing).toBe(false);
    expect(viewer.getState().error).toBeUndefined();
  });
});

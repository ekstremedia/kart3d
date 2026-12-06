// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { fakeMarkerFactory } from '../helpers/fakeMarker.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import type { RouteViewerOptions } from '../../src/route/routeViewer.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import { CURSOR_MAX_OFFSET_M } from '../../src/core/cursor.js';
import type { RouteCursor } from '../../src/core/cursor.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';

const METRES_PER_DEG = 111195.0802;
const north = (lon: number, lat0: number, metres: number): Coord[] => Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, 200]);
const doc = (segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });
/** 3 km due north from (10, 60). */
const NORTH = doc([north(10, 60, 3000)]);
const OTHER = doc([north(11, 61, 3000)]);

const CURSOR_SOURCE = 'kart3d-route-cursor';
const CURSOR_LAYER = 'kart3d-route-cursor-marker';
const ROUND = 'kart3d-route-position-marker';
/** A little more than the ease to the rig at the start of a play (`EASE_MS`, 800). */
const EASE_PAD_MS = 850;
const CAMERA_CALLS = ['jumpTo', 'easeTo', 'fitBounds', 'zoomIn', 'zoomOut', 'resetNorth', 'calculateCameraOptionsFromTo', 'redraw'];

const latAt = (metres: number): number => 60 + metres / METRES_PER_DEG;
const eastOf = (metres: number, lat: number): number => 10 + metres / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180));

function setup(options: RouteViewerOptions = {}, load = true) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const made = fakeMarkerFactory();
  const deps: ViewerDeps = {
    hasWebGl: () => true,
    createMap: () => map,
    createMarker: made.factory,
    mountUi: () => () => {},
    frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
    visibility: new FakeVisibility(),
    prefersReducedMotion: () => false,
  };
  const viewer = new RouteViewer({} as HTMLElement, options, deps);
  if (load) map.finishLoad();
  const play = viewer.play.bind(viewer);
  viewer.play = () => {
    play();
    frames.run(EASE_PAD_MS);
  };
  const drawn = (): number[][] => (map.getSource(CURSOR_SOURCE) as unknown as { data: { features: Array<{ geometry: { coordinates: number[] } }> } }).data.features.map((f) => f.geometry.coordinates);
  const sets = (): number => map.calls.filter(([n, id]) => n === 'setData' && id === CURSOR_SOURCE).length;
  const camera = (): number => map.calls.filter(([n]) => CAMERA_CALLS.includes(n)).length;
  const events: Array<RouteCursor | null> = [];
  viewer.on('cursor', (c) => events.push(c));
  return { map, viewer, frames, drawn, sets, camera, events, ...made };
}

describe('setCursor: a place on the route', () => {
  it('a distance puts the second marker where the route is at that distance, and says so', () => {
    const { viewer, drawn, events } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1500 });
    const [lon, lat] = drawn()[0] as number[];
    expect(lon).toBeCloseTo(10, 9);
    expect((lat as number - 60) * METRES_PER_DEG).toBeCloseTo(1500, 0);
    expect(viewer.getCursor()).toEqual({ distance: 1500, position: [lon, lat] });
    expect(events).toEqual([{ distance: 1500, position: [lon, lat] }]);
  });

  it('a [lon, lat] beside the route is snapped to the nearest place on it', () => {
    const { viewer, drawn } = setup({ route: NORTH });
    viewer.setCursor([eastOf(60, latAt(1200)), latAt(1200)]);
    const c = viewer.getCursor() as RouteCursor;
    expect(c.distance).toBeCloseTo(1200, 1);
    expect(drawn()[0]?.[0]).toBeCloseTo(10, 9);
    expect(((drawn()[0]?.[1] as number) - 60) * METRES_PER_DEG).toBeCloseTo(1200, 1);
  });

  it('a distance beyond the route clamps to its end, and a negative one to its start', () => {
    const { viewer } = setup({ route: NORTH });
    viewer.setCursor({ distance: 99_999 });
    expect(viewer.getCursor()?.distance).toBeCloseTo(3000, 0);
    viewer.setCursor({ distance: -5 });
    expect(viewer.getCursor()).toEqual({ distance: 0, position: [10, 60] });
    viewer.setCursor({ distance: Infinity });
    expect(viewer.getCursor()?.distance).toBeCloseTo(3000, 0);
  });

  it('null clears it from the map and says so; clearing what is not there says nothing', () => {
    const { viewer, drawn, events, sets } = setup({ route: NORTH });
    viewer.setCursor(null);
    expect(events).toEqual([]);
    expect(sets()).toBe(0);
    viewer.setCursor({ distance: 500 });
    viewer.setCursor(null);
    expect(drawn()).toEqual([]);
    expect(viewer.getCursor()).toBeNull();
    expect(events.map((e) => e && e.distance)).toEqual([500, null]);
  });

  it('the same place twice is drawn and announced once (a pointer sends the same distance for many moves)', () => {
    const { viewer, sets, events } = setup({ route: NORTH });
    viewer.setCursor({ distance: 800 });
    viewer.setCursor({ distance: 800 });
    expect(sets()).toBe(1);
    expect(events).toHaveLength(1);
    viewer.setCursor([eastOf(30, latAt(900)), latAt(900)]);
    viewer.setCursor([eastOf(30, latAt(900)), latAt(900)]);
    expect(sets()).toBe(2);
    expect(events).toHaveLength(2);
    viewer.setCursor({ distance: 800 });
    expect(sets()).toBe(3);
  });

  it('getCursor and the event hand out copies: changing them changes nothing', () => {
    const { viewer, drawn, events } = setup({ route: NORTH });
    viewer.setCursor({ distance: 700 });
    const c = viewer.getCursor() as RouteCursor;
    c.position[1] = 0;
    c.distance = 0;
    (events[0] as RouteCursor).position[0] = 0;
    expect(viewer.getCursor()?.distance).toBe(700);
    expect(viewer.getCursor()?.position[0]).toBeCloseTo(10, 9);
    expect(drawn()[0]?.[1]).toBeGreaterThan(60);
  });

  it('is a marker of its own: its layer is on the map, above the round marker, and it does not touch the round marker\'s data', () => {
    const { viewer, map, frames } = setup({ route: NORTH });
    viewer.setCursor({ distance: 700 });
    const ids = map.layers.map((l) => l.id);
    expect(ids.indexOf(CURSOR_LAYER)).toBeGreaterThan(ids.indexOf(ROUND));
    viewer.play();
    frames.run(500);
    const round = (map.getSource('kart3d-route-position') as unknown as { data: { features: unknown[] } }).data.features;
    expect(round).toHaveLength(1);
    expect(viewer.getCursor()?.distance).toBe(700);
  });
});

describe('setCursor: far from the route, or nothing to point at', () => {
  it('a [lon, lat] further than the threshold draws nothing', () => {
    const { viewer, drawn, sets } = setup({ route: NORTH });
    viewer.setCursor([eastOf(CURSOR_MAX_OFFSET_M + 20, latAt(1000)), latAt(1000)]);
    expect(drawn()).toEqual([]);
    expect(viewer.getCursor()).toBeNull();
    expect(sets()).toBe(0);
    viewer.setCursor([eastOf(CURSOR_MAX_OFFSET_M - 20, latAt(1000)), latAt(1000)]);
    expect(drawn()).toHaveLength(1);
  });

  it('and clears the cursor that was there: the pointer is where the route is not', () => {
    const { viewer, drawn, events } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    viewer.setCursor([11, 61]);
    expect(drawn()).toEqual([]);
    expect(viewer.getCursor()).toBeNull();
    expect(events.map((e) => e && e.distance)).toEqual([1000, null]);
  });

  it('a NaN is no place either', () => {
    const { viewer } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    viewer.setCursor({ distance: Number.NaN });
    expect(viewer.getCursor()).toBeNull();
    viewer.setCursor({ distance: 1000 });
    viewer.setCursor([Number.NaN, 60]);
    expect(viewer.getCursor()).toBeNull();
  });

  it('with no route there is nothing to point at: nothing is drawn, nothing is thrown', () => {
    const { viewer, map, events } = setup();
    expect(() => viewer.setCursor({ distance: 10 })).not.toThrow();
    expect(() => viewer.setCursor([10, 60])).not.toThrow();
    expect(viewer.getCursor()).toBeNull();
    expect(events).toEqual([]);
    expect(map.getSource(CURSOR_SOURCE)).toBeUndefined();
  });

  it('anything but null, { distance } and [lon, lat] is a TypeError, and the cursor stays', () => {
    const { viewer } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    for (const bad of [undefined, 5, '5', {}, [1], [1, 2, 3], { distance: '1' }]) {
      expect(() => viewer.setCursor(bad as never), String(bad)).toThrow(TypeError);
    }
    expect(viewer.getCursor()?.distance).toBe(1000);
  });
});

describe('setCursor: when it goes', () => {
  it('setRoute clears it, with a route or with none, with the fit or without', () => {
    const { viewer, drawn, events } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    viewer.setRoute(OTHER);
    expect(drawn()).toEqual([]);
    expect(viewer.getCursor()).toBeNull();
    viewer.setCursor({ distance: 1000 });
    expect(viewer.getCursor()?.position[0]).toBeCloseTo(11, 9); // looked up on the new route
    viewer.setRoute(NORTH, { fit: false });
    expect(viewer.getCursor()).toBeNull();
    viewer.setCursor({ distance: 1000 });
    viewer.setRoute(null);
    expect(viewer.getCursor()).toBeNull();
    expect(drawn()).toEqual([]);
    expect(events.filter((e) => e === null)).toHaveLength(3);
  });

  it('stop() clears it, from a pause and from play', () => {
    const { viewer, drawn, frames } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    viewer.stop();
    expect(drawn()).toEqual([]);
    viewer.setCursor({ distance: 1000 });
    viewer.play();
    frames.run(300);
    viewer.stop();
    expect(viewer.getCursor()).toBeNull();
    expect(drawn()).toEqual([]);
  });

  it('a cursor given before the style has loaded is drawn when the route is', () => {
    const { viewer, map, drawn } = setup({ route: NORTH }, false);
    viewer.setCursor({ distance: 1000 });
    expect(viewer.getCursor()?.distance).toBe(1000);
    expect(map.layers).toEqual([]);
    map.finishLoad();
    expect(drawn()).toHaveLength(1);
  });

  it('a destroyed viewer does nothing, and the map is not called after it is removed', () => {
    const { viewer, map } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    viewer.destroy();
    expect(() => viewer.setCursor({ distance: 5 })).not.toThrow();
    expect(viewer.getCursor()).toBeNull();
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('an unsubscribed listener hears nothing more', () => {
    const { viewer } = setup({ route: NORTH });
    const heard = vi.fn();
    const off = viewer.on('cursor', heard);
    viewer.setCursor({ distance: 10 });
    off();
    viewer.setCursor({ distance: 20 });
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('setCursor never touches the camera or the playback', () => {
  it('paused at a metre: many cursors later no camera call, no frame, no progress, the same flyover', () => {
    const { viewer, frames, camera, map } = setup({ route: NORTH });
    viewer.seek(500);
    frames.run(100);
    const before = { flyover: viewer.getFlyover(), camera: camera(), calls: map.calls.length };
    const heard = vi.fn();
    viewer.on('progress', heard);
    viewer.on('frame', heard);
    for (let d = 0; d <= 3000; d += 150) viewer.setCursor({ distance: d });
    viewer.setCursor([10, 60.01]);
    viewer.setCursor(null);
    frames.run(500);
    expect(heard).not.toHaveBeenCalled();
    expect(viewer.getFlyover()).toEqual(before.flyover);
    expect(camera()).toBe(before.camera);
    // The only things done to the map are the cursor's own data.
    const added = map.calls.slice(before.calls).map(([n, id]) => `${n}:${String(id)}`);
    expect(new Set(added)).toEqual(new Set([`setData:${CURSOR_SOURCE}`]));
  });

  it('while playing: the playhead runs on as it did, the flyover keeps playing, and the cursor never pauses or seeks it', () => {
    const a = setup({ route: NORTH });
    const b = setup({ route: NORTH });
    a.viewer.play();
    b.viewer.play();
    for (let i = 0; i < 20; i++) {
      a.viewer.setCursor({ distance: 100 + i * 50 });
      a.frames.run(50);
      b.frames.run(50);
    }
    expect(a.viewer.getFlyover()?.playing).toBe(true);
    expect(a.viewer.getFlyover()?.progress_m).toBeCloseTo(b.viewer.getFlyover()?.progress_m as number, 6);
    expect(a.camera()).toBe(b.camera());
  });

  it('survives play, pause and the user taking the camera: the same cursor on the map, the same event count', () => {
    const { viewer, frames, map, drawn, events } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    const place = drawn();
    viewer.play();
    frames.run(600);
    expect(drawn()).toEqual(place);
    map.fireUserMove(); // the camera is let go, the flyover plays on
    frames.run(300);
    expect(viewer.getFlyover()?.following).toBe(false);
    expect(drawn()).toEqual(place);
    viewer.pause();
    frames.run(100);
    expect(drawn()).toEqual(place);
    expect(viewer.getCursor()?.distance).toBe(1000);
    expect(events).toHaveLength(1);
    // And it can still move while the camera is let go.
    viewer.setCursor({ distance: 1200 });
    expect(drawn()).not.toEqual(place);
    expect(viewer.getFlyover()?.following).toBe(false);
  });

  it('survives 2D and 3D, and a seek (the host\'s own, to the same place or elsewhere)', () => {
    const { viewer } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    viewer.setMode('2d');
    viewer.setMode('3d');
    viewer.seek(2000);
    expect(viewer.getCursor()?.distance).toBe(1000);
  });
});

describe('setCursor: the theme and a host marker', () => {
  const paint = (map: FakeMap, name: string) => map.paintProps.get(`${CURSOR_LAYER}.${name}`);

  it('is drawn in the theme\'s cursor colours, and recoloured when the theme changes, with the cursor kept', () => {
    const { viewer, map } = setup({ route: NORTH, theme: 'light' });
    viewer.setCursor({ distance: 1000 });
    expect(paint(map, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.light.cursor);
    viewer.setTheme('dark');
    expect(paint(map, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.dark.cursor);
    expect(paint(map, 'circle-stroke-color')).toBe(MAP_COLOR_DEFAULTS.dark.cursorStroke);
    viewer.setTheme('light');
    expect(paint(map, 'circle-color')).toBe(MAP_COLOR_DEFAULTS.light.cursor);
    expect(viewer.getCursor()?.distance).toBe(1000);
  });

  it('with the host\'s own marker set (the round one is hidden) the cursor is still a map layer, drawn and visible', () => {
    const element = document.createElement('div');
    const { viewer, map, drawn, markers } = setup({ route: NORTH, marker: { element, showAtStart: true } });
    expect(map.layoutProps.get(`${ROUND}.visibility`)).toBe('none');
    viewer.setCursor({ distance: 1000 });
    expect(drawn()).toHaveLength(1);
    expect(map.layoutProps.get(`${CURSOR_LAYER}.visibility`)).toBeUndefined(); // never hidden
    expect(markers[0]?.onMap).toBe(true);
    viewer.setMarker(null);
    expect(drawn()).toHaveLength(1);
    viewer.setMarker({ element });
    expect(viewer.getCursor()?.distance).toBe(1000);
  });
});

describe('setCursor: the same rig as the position marker, a route near itself, and a lost style', () => {
  const ROUND_SOURCE = 'kart3d-route-position';
  const roundAt = (map: FakeMap): number[][] =>
    (map.getSource(ROUND_SOURCE) as unknown as { data: { features: Array<{ geometry: { coordinates: number[] } }> } }).data.features.map((f) => f.geometry.coordinates);

  it('seek(d) puts the position marker exactly where setCursor({ distance: d }) puts the cursor', () => {
    const { viewer, map, drawn } = setup({ route: NORTH });
    for (const d of [0, 10, 1234, 2999.5, 3000]) {
      viewer.seek(d);
      viewer.setCursor({ distance: d });
      expect(roundAt(map)).toEqual(drawn());
    }
  });

  it('a route that passes near itself (out and back, 20 m apart): a [lon, lat] snaps to the nearer pass, so the host should send a distance when it knows it', () => {
    // 2 km north along lon 10, a step 20 m east, 2 km back south: the pass home is 2020 m on the way.
    const out = north(10, 60, 2000);
    const eastLon = eastOf(20, latAt(2000));
    const back = out.map((c): Coord => [eastLon, c[1], c[2]]).reverse();
    const { viewer } = setup({ route: doc([[...out, ...back]]) });
    viewer.setCursor([eastOf(5, latAt(1500)), latAt(1500)]);
    expect(viewer.getCursor()?.distance).toBeCloseTo(1500, -1);
    viewer.setCursor([eastLon - (eastLon - 10) * 0.25, latAt(1500)]);
    const home = viewer.getCursor()?.distance as number;
    expect(home).toBeGreaterThan(2400);
    expect(home).toBeCloseTo(2000 + 20 + 500, -1);
    // A distance is not guessed at: the same place on the way out, by distance.
    viewer.setCursor({ distance: 1500 });
    expect(viewer.getCursor()?.distance).toBe(1500);
  });

  it('is drawn again when the style is made again: set while the map had no style, or lost with it', () => {
    const { viewer, map, drawn } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    const first = drawn();
    map.loseContext();
    viewer.setCursor({ distance: 2000 });
    const second = viewer.getCursor()?.position as [number, number];
    // MapLibre makes the style again; its sources start empty.
    (map.getSource(CURSOR_SOURCE) as unknown as { setData(d: unknown): void }).setData({ type: 'FeatureCollection', features: [] });
    expect(drawn()).toEqual([]);
    map.restoreContext();
    expect(drawn()).toEqual([second]);
    expect(drawn()).not.toEqual(first);
  });

  it('a cleared cursor stays cleared after the style is made again', () => {
    const { viewer, map, drawn } = setup({ route: NORTH });
    viewer.setCursor({ distance: 1000 });
    map.loseContext();
    viewer.setCursor(null);
    map.restoreContext();
    expect(drawn()).toEqual([]);
  });
});

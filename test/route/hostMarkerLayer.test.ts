// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeMap, IDENTITY_MATRIX } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { fakeMarkerFactory } from '../helpers/fakeMarker.js';
import { RecordingLayer, fakeMarkerLayerFactory, fakeMercator } from '../helpers/fakeMarkerLayer.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import type { RouteViewerOptions } from '../../src/route/routeViewer.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { FlyoverFrame } from '../../src/flyover/types.js';
import { HOST_MARKER_LAYER_ID } from '../../src/map/hostMarkerLayer.js';

const METRES_PER_DEG = 111195.0802;
const line = (lon: number, lat0: number, metres: number): Coord[] => Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, 200]);
const east = (lon0: number, lat: number, metres: number): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon0 + (i * 10) / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat, 200]);
const doc = (segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });
const NORTH = doc([line(10, 60, 3000)]);
const EAST = doc([east(10, 60, 3000)]);
const OTHER = doc([line(11, 61, 3000)]);

const ROUND = 'kart3d-route-position-marker';
const CURSOR = 'kart3d-route-cursor-marker';
/** A little more than the ease to the rig at the start of a play (`EASE_MS`, 800). */
const EASE_PAD_MS = 850;

function setup(options: RouteViewerOptions = {}, extra: Partial<ViewerDeps> = {}) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const element = fakeMarkerFactory();
  const layerFactory = fakeMarkerLayerFactory();
  const createMap = vi.fn(() => map);
  const deps: ViewerDeps = {
    hasWebGl: () => true,
    createMap,
    createMarker: element.factory,
    createMarkerLayer: layerFactory.factory,
    mercator: fakeMercator,
    mountUi: () => () => {},
    frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
    visibility: new FakeVisibility(),
    prefersReducedMotion: () => false,
    ...extra,
  };
  const viewer = new RouteViewer({} as HTMLElement, options, deps);
  map.finishLoad();
  const play = viewer.play.bind(viewer);
  viewer.play = () => {
    play();
    frames.run(EASE_PAD_MS);
  };
  const seen: Array<FlyoverFrame | null> = [];
  viewer.on('frame', (f) => seen.push(f));
  const roundVisibility = (): unknown => map.layoutProps.get(`${ROUND}.visibility`);
  const order = (): string[] => map.layers.map((l) => l.id);
  const lastFrame = (): FlyoverFrame | null => seen.filter((f) => f !== null).at(-1) ?? null;
  return { map, viewer, frames, createMap, deps, ...layerFactory, elements: element, roundVisibility, order, seen, lastFrame };
}

/** Where the model's origin lands, for a draw whose matrix is the identity: the mercator point the pose stands on. */
const originOf = (matrix: number[]): [number, number, number] => [matrix[12] as number, matrix[13] as number, matrix[14] as number];
/** Lets the microtask that drops a failed layer run. */
const flush = (): Promise<void> => Promise.resolve();

afterEach(() => vi.restoreAllMocks());

describe('the marker shapes', () => {
  it('takes a layer in the option, in setMarker and gives the round marker up', () => {
    const layer = new RecordingLayer();
    const { viewer, roundVisibility } = setup({ route: NORTH, marker: { layer } });
    expect(roundVisibility()).toBe('none');
    viewer.setMarker(null);
    expect(roundVisibility()).toBe('visible');
    viewer.setMarker({ layer });
    expect(roundVisibility()).toBe('none');
  });

  it('throws a TypeError for both an element and a layer, or for neither, before anything is made', () => {
    const { deps, createMap } = setup({});
    createMap.mockClear();
    const both = { element: document.createElement('div'), layer: new RecordingLayer() };
    expect(() => new RouteViewer({} as HTMLElement, { marker: both }, deps)).toThrow(TypeError);
    expect(() => new RouteViewer({} as HTMLElement, { marker: {} }, deps)).toThrow(TypeError);
    expect(() => new RouteViewer({} as HTMLElement, { marker: { showAtStart: true } }, deps)).toThrow(TypeError);
    expect(createMap).not.toHaveBeenCalled();
  });

  it('throws a TypeError from setMarker for those too, and the marker in place stays', () => {
    const layer = new RecordingLayer();
    const { viewer, map, roundVisibility } = setup({ route: NORTH, marker: { layer } });
    const addsBefore = map.counts.addLayer;
    expect(() => viewer.setMarker({ element: document.createElement('div'), layer })).toThrow(TypeError);
    expect(() => viewer.setMarker({} as never)).toThrow(TypeError);
    expect(() => viewer.setMarker({ layer: { add() {} } as never })).toThrow(/render/);
    expect(() => viewer.setMarker({ layer: { render() {}, add: 'x' } as never })).toThrow(/layer\.add/);
    expect(() => viewer.setMarker({ layer: { render() {}, remove: 1 } as never })).toThrow(/layer\.remove/);
    expect(() => viewer.setMarker({ layer: 5 } as never)).toThrow(TypeError);
    expect(() => viewer.setMarker({ layer: null } as never)).toThrow(TypeError);
    expect(() => viewer.setMarker({ layer, showAtStart: 'yes' as never })).toThrow(/marker\.showAtStart/);
    expect(roundVisibility()).toBe('none');
    expect(map.counts.addLayer).toBe(addsBefore);
    expect(layer.calls).toEqual(['add']);
  });

  it('a layer marker with no layer factory in the dependencies leaves the round marker', () => {
    const { roundVisibility, viewer } = setup({ route: NORTH, marker: { layer: new RecordingLayer() } }, { createMarkerLayer: undefined });
    expect(roundVisibility()).toBe('visible');
    viewer.setMarker({ layer: new RecordingLayer() });
    expect(roundVisibility()).toBe('visible');
    const b = setup({ route: NORTH, marker: { layer: new RecordingLayer() } }, { mercator: undefined });
    expect(b.roundVisibility()).toBe('visible');
  });
});

describe('the map layer', () => {
  it('is one custom layer in the 3d rendering mode, put after the route\'s lines and circles and before the cursor, once', () => {
    const layer = new RecordingLayer();
    const { map, made, order } = setup({ route: NORTH, marker: { layer } });
    expect(made).toHaveLength(1);
    expect(made[0]?.spec).toMatchObject({ id: HOST_MARKER_LAYER_ID, type: 'custom', renderingMode: '3d' });
    expect(order()).toEqual([
      'kart3d-route-casing',
      'kart3d-route-line',
      'kart3d-route-walked-line',
      'kart3d-route-start',
      'kart3d-route-end',
      ROUND,
      HOST_MARKER_LAYER_ID,
      CURSOR,
    ]);
    expect(map.calls.filter(([n, id]) => n === 'addLayer' && id === HOST_MARKER_LAYER_ID)).toEqual([['addLayer', HOST_MARKER_LAYER_ID, CURSOR]]);
    expect(layer.calls).toEqual(['add']);
    expect(layer.added[0]?.gl).toBe(map.gl);
  });

  it('is not put on before the route is drawn, and then goes in under the cursor\'s circle', () => {
    const layer = new RecordingLayer();
    const { map, viewer, order, made } = setup({ marker: { layer } });
    expect(made).toHaveLength(0);
    expect(layer.calls).toEqual([]);
    expect(order()).toEqual([]);
    viewer.setRoute(NORTH);
    expect(order().slice(-2)).toEqual([HOST_MARKER_LAYER_ID, CURSOR]);
    expect(layer.calls).toEqual(['add']);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
  });

  it('is set after the route is drawn: the same place, and the cursor stays on top of it', () => {
    const layer = new RecordingLayer();
    const { viewer, order } = setup({ route: NORTH });
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    viewer.setMarker({ layer });
    expect(order().slice(-3)).toEqual([ROUND, HOST_MARKER_LAYER_ID, CURSOR]);
    viewer.setCursor({ distance: 500 });
    expect(order().at(-1)).toBe(CURSOR);
  });

  it('a new route, 2D and 3D, a change of basemap and a theme change keep it, and `add` is called once', () => {
    const layer = new RecordingLayer();
    const { map, viewer, made } = setup({ route: NORTH, marker: { layer } });
    const adds = map.counts.addLayer;
    viewer.setRoute(OTHER);
    viewer.setMode('2d');
    viewer.setMode('3d');
    viewer.setBasemap('toporaster');
    viewer.setTheme('dark');
    map.fire('style.load'); // a style event that is not a rebuilt style: the layer is still there
    expect(map.counts.addLayer).toBe(adds);
    expect(made).toHaveLength(1);
    expect(layer.calls).toEqual(['add']);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
  });

  it('is taken off, and `remove` called with the context, when the marker is cleared or replaced, and when the viewer is destroyed', () => {
    const a = new RecordingLayer();
    const b = new RecordingLayer();
    const { map, viewer, order } = setup({ route: NORTH, marker: { layer: a } });
    viewer.setMarker({ layer: b });
    expect(a.calls).toEqual(['add', 'remove']);
    expect(a.removed[0]).toBe(map.gl);
    expect(b.calls).toEqual(['add']);
    expect(order().filter((id) => id === HOST_MARKER_LAYER_ID)).toHaveLength(1);
    viewer.setMarker(null);
    expect(b.calls).toEqual(['add', 'remove']);
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    viewer.setMarker({ layer: a });
    viewer.destroy();
    expect(a.calls).toEqual(['add', 'remove', 'add', 'remove']);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('the same layer in a new marker object (a changed `showAtStart`) is not taken off and made again: no `remove`, no `add`, the draw goes on', () => {
    const layer = new RecordingLayer();
    const { map, viewer, frames, order, made, seen } = setup({ route: NORTH, marker: { layer, showAtStart: false } });
    expect(made).toHaveLength(1);
    viewer.setMarker({ layer, showAtStart: true });
    expect(layer.calls).toEqual(['add']);
    expect(made).toHaveLength(1);
    expect(order().filter((id) => id === HOST_MARKER_LAYER_ID)).toHaveLength(1);
    // The new setting is read: it is parked at the start now, and drawn.
    expect(seen.at(-1)?.playing).toBe(false);
    layer.renders.length = 0;
    map.draw();
    expect(layer.renders).toHaveLength(1);
    viewer.setMarker({ layer, showAtStart: false });
    expect(layer.calls.filter((c) => c !== 'render')).toEqual(['add']);
    expect(seen.at(-1)).toBeNull();
    viewer.play();
    frames.run(300);
    viewer.setMarker({ layer });
    expect(layer.calls.filter((c) => c !== 'render')).toEqual(['add']);
    layer.renders.length = 0;
    map.draw();
    expect(layer.renders).toHaveLength(1); // still playing, still drawn
    // A different layer is replaced as before.
    const other = new RecordingLayer();
    viewer.setMarker({ layer: other });
    expect(layer.calls.filter((c) => c !== 'render')).toEqual(['add', 'remove']);
    expect(other.calls).toEqual(['add']);
  });

  it('a layer that threw stays dropped when the same object is given again, and the round marker stays too until a layer works', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const layer = new RecordingLayer();
    layer.throwIn = 'add';
    const { viewer, roundVisibility } = setup({ route: NORTH, marker: { layer } });
    await flush();
    expect(roundVisibility()).not.toBe('none');
    layer.throwIn = null;
    viewer.setMarker({ layer, showAtStart: true });
    expect(layer.calls.filter((c) => c !== 'render')).toEqual(['add', 'remove', 'add']); // given again after it was dropped: a fresh start
    expect(roundVisibility()).toBe('none');
  });

  it('a layer marker replaces an element marker and the other way round: one kind at a time', () => {
    const layer = new RecordingLayer();
    const element = document.createElement('div');
    const { viewer, elements, order, roundVisibility } = setup({ route: NORTH, marker: { element } });
    expect(elements.markers).toHaveLength(1);
    viewer.setMarker({ layer });
    expect(elements.markers[0]?.onMap).toBe(false);
    expect(order()).toContain(HOST_MARKER_LAYER_ID);
    expect(roundVisibility()).toBe('none');
    viewer.setMarker({ element });
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    expect(layer.calls).toEqual(['add', 'remove']);
    expect(roundVisibility()).toBe('none');
  });
});

describe('what the host is drawn with', () => {
  it('render is called at every draw of the map, with a pose that stands on the last frame\'s place, the course and the terrain', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map, lastFrame } = setup({ route: EAST, marker: { layer } });
    map.terrainHeight = () => 321;
    viewer.play();
    frames.run(600);
    const frame = lastFrame() as FlyoverFrame;
    const draws = 5;
    for (let i = 0; i < draws; i++) map.draw();
    expect(layer.renders).toHaveLength(draws);
    const call = layer.renders.at(-1) as (typeof layer.renders)[number];
    expect(call.gl).toBe(map.gl);
    expect(call.pose.frame).toBe(frame);
    expect(call.pose.position).toEqual(frame.position);
    expect(call.pose.course).toBeCloseTo(90, 0);
    expect(call.pose.mode).toBe('3d');
    expect(call.pose.cameraBearing).toBe(map.getBearing());
    expect(call.pose.cameraPitch).toBe(map.getPitch());
    expect(call.pose.matrix).toBeInstanceOf(Float32Array);
    // with the identity as the map's matrix, the origin lands on the mercator point of the place, at the terrain's height
    const expected = fakeMercator(frame.position, 321);
    const [x, y, z] = originOf(call.matrix);
    expect(x).toBeCloseTo(expected.x, 6);
    expect(y).toBeCloseTo(expected.y, 6);
    expect(z).toBeCloseTo(expected.z, 9);
  });

  it('is right while the camera moves and no frame comes (free look, a pause): the pose is made for the draw', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(400);
    viewer.pause();
    frames.run(100);
    const framesBefore = frames.pendingCount;
    map.bearing = 10;
    map.pitch = 40;
    map.draw(IDENTITY_MATRIX());
    const shifted = IDENTITY_MATRIX();
    shifted[12] = 0.25; // the camera moved: the map's own matrix changed, and no frame came
    map.bearing = 20;
    map.pitch = 70;
    map.draw(shifted);
    expect(frames.pendingCount).toBe(framesBefore);
    const [a, b] = layer.renders.slice(-2) as [(typeof layer.renders)[number], (typeof layer.renders)[number]];
    expect(a.pose.cameraBearing).toBe(10);
    expect(a.pose.cameraPitch).toBe(40);
    expect(b.pose.cameraBearing).toBe(20);
    expect(b.pose.cameraPitch).toBe(70);
    expect(a.pose.frame).toBe(b.pose.frame);
    expect(originOf(b.matrix)[0] - originOf(a.matrix)[0]).toBeCloseTo(0.25, 6);
  });

  it('follows the frame while playing: the next draw stands on the next place', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    map.draw();
    frames.run(1000);
    map.draw();
    const [a, b] = layer.renders.slice(-2) as [(typeof layer.renders)[number], (typeof layer.renders)[number]];
    expect(b.pose.frame.progress_m).toBeGreaterThan(a.pose.frame.progress_m);
    expect(b.pose.position[1]).toBeGreaterThan(a.pose.position[1]);
    expect(b.pose.frame.playing).toBe(true);
  });

  it('draws nothing while the frame is null: before the first frame, after stop(), with no route', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    expect(map.draw()).toBe(1);
    expect(layer.renders).toHaveLength(0);
    viewer.play();
    frames.run(300);
    map.draw();
    expect(layer.renders).toHaveLength(1);
    viewer.stop();
    map.draw();
    expect(layer.renders).toHaveLength(1);
    viewer.play();
    frames.run(300);
    viewer.setRoute(null);
    map.draw();
    expect(layer.renders).toHaveLength(1);
  });

  it('with showAtStart it stands at the first point before play, after stop() and after a new route, turned to the first stretch of line', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map, lastFrame } = setup({ route: EAST, marker: { layer, showAtStart: true } });
    map.draw();
    expect(layer.renders).toHaveLength(1);
    const start = layer.renders[0]?.pose as (typeof layer.renders)[number]['pose'];
    expect(start.frame.playing).toBe(false);
    expect(start.frame.progress_m).toBe(0);
    expect(start.position[0]).toBeCloseTo(10, 6);
    expect(start.course).toBeCloseTo(90, 0);
    viewer.play();
    frames.run(500);
    viewer.stop();
    map.draw();
    expect(layer.renders).toHaveLength(2);
    expect(lastFrame()?.progress_m).toBe(0);
    viewer.setRoute(NORTH);
    map.draw();
    expect(layer.renders).toHaveLength(3);
    expect(layer.renders[2]?.pose.course).toBeCloseTo(0, 0);
    expect(layer.renders[2]?.pose.frame.playing).toBe(false);
  });

  it('showAtStart is the host\'s choice for a layer marker set later too, and false is the default', () => {
    const layer = new RecordingLayer();
    const { viewer, map } = setup({ route: NORTH });
    viewer.setMarker({ layer });
    map.draw();
    expect(layer.renders).toHaveLength(0);
    viewer.setMarker({ layer, showAtStart: true });
    map.draw();
    expect(layer.renders).toHaveLength(1);
  });
});

describe('never under the ground', () => {
  it('in 3D nothing is drawn while the terrain under the playhead is not known (the map answers 0 for a tile that has not loaded)', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    map.terrainLoaded = () => false;
    viewer.play();
    frames.run(400);
    map.draw();
    map.draw();
    expect(layer.renders).toHaveLength(0);
    expect(layer.calls).toEqual(['add']);
    map.terrainLoaded = () => true;
    map.draw();
    expect(layer.renders).toHaveLength(1);
    expect(layer.renders[0]?.pose.mode).toBe('3d');
  });

  it('a terrain that is off in 3D (null) draws nothing either', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    map.terrainHeight = () => null;
    viewer.play();
    frames.run(300);
    map.draw();
    expect(layer.renders).toHaveLength(0);
  });

  it('is read at every draw and never kept: a finer tile changing the height moves the origin', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    map.terrainHeight = () => 100;
    map.draw();
    map.terrainHeight = () => 103;
    map.draw();
    const [a, b] = layer.renders.slice(-2) as [(typeof layer.renders)[number], (typeof layer.renders)[number]];
    const k = fakeMercator(a.pose.position, 0).scale;
    expect((originOf(b.matrix)[2] - originOf(a.matrix)[2]) / k).toBeCloseTo(3, 3);
  });

  it('in 2D the origin is at height 0, groundAt is null, and the terrain is not asked', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer }, mode: '2d' });
    viewer.play();
    frames.run(300);
    const asked = map.calls.filter(([n]) => n === 'queryTerrainElevation').length;
    layer.onRender = (pose) => {
      expect(pose.groundAt(10, 0)).toBeNull();
      expect(pose.groundAt(0, -5)).toBeNull();
    };
    // the map answers 0 or null with terrain off; 2D does not rely on it
    map.terrainHeight = () => null;
    map.draw();
    expect(layer.renders).toHaveLength(1);
    expect(layer.renders[0]?.pose.mode).toBe('2d');
    expect(originOf(layer.renders[0]?.matrix as number[])[2]).toBe(0);
    expect(map.calls.filter(([n]) => n === 'queryTerrainElevation').length - asked).toBeLessThanOrEqual(0);
  });

  it('a 3D to 2D switch changes the pose of the next draw and keeps the layer', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    map.draw();
    viewer.setMode('2d');
    map.draw();
    viewer.setMode('3d');
    map.draw();
    expect(layer.renders.map((r) => r.pose.mode)).toEqual(['3d', '2d', '3d']);
    expect(layer.calls.filter((c) => c === 'add')).toHaveLength(1);
  });
});

describe('groundAt', () => {
  it('reads the terrain at an offset in the marker\'s own frame, less the height at the origin', () => {
    const layer = new RecordingLayer();
    // The ground rises one metre for each metre north, from 100 m at 60 N.
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    map.terrainHeight = (_lon, lat) => 100 + (lat - 60) * METRES_PER_DEG;
    viewer.play();
    frames.run(300);
    const reads: Array<[string, number | null]> = [];
    layer.onRender = (pose) => {
      reads.push(['ahead', pose.groundAt(20, 0)]);
      reads.push(['behind', pose.groundAt(-10, 0)]);
      reads.push(['right', pose.groundAt(0, 5)]);
      reads.push(['here', pose.groundAt(0, 0)]);
    };
    map.draw();
    const by = Object.fromEntries(reads) as Record<string, number | null>;
    expect(by.ahead).toBeCloseTo(20, 1); // course north: forward is up the slope
    expect(by.behind).toBeCloseTo(-10, 1);
    expect(by.right).toBeCloseTo(0, 1); // east of a north-going line: level
    expect(by.here).toBeCloseTo(0, 6);
  });

  it('turns with the course: for a route going east, forward is level and the right hand is downhill (south)', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: EAST, marker: { layer } });
    map.terrainHeight = (_lon, lat) => 100 + (lat - 60) * METRES_PER_DEG;
    viewer.play();
    frames.run(300);
    let read: { ahead: number | null; right: number | null; left: number | null } | null = null;
    layer.onRender = (pose) => {
      read = { ahead: pose.groundAt(30, 0), right: pose.groundAt(0, 8), left: pose.groundAt(0, -8) };
    };
    map.draw();
    const r = read as unknown as { ahead: number; right: number; left: number };
    expect(r.ahead).toBeCloseTo(0, 1);
    expect(r.right).toBeCloseTo(-8, 1);
    expect(r.left).toBeCloseTo(8, 1);
  });

  it('is null where the terrain at the offset is not known, and when the terrain is gone', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    let read: Array<number | null> = [];
    layer.onRender = (pose) => {
      const originLat = pose.position[1];
      map.terrainLoaded = (_lon, lat) => lat <= originLat + 1e-9; // tiles ahead have not loaded
      read = [pose.groundAt(0, 0), pose.groundAt(50, 0), pose.groundAt(-50, 0)];
      map.terrainLoaded = () => true;
    };
    map.draw();
    expect(read).toEqual([0, null, 0]);
  });
});

describe('the repaint', () => {
  it('a frame asks for a draw of the map, also while the camera is let go and nothing else would', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    map.fireUserMove();
    expect(viewer.getState().flyover?.following).toBe(false);
    map.draw(); // the map's own draw answers the request
    expect(map.repaintPending).toBe(false);
    const before = map.repaintRequests;
    const jumps = map.calls.filter(([n]) => n === 'jumpTo').length;
    frames.run(200);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBe(jumps); // the camera was not touched
    expect(map.repaintRequests - before).toBeGreaterThanOrEqual(10);
    expect(map.repaintPending).toBe(true);
  });

  it('a seek while paused asks for one, and stop() asks for the draw that erases the marker', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    viewer.pause();
    map.draw();
    const before = map.repaintRequests;
    viewer.seek(900);
    expect(map.repaintRequests).toBeGreaterThan(before);
    map.draw();
    const mid = map.repaintRequests;
    viewer.stop();
    expect(map.repaintRequests).toBeGreaterThan(mid);
  });

  it('host.repaint() asks for a draw (a blink while paused)', () => {
    const layer = new RecordingLayer();
    const { map } = setup({ route: NORTH, marker: { layer } });
    map.draw();
    const before = map.repaintRequests;
    layer.added[0]?.repaint();
    expect(map.repaintRequests).toBe(before + 1);
    expect(map.repaintPending).toBe(true);
  });

  it('without a layer marker the viewer never asks for a repaint', () => {
    const { viewer, frames, map } = setup({ route: NORTH, marker: { element: document.createElement('div') } });
    viewer.play();
    frames.run(500);
    expect(map.repaintRequests).toBe(0);
    const b = setup({ route: NORTH });
    b.viewer.play();
    b.frames.run(500);
    expect(b.map.repaintRequests).toBe(0);
  });

  it('a map that throws from triggerRepaint does not end the frame', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
    map.triggerRepaint = () => {
      throw new Error('no style');
    };
    viewer.play();
    expect(() => frames.run(300)).not.toThrow();
    expect(viewer.getFlyover()?.playing).toBe(true);
  });
});

describe('the drawNow tie stays with element markers', () => {
  it('a layer marker never has the map redrawn in the middle of the flyover\'s frame; an element marker does', () => {
    const a = setup({ route: NORTH, marker: { layer: new RecordingLayer() } });
    a.viewer.play();
    a.frames.run(500);
    expect(a.map.calls.filter(([n]) => n === 'redraw')).toHaveLength(0);
    const b = setup({ route: NORTH, marker: { element: document.createElement('div') } });
    b.viewer.play();
    b.frames.run(500);
    expect(b.map.calls.filter(([n]) => n === 'redraw').length).toBeGreaterThan(10);
  });
});

describe('it survives', () => {
  it('a lost and restored graphics context: `remove` is called with the lost one, `add` again with the new one, the layer is back in its place', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map, order } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    const first = map.gl;
    map.loseContext();
    expect(layer.calls).toEqual(['add', 'remove']);
    expect(layer.removed[0]).toBe(first);
    expect((layer.removed[0] as typeof map.gl).lost).toBe(true);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeUndefined();
    map.restoreContext();
    expect(layer.calls).toEqual(['add', 'remove', 'add']);
    expect(layer.added[1]?.gl).toBe(map.gl);
    expect(map.gl).not.toBe(first);
    expect(order().slice(-2)).toEqual([HOST_MARKER_LAYER_ID, CURSOR]);
    viewer.play();
    frames.run(300);
    layer.renders.length = 0;
    map.draw();
    expect(layer.renders).toHaveLength(1);
  });

  it('the same when the style is loaded before the context is announced, and when it is announced first and the style comes later', () => {
    for (const style of ['before', 'later'] as const) {
      const layer = new RecordingLayer();
      const { viewer, frames, map } = setup({ route: NORTH, marker: { layer } });
      viewer.play();
      frames.run(300);
      map.loseContext();
      map.restoreContext(style);
      if (style === 'later') {
        expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeUndefined();
        map.fire('style.load');
      }
      expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
      expect(layer.calls).toEqual(['add', 'remove', 'add']);
    }
  });

  it('two lost contexts in a row, and a destroy while lost: `add` and `remove` always alternate, and nothing is called after remove()', () => {
    const layer = new RecordingLayer();
    const { viewer, map } = setup({ route: NORTH, marker: { layer } });
    map.loseContext();
    map.restoreContext();
    map.loseContext();
    map.restoreContext();
    map.loseContext();
    viewer.destroy();
    expect(layer.calls).toEqual(['add', 'remove', 'add', 'remove', 'add', 'remove']);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('a `remove` that throws while the context is lost is warned once and the layer still comes back', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const layer = new RecordingLayer();
    layer.throwIn = 'remove';
    const { map } = setup({ route: NORTH, marker: { layer } });
    map.loseContext();
    map.restoreContext();
    map.loseContext();
    map.restoreContext();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(layer.calls).toEqual(['add', 'remove', 'add', 'remove', 'add']);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
  });

  it('a style made again with no context loss (the layer gone, `remove` never called): `remove` first, then `add`', () => {
    const layer = new RecordingLayer();
    const { map } = setup({ route: NORTH, marker: { layer } });
    // The style was replaced under the viewer: MapLibre dropped the custom layer without telling it.
    map.layers = map.layers.filter((l) => l.id !== HOST_MARKER_LAYER_ID);
    map.fire('style.load');
    expect(layer.calls).toEqual(['add', 'remove', 'add']);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
  });

  it('a restart of the map\'s workers (the style rebuilt with the graphics context ALIVE): `remove` with the live context, then `add`, the layer back in place', () => {
    const layer = new RecordingLayer();
    const { viewer, frames, map, order } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    const live = map.gl;
    map.restartWorkers();
    expect(layer.calls).toEqual(['add', 'remove', 'add']);
    expect(layer.removed[0]).toBe(live);
    expect((layer.removed[0] as typeof map.gl).lost).toBe(false); // the context was never lost: `remove` frees for real
    expect(layer.added[1]?.gl).toBe(live);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
    expect(order().slice(-2)).toEqual([HOST_MARKER_LAYER_ID, CURSOR]);
    layer.renders.length = 0;
    map.draw();
    expect(layer.renders).toHaveLength(1);
    map.restartWorkers();
    expect(layer.calls.filter((c) => c !== 'render')).toEqual(['add', 'remove', 'add', 'remove', 'add']);
  });

  it('a lost context while a marker is cleared and set again: no layer is left behind', () => {
    const layer = new RecordingLayer();
    const { viewer, map, order } = setup({ route: NORTH, marker: { layer } });
    map.loseContext();
    viewer.setMarker(null);
    map.restoreContext();
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    expect(layer.calls).toEqual(['add', 'remove']);
    viewer.setMarker({ layer });
    expect(layer.calls).toEqual(['add', 'remove', 'add']);
  });
});

describe('a host that throws', () => {
  it('in `render`: warned once, the layer marker is dropped (taken off the map, `remove` called) and the round marker comes back', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const layer = new RecordingLayer();
    layer.throwIn = 'render';
    const { viewer, frames, map, roundVisibility, order } = setup({ route: NORTH, marker: { layer } });
    viewer.play();
    frames.run(300);
    expect(() => map.draw()).not.toThrow();
    expect(() => map.draw()).not.toThrow(); // a second draw before the microtask: the host is not called again
    expect(layer.renders).toHaveLength(1);
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('render');
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    expect(layer.calls).toEqual(['add', 'render', 'remove']);
    expect(roundVisibility()).toBe('visible');
    // the round marker is where the flyover is, and the viewer plays on
    const data = (map.getSource('kart3d-route-position') as unknown as { data: { features: unknown[] } }).data;
    expect(data.features).toHaveLength(1);
    frames.run(300);
    expect(viewer.getFlyover()?.playing).toBe(true);
    map.draw();
    expect(layer.renders).toHaveLength(1);
  });

  it('in `add`: warned once, dropped, `remove` called with the context `add` was given, the round marker is back, and the viewer is made', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const layer = new RecordingLayer();
    layer.throwIn = 'add';
    let viewer: ReturnType<typeof setup>['viewer'] | undefined;
    let s: ReturnType<typeof setup> | undefined;
    expect(() => {
      s = setup({ route: NORTH, marker: { layer } });
      viewer = s.viewer;
    }).not.toThrow();
    await flush();
    const { map, roundVisibility, order } = s as ReturnType<typeof setup>;
    expect(viewer).toBeDefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('add');
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    expect(layer.calls).toEqual(['add', 'remove']);
    expect(layer.removed[0]).toBe(map.gl);
    expect(roundVisibility()).toBe('visible');
  });

  it('the host can set a working layer after a failed one', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = new RecordingLayer();
    bad.throwIn = 'render';
    const good = new RecordingLayer();
    const { viewer, frames, map, order } = setup({ route: NORTH, marker: { layer: bad } });
    viewer.play();
    frames.run(300);
    map.draw();
    await flush();
    viewer.setMarker({ layer: good });
    expect(order()).toContain(HOST_MARKER_LAYER_ID);
    frames.run(100); // the flyover is still playing: the next frame stands the new marker on the playhead
    map.draw();
    expect(good.renders).toHaveLength(1);
  });

  it('a failure after the host cleared the marker already does not clear the next one', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = new RecordingLayer();
    bad.throwIn = 'render';
    const good = new RecordingLayer();
    const { viewer, frames, map, order } = setup({ route: NORTH, marker: { layer: bad } });
    viewer.play();
    frames.run(300);
    map.draw(); // throws inside the map's draw; the drop is a microtask away
    viewer.setMarker({ layer: good }); // the host replaces it in between
    await flush();
    expect(order()).toContain(HOST_MARKER_LAYER_ID);
    expect(good.calls).toEqual(['add']);
  });
});

describe('the element kind is as it was', () => {
  it('an element marker never makes a map layer or asks for a repaint, and the round marker is left out for it', () => {
    const { map, made, roundVisibility, order, viewer } = setup({ route: NORTH, marker: { element: document.createElement('div') } });
    expect(made).toHaveLength(0);
    expect(order()).not.toContain(HOST_MARKER_LAYER_ID);
    expect(roundVisibility()).toBe('none');
    viewer.setMarker(null);
    expect(roundVisibility()).toBe('visible');
    expect(map.repaintRequests).toBe(0);
  });
});

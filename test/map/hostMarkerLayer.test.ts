// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { RecordingLayer, fakeMarkerLayerFactory, fakeMercator } from '../helpers/fakeMarkerLayer.js';
import { HOST_MARKER_LAYER_ID, HostMarkerLayerPlacer } from '../../src/map/hostMarkerLayer.js';
import type { LayerPlacerDeps } from '../../src/map/hostMarkerLayer.js';
import { assertHostMarker } from '../../src/map/hostMarker.js';
import type { FlyoverFrame } from '../../src/flyover/types.js';

const frame = (lon: number, lat: number, course = 90, progress_m = 100): FlyoverFrame => ({ progress_m, fraction: 0.1, position: [lon, lat], heading: course, course, speed_mps: 10, playing: true });
const CURSOR = 'kart3d-route-cursor-marker';

function setup(overrides: Partial<LayerPlacerDeps> = {}) {
  const map = new FakeMap();
  map.layers.push({ id: CURSOR, type: 'circle' });
  map.terrainHeight = () => 100;
  const made = fakeMarkerLayerFactory();
  const onDropped = vi.fn();
  const placer = new HostMarkerLayerPlacer(map, { createLayer: made.factory, mercator: fakeMercator, mode: () => '3d', referenceHeight: () => null, onDropped, ...overrides });
  const layer = new RecordingLayer();
  return { map, placer, layer, onDropped, ...made };
}

afterEach(() => vi.restoreAllMocks());

describe('assertHostMarker with a layer', () => {
  const element = (): HTMLElement => document.createElement('div');
  it('lets exactly one of an element and a layer through', () => {
    expect(() => assertHostMarker({ layer: { render() {} } })).not.toThrow();
    expect(() => assertHostMarker({ layer: { render() {}, add() {}, remove() {} }, showAtStart: true })).not.toThrow();
    expect(() => assertHostMarker({ layer: { render() {} }, turn: false })).not.toThrow(); // `turn` is the element's: allowed and ignored
    expect(() => assertHostMarker({ element: element(), layer: undefined })).not.toThrow();
    expect(() => assertHostMarker({ element: undefined, layer: { render() {} } })).not.toThrow();
  });

  it('throws a TypeError for both, for neither and for a layer that is not one', () => {
    expect(() => assertHostMarker({ element: element(), layer: { render() {} } })).toThrow(/both/);
    expect(() => assertHostMarker({})).toThrow(TypeError);
    expect(() => assertHostMarker({ turn: true })).toThrow(TypeError);
    expect(() => assertHostMarker({ layer: {} })).toThrow(/render/);
    expect(() => assertHostMarker({ layer: null })).toThrow(TypeError);
    expect(() => assertHostMarker({ layer: 'x' })).toThrow(TypeError);
    expect(() => assertHostMarker({ layer: () => {} })).toThrow(/render/); // a bare function has no `render`
    expect(() => assertHostMarker({ layer: { render: 1 } })).toThrow(/render/);
    expect(() => assertHostMarker({ layer: { render() {}, add: {} } })).toThrow(/layer\.add/);
    expect(() => assertHostMarker({ layer: { render() {}, remove: 'x' } })).toThrow(/layer\.remove/);
    expect(() => assertHostMarker({ layer: { render() {} }, showAtStart: 'true' })).toThrow(/marker\.showAtStart/);
  });
});

describe('HostMarkerLayerPlacer', () => {
  it('puts the layer on only once the layer it goes under is there, and only once', () => {
    const { map, placer, layer, made } = setup();
    map.layers = [];
    placer.set({ layer });
    placer.sync(CURSOR);
    expect(made).toHaveLength(0); // the cursor's layer is not on the map yet
    map.layers.push({ id: CURSOR, type: 'circle' });
    placer.sync(CURSOR);
    placer.sync(CURSOR);
    expect(made).toHaveLength(1);
    expect(map.layers.map((l) => l.id)).toEqual([HOST_MARKER_LAYER_ID, CURSOR]);
    expect(layer.calls).toEqual(['add']);
  });

  it('set() with the same layer object keeps it on the map and in place (no remove, no add), and reads showAtStart again; another layer replaces it', () => {
    const { map, placer, layer, made } = setup();
    placer.set({ layer, showAtStart: false });
    placer.sync(CURSOR);
    placer.place(frame(10, 60));
    expect(placer.showAtStart).toBe(false);
    placer.set({ layer, showAtStart: true });
    expect(placer.showAtStart).toBe(true);
    placer.sync(CURSOR);
    expect(layer.calls).toEqual(['add']);
    expect(made).toHaveLength(1);
    map.draw();
    expect(layer.renders).toHaveLength(1); // the frame was kept
    const other = new RecordingLayer();
    placer.set({ layer: other });
    expect(layer.calls.filter((c) => c !== 'render')).toEqual(['add', 'remove']);
    expect(placer.showAtStart).toBe(false);
  });

  it('asks for no layer without a factory or a mercator, and is not active then', () => {
    expect(setup({ createLayer: undefined }).placer.active).toBe(false);
    const a = setup({ mercator: undefined });
    a.placer.set({ layer: a.layer });
    expect(a.placer.active).toBe(false);
    const b = setup({ createLayer: undefined });
    b.placer.set({ layer: b.layer });
    expect(b.placer.active).toBe(false);
  });

  it('a marker of the element kind is no layer marker: it clears the layer', () => {
    const { placer, layer, map } = setup();
    placer.set({ layer });
    placer.sync(CURSOR);
    placer.set({ element: document.createElement('div') });
    expect(placer.active).toBe(false);
    expect(layer.calls).toEqual(['add', 'remove']);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeUndefined();
  });

  it('believes a terrain height of 0 only where the route says it is sea level', () => {
    const near = setup({ referenceHeight: () => 2 });
    near.map.terrainHeight = () => 0;
    near.placer.set({ layer: near.layer });
    near.placer.sync(CURSOR);
    near.placer.place(frame(10, 60));
    near.map.draw();
    expect(near.layer.renders).toHaveLength(1);

    const far = setup({ referenceHeight: () => 400 });
    far.map.terrainHeight = () => 0;
    far.placer.set({ layer: far.layer });
    far.placer.sync(CURSOR);
    far.placer.place(frame(10, 60));
    far.map.draw();
    expect(far.layer.renders).toHaveLength(0);

    const none = setup({ referenceHeight: () => null });
    none.map.terrainHeight = () => 0;
    none.placer.set({ layer: none.layer });
    none.placer.sync(CURSOR);
    none.placer.place(frame(10, 60));
    none.map.draw();
    expect(none.layer.renders).toHaveLength(0);
  });

  it('asks the reference for the frame\'s own distance along the route', () => {
    const referenceHeight = vi.fn(() => 3);
    const { placer, layer, map } = setup({ referenceHeight });
    map.terrainHeight = () => 0;
    placer.set({ layer });
    placer.sync(CURSOR);
    placer.place(frame(10, 60, 90, 1234));
    map.draw();
    expect(referenceHeight).toHaveBeenCalledWith(1234);
  });

  it('a map that throws when asked for the terrain draws nothing, and the host is not called', () => {
    const { placer, layer, map } = setup();
    map.queryTerrainElevation = () => {
      throw new Error('no style');
    };
    placer.set({ layer });
    placer.sync(CURSOR);
    placer.place(frame(10, 60));
    expect(() => map.draw()).not.toThrow();
    expect(layer.renders).toHaveLength(0);
  });

  it('draws nothing for a place behind the camera (a matrix that puts it at or behind the eye)', () => {
    const { placer, layer, map } = setup();
    placer.set({ layer });
    placer.sync(CURSOR);
    placer.place(frame(10, 60));
    const behind = Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1);
    map.draw(behind);
    expect(layer.renders).toHaveLength(0);
    map.draw();
    expect(layer.renders).toHaveLength(1);
  });

  it('hands over a pose that is a new object at every draw, with metres per pixel from the map\'s width', () => {
    const { placer, layer, map } = setup();
    map.containerSize = { clientWidth: 1000, clientHeight: 700 };
    placer.set({ layer });
    placer.sync(CURSOR);
    placer.place(frame(10, 60));
    // An identity matrix at the origin: w = 1 and a unit of x is `scale` of a metre; half the width of pixels per unit of clip.
    map.draw();
    map.draw();
    const [a, b] = layer.renders as [(typeof layer.renders)[number], (typeof layer.renders)[number]];
    expect(a.pose).not.toBe(b.pose);
    expect(a.pose.matrix).not.toBe(b.pose.matrix);
    const scale = fakeMercator([10, 60], 0).scale;
    expect(a.pose.metersPerPixel).toBeCloseTo(1 / (500 * scale), 6);
  });

  it('a hide() with nothing drawn asks for nothing, and destroy() frees what the host made once', () => {
    const { placer, layer, map } = setup();
    placer.set({ layer });
    placer.sync(CURSOR);
    const requests = map.repaintRequests;
    placer.hide();
    expect(map.repaintRequests).toBe(requests);
    placer.place(frame(10, 60));
    placer.hide();
    expect(map.repaintRequests).toBe(requests + 2);
    placer.destroy();
    placer.destroy();
    expect(layer.calls).toEqual(['add', 'remove']);
    expect(placer.active).toBe(false);
  });

  it('a `remove` without an `add` is not passed on to the host', () => {
    const { placer, layer, made } = setup();
    placer.set({ layer });
    placer.sync(CURSOR);
    const hooks = made[0]?.hooks;
    hooks?.remove({} as never);
    hooks?.remove({} as never);
    expect(layer.calls).toEqual(['add', 'remove']);
  });

  it('a host without add or remove still works', () => {
    const { placer, map } = setup();
    const renders: number[] = [];
    placer.set({ layer: { render: () => void renders.push(1) } });
    placer.sync(CURSOR);
    placer.place(frame(10, 60));
    map.draw();
    placer.destroy();
    expect(renders).toHaveLength(1);
  });

  it('a layer that cannot be put on the map is warned once and tried again at the next sync', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { placer, layer, map } = setup();
    const addLayer = map.addLayer.bind(map);
    let fail = true;
    map.addLayer = (spec, before) => {
      if (fail) throw new Error('Style is not done loading.');
      addLayer(spec, before);
    };
    placer.set({ layer });
    placer.sync(CURSOR);
    placer.sync(CURSOR);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(placer.active).toBe(true);
    fail = false;
    placer.sync(CURSOR);
    expect(map.getLayer(HOST_MARKER_LAYER_ID)).toBeDefined();
    expect(layer.calls).toEqual(['add']);
  });

  it('is warned again for the next layer the host sets after one that failed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { placer, map, onDropped } = setup();
    for (let i = 0; i < 2; i++) {
      const bad = new RecordingLayer();
      bad.throwIn = 'render';
      placer.set({ layer: bad });
      placer.sync(CURSOR);
      placer.place(frame(10, 60));
      map.draw();
      await Promise.resolve();
    }
    expect(warn).toHaveBeenCalledTimes(2);
    expect(onDropped).toHaveBeenCalledTimes(2);
    expect(placer.active).toBe(false);
  });
});

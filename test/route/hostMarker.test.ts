// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { fakeMarkerFactory } from '../helpers/fakeMarker.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import type { RouteViewerOptions } from '../../src/route/routeViewer.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { FlyoverFrame } from '../../src/flyover/types.js';
import { legs } from '../helpers/legs.js';
import { buildRig } from '../../src/core/cameraPath.js';

const METRES_PER_DEG = 111195.0802;
const line = (lon: number, lat0: number, metres: number): Coord[] => Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, 200]);
/** East from (lon0, lat). */
const east = (lon0: number, lat: number, metres: number): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon0 + (i * 10) / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat, 200]);
const doc = (segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });
const NORTH = doc([line(10, 60, 3000)]);
/** North 500 m, then east 500 m: a right-angle bend at 500 m. */
const BEND = doc([legs([10, 60], [[0, 500], [90, 500]])]);
/** East 100 m, north 1000 m, west 100 m: the start points east, the end west, and the 200 m mean the camera looks ahead is 45 degrees at the start. */
const EAST_THEN_WEST = doc([legs([10, 60], [[90, 100], [0, 1000], [270, 100]])]);
const turnDistance = (a: number, b: number): number => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const EAST = doc([east(10, 60, 3000)]);

const ROUND = 'kart3d-route-position-marker';
/** A little more than the ease to the rig at the start of a play (`EASE_MS`, 800). */
const EASE_PAD_MS = 850;
const arrow = (): HTMLElement => {
  const el = document.createElement('div');
  el.className = 'arrow';
  el.textContent = '>';
  return el;
};

function setup(options: RouteViewerOptions = {}, extra: Partial<ViewerDeps> = {}) {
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
    ...extra,
  };
  const viewer = new RouteViewer({} as HTMLElement, options, deps);
  map.finishLoad();
  // A play eases the camera to the flyover's first (800 ms, no frame is drawn meanwhile): the tests below start after it.
  const play = viewer.play.bind(viewer);
  viewer.play = () => {
    play();
    frames.run(EASE_PAD_MS);
  };
  const roundVisibility = (): unknown => map.layoutProps.get(`${ROUND}.visibility`);
  const roundData = (): { features: Array<{ geometry: { coordinates: number[] } }> } => (map.getSource('kart3d-route-position') as unknown as { data: never }).data;
  return { map, viewer, frames, ...made, roundVisibility, roundData };
}

describe('the round marker and the host\'s own', () => {
  it('without a host marker the round marker is drawn, as before: no layout change, and the position moves', () => {
    const { viewer, frames, roundVisibility, roundData, markers } = setup({ route: NORTH });
    expect(roundVisibility()).toBe('visible');
    viewer.play();
    frames.run(500);
    expect(roundData().features).toHaveLength(1);
    expect(markers).toHaveLength(0);
  });

  it('while a host marker is set the round one is hidden and its source is not updated; cleared, it is back where the flyover is', () => {
    const el = arrow();
    const { viewer, frames, map, roundVisibility, roundData, markers } = setup({ route: NORTH, marker: { element: el } });
    expect(roundVisibility()).toBe('none');
    viewer.play();
    frames.run(1000);
    const updates = map.calls.filter(([n, id]) => n === 'setData' && id === 'kart3d-route-position').length;
    frames.run(500);
    expect(map.calls.filter(([n, id]) => n === 'setData' && id === 'kart3d-route-position').length).toBe(updates);
    expect(roundData().features).toHaveLength(0);
    expect(markers[0]?.onMap).toBe(true);

    viewer.pause();
    viewer.setMarker(null);
    expect(roundVisibility()).toBe('visible');
    expect(roundData().features).toHaveLength(1);
    expect(roundData().features[0]?.geometry.coordinates[1]).toBeGreaterThan(60);
    expect(markers[0]?.onMap).toBe(false);
    frames.run(10);
    viewer.play();
    frames.run(300);
    expect(roundData().features).toHaveLength(1);
  });

  it('setMarker on a running viewer hides the round marker and takes over from the next frame', () => {
    const { viewer, frames, roundVisibility, markers } = setup({ route: NORTH });
    viewer.play();
    frames.run(500);
    viewer.setMarker({ element: arrow() });
    expect(roundVisibility()).toBe('none');
    frames.run(100);
    expect(markers[0]?.onMap).toBe(true);
  });

  it('a host marker that cannot be drawn (no marker factory in the dependencies) leaves the round marker', () => {
    const { roundVisibility, viewer } = setup({ route: NORTH, marker: { element: arrow() } }, { createMarker: undefined });
    expect(roundVisibility()).toBe('visible');
    viewer.setMarker({ element: arrow() });
    expect(roundVisibility()).toBe('visible');
  });

  it('a style loaded again (a restored graphics context) applies the choice again', () => {
    const { map, roundVisibility } = setup({ route: NORTH, marker: { element: arrow() } });
    map.setLayoutProperty(ROUND, 'visibility', 'visible'); // the layer made again by a restored style, from an older state
    expect(roundVisibility()).toBe('visible');
    map.fire('style.load');
    expect(roundVisibility()).toBe('none');
  });
});

describe('the host marker follows the flyover', () => {
  it('gets the position and the course on every frame, flat on the map', () => {
    const { viewer, frames, markers } = setup({ route: EAST, marker: { element: arrow() } });
    expect(markers[0]?.init).toMatchObject({ rotationAlignment: 'map', pitchAlignment: 'map', subpixelPositioning: true });
    expect(markers[0]?.onMap).toBe(false); // not before the first frame
    viewer.play();
    frames.run(1000);
    const marker = markers[0];
    expect(marker?.onMap).toBe(true);
    const positions = marker?.calls.filter(([n]) => n === 'setLngLat') ?? [];
    expect(positions.length).toBeGreaterThanOrEqual(55);
    expect((positions.at(-1)?.[1] as [number, number])[0]).toBeGreaterThan(10);
    expect(marker?.rotation).toBeCloseTo(90, 0);
  });

  it('is off the map after stop(), and back on the next play', () => {
    const { viewer, frames, markers } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.play();
    frames.run(500);
    viewer.stop();
    expect(markers[0]?.onMap).toBe(false);
    viewer.play();
    frames.run(200);
    expect(markers[0]?.onMap).toBe(true);
  });

  it('with turn: false it gets the position and no rotation, and the frames still carry the course and the heading', () => {
    const frames: Array<FlyoverFrame | null> = [];
    const s = setup({ route: EAST, marker: { element: arrow(), turn: false }, onFrame: (f) => frames.push(f) });
    s.viewer.play();
    s.frames.run(500);
    expect(s.markers[0]?.names()).not.toContain('setRotation');
    expect(frames.at(-1)?.heading).toBeCloseTo(90, 0);
    expect(frames.at(-1)?.course).toBeCloseTo(90, 0);
  });

  it('follows the playhead while the camera is let go, and the marker is not tied to the camera', () => {
    const { viewer, frames, map, markers } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.play();
    frames.run(300);
    map.fireUserMove();
    expect(viewer.getState().flyover?.following).toBe(false);
    const jumps = map.calls.filter(([n]) => n === 'jumpTo').length;
    const before = markers[0]?.calls.filter(([n]) => n === 'setLngLat').length ?? 0;
    const lat0 = (markers[0]?.lngLat as [number, number])[1];
    frames.run(1000);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBe(jumps);
    expect((markers[0]?.calls.filter(([n]) => n === 'setLngLat').length ?? 0) - before).toBeGreaterThanOrEqual(55);
    expect((markers[0]?.lngLat as [number, number])[1]).toBeGreaterThan(lat0);
  });

  it('in 2D with north up the marker turns to the route\'s course, and the map to north: the difference is the map\'s to take', () => {
    const { viewer, frames, map, markers } = setup({ route: EAST, marker: { element: arrow() }, mode: '2d' });
    viewer.setNorthUp(true);
    viewer.play();
    frames.run(2000);
    expect(map.getBearing()).toBeCloseTo(0, 3);
    expect(markers[0]?.rotation).toBeCloseTo(90, 0); // relative to the map's own alignment: with the map's bearing 0 it points east
    // The map turning with the route (the default): same rotation to the marker; the map's bearing is the same 90, so on screen it points up.
    const b = setup({ route: EAST, marker: { element: arrow() }, mode: '2d' });
    b.viewer.play();
    b.frames.run(2000);
    expect(b.map.getBearing()).toBeCloseTo(90, 0);
    expect(b.markers[0]?.rotation).toBeCloseTo(90, 0);
  });

  it('in 3D too, and at 8x speed', () => {
    const { viewer, frames, markers } = setup({ route: EAST, marker: { element: arrow() } });
    viewer.setSpeed(8);
    viewer.play();
    frames.run(1500);
    expect(markers[0]?.rotation).toBeCloseTo(90, 0);
    expect(markers[0]?.onMap).toBe(true);
  });

  it('a seek while paused places it where the playhead is', () => {
    const { viewer, markers } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.seek(1500);
    expect(markers[0]?.onMap).toBe(true);
    expect((markers[0]?.lngLat as [number, number])[1]).toBeGreaterThan(60.01);
  });

  it('a host marker set while the flyover is paused is placed at once, at the playhead', () => {
    const { viewer, frames, markers } = setup({ route: NORTH });
    viewer.play();
    frames.run(500);
    viewer.pause();
    viewer.setMarker({ element: arrow() });
    expect(markers).toHaveLength(1);
    expect(markers[0]?.onMap).toBe(true);
    expect((markers[0]?.lngLat as [number, number])[1]).toBeGreaterThan(60);
  });
});

describe('the host marker lies along the line, not along the camera', () => {
  it('in a bend it is turned to the line while the map\'s bearing is the camera\'s smoother heading: it turns against the screen', () => {
    for (const mode of ['2d', '3d'] as const) {
      const { viewer, map, markers } = setup({ route: BEND, marker: { element: arrow() }, mode });
      viewer.seek(400); // 100 m before the bend: the camera looks 200 m ahead, half north and half east
      expect(markers[0]?.rotation).toBeCloseTo(0, 0); // the line here runs north
      if (mode === '2d') {
        const bearing = map.getBearing();
        expect(turnDistance(bearing, 45)).toBeLessThan(3); // the map's bearing is the camera's heading
        // On screen the marker is turned by (rotation - bearing): 45 degrees to the left of up.
        expect(turnDistance(markers[0]?.rotation ?? 0, bearing)).toBeGreaterThan(40);
      }
      viewer.seek(700);
      expect(markers[0]?.rotation).toBeCloseTo(90, 0);
    }
  });

  it('on a straight stretch it points up the screen: its rotation is the map\'s bearing', () => {
    const { viewer, frames, map, markers } = setup({ route: EAST, marker: { element: arrow() }, mode: '2d' });
    viewer.play();
    frames.run(1500);
    expect(turnDistance(markers[0]?.rotation ?? 0, map.getBearing())).toBeLessThan(0.5);
  });

  it('while playing through the bend it follows the line, in order, and with the camera let go too', () => {
    const { viewer, frames, map, markers } = setup({ route: BEND, marker: { element: arrow() }, mode: '2d' });
    viewer.seek(450);
    viewer.play();
    frames.run(500);
    map.fireUserMove();
    expect(viewer.getState().flyover?.following).toBe(false);
    frames.run(8000); // 16.7 m/s: past the bend
    expect(markers[0]?.rotation).toBeCloseTo(90, 0);
    const rotations = (markers[0]?.calls ?? []).filter(([n]) => n === 'setRotation').map(([, d]) => d as number);
    expect(rotations.length).toBeGreaterThan(5);
    for (let i = 1; i < rotations.length; i++) expect(turnDistance(rotations[i - 1] as number, rotations[i] as number)).toBeLessThan(5);
  });

  it('after a seek back it is turned to the line at the new place', () => {
    const { viewer, markers } = setup({ route: BEND, marker: { element: arrow() } });
    viewer.seek(900);
    expect(markers[0]?.rotation).toBeCloseTo(90, 0);
    viewer.seek(100);
    expect(markers[0]?.rotation).toBeCloseTo(0, 0);
  });

  it('parked: at the start it lies along the first stretch, and at the end along the last, not along the 45 degrees the camera looks', () => {
    const rig = buildRig(EAST_THEN_WEST, { headingWindow_m: 200 });
    const { viewer, frames, markers } = setup({ route: EAST_THEN_WEST, marker: { element: arrow(), showAtStart: true } });
    expect(markers[0]?.onMap).toBe(true);
    expect(markers[0]?.rotation).toBeCloseTo(90, 0);
    viewer.setSpeed(8);
    viewer.play();
    frames.run(60_000);
    expect(viewer.getFlyover()?.ended).toBe(true);
    expect(markers[0]?.rotation).toBeCloseTo(270, 0);
    expect(markers[0]?.rotation).toBeCloseTo(rig.courseAt(rig.length_m), 6);
    viewer.stop();
    expect(markers[0]?.rotation).toBeCloseTo(90, 0);
  });

  it('with turn: false it is never turned, and the frames tell the course to turn it by', () => {
    const told: Array<FlyoverFrame | null> = [];
    const { viewer, markers } = setup({ route: BEND, marker: { element: arrow(), turn: false }, onFrame: (f) => told.push(f) });
    viewer.seek(700);
    expect(markers[0]?.names()).not.toContain('setRotation');
    expect(told.at(-1)?.course).toBeCloseTo(90, 0);
  });
});

describe('the host marker at the start (showAtStart)', () => {
  it('is at the first point, turned to the first stretch of line, before the first play, and the host is told it does not play', () => {
    const frames: Array<FlyoverFrame | null> = [];
    const { markers } = setup({ route: EAST, marker: { element: arrow(), showAtStart: true }, onFrame: (f) => frames.push(f) });
    expect(markers[0]?.onMap).toBe(true);
    expect(markers[0]?.lngLat?.[0]).toBeCloseTo(10, 6);
    expect(markers[0]?.lngLat?.[1]).toBeCloseTo(60, 6);
    expect(markers[0]?.rotation).toBeCloseTo(90, 0);
    expect(frames[0]).toMatchObject({ progress_m: 0, fraction: 0, playing: false });
  });

  it('after stop() and after setRoute() it is at the start, not hidden', () => {
    const { viewer, frames, markers } = setup({ route: NORTH, marker: { element: arrow(), showAtStart: true } });
    viewer.play();
    frames.run(1000);
    expect((markers[0]?.lngLat as [number, number])[1]).toBeGreaterThan(60.0001);
    viewer.stop();
    expect(markers[0]?.onMap).toBe(true);
    expect(markers[0]?.lngLat?.[1]).toBeCloseTo(60, 6);
    viewer.play();
    frames.run(1000);
    viewer.setRoute(doc([line(11, 61, 2000)]));
    expect(markers[0]?.onMap).toBe(true);
    expect(markers[0]?.lngLat?.[0]).toBeCloseTo(11, 6);
    expect(markers[0]?.lngLat?.[1]).toBeCloseTo(61, 6);
  });

  it('is hidden with no route', () => {
    const { viewer, markers } = setup({ route: NORTH, marker: { element: arrow(), showAtStart: true } });
    viewer.setRoute(null);
    expect(markers[0]?.onMap).toBe(false);
  });

  it('without the option none of that: hidden before play, after stop and after setRoute', () => {
    const told: Array<FlyoverFrame | null> = [];
    const { viewer, frames, markers } = setup({ route: NORTH, marker: { element: arrow() }, onFrame: (f) => told.push(f) });
    expect(markers[0]?.onMap).toBe(false);
    expect(told).toEqual([null]);
    viewer.play();
    frames.run(500);
    viewer.stop();
    expect(markers[0]?.onMap).toBe(false);
    viewer.setRoute(doc([line(11, 61, 2000)]));
    expect(markers[0]?.onMap).toBe(false);
    expect(told.at(-1)).toBeNull();
  });

  it('at the end of the flyover it stays at the end', () => {
    const { viewer, frames, markers } = setup({ route: NORTH, marker: { element: arrow(), showAtStart: true } });
    viewer.setSpeed(8);
    viewer.play();
    frames.run(10_000);
    expect(viewer.getFlyover()?.ended).toBe(true);
    expect(markers[0]?.onMap).toBe(true);
    expect((markers[0]?.lngLat as [number, number])[1]).toBeGreaterThan(60.02);
  });

  it('a marker set with it while the flyover is idle appears at the start; cleared, it goes', () => {
    const told: Array<FlyoverFrame | null> = [];
    const { viewer, markers } = setup({ route: NORTH, onFrame: (f) => told.push(f) });
    viewer.setMarker({ element: arrow(), showAtStart: true });
    expect(markers[0]?.onMap).toBe(true);
    expect(told.at(-1)).toMatchObject({ playing: false, progress_m: 0 });
    viewer.setMarker(null);
    expect(markers[0]?.onMap).toBe(false);
    expect(told.at(-1)).toBeNull();
  });

  it('the round marker is not shown at the start: its behaviour does not change', () => {
    const { roundData } = setup({ route: NORTH, marker: { element: arrow(), showAtStart: true } });
    expect(roundData().features).toHaveLength(0);
  });
});

describe('the map is drawn in the frame of the marker', () => {
  const redraws = (map: FakeMap): number => map.calls.filter(([n]) => n === 'redraw').length;

  const jumps = (map: FakeMap): number => map.calls.filter(([n]) => n === 'jumpTo').length;

  it('every frame that moved the camera is drawn at once, whatever the map did before: exactly one draw per frame, after the arrow is placed', () => {
    const { viewer, frames, map } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.play();
    const jumpsBefore = jumps(map);
    const redrawsBefore = redraws(map);
    // The steady case: the map's own draw, which a camera move asks for, may not come in this frame at all.
    frames.run(500);
    const moved = jumps(map) - jumpsBefore;
    expect(moved).toBeGreaterThan(20);
    expect(redraws(map) - redrawsBefore).toBe(moved);
  });

  it('the draw comes after the camera move and the arrow\'s placing in the same frame, never before them', () => {
    const { viewer, frames, map, markers } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.play();
    const order: string[] = [];
    const jumpTo = map.jumpTo.bind(map);
    const redraw = map.redraw.bind(map);
    map.jumpTo = (o) => (order.push('jumpTo'), jumpTo(o));
    map.redraw = () => (order.push('redraw'), redraw());
    const setLngLat = markers[0]!.setLngLat.bind(markers[0]);
    markers[0]!.setLngLat = (p) => (order.push('place'), setLngLat(p));
    frames.frame();
    expect(order).toEqual(['jumpTo', 'place', 'redraw']);
  });

  it('never without a host marker: the round marker is drawn by the map in its own draw', () => {
    const { viewer, frames, map } = setup({ route: NORTH });
    viewer.play();
    map.fire('render');
    frames.run(500);
    expect(redraws(map)).toBe(0);
  });

  it('not while the camera is let go: nothing moved the camera, the DOM marker and the canvas stay as they were', () => {
    const { viewer, frames, map } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.play();
    frames.run(200);
    map.fireUserMove();
    const before = redraws(map);
    frames.run(300);
    expect(redraws(map)).toBe(before);
  });

  it('not once the marker is cleared', () => {
    const { viewer, frames, map } = setup({ route: NORTH, marker: { element: arrow() } });
    viewer.play();
    frames.run(200);
    viewer.setMarker(null);
    const before = redraws(map);
    frames.run(300);
    expect(redraws(map)).toBe(before);
  });

  it('a map that cannot draw now does not end the frame', () => {
    const { viewer, frames, map } = setup({ route: NORTH, marker: { element: arrow() } });
    map.redraw = () => {
      throw new Error('Style is not done loading.');
    };
    viewer.play();
    frames.run(500);
    expect(viewer.getState().flyover?.failed).toBe(false);
    expect(viewer.getFlyover()?.playing).toBe(true);
  });

  it('adds no listener to the map, and leaves none after clearing or destroy()', () => {
    const { viewer, map } = setup({ route: NORTH });
    const base = map.listenerCount();
    viewer.setMarker({ element: arrow() });
    expect(map.listenerCount()).toBe(base);
    viewer.setMarker(null);
    expect(map.listenerCount()).toBe(base);
    viewer.setMarker({ element: arrow() });
    viewer.destroy();
    expect(map.listenersAtRemove).toBe(0);
  });
});

describe('the frame event and the onFrame option', () => {
  it('on(\'frame\') gets every frame and null when the marker is hidden; the unsubscribe works', () => {
    const { viewer, frames } = setup({ route: NORTH });
    const seen: Array<FlyoverFrame | null> = [];
    const off = viewer.on('frame', (f) => seen.push(f));
    viewer.play();
    frames.run(1000);
    expect(seen.filter((f) => f !== null).length).toBeGreaterThanOrEqual(55);
    viewer.stop();
    expect(seen.at(-1)).toBeNull();
    off();
    const count = seen.length;
    viewer.play();
    frames.run(200);
    expect(seen).toHaveLength(count);
  });

  it('works without a host marker, and off() removes a listener', () => {
    const { viewer, frames } = setup({ route: NORTH });
    const listener = vi.fn();
    viewer.on('frame', listener);
    viewer.off('frame', listener);
    viewer.play();
    frames.run(200);
    expect(listener).not.toHaveBeenCalled();
  });

  it('onFrame hears the frame the route in the options draws, which an on() added later cannot', () => {
    const told: Array<FlyoverFrame | null> = [];
    setup({ route: NORTH, marker: { element: arrow(), showAtStart: true }, onFrame: (f) => told.push(f) });
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ playing: false, progress_m: 0 });
  });

  it('a frame listener that throws does not stop the flyover or the marker', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { viewer, frames, markers } = setup({
      route: NORTH,
      marker: { element: arrow() },
      onFrame: () => {
        throw new Error('a host bug');
      },
    });
    viewer.play();
    frames.run(1000);
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect(viewer.getState().flyover?.failed).toBe(false);
    expect(viewer.getFlyover()?.progress_m).toBeGreaterThan(40);
    expect(markers[0]?.onMap).toBe(true);
    error.mockRestore();
  });
});

describe('taking it off', () => {
  it('destroy() takes the element off the map before the map is removed, and calls the map no more', () => {
    const el = arrow();
    const { viewer, frames, map, markers } = setup({ route: NORTH, marker: { element: el } });
    viewer.play();
    frames.run(500);
    expect(markers[0]?.onMap).toBe(true);
    viewer.destroy();
    expect(markers[0]?.onMap).toBe(false);
    expect(el.isConnected).toBe(false);
    expect(el.classList.contains('maplibregl-marker')).toBe(false);
    expect(el.textContent).toBe('>');
    frames.run(500);
    viewer.setMarker({ element: arrow() });
    expect(map.callsAfterRemove).toEqual([]);
    expect(markers).toHaveLength(1);
  });

  it('clearing with setMarker(null) takes it off without destroying the element, and it can be given again', () => {
    const el = arrow();
    const { viewer, frames, markers } = setup({ route: NORTH, marker: { element: el } });
    viewer.play();
    frames.run(300);
    viewer.setMarker(null);
    expect(markers[0]?.onMap).toBe(false);
    expect(el.isConnected).toBe(false);
    expect(el.className).toBe('arrow');
    expect(el.style.transform).toBe('');
    frames.run(300);
    expect(markers[0]?.onMap).toBe(false);
    viewer.setMarker({ element: el });
    frames.run(100);
    expect(markers).toHaveLength(2);
    expect(markers[1]?.onMap).toBe(true);
  });

  it('it never touches what is inside the element, nor the classes the host gave it', () => {
    const el = arrow();
    const inner = document.createElement('span');
    inner.className = 'inner';
    el.append(inner);
    const { viewer, frames } = setup({ route: NORTH, marker: { element: el } });
    viewer.play();
    frames.run(300);
    expect(el.children).toHaveLength(1);
    expect(el.firstElementChild).toBe(inner);
    expect(el.textContent).toBe('>');
    expect(el.classList.contains('arrow')).toBe(true);
    expect(inner.getAttribute('style')).toBeNull();
  });

  it('a bad marker throws a TypeError before anything is made, and setMarker leaves the one in place', () => {
    const map = new FakeMap();
    const create = vi.fn(() => map);
    const frames = new FakeFrames();
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: create, mountUi: () => () => {}, frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn } };
    expect(() => new RouteViewer({} as HTMLElement, { marker: {} as never }, deps)).toThrow(TypeError);
    expect(create).not.toHaveBeenCalled();

    const el = arrow();
    const { viewer, markers } = setup({ route: NORTH, marker: { element: el, showAtStart: true } });
    expect(() => viewer.setMarker({ element: 'nope' } as never)).toThrow(TypeError);
    expect(markers).toHaveLength(1);
    expect(markers[0]?.onMap).toBe(true);
  });

  it('a turn or showAtStart that is not a boolean throws a TypeError the same way, in the options and in setMarker', () => {
    const map = new FakeMap();
    const create = vi.fn(() => map);
    const frames = new FakeFrames();
    const deps: ViewerDeps = { hasWebGl: () => true, createMap: create, mountUi: () => () => {}, frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn } };
    expect(() => new RouteViewer({} as HTMLElement, { marker: { element: arrow(), turn: 'false' as never } }, deps)).toThrow(/marker\.turn/);
    expect(() => new RouteViewer({} as HTMLElement, { marker: { element: arrow(), showAtStart: 1 as never } }, deps)).toThrow(/marker\.showAtStart/);
    expect(create).not.toHaveBeenCalled();
    const { viewer } = setup({ route: NORTH });
    expect(() => viewer.setMarker({ element: arrow(), turn: 0 as never })).toThrow(TypeError);
  });

  it('a marker factory that throws does not leave the viewer half made: it exists, the round marker stays, and the map and the interface are not left behind', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = arrow();
    const unmount = vi.fn();
    const { viewer, map, roundVisibility } = setup(
      { route: NORTH, marker: { element: el } },
      {
        createMarker: () => {
          throw new Error('no marker for you');
        },
        mountUi: () => unmount,
      },
    );
    expect(viewer.getFlyover()?.hasRoute).toBe(true);
    expect(roundVisibility()).toBe('visible');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(el.className).toBe('arrow');
    viewer.destroy();
    expect(unmount).toHaveBeenCalled();
    expect(map.listenersAtRemove).toBe(0);
    warn.mockRestore();
  });

  it('without a map (no WebGL) every part of it is a no-op', () => {
    const el = arrow();
    const viewer = new RouteViewer({} as HTMLElement, { route: NORTH, marker: { element: el } }, { hasWebGl: () => false, createMap: () => new FakeMap(), mountUi: () => () => {} });
    expect(() => {
      viewer.setMarker({ element: arrow() });
      viewer.setMarker(null);
      viewer.on('frame', () => {});
    }).not.toThrow();
    expect(el.isConnected).toBe(false);
  });
});

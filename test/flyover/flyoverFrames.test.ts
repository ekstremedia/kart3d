import { describe, expect, it, vi } from 'vitest';
import { FlyoverController } from '../../src/flyover/FlyoverController.js';
import type { FlyoverFrame } from '../../src/flyover/types.js';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import { buildRig, shortestAngleDelta } from '../../src/core/cameraPath.js';
import { legs } from '../helpers/legs.js';

const METRES_PER_DEG = 111195.0802;
/** A line going north from (lon, lat0), `metres` long, a point every 10 m. */
const north = (lon: number, lat0: number, metres: number): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, null]);
/** A line going east from (lon0, lat), `metres` long. */
const east = (lon0: number, lat: number, metres: number): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon0 + (i * 10) / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat, null]);
const doc = (segments: Coord[][]): RouteDocument => ({ version: 1, segments: segments.map((coords) => ({ coords })) });
// 3000 m is under the shortest flyover, so it takes 60 s at 1x: 50 m per second.
const ROUTE = doc([north(10, 60, 3000)]);
const BASE_MPS = 50;

function setup(options: { route?: RouteDocument | null; showAtStart?: boolean; mode?: '2d' | '3d' } = {}) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const visibility = new FakeVisibility();
  const sink = { setPosition: vi.fn(), setWalked: vi.fn() };
  const state = { showAtStart: options.showAtStart ?? false };
  const controller = new FlyoverController({
    map,
    raf: frames.raf,
    cancelRaf: frames.cancel,
    now: frames.nowFn,
    visibility,
    sink,
    getMode: () => options.mode ?? '3d',
    showWholeRoute: () => {},
    easeMs: 0,
    showAtStart: () => state.showAtStart,
  });
  const seen: Array<FlyoverFrame | null> = [];
  controller.on('frame', (f) => seen.push(f));
  if (options.route !== null) controller.setRoute(options.route ?? ROUTE);
  const drawn = (): FlyoverFrame[] => seen.filter((f): f is FlyoverFrame => f !== null);
  return { map, frames, visibility, sink, controller, seen, drawn, state };
}

describe('the frame event', () => {
  it('is sent for every frame the flyover draws, at the frame rate, which is more often than progress', () => {
    const { controller, frames, drawn } = setup();
    const progress: unknown[] = [];
    controller.on('progress', (p) => progress.push(p));
    controller.play();
    frames.run(1000);
    expect(drawn().length).toBeGreaterThanOrEqual(55); // about 60 frames in a second
    expect(progress.length).toBeLessThan(15); // about 10
  });

  it('carries the metres, the fraction, the position, the heading, the speed over the ground and that it plays', () => {
    const { controller, frames, drawn } = setup();
    controller.play();
    frames.run(2000);
    const last = drawn().at(-1) as FlyoverFrame;
    expect(last.progress_m).toBeCloseTo(100, -1); // 2 s at 50 m/s
    expect(last.fraction).toBeCloseTo(last.progress_m / 3000, 6);
    expect(last.position[0]).toBeCloseTo(10, 5);
    expect(last.position[1]).toBeGreaterThan(60);
    expect(last.heading).toBeCloseTo(0, 0); // due north
    expect(last.speed_mps).toBeCloseTo(BASE_MPS, 5);
    expect(last.playing).toBe(true);
    expect(controller.getProgress().progress_m).toBeCloseTo(last.progress_m, 6);
    expect(controller.getProgress().heading).toBe(last.heading);
  });

  it('the speed over the ground follows the playback speed', () => {
    const { controller, frames, drawn } = setup();
    controller.setSpeed(4);
    controller.play();
    frames.run(200);
    expect(drawn().at(-1)?.speed_mps).toBeCloseTo(BASE_MPS * 4, 5);
  });

  it('the heading is the route\'s, also on a route that goes east, in 2D and in 3D', () => {
    for (const mode of ['2d', '3d'] as const) {
      const { controller, frames, drawn } = setup({ route: doc([east(10, 60, 3000)]), mode });
      controller.play();
      frames.run(1000);
      expect(drawn().at(-1)?.heading).toBeCloseTo(90, 0);
    }
  });

  it('says null when the marker is hidden: after a new route and after stop(), and not before a route', () => {
    const { controller, frames, seen } = setup();
    expect(seen).toEqual([null]); // a route, nothing drawn yet
    controller.play();
    frames.run(500);
    seen.length = 0;
    controller.stop();
    expect(seen).toEqual([null]);
    controller.play();
    frames.run(100);
    seen.length = 0;
    controller.setRoute(doc([north(11, 60, 2000)]));
    expect(seen).toEqual([null]);
    seen.length = 0;
    controller.setRoute(null);
    expect(seen).toEqual([null]);
  });

  it('a seek while paused sends a frame that says it does not play', () => {
    const { controller, drawn } = setup();
    controller.seek(1500);
    const last = drawn().at(-1) as FlyoverFrame;
    expect(last.progress_m).toBe(1500);
    expect(last.fraction).toBeCloseTo(0.5, 6);
    expect(last.playing).toBe(false);
  });

  it('a pause and the end each send a last frame that says it does not play any more', () => {
    const a = setup();
    a.controller.play();
    a.frames.run(500);
    a.controller.pause();
    const paused = a.drawn().at(-1) as FlyoverFrame;
    expect(paused.playing).toBe(false);
    expect(paused.progress_m).toBeCloseTo(a.controller.getProgress().progress_m, 6);
    expect(a.drawn().at(-2)?.playing).toBe(true);

    const b = setup();
    b.controller.setSpeed(8);
    b.controller.play();
    b.frames.run(10_000);
    const ended = b.drawn().at(-1) as FlyoverFrame;
    expect(b.controller.getState().ended).toBe(true);
    expect(ended.playing).toBe(false);
    expect(ended.progress_m).toBeCloseTo(3000, 3);
    expect(ended.fraction).toBeCloseTo(1, 6);
  });

  it('goes on while the camera is let go: the playhead and its frames do not depend on the camera', () => {
    const { controller, frames, map, drawn } = setup();
    controller.play();
    frames.run(300);
    map.fireUserMove();
    expect(controller.getState().following).toBe(false);
    const before = drawn().length;
    const jumps = map.calls.filter(([n]) => n === 'jumpTo').length;
    frames.run(1000);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBe(jumps); // the camera is left alone
    expect(drawn().length - before).toBeGreaterThanOrEqual(55);
    expect(drawn().at(-1)?.playing).toBe(true);
  });

  it('goes on in north up in 2D, with the route\'s heading and not the map\'s', () => {
    const { controller, frames, map, drawn } = setup({ route: doc([east(10, 60, 3000)]), mode: '2d' });
    controller.setNorthUp(true);
    controller.play();
    frames.run(1500);
    expect(map.getBearing()).toBeCloseTo(0, 3);
    expect(drawn().at(-1)?.heading).toBeCloseTo(90, 0);
  });

  it('a listener that throws does not stop the flyover or the other listeners', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { controller, frames } = setup();
    controller.on('frame', () => {
      throw new Error('a host bug');
    });
    const later: FlyoverFrame[] = [];
    controller.on('frame', (f) => f && later.push(f));
    controller.play();
    frames.run(1000);
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().failed).toBe(false);
    expect(controller.getProgress().progress_m).toBeCloseTo(50, -1);
    expect(later.length).toBeGreaterThanOrEqual(55);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

const angleDistance = (a: number, b: number): number => Math.abs(shortestAngleDelta(a, b));

// The course is the direction of the line under the playhead (the chord 25 m behind to 25 m ahead); the heading stays the camera's look-ahead.
describe('the course in the frame and in the progress', () => {
  /** North 500 m, east 500 m: a right-angle corner at 500 m. On foot the camera looks 200 m ahead. */
  const CORNER = doc([legs([10, 60], [[0, 500], [90, 500]])]);
  const BENT_THEN_STRAIGHT = doc([legs([10, 60], [[90, 100], [0, 1000], [270, 100]])]);

  it('carries the course next to the heading, in the frame and in the progress', () => {
    const { controller, frames, drawn } = setup();
    expect(controller.getProgress().course).toBeNull(); // like the position: no frame yet
    controller.play();
    frames.run(2000);
    const last = drawn().at(-1) as FlyoverFrame;
    expect(last.course).toBeCloseTo(0, 0); // due north
    expect(controller.getProgress().course).toBe(last.course);
    expect(controller.getProgress().heading).toBe(last.heading);
  });

  it('is the line\'s direction in a bend where the heading is the mean ahead, in 3D and in 2D', () => {
    for (const mode of ['3d', '2d'] as const) {
      const { controller, drawn } = setup({ route: CORNER, mode });
      controller.seek(400); // 100 m before the corner: 100 m of north and 100 m of east ahead
      const f = drawn().at(-1) as FlyoverFrame;
      expect(angleDistance(f.heading, 45)).toBeLessThan(3);
      expect(angleDistance(f.course, 0)).toBeLessThan(0.1);
      controller.seek(560); // past the corner
      const g = drawn().at(-1) as FlyoverFrame;
      expect(angleDistance(g.heading, 90)).toBeLessThan(0.1);
      expect(angleDistance(g.course, 90)).toBeLessThan(0.1);
    }
  });

  it('is exactly what the rig says of the metre the frame is at, on every frame of a whole play through the corner', () => {
    const rig = buildRig(CORNER, { headingWindow_m: 200 });
    const { controller, frames, drawn } = setup({ route: CORNER });
    controller.setSpeed(8);
    controller.play();
    frames.run(20_000);
    expect(controller.getState().ended).toBe(true);
    expect(drawn().length).toBeGreaterThan(100);
    for (const f of drawn()) expect(f.course).toBeCloseTo(rig.courseAt(f.progress_m), 9);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 90)).toBeLessThan(0.1);
  });

  it('turns smoothly through the corner while playing: no frame at 1x turns it by more than a few degrees', () => {
    const { controller, frames, drawn } = setup({ route: CORNER });
    controller.seek(440);
    controller.play();
    frames.run(8000); // a 1 km route takes 60 s: 16.7 m/s, so 133 m, well past the corner at 500 m
    const courses = drawn().map((f) => f.course);
    let widest = 0;
    for (let i = 1; i < courses.length; i++) widest = Math.max(widest, angleDistance(courses[i - 1] as number, courses[i] as number));
    expect(widest).toBeLessThan(3);
    expect(angleDistance(courses.at(-1) as number, 90)).toBeLessThan(0.5);
  });

  it('the camera is the same as before: the heading and the map\'s bearing do not know the course', () => {
    const { controller, frames, map, drawn } = setup({ route: CORNER, mode: '2d' });
    controller.seek(400);
    controller.play();
    frames.run(100);
    const f = drawn().at(-1) as FlyoverFrame;
    expect(map.getBearing()).toBeCloseTo(controller.getProgress().heading as number, 6);
    expect(angleDistance(f.heading, f.course)).toBeGreaterThan(20); // in the bend they are apart, and the bearing is the heading's
  });

  it('is the same paused, after a seek forward, after a seek back, and with the camera let go', () => {
    const { controller, frames, map, drawn } = setup({ route: CORNER });
    controller.play();
    frames.run(500);
    controller.pause();
    controller.seek(900);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 90)).toBeLessThan(0.1);
    controller.seek(100);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 0)).toBeLessThan(0.1);
    controller.seek(900);
    controller.seek(100);
    const again = drawn().at(-1) as FlyoverFrame;
    controller.seek(900);
    controller.seek(100);
    expect(drawn().at(-1)?.course).toBe(again.course);
    // Playing, then the camera let go, then a seek back while it plays: the course is the line's at the new place.
    controller.seek(450);
    controller.play();
    frames.run(300);
    map.fireUserMove();
    expect(controller.getState().following).toBe(false);
    controller.seek(1);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 0)).toBeLessThan(0.1);
    frames.run(2000);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 0)).toBeLessThan(0.1);
    controller.seek(800);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 90)).toBeLessThan(0.1);
  });

  it('the same in 2D with north up: the bearing is 0, the course is still the line\'s direction', () => {
    const { controller, frames, map, drawn } = setup({ route: CORNER, mode: '2d' });
    controller.setNorthUp(true);
    controller.seek(300);
    controller.play();
    frames.run(1500);
    expect(map.getBearing()).toBeCloseTo(0, 3);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 0)).toBeLessThan(0.1);
    controller.seek(700);
    frames.run(200);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 90)).toBeLessThan(0.1);
  });

  it('parked at the start: the first stretch of line, and not the heading\'s mean (45) over 200 m', () => {
    const { seen } = setup({ showAtStart: true, route: BENT_THEN_STRAIGHT });
    const first = seen[0] as FlyoverFrame;
    expect(first.playing).toBe(false);
    expect(angleDistance(first.heading, 45)).toBeLessThan(3);
    expect(angleDistance(first.course, 90)).toBeLessThan(0.1);
  });

  it('parked after stop() and after a new route, at the start', () => {
    const { controller, frames, seen } = setup({ showAtStart: true, route: BENT_THEN_STRAIGHT });
    controller.seek(600);
    controller.play();
    frames.run(300);
    seen.length = 0;
    controller.stop();
    expect(angleDistance((seen[0] as FlyoverFrame).course, 90)).toBeLessThan(0.1);
    seen.length = 0;
    controller.setRoute(doc([legs([11, 61], [[180, 300]])]));
    expect(angleDistance((seen[0] as FlyoverFrame).course, 180)).toBeLessThan(0.1);
  });

  it('parked at the end of a flyover: the last stretch of line, west, not the east of the first', () => {
    const rig = buildRig(BENT_THEN_STRAIGHT, { headingWindow_m: 200 });
    const { controller, frames, drawn } = setup({ route: BENT_THEN_STRAIGHT });
    controller.setSpeed(8);
    controller.play();
    frames.run(60_000);
    expect(controller.getState().ended).toBe(true);
    const last = drawn().at(-1) as FlyoverFrame;
    expect(last.playing).toBe(false);
    expect(angleDistance(last.course, 270)).toBeLessThan(0.1); // the camera's heading, a mean with the stretches before, is not
    expect(angleDistance(last.course, 90)).toBeGreaterThan(90);
    expect(last.course).toBeCloseTo(rig.courseAt(rig.length_m), 6);
    expect(controller.getProgress().course).toBe(last.course);
  });

  it('refreshFrame() on a paused flyover tells the same course', () => {
    const { controller, seen } = setup({ route: CORNER });
    controller.seek(700);
    seen.length = 0;
    controller.refreshFrame();
    expect(angleDistance((seen[0] as FlyoverFrame).course, 90)).toBeLessThan(0.1);
  });

  it('across a gap it is each segment\'s own direction: the end of the first at the cut, the start of the second after it', () => {
    const route = doc([legs([10, 60], [[0, 300]]), legs([10.5, 60.5], [[90, 300]])]);
    const { controller, frames, drawn } = setup({ route });
    controller.setSpeed(8);
    controller.play();
    frames.run(20_000);
    expect(controller.getState().ended).toBe(true);
    for (const f of drawn()) expect(Math.min(angleDistance(f.course, 0), angleDistance(f.course, 90))).toBeLessThan(0.1);
    expect(drawn().some((f) => angleDistance(f.course, 0) < 0.1)).toBe(true);
    expect(angleDistance(drawn().at(-1)?.course ?? -1, 90)).toBeLessThan(0.1);
  });
});

describe('the order of the animation frames', () => {
  it('asks for exactly one frame per frame', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.frame();
    const before = frames.scheduled;
    frames.run(500);
    expect(frames.scheduled - before).toBe(30);
    expect(frames.pendingCount).toBe(1);
  });

  it('asks for the next frame before it moves the camera, so the map\'s draw (asked for by the move) comes after it', () => {
    const order: string[] = [];
    const map = new FakeMap();
    map.terrainHeight = () => 100;
    const frames = new FakeFrames();
    const controller = new FlyoverController({
      map,
      raf: (cb) => (order.push('raf'), frames.raf(cb)),
      cancelRaf: frames.cancel,
      now: frames.nowFn,
      sink: { setPosition: () => {}, setWalked: () => {} },
      getMode: () => '3d',
      showWholeRoute: () => {},
      easeMs: 0,
    });
    const jumpTo = map.jumpTo.bind(map);
    map.jumpTo = (o) => (order.push('jumpTo'), jumpTo(o));
    controller.setRoute(ROUTE);
    controller.play();
    order.length = 0;
    frames.frame();
    expect(order.slice(0, 2)).toEqual(['raf', 'jumpTo']);
  });

  it('a flyover that ends in a frame leaves no request behind', () => {
    const { controller, frames } = setup();
    controller.setSpeed(8);
    controller.play();
    frames.run(10_000);
    expect(controller.getState().ended).toBe(true);
    expect(frames.pendingCount).toBe(0);
  });
});

describe('the marker at the start (showAtStart)', () => {
  it('is hidden at a new route and after stop() without it, with nothing said about starting', () => {
    const { controller, seen } = setup({ showAtStart: false });
    expect(seen).toEqual([null]);
    controller.stop();
    expect(seen).toEqual([null, null]);
  });

  it('with it, a new route puts the marker at the first point, turned to the first heading, not playing', () => {
    const { seen } = setup({ showAtStart: true, route: doc([east(10, 60, 3000)]) });
    expect(seen).toHaveLength(1);
    const first = seen[0] as FlyoverFrame;
    expect(first.position[0]).toBeCloseTo(10, 6);
    expect(first.position[1]).toBeCloseTo(60, 6);
    expect(first.heading).toBeCloseTo(90, 0);
    expect(first.progress_m).toBe(0);
    expect(first.fraction).toBe(0);
    expect(first.playing).toBe(false);
    expect(first.speed_mps).toBeCloseTo(BASE_MPS, 5);
  });

  it('with it, stop() puts it back at the start', () => {
    const { controller, frames, seen } = setup({ showAtStart: true });
    controller.play();
    frames.run(1000);
    seen.length = 0;
    controller.stop();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ progress_m: 0, playing: false });
  });

  it('with it, a route with no length and no route are hidden', () => {
    const { controller, seen } = setup({ showAtStart: true, route: null });
    controller.setRoute(null);
    controller.setRoute({ version: 1, segments: [] } as unknown as RouteDocument);
    expect(seen.every((f) => f === null)).toBe(true);
  });

  it('with it, the progress event and the state still say that no frame has drawn: only the marker moves', () => {
    const { controller } = setup({ showAtStart: true });
    expect(controller.getProgress().position).toBeNull();
    expect(controller.getProgress().heading).toBeNull();
    expect(controller.getState().position).toBeNull();
  });

  it('at the end of a flyover it stays at the end', () => {
    const { controller, frames, drawn } = setup({ showAtStart: true });
    controller.setSpeed(8);
    controller.play();
    frames.run(10_000);
    expect(drawn().at(-1)?.fraction).toBeCloseTo(1, 6);
    expect(drawn().at(-1)?.playing).toBe(false);
  });

  it('the round marker is not part of it: the sink is told to hide it at the start, as without the option', () => {
    const { sink, controller } = setup({ showAtStart: true });
    expect(sink.setPosition.mock.calls).toEqual([[null]]);
    controller.stop();
    expect(sink.setPosition.mock.calls).toEqual([[null], [null]]);
  });

  it('refreshFrame() says where the marker belongs: the start, the playhead of a paused flyover, nothing while it plays', () => {
    const a = setup({ showAtStart: false });
    a.seen.length = 0;
    a.state.showAtStart = true;
    a.controller.refreshFrame();
    expect(a.seen).toHaveLength(1);
    expect(a.seen[0]).toMatchObject({ progress_m: 0, playing: false });

    a.controller.play();
    a.frames.run(1000);
    a.controller.pause();
    a.seen.length = 0;
    a.controller.refreshFrame();
    expect(a.seen).toHaveLength(1);
    expect(a.seen[0]).toMatchObject({ playing: false });
    expect((a.seen[0] as FlyoverFrame).progress_m).toBeCloseTo(50, -1);

    a.controller.play();
    a.seen.length = 0;
    a.controller.refreshFrame();
    expect(a.seen).toEqual([]);

    a.controller.stop();
    a.state.showAtStart = false;
    a.seen.length = 0;
    a.controller.refreshFrame();
    expect(a.seen).toEqual([null]);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { FLYOVER_MAX_DURATION_S, FLYOVER_MIN_DURATION_S, FLYOVER_SECONDS_PER_KM, FlyoverController, flyoverDuration_s } from '../../src/flyover/FlyoverController.js';
import type { CutEvent, FlyoverProgress, FlyoverSnapshot, FlyoverSpeed } from '../../src/flyover/types.js';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { haversine } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { LineCollection } from '../../src/map/routeFeatures.js';

const METRES_PER_DEG = 111195.0802;
/** A line going north from (lon, lat0), `metres` long, a point every 10 m. */
const north = (lon: number, lat0: number, metres: number): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, null]);
const doc = (segments: Coord[][], activity?: RouteDocument['activity']): RouteDocument => ({
  version: 1,
  ...(activity ? { activity } : {}),
  segments: segments.map((coords) => ({ coords })),
});
// 3000 m is under the shortest flyover (3750 m), so it takes 60 s at 1x: 50 m per second.
const ROUTE = doc([north(10, 60, 3000)]);

function setup(options: { route?: RouteDocument | null; easeMs?: number; mode?: '2d' | '3d'; referenceHeight?: (metres: number) => number | null } = {}) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const visibility = new FakeVisibility();
  const sink = { setPosition: vi.fn<(p: [number, number] | null) => void>(), setWalked: vi.fn<(l: LineCollection) => void>() };
  const showWholeRoute = vi.fn();
  let mode: '2d' | '3d' = options.mode ?? '3d';
  const controller = new FlyoverController({
    map,
    raf: frames.raf,
    cancelRaf: frames.cancel,
    now: frames.nowFn,
    visibility,
    sink,
    getMode: () => mode,
    showWholeRoute,
    easeMs: options.easeMs ?? 0,
    referenceHeight: options.referenceHeight,
  });
  const states: FlyoverSnapshot[] = [];
  const progresses: FlyoverProgress[] = [];
  const cuts: CutEvent[] = [];
  controller.on('state', (s) => states.push(s));
  controller.on('progress', (p) => progresses.push(p));
  controller.on('cut', (c) => cuts.push(c));
  if (options.route !== null) controller.setRoute(options.route ?? ROUTE);
  const cameraCalls = () => map.calls.filter(([n]) => n === 'calculateCameraOptionsFromTo') as unknown as Array<[string, [number, number], number, [number, number], number]>;
  return { map, frames, visibility, sink, showWholeRoute, controller, states, progresses, cuts, cameraCalls, setMode: (m: '2d' | '3d') => (mode = m) };
}

describe('the length of a flyover: clamp(km x 16 s, 60 s, 300 s)', () => {
  it('60 s for a short route, 16 s per km in between, 300 s at most', () => {
    expect(FLYOVER_SECONDS_PER_KM).toBe(16);
    expect(FLYOVER_MIN_DURATION_S).toBe(60);
    expect(FLYOVER_MAX_DURATION_S).toBe(300);
    expect(flyoverDuration_s(500)).toBe(60);
    expect(flyoverDuration_s(1000)).toBe(60);
    expect(flyoverDuration_s(3000)).toBe(60);
    expect(flyoverDuration_s(3750)).toBe(60);
    expect(flyoverDuration_s(5000)).toBe(80);
    expect(flyoverDuration_s(20_000)).toBe(300);
    expect(flyoverDuration_s(60_000)).toBe(300);
    expect(flyoverDuration_s(0)).toBe(60);
  });

  it('a 5 km route takes 80 s at 1x and 40 s at 2x, 500 m take 60 s, 60 km take 300 s', () => {
    const timeToEnd = (metres: number, speed: FlyoverSpeed): number => {
      const { controller, frames } = setup({ route: doc([north(10, 60, metres)]) });
      controller.setSpeed(speed);
      controller.play();
      let seconds = 0;
      while (!controller.getState().ended && seconds < 400) {
        frames.run(1000);
        seconds += 1;
      }
      return seconds;
    };
    // Whole seconds, so a route that takes N s ends within the (N, N + 1] second that is counted.
    const taken = {
      km5At1x: timeToEnd(5000, 1),
      km5At2x: timeToEnd(5000, 2),
      m500At1x: timeToEnd(500, 1),
      km60At1x: timeToEnd(60_000, 1),
    };
    expect(taken.km5At1x).toBeGreaterThanOrEqual(80);
    expect(taken.km5At1x).toBeLessThanOrEqual(81);
    expect(taken.km5At2x).toBeGreaterThanOrEqual(40);
    expect(taken.km5At2x).toBeLessThanOrEqual(41);
    expect(taken.m500At1x).toBeGreaterThanOrEqual(60);
    expect(taken.m500At1x).toBeLessThanOrEqual(61);
    expect(taken.km60At1x).toBeGreaterThanOrEqual(300);
    expect(taken.km60At1x).toBeLessThanOrEqual(301);
  });

  it('the state reports it, and the route length, with no playback yet', () => {
    const { controller } = setup({ route: doc([north(10, 60, 5000)]) });
    const s = controller.getState();
    expect(s.hasRoute).toBe(true);
    expect(s.length_m).toBeCloseTo(5000, 0);
    expect(s.duration_s).toBeCloseTo(80, 3);
    expect(s.playing).toBe(false);
    expect(s.progress_m).toBe(0);
    expect(s.speed).toBe(1);
    expect(s.following).toBe(true);
  });
});

describe('play, pause, stop', () => {
  it('moves along the route by time: 50 m a second at 1x, the same at 30 and 120 fps', () => {
    const a = setup();
    a.controller.play();
    a.frames.run(4000, 1000 / 30);
    const b = setup();
    b.controller.play();
    b.frames.run(4000, 1000 / 120);
    expect(a.controller.getState().progress_m).toBeCloseTo(200, 0);
    expect(b.controller.getState().progress_m).toBeCloseTo(200, 0);
    expect(a.controller.getState().playing).toBe(true);
  });

  it('flies the camera: each frame is one calculateCameraOptionsFromTo and one jumpTo, aimed at the position on the route', () => {
    const { controller, frames, map, cameraCalls } = setup();
    controller.play();
    frames.run(2000);
    const calls = cameraCalls();
    expect(calls.length).toBeGreaterThan(50);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBeGreaterThanOrEqual(calls.length);
    const last = calls[calls.length - 1] as (typeof calls)[number];
    // The target is on the line (lon 10) at about 100 m along; the camera is behind it, to the south.
    expect(last[3][0]).toBeCloseTo(10, 9);
    expect(haversine([10, 60], last[3])).toBeCloseTo(100, 0);
    expect(last[1][1]).toBeLessThan(last[3][1]);
  });

  it('pause keeps the progress, and stops the loop: nothing is scheduled while paused', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(1000);
    controller.pause();
    const at = controller.getState().progress_m;
    expect(controller.getState().playing).toBe(false);
    expect(controller.getState().following).toBe(true);
    expect(frames.pendingCount).toBe(0);
    frames.run(3000);
    expect(controller.getState().progress_m).toBe(at);
  });

  it('play after pause continues from the same metre, not from where the time went', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(1000);
    controller.pause();
    const at = controller.getState().progress_m;
    frames.skip(60_000);
    controller.play();
    frames.run(2000);
    expect(controller.getState().progress_m).toBeCloseTo(at + 100, 0);
  });

  it('stop returns to 0 and to the whole-route view, clears the marker and the walked line', () => {
    const { controller, frames, sink, showWholeRoute } = setup();
    controller.play();
    frames.run(2000);
    controller.stop();
    const s = controller.getState();
    expect(s.progress_m).toBe(0);
    expect(s.playing).toBe(false);
    expect(s.position).toBeNull();
    expect(showWholeRoute).toHaveBeenCalledTimes(1);
    expect(sink.setPosition).toHaveBeenLastCalledWith(null);
    expect((sink.setWalked.mock.calls.at(-1)?.[0] as LineCollection).features).toEqual([]);
    expect(frames.pendingCount).toBe(0);
  });

  it('play at the end starts again from 0', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(61_000);
    expect(controller.getState().ended).toBe(true);
    expect(controller.getState().progress_m).toBeCloseTo(3000, 0);
    expect(controller.getState().playing).toBe(false);
    expect(frames.pendingCount).toBe(0);
    controller.play();
    frames.run(500);
    expect(controller.getState().progress_m).toBeLessThan(50);
    expect(controller.getState().ended).toBe(false);
  });

  it('a long time between two frames (a hidden tab) moves at most 100 ms of playback', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(500);
    const before = controller.getState().progress_m;
    frames.frame(60_000);
    expect(controller.getState().progress_m - before).toBeLessThanOrEqual(5.5);
  });

  it('without a route, play does nothing and nothing is scheduled', () => {
    const { controller, frames } = setup({ route: null });
    controller.play();
    expect(controller.getState().hasRoute).toBe(false);
    expect(controller.getState().playing).toBe(false);
    expect(frames.pendingCount).toBe(0);
  });
});

describe('seek', () => {
  it('moves the camera to that metre at once, also while paused', () => {
    const { controller, cameraCalls } = setup();
    controller.seek(1500);
    expect(controller.getState().progress_m).toBe(1500);
    const last = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(haversine([10, 60], last[3])).toBeCloseTo(1500, 0);
    expect(controller.getState().playing).toBe(false);
  });

  it('while playing, playback goes on from there', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(1000);
    controller.seek(2000);
    frames.run(2000);
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().progress_m).toBeCloseTo(2100, 0);
  });

  it('clamps to the route: before the start is 0, past the end is the end (which ends playback)', () => {
    const { controller, frames } = setup();
    controller.seek(-50);
    expect(controller.getState().progress_m).toBe(0);
    controller.play();
    frames.run(100);
    controller.seek(1e9);
    expect(controller.getState().progress_m).toBeCloseTo(3000, 0);
    expect(controller.getState().ended).toBe(true);
    expect(controller.getState().playing).toBe(false);
  });

  it('a seek that is not a number is ignored', () => {
    const { controller } = setup();
    controller.seek(500);
    controller.seek(Number.NaN);
    expect(controller.getState().progress_m).toBe(500);
  });
});

describe('speed', () => {
  it('0.5x, 2x, 4x and 8x change the rate in proportion', () => {
    const rates: Record<number, number> = {};
    for (const speed of [0.5, 1, 2, 4, 8] as const) {
      const { controller, frames } = setup();
      controller.setSpeed(speed);
      controller.play();
      frames.run(2000);
      rates[speed] = controller.getState().progress_m / 2;
    }
    expect(rates[0.5]).toBeCloseTo(25, 0);
    expect(rates[1]).toBeCloseTo(50, 0);
    expect(rates[2]).toBeCloseTo(100, 0);
    expect(rates[4]).toBeCloseTo(200, 0);
    expect(rates[8]).toBeCloseTo(400, 0);
  });

  it('changing speed mid-flight keeps the position: no jump, then the new rate', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(1000);
    const before = controller.getState().progress_m;
    controller.setSpeed(4);
    expect(controller.getState().progress_m).toBeCloseTo(before, 6);
    frames.run(1000);
    expect(controller.getState().progress_m).toBeCloseTo(before + 200, 0);
    expect(controller.getState().speed).toBe(4);
  });

  it('1x is the default, 8x is accepted and the state says so', () => {
    const { controller } = setup();
    expect(controller.getState().speed).toBe(1);
    controller.setSpeed(8);
    expect(controller.getState().speed).toBe(8);
  });

  it('only 0.5, 1, 2, 4 and 8 are accepted', () => {
    const { controller } = setup();
    for (const bad of [3, 0, 16, -1, Number.NaN]) {
      expect(() => controller.setSpeed(bad as never), String(bad)).toThrow(RangeError);
    }
    expect(controller.getState().speed).toBe(1);
  });

  it('the speed survives a new route', () => {
    const { controller } = setup();
    controller.setSpeed(2);
    controller.setRoute(ROUTE);
    expect(controller.getState().speed).toBe(2);
  });
});

describe('manual navigation', () => {
  const jumps = (map: FakeMap) => map.calls.filter(([n]) => n === 'jumpTo').length;
  const eases = (map: FakeMap) => map.calls.filter(([n]) => n === 'easeTo').length;

  it('a move the user starts detaches the camera and the flyover plays on: the playhead, the marker and the walked line keep going', () => {
    const { controller, frames, map, sink, progresses, states } = setup();
    controller.play();
    frames.run(1000);
    const at = controller.getState().progress_m;
    const jumpsBefore = jumps(map);
    sink.setPosition.mockClear();
    sink.setWalked.mockClear();
    progresses.length = 0;
    map.fireUserMove();
    const s = controller.getState();
    expect(s.playing).toBe(true);
    expect(s.following).toBe(false);
    expect(states.at(-1)?.following).toBe(false);
    expect(frames.pendingCount).toBe(1);
    frames.run(2000);
    expect(controller.getState().progress_m).toBeCloseTo(at + 100, 0); // 50 m a second, as before
    expect(jumps(map)).toBe(jumpsBefore); // the camera is not touched from the move on
    expect(sink.setPosition.mock.calls.length).toBeGreaterThanOrEqual(115);
    expect(sink.setWalked.mock.calls.length).toBeGreaterThanOrEqual(7);
    expect(progresses.length).toBeGreaterThan(10);
    expect(progresses.at(-1)?.progress_m).toBeGreaterThan(at + 90); // sent about 10 times a second
    expect(controller.getState().playing).toBe(true);
  });

  it('a scroll over the map where the camera does not follow detaches it, as a plain map zoom always did (MapLibre raises no originalEvent for a single wheel notch)', () => {
    const { controller, frames, map } = setup();
    map.fireWheel(); // standing at the start on the whole route
    expect(controller.getState().following).toBe(false);
    controller.play(); // play() goes back to the rig
    frames.run(1000);
    expect(controller.getState().following).toBe(true);
    controller.userMoved();
    const before = jumps(map);
    map.fireWheel();
    map.fireWheel();
    frames.run(500);
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().following).toBe(false);
    expect(controller.getState().zoomOffset).toBe(0);
    expect(jumps(map)).toBe(before);
  });

  it('the flyover\'s own jumpTo, which raises movestart without an originalEvent, is not mistaken for the user', () => {
    const { controller, frames } = setup();
    controller.play();
    frames.run(2000);
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().following).toBe(true);
  });

  it('a move while the camera eases to the first position stops being the flyover\'s: the playhead, held for the ease, runs from there', () => {
    const { controller, frames, map } = setup({ easeMs: 800 });
    controller.play();
    frames.run(300);
    expect(controller.getState().progress_m).toBe(0); // held for the ease
    map.fireUserMove();
    expect(controller.getState().following).toBe(false);
    frames.run(1000);
    expect(controller.getState().progress_m).toBeCloseTo(50, 0);
    expect(jumps(map)).toBe(0);
  });

  describe('«Følg»: follow()', () => {
    /** Plays 2 s (the ease, then 1.2 s of flying), then the user moves the map away: the camera is at `user`, far from the rig. */
    const detached = () => {
      const s = setup({ easeMs: 800 });
      s.controller.play();
      s.frames.run(2000);
      s.map.fireUserMove();
      Object.assign(s.map, { center: [10.02, 60.03], zoom: 11.5, bearing: 200, pitch: 20, centerElevation: 300 });
      return s;
    };

    it('brings the camera back and rides on: following again, an event, no ease, the playhead not held, not reset', () => {
      const { controller, frames, map, states } = detached();
      frames.run(1000);
      const at = controller.getState().progress_m;
      const easesBefore = eases(map);
      controller.follow();
      expect(controller.getState().following).toBe(true);
      expect(controller.getState().playing).toBe(true);
      expect(states.at(-1)?.following).toBe(true);
      expect(eases(map)).toBe(easesBefore);
      frames.run(100);
      expect(controller.getState().progress_m).toBeCloseTo(at + 5, 0);
      frames.run(900);
      expect(controller.getState().progress_m).toBeCloseTo(at + 50, 0); // one second of playing: nothing held, nothing skipped
    });

    it('draws the user\'s own camera first and the rig\'s after about EASE_MS, with no jump where the per-frame camera takes over', () => {
      const user = detached();
      // The same flyover that never left the rig, driven through the same frames.
      const reference = setup({ easeMs: 800 });
      reference.controller.play();
      reference.frames.run(2000);
      reference.frames.run(1000);
      user.frames.run(1000);
      const first = jumps(user.map);
      user.controller.follow();
      user.frames.frame();
      reference.frames.frame();
      const start = user.map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number]; zoom: number; bearing: number; pitch: number; elevation?: number };
      expect(start.center[0]).toBeCloseTo(10.02, 6);
      expect(start.center[1]).toBeCloseTo(60.03, 6);
      expect(start.zoom).toBeCloseTo(11.5, 6);
      expect(start.bearing).toBeCloseTo(200, 6);
      expect(start.pitch).toBeCloseTo(20, 6);
      // Every frame of the blend: the camera moves a little each time, never in one jump; the sum of the steps is the whole way.
      const centres: Array<[number, number]> = [start.center];
      for (let i = 0; i < 60; i++) {
        user.frames.frame();
        reference.frames.frame();
        const last = user.map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number] };
        centres.push(last.center);
      }
      expect(jumps(user.map)).toBeGreaterThan(first + 55);
      const steps = centres.slice(1).map((c, i) => haversine(centres[i] as [number, number], c));
      const whole = haversine([10.02, 60.03], centres.at(-1) as [number, number]);
      expect(Math.max(...steps)).toBeLessThan(whole / 10); // smoothstep: the biggest step is a few percent of the way
      // After the blend the camera is the rig's, as the same flyover that never left it draws at the same instant.
      const mine = user.map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number]; zoom: number; bearing: number; pitch: number };
      const theirs = reference.map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number]; zoom: number; bearing: number; pitch: number };
      expect(mine.center[0]).toBeCloseTo(theirs.center[0], 4);
      expect(mine.center[1]).toBeCloseTo(theirs.center[1], 4);
      expect(mine.zoom).toBeCloseTo(theirs.zoom, 3);
      expect(mine.bearing).toBeCloseTo(theirs.bearing, 2);
      expect(mine.pitch).toBeCloseTo(theirs.pitch, 2);
    });

    it('turns the short way round: a user bearing of 350 and a rig bearing of about 0 does not swing through 180', () => {
      const { controller, frames, map } = detached();
      Object.assign(map, { bearing: 350 });
      controller.follow();
      const seen: number[] = [];
      for (let i = 0; i < 40; i++) {
        frames.frame();
        seen.push((map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { bearing: number }).bearing);
      }
      for (const b of seen) expect(Math.min(b, 360 - b)).toBeLessThan(30); // 350, 355 ... never near 180
    });

    const lastJump = (map: FakeMap) =>
      map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number]; zoom: number; bearing: number; pitch: number; elevation?: number };

    it('reads the camera to blend from on the first blend frame: a move of the user\'s that is still easing when «Følg» is pressed does not make frame one jump back', () => {
      const { controller, frames, map } = detached();
      controller.follow();
      // The user's zoom button or fit goes on easing after the press, and has moved the camera by the time the first frame draws.
      Object.assign(map, { center: [10.04, 60.05], zoom: 12.5 });
      frames.frame();
      const first = lastJump(map);
      expect(first.center[0]).toBeCloseTo(10.04, 9);
      expect(first.center[1]).toBeCloseTo(60.05, 9);
      expect(first.zoom).toBeCloseTo(12.5, 9);
    });

    it('in 2D the blend goes to pitch 0 and the preset zoom with no elevation, and starts from the user\'s camera', () => {
      const s = setup({ easeMs: 800, mode: '2d' });
      s.controller.play();
      s.frames.run(2000);
      s.map.fireUserMove();
      Object.assign(s.map, { center: [10.02, 60.03], zoom: 11.5, bearing: 200, pitch: 20, centerElevation: 300 });
      s.controller.follow();
      s.frames.frame();
      const start = lastJump(s.map);
      expect(start.pitch).toBeCloseTo(20, 9);
      expect(start.zoom).toBeCloseTo(11.5, 9);
      expect(start).not.toHaveProperty('elevation'); // the 2D rig has none, so the blend leaves it to the map
      s.frames.run(400);
      const mid = lastJump(s.map);
      expect(mid.pitch).toBeGreaterThan(0);
      expect(mid.pitch).toBeLessThan(20);
      s.frames.run(1000);
      const end = lastJump(s.map);
      expect(end.pitch).toBe(0);
      expect(end.zoom).toBe(15);
      expect(end).not.toHaveProperty('elevation');
      expect(end.center[0]).toBeCloseTo(10, 9);
      expect(Math.min(end.bearing, 360 - end.bearing)).toBeLessThan(1);
      expect(s.controller.getState().following).toBe(true);
      expect(s.controller.getState().playing).toBe(true);
    });

    it('during a cut: following again blends into the camera of the cut, which goes on to the second segment', () => {
      const gapped = doc([north(10, 60, 1500), north(10.5, 61, 1500)]);
      const { controller, frames, map, cuts } = setup({ route: gapped, easeMs: 800 });
      controller.play();
      frames.run(30_900); // the 800 ms ease, then 30 s to 1500 m: the fade has begun
      expect(cuts).toHaveLength(1);
      map.fireUserMove();
      expect(controller.getState().following).toBe(false);
      Object.assign(map, { center: [10.02, 60.03], zoom: 11.5, bearing: 200, pitch: 20, centerElevation: 300 });
      controller.follow();
      expect(controller.getState().following).toBe(true);
      expect(controller.getState().playing).toBe(true);
      frames.run(3000);
      expect(controller.getState().playing).toBe(true);
      expect(controller.getState().progress_m).toBeGreaterThan(1500);
      expect(lastJump(map).center[0]).toBeCloseTo(10.5, 6);
      expect(cuts).toHaveLength(1);
    });

    it('a seek during the blend snaps the camera to the rig and ends the blend', () => {
      const { controller, frames, map } = detached();
      controller.follow();
      frames.run(300);
      expect(lastJump(map).center[0]).toBeGreaterThan(10.001); // still on its way from the user's camera
      controller.seek(1000);
      const snapped = lastJump(map);
      expect(snapped.center[0]).toBeCloseTo(10, 9);
      expect(snapped.center[1]).toBeCloseTo(60 + 1000 / METRES_PER_DEG, 6);
      frames.frame();
      expect(lastJump(map).center[0]).toBeCloseTo(10, 9); // no blend any more: the camera is the rig's
      expect(controller.getState().following).toBe(true);
      expect(controller.getState().playing).toBe(true);
    });

    it('does nothing while the camera already follows, and nothing while nothing plays', () => {
      const { controller, frames, map, states } = setup({ easeMs: 800 });
      controller.follow(); // idle
      controller.play();
      frames.run(1500);
      const before = { eases: eases(map), jumps: jumps(map), states: states.length };
      controller.follow();
      expect(eases(map)).toBe(before.eases);
      expect(states.length).toBe(before.states);
      controller.pause();
      map.fireUserMove();
      const eventsBefore = states.length;
      controller.follow(); // paused: play() is the way back
      expect(controller.getState().following).toBe(false);
      expect(states.length).toBe(eventsBefore);
      expect(jumps(map)).toBe(before.jumps);
    });

    it('a move during the return detaches again: the camera is left where the user put it', () => {
      const { controller, frames, map } = detached();
      controller.follow();
      frames.run(300);
      const before = jumps(map);
      expect(before).toBeGreaterThan(0);
      map.fireUserMove();
      expect(controller.getState().following).toBe(false);
      expect(controller.getState().playing).toBe(true);
      const at = controller.getState().progress_m;
      frames.run(1500);
      expect(jumps(map)).toBe(before);
      expect(controller.getState().progress_m).toBeCloseTo(at + 75, 0);
      controller.follow(); // and can be asked again
      expect(controller.getState().following).toBe(true);
    });

    it('with no ease (easeMs 0) the camera is the rig\'s from the next frame', () => {
      const { controller, frames, map } = setup();
      controller.play();
      frames.run(500);
      map.fireUserMove();
      Object.assign(map, { center: [10.5, 60.5] });
      const before = jumps(map);
      controller.follow();
      frames.frame();
      expect(jumps(map)).toBe(before + 1);
      const jump = map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number] };
      expect(jump.center[0]).toBeCloseTo(10, 6);
    });

    it('pausing half way through the return leaves the camera not on the rig: the next play eases to it and follows', () => {
      const { controller, frames, map } = detached();
      controller.follow();
      frames.run(300);
      controller.pause();
      expect(controller.getState().following).toBe(false);
      const easesBefore = eases(map);
      controller.play();
      expect(eases(map)).toBe(easesBefore + 1);
      expect(controller.getState().following).toBe(true);
    });

    it('the compass counts as the user\'s move, and `userMoved` is the host\'s; a zoom asked as the user keeps following', () => {
      const { controller, frames, map } = setup();
      controller.play();
      frames.run(500);
      controller.userMoved();
      expect(controller.getState().following).toBe(false);
      expect(controller.getState().playing).toBe(true);
      controller.follow();
      map.resetNorth({}, { originalEvent: 'click' });
      expect(controller.getState().following).toBe(false);
      controller.follow();
      map.zoomIn({}, { originalEvent: 'click' });
      expect(controller.getState().following).toBe(true);
      expect(controller.getState().zoomOffset).toBe(1);
      expect(controller.getState().playing).toBe(true);
    });
  });

  describe('seek and cuts while the user has the camera', () => {
    it('a seek while playing and detached moves the playhead, the marker and the line, and leaves the camera alone', () => {
      const { controller, frames, map, sink } = setup();
      controller.play();
      frames.run(1000);
      map.fireUserMove();
      map.calls.length = 0;
      sink.setWalked.mockClear();
      controller.seek(2000);
      expect(map.calls.filter(([n]) => n === 'jumpTo' || n === 'easeTo' || n === 'calculateCameraOptionsFromTo')).toEqual([]);
      expect(controller.getState().progress_m).toBe(2000);
      expect(haversine([10, 60], sink.setPosition.mock.calls.at(-1)?.[0] as [number, number])).toBeCloseTo(2000, 0);
      expect(sink.setWalked).toHaveBeenCalled();
      expect(controller.getState().following).toBe(false);
      frames.run(1000);
      expect(controller.getState().progress_m).toBeCloseTo(2050, 0);
      expect(map.calls.some(([n]) => n === 'jumpTo')).toBe(false);
    });

    it('a seek in any other state moves the camera: paused, idle, or playing and following', () => {
      const a = setup();
      a.controller.seek(1000);
      expect(jumps(a.map)).toBe(1);
      const b = setup();
      b.controller.play();
      b.frames.run(500);
      b.controller.pause();
      b.map.fireUserMove();
      expect(b.controller.getState().following).toBe(false);
      const before = jumps(b.map);
      b.controller.seek(1500); // paused: the camera goes to the rig, as it always did
      expect(jumps(b.map)).toBe(before + 1);
      expect(b.controller.getState().following).toBe(true);
      const c = setup();
      c.controller.play();
      c.frames.run(500);
      const cBefore = jumps(c.map);
      c.controller.seek(1500);
      expect(jumps(c.map)).toBe(cBefore + 1);
    });

    it('the flyover ends when the playhead reaches the end, with the camera left where the user had it', () => {
      const { controller, frames, map } = setup();
      controller.play();
      frames.run(1000);
      map.fireUserMove();
      const before = jumps(map);
      frames.run(61_000);
      expect(controller.getState().ended).toBe(true);
      expect(controller.getState().playing).toBe(false);
      expect(controller.getState().progress_m).toBeCloseTo(3000, 0);
      expect(jumps(map)).toBe(before);
      expect(frames.pendingCount).toBe(0);
    });

    const GAPPED = doc([north(10, 60, 1500), north(10.5, 61, 1500)]);

    it('a cut while detached carries the marker across the gap, does not move the camera, makes no fade and does not hold the playhead', () => {
      const { controller, frames, map, cuts, sink } = setup({ route: GAPPED });
      controller.play();
      frames.run(10_000);
      map.fireUserMove();
      const before = jumps(map);
      frames.run(25_000); // over the gap and on into the second segment
      expect(cuts).toHaveLength(0);
      expect(jumps(map)).toBe(before);
      expect(controller.getState().progress_m).toBeCloseTo(1750, 0); // 35 s at 50 m/s, none of it waiting
      expect(controller.getState().position?.[0]).toBeCloseTo(10.5, 6);
      expect(sink.setPosition.mock.calls.some(([p]) => p !== null && Math.abs(p[0] - 10.5) < 1e-9)).toBe(true);
    });

    it('a cut already under way when the user moves finishes on its own, and the camera is not touched', () => {
      const { controller, frames, map, cuts } = setup({ route: GAPPED });
      controller.play();
      frames.run(30_100);
      expect(cuts).toHaveLength(1);
      map.fireUserMove();
      const before = jumps(map);
      frames.run(2000);
      expect(jumps(map)).toBe(before);
      expect(controller.getState().playing).toBe(true);
      expect(controller.getState().progress_m).toBeGreaterThan(1550);
      expect(controller.getState().position?.[0]).toBeCloseTo(10.5, 6);
    });
  });

  describe('play, pause, stop and a new route', () => {
    it('a move while paused or idle: nothing plays, and the next play eases to the rig and follows', () => {
      const { controller, map, frames } = setup({ easeMs: 800 });
      map.fireUserMove();
      expect(controller.getState().playing).toBe(false);
      expect(controller.getState().following).toBe(false);
      expect(frames.pendingCount).toBe(0);
      controller.play();
      expect(eases(map)).toBe(1);
      expect(controller.getState().following).toBe(true);
      frames.run(100);
    });

    it('a move after a pause (the map was moved while paused): play eases back, holds the playhead for the ease, then plays on', () => {
      const { controller, map, frames } = setup({ easeMs: 800 });
      controller.play();
      frames.run(2000);
      controller.pause();
      const at = controller.getState().progress_m;
      map.fireUserMove();
      const easesBefore = eases(map);
      controller.play();
      expect(eases(map)).toBe(easesBefore + 1);
      expect((map.calls.filter(([n]) => n === 'easeTo').at(-1)?.[1] as { duration: number }).duration).toBe(800);
      frames.run(700);
      expect(controller.getState().progress_m).toBeCloseTo(at, 6);
      frames.run(300);
      expect(controller.getState().progress_m).toBeGreaterThan(at);
      expect(controller.getState().following).toBe(true);
    });

    it('detached while playing, then paused: the next play eases back to the rig and follows', () => {
      const { controller, map, frames } = setup({ easeMs: 800 });
      controller.play();
      frames.run(2000);
      map.fireUserMove();
      frames.run(500);
      controller.pause();
      expect(controller.getState().following).toBe(false);
      const easesBefore = eases(map);
      controller.play();
      expect(eases(map)).toBe(easesBefore + 1);
      expect(controller.getState().following).toBe(true);
      frames.run(1500);
      expect(jumps(map)).toBeGreaterThan(0);
    });

    it('play after the end, stop and a new route leave the flyover following', () => {
      const a = setup();
      a.controller.play();
      a.frames.run(500);
      a.map.fireUserMove();
      a.frames.run(61_000);
      expect(a.controller.getState().ended).toBe(true);
      expect(a.controller.getState().following).toBe(false);
      a.controller.play();
      expect(a.controller.getState().following).toBe(true);

      const b = setup();
      b.controller.play();
      b.frames.run(500);
      b.map.fireUserMove();
      b.controller.stop();
      expect(b.controller.getState().following).toBe(true);
      expect(b.showWholeRoute).toHaveBeenCalledTimes(1);

      const c = setup();
      c.controller.play();
      c.frames.run(500);
      c.map.fireUserMove();
      c.controller.setRoute(doc([north(11, 61, 2000)]));
      expect(c.controller.getState().following).toBe(true);
    });

    it('stop: the host\'s fit of the whole route, which calls `userMoved`, does not detach it', () => {
      const { controller, frames, showWholeRoute } = setup();
      showWholeRoute.mockImplementation(() => controller.userMoved());
      controller.play();
      frames.run(500);
      controller.stop();
      expect(controller.getState().following).toBe(true);
    });

    it('nothing brings the camera back by itself after a time', () => {
      const { controller, frames, map } = setup();
      controller.play();
      frames.run(500);
      map.fireUserMove();
      const before = jumps(map);
      frames.run(50_000);
      expect(jumps(map)).toBe(before);
      expect(controller.getState().following).toBe(false);
    });
  });

  it('the first play eases to the start of the route; a plain pause and play does not ease again', () => {
    const { controller, map, frames } = setup({ easeMs: 800 });
    const eases = () => map.calls.filter(([n]) => n === 'easeTo').length;
    controller.play();
    expect(eases()).toBe(1);
    frames.run(1500);
    controller.pause();
    controller.play();
    expect(eases()).toBe(1);
  });

  it('changing between 2D and 3D while paused eases to the rig on the next play', () => {
    const { controller, map, frames, setMode } = setup({ easeMs: 800 });
    controller.play();
    frames.run(1500);
    controller.pause();
    setMode('2d');
    const before = map.calls.filter(([n]) => n === 'easeTo').length;
    controller.play();
    expect(map.calls.filter(([n]) => n === 'easeTo').length).toBe(before + 1);
  });
});

describe('a new route while playing', () => {
  it('stops, resets the progress, and never starts a second loop', () => {
    const { controller, frames, sink } = setup();
    controller.play();
    frames.run(1000);
    const scheduledBefore = frames.scheduled;
    controller.setRoute(doc([north(11, 61, 2000)]));
    controller.setRoute(doc([north(12, 62, 2000)]));
    expect(controller.getState().progress_m).toBe(0);
    expect(controller.getState().playing).toBe(false);
    expect(frames.pendingCount).toBe(0);
    expect(frames.scheduled).toBe(scheduledBefore);
    expect(sink.setPosition).toHaveBeenLastCalledWith(null);
    controller.play();
    controller.play();
    controller.play();
    expect(frames.pendingCount).toBe(1);
  });

  it('play, pause, play, seek, speed: one loop throughout', () => {
    const { controller, frames } = setup();
    for (let i = 0; i < 5; i++) {
      controller.play();
      controller.setSpeed(2);
      controller.seek(100 * i);
      expect(frames.pendingCount).toBeLessThanOrEqual(1);
      frames.run(100);
      controller.pause();
    }
    expect(frames.pendingCount).toBe(0);
  });

  it('the new route flies from its own start, at the preset of its own activity (the drive preset: 900 m back and 450 m up, not the foot preset\'s 350 and 180)', () => {
    const { controller, frames, cameraCalls } = setup();
    controller.play();
    frames.run(300);
    const foot = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(haversine(foot[1], foot[3])).toBeCloseTo(350, 0);
    controller.setRoute(doc([north(11, 61, 3000)], 'drive'));
    controller.play();
    frames.run(300);
    const last = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(last[3][0]).toBeCloseTo(11, 9);
    expect(haversine(last[1], last[3])).toBeCloseTo(900, 0);
    expect(last[2] - last[4]).toBeCloseTo(450, 3);
    expect(controller.getState().preset).toBe('drive');
  });
});

describe('a gap between segments is a cut', () => {
  // Two 1500 m segments, far apart: the first at lon 10, the second at lon 10.5. 3000 m: 50 m/s.
  const GAPPED = doc([north(10, 60, 1500), north(10.5, 61, 1500)]);

  it('fades and jumps once, and never flies the straight line across the gap', () => {
    const { controller, frames, cuts, cameraCalls } = setup({ route: GAPPED });
    controller.play();
    frames.run(40_000);
    expect(cuts).toHaveLength(1);
    expect(cuts[0]?.at_m).toBeCloseTo(1500, 0);
    expect(cuts[0]?.duration_ms).toBeGreaterThan(0);
    // Every target the camera looked at is on one of the two lines, and none is in the gap.
    for (const [, , , to] of cameraCalls()) {
      const onFirst = Math.abs(to[0] - 10) < 1e-9 && to[1] >= 60 - 1e-9 && to[1] <= 60 + 1500.001 / METRES_PER_DEG;
      const onSecond = Math.abs(to[0] - 10.5) < 1e-9 && to[1] >= 61 - 1e-9 && to[1] <= 61 + 1500.001 / METRES_PER_DEG;
      expect(onFirst || onSecond).toBe(true);
    }
    // The playhead is on the second line by the end of the cut, and playback went on.
    expect(controller.getState().progress_m).toBeGreaterThan(1500);
    expect(controller.getState().position?.[0]).toBeCloseTo(10.5, 6);
  });

  it('holds the camera at the end of the first segment while it fades, then starts the second at its beginning', () => {
    const { controller, frames, cuts, cameraCalls } = setup({ route: GAPPED });
    controller.play();
    frames.run(30_100); // just past 1500 m
    expect(cuts).toHaveLength(1);
    const before = cameraCalls().length;
    // During the cut the playhead is held.
    const heldAt = controller.getState().progress_m;
    frames.run(50);
    expect(Math.abs(controller.getState().progress_m - heldAt)).toBeLessThan(1e-6);
    expect(cameraCalls().length).toBeGreaterThanOrEqual(before);
    frames.run(1000);
    const second = cameraCalls().filter(([, , , to]) => Math.abs(to[0] - 10.5) < 1e-9);
    expect(second.length).toBeGreaterThan(0);
    expect(second[0]?.[3][1]).toBeCloseTo(61, 3); // the first look at the second segment is at its start
  });

  describe('while a cut is under way', () => {
    const intoTheCut = () => {
      const s = setup({ route: GAPPED });
      s.controller.play();
      s.frames.run(30_100); // just past 1500 m: the fade has begun
      expect(s.cuts).toHaveLength(1);
      return s;
    };

    it('pause holds the playhead at the gap; play goes on into the second segment with no second cut', () => {
      const { controller, frames, cuts } = intoTheCut();
      controller.pause();
      expect(controller.getState().playing).toBe(false);
      expect(frames.pendingCount).toBe(0);
      expect(controller.getState().progress_m).toBeCloseTo(1500, 0);
      frames.run(3000);
      expect(controller.getState().progress_m).toBeCloseTo(1500, 0);
      controller.play();
      frames.run(2000);
      expect(cuts).toHaveLength(1);
      expect(controller.getState().progress_m).toBeGreaterThan(1600);
      expect(controller.getState().position?.[0]).toBeCloseTo(10.5, 6);
    });

    it('seek goes there, drops the cut, and playing goes on from there', () => {
      const { controller, frames, cuts } = intoTheCut();
      controller.seek(500);
      frames.run(500);
      expect(cuts).toHaveLength(1);
      expect(controller.getState().playing).toBe(true);
      expect(controller.getState().position?.[0]).toBeCloseTo(10, 6);
      expect(controller.getState().progress_m).toBeCloseTo(525, 0);
      expect(frames.pendingCount).toBe(1);
    });

    it('a new speed applies after the cut, and the playhead stays held until it ends', () => {
      const { controller, frames } = intoTheCut();
      controller.setSpeed(4);
      frames.run(200);
      expect(controller.getState().progress_m).toBeCloseTo(1500, 0);
      frames.run(1000);
      const a = controller.getState().progress_m;
      frames.run(1000);
      expect(controller.getState().progress_m - a).toBeCloseTo(200, 0);
    });
  });

  it('a seek across the gap cuts nothing: it just goes there', () => {
    const { controller, cuts } = setup({ route: GAPPED });
    controller.seek(2500);
    expect(cuts).toHaveLength(0);
    expect(controller.getState().position?.[0]).toBeCloseTo(10.5, 6);
  });

  it('the walked line is one line per segment, never joined', () => {
    const { controller, frames, sink } = setup({ route: GAPPED });
    controller.play();
    frames.run(40_000);
    const data = sink.setWalked.mock.calls.at(-1)?.[0] as LineCollection;
    const lines = data.features[0]?.geometry.coordinates ?? [];
    expect(lines).toHaveLength(2);
    expect(lines[0]?.at(-1)?.[0]).toBeCloseTo(10, 9);
    expect(lines[1]?.[0]?.[0]).toBeCloseTo(10.5, 9);
  });
});

describe('the camera: presets, terrain, ridges', () => {
  it('foot: 350 m behind, 180 m above the terrain at the route position (a flat 100 m)', () => {
    const { controller, frames, cameraCalls } = setup();
    controller.play();
    frames.run(500);
    const [, from, fromAlt, to, toAlt] = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(haversine(from, to)).toBeCloseTo(350, 0);
    expect(fromAlt).toBeCloseTo(280, 3);
    expect(toAlt).toBeCloseTo(100, 3);
  });

  it('drive: 900 m behind and 450 m above at a speed over the ground the preset does not grow at', () => {
    const { controller, frames, cameraCalls } = setup({ route: doc([north(10, 60, 3000)], 'drive') });
    controller.play();
    frames.run(500);
    const [, from, fromAlt, to, toAlt] = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(haversine(from, to)).toBeCloseTo(900, 0);
    expect(fromAlt - toAlt).toBeCloseTo(450, 3);
  });

  it('drive: the faster it moves over the ground, the farther and higher (8x is 8 times the speed: 400 m/s, a factor of 2)', () => {
    const { controller, frames, cameraCalls } = setup({ route: doc([north(10, 60, 3000)], 'drive') });
    controller.setSpeed(8);
    controller.play();
    frames.run(3000); // the growth is low-passed: give it time to settle
    const [, from, fromAlt, to, toAlt] = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(haversine(from, to)).toBeGreaterThan(1600);
    expect(haversine(from, to)).toBeLessThanOrEqual(1800.5);
    expect(fromAlt - toAlt).toBeGreaterThan(800);
  });

  it('a ridge on the line of sight raises the camera', () => {
    const flat = setup();
    flat.controller.play();
    flat.frames.run(1000);
    const flatAlt = (flat.cameraCalls().at(-1) as ReturnType<typeof flat.cameraCalls>[number])[2];

    const ridged = setup();
    // A ridge of 450 m across the line, 100 to 300 m south of the position at about 100 m along: it lies between camera and route.
    ridged.map.terrainHeight = (_lon, lat) => (lat < 60 + 70 / METRES_PER_DEG && lat > 60 - 300 / METRES_PER_DEG ? 450 : 100);
    ridged.controller.play();
    ridged.frames.run(1000);
    const ridgedAlt = (ridged.cameraCalls().at(-1) as ReturnType<typeof ridged.cameraCalls>[number])[2];
    expect(ridgedAlt).toBeGreaterThan(flatAlt + 150);
  });

  it('a null terrain height (tile not loaded) does not throw: the route\'s own height is used, then the last known', () => {
    // The last point is 1 m higher: a route whose every height is the same number counts as one with no heights of its own.
    const route = doc([Array.from({ length: 301 }, (_, i): Coord => [10, 60 + (i * 10) / METRES_PER_DEG, i === 300 ? 251 : 250])]);
    const { controller, frames, map, cameraCalls } = setup({ route });
    map.terrainHeight = () => null;
    expect(() => {
      controller.play();
      frames.run(1000);
    }).not.toThrow();
    const [, , fromAlt, , toAlt] = cameraCalls().at(-1) as ReturnType<typeof cameraCalls>[number];
    expect(toAlt).toBeCloseTo(250, 3);
    expect(fromAlt).toBeCloseTo(430, 3);
    // Now the route has no heights either and the map knows nothing: no throw, finite numbers.
    const bare = setup();
    bare.map.terrainHeight = () => null;
    bare.controller.play();
    bare.frames.run(1000);
    const [, , a, , b] = bare.cameraCalls().at(-1) as ReturnType<typeof bare.cameraCalls>[number];
    expect(Number.isFinite(a) && Number.isFinite(b)).toBe(true);
  });

  it('a terrain query that throws is treated as no height', () => {
    const { controller, frames, map } = setup();
    map.terrainHeight = () => {
      throw new Error('style not loaded');
    };
    expect(() => {
      controller.play();
      frames.run(500);
    }).not.toThrow();
    expect(controller.getState().playing).toBe(true);
  });

  it('a camera calculation that throws (MapLibre refuses a camera at the target itself) skips the frame and flies on', () => {
    const { controller, frames, map } = setup();
    const original = map.calculateCameraOptionsFromTo.bind(map);
    let calls = 0;
    map.calculateCameraOptionsFromTo = (...args) => {
      if (++calls % 3 === 0) throw new Error("Can't calculate camera options with same From and To");
      return original(...args);
    };
    expect(() => {
      controller.play();
      frames.run(1000);
    }).not.toThrow();
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().progress_m).toBeCloseTo(50, 0);
  });

  describe('MapLibre answers 0, not null, for a tile that has not loaded', () => {
    // The last point is 1 m higher: a route whose every height is the same number counts as one with no heights of its own.
    const hilly = (ele: number) => doc([Array.from({ length: 301 }, (_, i): Coord => [10, 60 + (i * 10) / METRES_PER_DEG, i === 300 ? ele + 1 : ele])]);
    const last = (s: ReturnType<typeof setup>) => s.cameraCalls().at(-1) as [string, [number, number], number, [number, number], number];

    it('with no tile loaded the camera is 180 m above the route\'s own height, not above sea level inside the hill', () => {
      const s = setup({ route: hilly(400) });
      s.map.terrainLoaded = () => false;
      s.controller.play();
      s.frames.run(1000);
      const [, , fromAlt, , toAlt] = last(s);
      expect(toAlt).toBeCloseTo(400, 3);
      expect(fromAlt).toBeCloseTo(580, 3);
    });

    it('a loaded tile at the playhead and an unloaded one under the camera: the unloaded zero is no floor and no ridge', () => {
      const s = setup({ route: doc([north(10, 60, 3000)]) });
      s.map.terrainHeight = () => 400;
      // Loaded from 20 m south of the start and northwards; the camera, 350 m behind, is on an unloaded tile.
      s.map.terrainLoaded = (_lon, lat) => lat > 60 - 20 / METRES_PER_DEG;
      s.controller.play();
      s.frames.run(300);
      const [, , fromAlt, , toAlt] = last(s);
      expect(toAlt).toBeCloseTo(400, 3);
      expect(fromAlt).toBeGreaterThanOrEqual(579);
    });

    it('after a seek into ground that is not loaded it falls back to the route\'s height, not 0', () => {
      const s = setup({ route: hilly(400) });
      s.map.terrainLoaded = () => false;
      s.controller.seek(1500);
      const [, , fromAlt, , toAlt] = last(s);
      expect(toAlt).toBeCloseTo(400, 3);
      expect(fromAlt).toBeCloseTo(580, 3);
    });

    it('after a cut into a segment whose tiles are not loaded, the same', () => {
      const segment = (lon: number, lat: number, ele: number) => Array.from({ length: 151 }, (_, i): Coord => [lon, lat + (i * 10) / METRES_PER_DEG, ele]);
      const s = setup({ route: doc([segment(10, 60, 100), segment(10.5, 61, 600)]) });
      s.map.terrainHeight = () => 100;
      s.map.terrainLoaded = (lon) => lon < 10.2; // the second segment's tiles are not there yet
      s.controller.play();
      s.frames.run(40_000);
      expect(s.cuts).toHaveLength(1);
      const calls = s.cameraCalls().filter(([, , , to]) => Math.abs(to[0] - 10.5) < 1e-9);
      expect(calls.length).toBeGreaterThan(0);
      for (const [, , fromAlt, , toAlt] of calls.slice(-10)) {
        expect(toAlt).toBeCloseTo(600, 3);
        expect(fromAlt).toBeGreaterThan(700);
      }
    });

    it('the profile\'s height at that metre is the next fallback, when the route has none', () => {
      const s = setup({ referenceHeight: (m) => 300 + m / 10 });
      s.map.terrainLoaded = () => false;
      s.controller.play();
      s.frames.run(1000);
      const [, , fromAlt, , toAlt] = last(s);
      expect(toAlt).toBeGreaterThan(300);
      expect(toAlt).toBeLessThan(330);
      expect(Math.abs(fromAlt - toAlt - 180)).toBeLessThan(5); // the filtered target height lags the rising profile by a little
    });

    it('a route whose every height is the same number has no heights of its own: the profile\'s height is the fallback, not the constant', () => {
      const constant = doc([Array.from({ length: 301 }, (_, i): Coord => [10, 60 + (i * 10) / METRES_PER_DEG, -30])]);
      const s = setup({ route: constant, referenceHeight: () => 640 });
      s.map.terrainLoaded = () => false;
      s.controller.play();
      s.frames.run(1000);
      const [, , fromAlt, , toAlt] = last(s);
      expect(toAlt).toBeCloseTo(640, 3);
      expect(fromAlt).toBeCloseTo(820, 3);
    });

    it('at sea level (the route says 2 m) a 0 is believed: the camera sits 180 m above 0', () => {
      const s = setup({ route: hilly(2) });
      s.map.terrainHeight = () => 0;
      s.controller.play();
      s.frames.run(500);
      const [, , fromAlt, , toAlt] = last(s);
      expect(toAlt).toBe(0);
      expect(fromAlt).toBeCloseTo(180, 3);
    });
  });

  describe('a frame that fails', () => {
    it('is skipped and counted; the loop is never left without a next frame while playing', () => {
      const { controller, frames, sink } = setup();
      let calls = 0;
      sink.setPosition.mockImplementation(() => {
        if (++calls % 3 === 0) throw new Error('boom');
      });
      controller.play();
      expect(() => frames.run(1000)).not.toThrow();
      expect(controller.getState().playing).toBe(true);
      expect(controller.getState().failed).toBe(false);
      expect(frames.pendingCount).toBe(1);
    });

    it('five in a row pause the flyover, say so in the state, warn once, and leave nothing scheduled', () => {
      const { controller, frames, sink, states } = setup();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      sink.setPosition.mockImplementation(() => {
        throw new Error('boom');
      });
      controller.play();
      expect(() => frames.run(1000)).not.toThrow();
      const s = controller.getState();
      expect(s.playing).toBe(false);
      expect(s.failed).toBe(true);
      expect(frames.pendingCount).toBe(0);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(states.at(-1)?.failed).toBe(true);
      expect(states.at(-1)?.playing).toBe(false);
      warn.mockRestore();
    });

    it('play after a failure tries again and clears it; a route that works then flies on', () => {
      const { controller, frames, sink } = setup();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      let broken = true;
      sink.setPosition.mockImplementation(() => {
        if (broken) throw new Error('boom');
      });
      controller.play();
      frames.run(500);
      expect(controller.getState().failed).toBe(true);
      broken = false;
      controller.play();
      expect(controller.getState().failed).toBe(false);
      frames.run(1000);
      expect(controller.getState().playing).toBe(true);
      expect(controller.getState().progress_m).toBeGreaterThan(50);
      warn.mockRestore();
    });

    it('a failing listener of the progress event does not stop the flight either', () => {
      const { controller, frames } = setup();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      controller.on('progress', () => {
        throw new Error('listener');
      });
      controller.play();
      expect(() => frames.run(1000)).not.toThrow();
      expect(controller.getState().playing).toBe(true);
      expect(frames.pendingCount).toBe(1);
      error.mockRestore();
    });
  });

  describe('the host moved the camera (userMoved): «Vis hele ruta», for one', () => {
    it('detaches the camera of a flight, so «Følg» shows, and the flight plays on', () => {
      const { controller, frames } = setup();
      controller.play();
      frames.run(500);
      controller.userMoved();
      expect(controller.getState().playing).toBe(true);
      expect(controller.getState().following).toBe(false);
      expect(frames.pendingCount).toBe(1);
    });

    it('does not start a flyover that is not flying, but the next play eases back to the rig', () => {
      const { controller, frames, map } = setup({ easeMs: 800 });
      controller.play();
      frames.run(1000);
      controller.pause();
      controller.userMoved();
      expect(controller.getState().playing).toBe(false);
      map.calls.length = 0;
      controller.play();
      expect(map.calls.some(([n]) => n === 'easeTo')).toBe(true);
    });
  });

  it('flat map (2D): centres on the position with the heading and the preset zoom, pitch 0, and asks no camera from the terrain', () => {
    const { controller, frames, map, cameraCalls } = setup({ mode: '2d' });
    controller.play();
    frames.run(500);
    expect(cameraCalls()).toHaveLength(0);
    const jump = map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { center: [number, number]; pitch: number; zoom: number; bearing: number };
    expect(jump.pitch).toBe(0);
    expect(jump.zoom).toBe(15);
    expect(jump.center[0]).toBeCloseTo(10, 9);
    expect(Math.min(jump.bearing, 360 - jump.bearing)).toBeLessThan(1);
  });
});

describe('what is drawn while flying', () => {
  it('the marker moves every frame; the walked line only about 4 times a second', () => {
    const { controller, frames, sink } = setup();
    controller.play();
    sink.setPosition.mockClear();
    sink.setWalked.mockClear();
    frames.run(2000);
    expect(sink.setPosition.mock.calls.length).toBeGreaterThanOrEqual(115);
    expect(sink.setWalked.mock.calls.length).toBeGreaterThanOrEqual(7);
    expect(sink.setWalked.mock.calls.length).toBeLessThanOrEqual(9);
  });

  it('the walked line ends at the playhead and is drawn in full when paused', () => {
    const { controller, frames, sink } = setup();
    controller.play();
    frames.run(1010);
    controller.pause();
    const lines = (sink.setWalked.mock.calls.at(-1)?.[0] as LineCollection).features[0]?.geometry.coordinates[0] ?? [];
    const end = lines.at(-1) as [number, number];
    expect(haversine([10, 60], end)).toBeCloseTo(controller.getState().progress_m, 0);
  });

  it('the progress event is throttled; the state event fires on discrete changes only', () => {
    const { controller, frames, progresses, states } = setup();
    controller.play();
    frames.run(2000);
    expect(progresses.length).toBeGreaterThan(10);
    expect(progresses.length).toBeLessThan(25);
    expect(progresses.at(-1)?.position?.[0]).toBeCloseTo(10, 9);
    expect(progresses.at(-1)?.altitude).toBeGreaterThan(100);
    const playingStates = states.filter((s) => s.playing);
    expect(playingStates).toHaveLength(1); // play: one event, not one per frame
    controller.pause();
    expect(states.at(-1)?.playing).toBe(false);
  });
});

describe('a hidden tab', () => {
  it('pauses the flyover, also one the user has the camera of, and does not start it again by itself', () => {
    const { controller, frames, visibility, map } = setup();
    controller.play();
    frames.run(500);
    map.fireUserMove();
    visibility.set(true);
    expect(controller.getState().playing).toBe(false);
    expect(controller.getState().following).toBe(false);
    const at = controller.getState().progress_m;
    visibility.set(false);
    frames.run(1000);
    expect(controller.getState().progress_m).toBe(at);
  });

  it('a tab that is already hidden does not start playing', () => {
    const { controller, visibility, frames } = setup();
    visibility.isHidden = true;
    controller.play();
    expect(controller.getState().playing).toBe(false);
    expect(frames.pendingCount).toBe(0);
  });
});

describe('destroy', () => {
  it('cancels the loop, removes its listeners from the map, and calls the map no more', () => {
    const { controller, frames, map, visibility } = setup();
    const baseline = map.listenerCount();
    expect(baseline).toBeGreaterThan(0); // the controller listens for the user's moves
    controller.play();
    frames.run(300);
    expect(frames.pendingCount).toBe(1);
    controller.destroy();
    expect(frames.pendingCount).toBe(0);
    expect(map.listenerCount()).toBe(0);
    expect(map.canvasListenerCount()).toBe(0);
    expect(visibility.listenerCount).toBe(0);
    const calls = map.calls.length;
    frames.run(1000);
    controller.play();
    controller.seek(500);
    controller.stop();
    controller.setSpeed(2);
    controller.setRoute(ROUTE);
    expect(map.calls.length).toBe(calls);
    expect(frames.pendingCount).toBe(0);
    map.remove();
    controller.pause();
    frames.run(500);
    expect(map.callsAfterRemove).toEqual([]);
  });

  it('a frame callback already handed to the browser does nothing after destroy', () => {
    const map = new FakeMap();
    let captured: ((now: number) => void) | null = null;
    const controller = new FlyoverController({
      map,
      raf: (cb) => ((captured = cb), 1),
      cancelRaf: () => {},
      now: () => 0,
      sink: { setPosition: vi.fn(), setWalked: vi.fn() },
      getMode: () => '3d',
      showWholeRoute: () => {},
      easeMs: 0,
    });
    controller.setRoute(ROUTE);
    controller.play();
    controller.destroy();
    const calls = map.calls.length;
    (captured as unknown as (now: number) => void)(5000);
    expect(map.calls.length).toBe(calls);
  });

  it('is safe to call twice', () => {
    const { controller } = setup();
    controller.destroy();
    expect(() => controller.destroy()).not.toThrow();
  });
});

describe('north up in a 2D flyover', () => {
  /** A line going east from (lon0, lat), `metres` long, a point every 10 m: the route's heading is 90 degrees. */
  const east = (lon0: number, lat: number, metres: number): Coord[] =>
    Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon0 + (i * 10) / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat, null]);
  const EAST = doc([east(10, 60, 3000)]);
  const jumpsOf = (map: FakeMap) => map.calls.filter(([n]) => n === 'jumpTo').map(([, o]) => o as { center: [number, number]; bearing: number; pitch: number; zoom: number });
  const lastBearing = (map: FakeMap) => (jumpsOf(map).at(-1) as { bearing: number }).bearing;
  /** The distance between two bearings, 0 to 180. */
  const apart = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

  /**
   * A route that goes straight at heading `from` for 100 m, bends to heading `to` over the next 300 m (the rig's heading, which
   * leads the playhead, passes the midpoint at about 170 m) and then goes straight, a point every 10 m, 3000 m long. At 1x the playhead moves 50 m a second.
   */
  const bend = (from: number, to: number): RouteDocument => {
    const coords: Coord[] = [[10, 60, null]];
    let [lon, lat] = [10, 60];
    for (let at = 0; at < 3000; at += 10) {
      const heading = from + (((to - from + 540) % 360) - 180) * Math.min(1, Math.max(0, (at - 100) / 300)); // the short way round
      lon += (10 * Math.sin((heading * Math.PI) / 180)) / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180));
      lat += (10 * Math.cos((heading * Math.PI) / 180)) / METRES_PER_DEG;
      coords.push([lon, lat, null]);
    }
    return doc([coords]);
  };

  /** Plays to just before the heading crosses the midpoint of the bend, switches north up (or back), and returns the bearings and headings of the next second. */
  const turnAcrossBend = (route: RouteDocument, startNorthUp: boolean) => {
    const s = setup({ route, mode: '2d', easeMs: 800 });
    if (startNorthUp) s.controller.setNorthUp(true);
    s.controller.play();
    s.frames.run(3800); // 0.8 s of ease with the playhead held, then 3 s at 50 m/s: about 150 m; the route's heading leads the playhead and crosses 180 (or 0) about 0.4 s on
    s.controller.setNorthUp(!startNorthUp);
    const bearings: number[] = [lastBearing(s.map)];
    const headings: number[] = [s.controller.getProgress().heading ?? Number.NaN];
    for (let i = 0; i < 60; i++) {
      s.frames.frame();
      bearings.push(lastBearing(s.map));
      headings.push(s.controller.getProgress().heading ?? Number.NaN);
    }
    return { ...s, bearings, headings, steps: bearings.slice(1).map((b, i) => apart(b, bearings[i] as number)) };
  };

  it('a route heading that crosses due south in the middle of the turn does not flip the map: the turn to north goes on the side it started', () => {
    const { bearings, headings, steps, controller, map } = turnAcrossBend(bend(170, 190), false);
    expect(Math.min(...headings)).toBeLessThan(179);
    expect(Math.max(...headings)).toBeGreaterThan(181); // the heading really did cross 180 during the turn
    expect(Math.max(...steps)).toBeLessThan(15); // a flip would be a step of about 180
    expect(apart(bearings[0] as number, 175)).toBeLessThan(10);
    expect(lastBearing(map)).toBe(0);
    expect(controller.getState().northUp).toBe(true);
  });

  it('and the turn back, from north up to a heading that crosses due south, does not flip either', () => {
    const { bearings, headings, steps, map } = turnAcrossBend(bend(170, 190), true);
    expect(bearings[0]).toBe(0);
    expect(Math.min(...headings)).toBeLessThan(179);
    expect(Math.max(...headings)).toBeGreaterThan(181);
    expect(Math.max(...steps)).toBeLessThan(15);
    expect(apart(lastBearing(map), headings.at(-1) as number)).toBeLessThan(1);
  });

  it('a heading that crosses due north (350 to 10) in the middle of the turn goes smoothly too, in both directions', () => {
    const to = turnAcrossBend(bend(350, 10), false);
    expect(Math.max(...to.steps)).toBeLessThan(10);
    expect(lastBearing(to.map)).toBe(0);
    expect(to.headings.some((h) => h > 355 || h < 5)).toBe(true);
    const back = turnAcrossBend(bend(350, 10), true);
    expect(Math.max(...back.steps)).toBeLessThan(10);
    expect(apart(lastBearing(back.map), back.headings.at(-1) as number)).toBeLessThan(1);
  });

  it('turns with the route by default, and the state says north up is off', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    expect(controller.getState().northUp).toBe(false);
    controller.play();
    frames.run(2000);
    expect(apart(lastBearing(map), 90)).toBeLessThan(1);
    expect(controller.getProgress().heading).toBeCloseTo(90, 0);
  });

  it('a press while playing turns the map to north over the ease, the centre still follows, the playhead never stops', () => {
    const { controller, frames, map, states } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    const before = controller.getState().progress_m;
    const clockBefore = states.length;
    controller.setNorthUp(true);
    expect(controller.getState().northUp).toBe(true);
    expect(states.length).toBe(clockBefore + 1);
    // No snap: the first frame after the press is still near the route's heading.
    frames.frame();
    expect(apart(lastBearing(map), 90)).toBeLessThan(10);
    // Half way through the ease it is between the two; the bearing never leaves the short arc from 90 to 0.
    frames.run(400);
    const mid = lastBearing(map);
    expect(mid).toBeGreaterThan(5);
    expect(mid).toBeLessThan(85);
    expect(controller.getState().progress_m).toBeGreaterThan(before);
    frames.run(600);
    const jumps = jumpsOf(map);
    expect(jumps.at(-1)?.bearing).toBe(0);
    expect(jumps.at(-1)?.pitch).toBe(0);
    // The centre is the marker's, as before: at about 50 m a second along the route.
    const centre = jumps.at(-1)?.center as [number, number];
    expect(haversine([10, 60], centre)).toBeCloseTo(controller.getState().progress_m, -1);
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().following).toBe(true);
    expect(controller.getProgress().heading).toBeCloseTo(90, 0);
    // It goes on: another second later the bearing is still exactly 0 and the playhead has moved.
    const at = controller.getState().progress_m;
    frames.run(1000);
    expect(lastBearing(map)).toBe(0);
    expect(controller.getState().progress_m).toBeGreaterThan(at + 40);
  });

  it('the turn is monotonic: every frame is nearer north than the one before', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    let previous = apart(lastBearing(map), 0);
    for (let i = 0; i < 60; i++) {
      frames.frame();
      const now = apart(lastBearing(map), 0);
      expect(now).toBeLessThanOrEqual(previous + 1e-9);
      previous = now;
    }
    expect(previous).toBe(0);
  });

  it('a second press turns back to the route\'s heading over the ease, and the marker\'s heading is the route\'s throughout', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    frames.run(1500);
    expect(lastBearing(map)).toBe(0);
    controller.setNorthUp(false);
    expect(controller.getState().northUp).toBe(false);
    frames.frame();
    expect(apart(lastBearing(map), 0)).toBeLessThan(10);
    frames.run(400);
    expect(apart(lastBearing(map), 0)).toBeGreaterThan(5);
    expect(apart(lastBearing(map), 90)).toBeGreaterThan(5);
    frames.run(600);
    expect(apart(lastBearing(map), 90)).toBeLessThan(1);
    expect(controller.getProgress().heading).toBeCloseTo(90, 0);
  });

  it('reversing half way turns back from where the map is, with no jump', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    frames.run(300);
    const turned = lastBearing(map);
    controller.setNorthUp(false);
    frames.frame();
    expect(apart(lastBearing(map), turned)).toBeLessThan(8);
  });

  it('with no ease (easeMs 0) it is north from the next frame', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d' });
    controller.play();
    frames.run(500);
    controller.setNorthUp(true);
    frames.frame();
    expect(lastBearing(map)).toBe(0);
  });

  it('does not touch the playhead\'s clock: the same progress with and without a press', () => {
    const a = setup({ route: EAST, mode: '2d', easeMs: 800 });
    const b = setup({ route: EAST, mode: '2d', easeMs: 800 });
    for (const s of [a, b]) {
      s.controller.play();
      s.frames.run(2000);
    }
    b.controller.setNorthUp(true);
    for (const s of [a, b]) s.frames.run(3000);
    expect(b.controller.getState().progress_m).toBeCloseTo(a.controller.getState().progress_m, 6);
  });

  it('survives a pause and play, a stop, a seek and a new route; the camera of the next play is north up at once', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    frames.run(1500);
    controller.pause();
    expect(controller.getState().northUp).toBe(true);
    controller.play();
    frames.run(1500);
    expect(lastBearing(map)).toBe(0);
    controller.seek(1000);
    frames.run(500);
    expect(controller.getState().northUp).toBe(true);
    expect(lastBearing(map)).toBe(0);
    controller.stop();
    expect(controller.getState().northUp).toBe(true);
    controller.setRoute(EAST);
    expect(controller.getState().northUp).toBe(true);
    expect(controller.getSnapshot().northUp).toBe(true);
    map.calls.length = 0;
    controller.play();
    frames.run(2000);
    const eased = map.calls.filter(([n]) => n === 'easeTo').map(([, o]) => o as { bearing: number });
    expect(eased.at(0)?.bearing).toBe(0);
    expect(lastBearing(map)).toBe(0);
  });

  it('a choice made while paused or idle is taken at once and the next play is north up', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.setNorthUp(true);
    map.calls.length = 0;
    controller.play();
    frames.run(2000);
    expect(map.calls.filter(([n]) => n === 'easeTo').map(([, o]) => (o as { bearing: number }).bearing)).toEqual([0]);
    expect(lastBearing(map)).toBe(0);
    // Changed from code while paused with the camera on the rig: the next play eases (it does not snap), to the new bearing.
    controller.pause();
    map.calls.length = 0;
    controller.setNorthUp(false);
    controller.play();
    const eased = map.calls.filter(([n]) => n === 'easeTo').map(([, o]) => o as { bearing: number });
    expect(eased).toHaveLength(1);
    expect(apart(eased[0]?.bearing ?? 0, 90)).toBeLessThan(2);
    expect(controller.getState().playing).toBe(true);
    frames.run(2000);
    expect(apart(lastBearing(map), 90)).toBeLessThan(1);
  });

  it('a choice made while paused, with no frame since, does not snap the next play either way', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.pause();
    map.calls.length = 0;
    controller.setNorthUp(true);
    const jumpsBefore = map.calls.filter(([n]) => n === 'jumpTo').length;
    controller.play();
    expect(map.calls.filter(([n]) => n === 'easeTo')).toHaveLength(1);
    expect(map.calls.filter(([n]) => n === 'jumpTo').length).toBe(jumpsBefore);
  });

  it('pausing in the middle of the turn finishes it: the choice is the weight, and the next play eases to it', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    frames.run(300);
    expect(lastBearing(map)).toBeGreaterThan(5);
    controller.pause();
    map.calls.length = 0;
    controller.play();
    const eased = map.calls.filter(([n]) => n === 'easeTo').map(([, o]) => o as { bearing: number });
    expect(eased).toHaveLength(1);
    expect(eased[0]?.bearing).toBe(0);
    frames.run(2000);
    expect(lastBearing(map)).toBe(0);
  });

  it('a seek while paused draws the choice at once, not a stalled half turn', () => {
    const { controller, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.setNorthUp(true);
    controller.seek(1000);
    expect(lastBearing(map)).toBe(0);
    controller.setNorthUp(false);
    controller.seek(1500);
    expect(apart(lastBearing(map), 90)).toBeLessThan(1);
  });

  it('a seek while playing carries dt 0, so the turn waits for the next frame and then goes on', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    frames.run(200);
    const mid = lastBearing(map);
    controller.seek(2000);
    controller.seek(2100);
    expect(apart(lastBearing(map), mid)).toBeLessThan(20);
    frames.run(1500);
    expect(lastBearing(map)).toBe(0);
  });

  it('a press during the ease to the rig (the first 800 ms of play) restarts that ease to the new camera, so it shows at once', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    expect(controller.getState().playing).toBe(true);
    frames.run(300);
    map.calls.length = 0;
    controller.setNorthUp(true);
    const eased = map.calls.filter(([n]) => n === 'easeTo').map(([, o]) => o as { bearing: number; duration: number });
    expect(eased).toHaveLength(1);
    expect(eased[0]?.bearing).toBe(0);
    expect(eased[0]?.duration).toBe(800);
    const at = controller.getState().progress_m;
    // The playhead is still held for the new ease (it is the same ease, begun again), and then plays on with the map already north up.
    frames.run(500);
    expect(controller.getState().progress_m).toBe(at);
    frames.run(600);
    expect(controller.getState().progress_m).toBeGreaterThan(at);
    expect(lastBearing(map)).toBe(0);
    frames.run(1000);
    expect(lastBearing(map)).toBe(0);
  });

  it('a press while «Følg» is blending: the blend lands on a rig that is turning to north, with no jump', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    map.fireUserMove();
    Object.assign(map, { center: [10.02, 60.03], zoom: 11.5, bearing: 200, pitch: 0 });
    controller.follow();
    frames.run(200);
    controller.setNorthUp(true);
    let previous = lastBearing(map);
    for (let i = 0; i < 90; i++) {
      frames.frame();
      const now = lastBearing(map);
      expect(apart(now, previous)).toBeLessThan(25);
      previous = now;
    }
    expect(controller.getState().following).toBe(true);
    expect(lastBearing(map)).toBe(0);
  });

  it('survives 2D to 3D to 2D, has no effect on the 3D camera, and is north up again in 2D', () => {
    const { controller, frames, map, setMode, cameraCalls } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.setNorthUp(true);
    frames.run(1500);
    setMode('3d');
    frames.run(500);
    expect(controller.getState().northUp).toBe(true);
    // In 3D the camera is the rig's own, aimed along the route; changing the choice there is allowed and shows nothing.
    expect(cameraCalls().length).toBeGreaterThan(0);
    controller.setNorthUp(false);
    controller.setNorthUp(true);
    frames.run(200);
    expect(controller.getState().northUp).toBe(true);
    setMode('2d');
    frames.run(200);
    expect(lastBearing(map)).toBe(0);
  });

  it('a 3D flyover\'s camera is the same with north up on and off', () => {
    const run = (northUp: boolean) => {
      const s = setup({ route: EAST, mode: '3d', easeMs: 800 });
      s.controller.setNorthUp(northUp);
      s.controller.play();
      s.frames.run(3000);
      return s.cameraCalls().slice(-1)[0];
    };
    expect(run(true)).toEqual(run(false));
  });

  it('detached: the camera is left alone, the choice is taken, and «Følg» comes back to the camera it chose', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '2d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    map.fireUserMove();
    const jumps = jumpsOf(map).length;
    controller.setNorthUp(true);
    frames.run(500);
    expect(jumpsOf(map).length).toBe(jumps);
    expect(controller.getState().northUp).toBe(true);
    controller.follow();
    frames.run(1500);
    expect(lastBearing(map)).toBe(0);
  });

  it('is ignored when it does not change anything: no state event', () => {
    const { controller, states } = setup({ route: EAST, mode: '2d' });
    const count = states.length;
    controller.setNorthUp(false);
    expect(states.length).toBe(count);
    controller.setNorthUp(true);
    controller.setNorthUp(true);
    expect(states.length).toBe(count + 1);
  });

  it('after destroy it does nothing', () => {
    const { controller, states } = setup({ route: EAST, mode: '2d' });
    controller.destroy();
    const count = states.length;
    controller.setNorthUp(true);
    expect(states.length).toBe(count);
  });

  it('the compass press: in a 3D flyover it detaches the camera (the user\'s own move), as before', () => {
    const { controller, frames, map } = setup({ route: EAST, mode: '3d', easeMs: 800 });
    controller.play();
    frames.run(2000);
    map.resetNorth({}, { originalEvent: 'click' });
    expect(controller.getState().following).toBe(false);
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().northUp).toBe(false);
  });
});

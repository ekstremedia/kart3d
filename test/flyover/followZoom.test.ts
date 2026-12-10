import { describe, expect, it, vi } from 'vitest';
import { FlyoverController } from '../../src/flyover/FlyoverController.js';
import { FOLLOW_ZOOM_MAX, FOLLOW_ZOOM_MIN } from '../../src/flyover/types.js';
import type { FlyoverSnapshot } from '../../src/flyover/types.js';
import { PRESETS, presetScale } from '../../src/core/presets.js';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames } from '../helpers/fakeFrames.js';
import { haversine } from '../../src/core/geometry.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { LineCollection } from '../../src/map/routeFeatures.js';

const METRES_PER_DEG = 111195.0802;
const north = (lon: number, lat0: number, metres: number): Coord[] =>
  Array.from({ length: Math.round(metres / 10) + 1 }, (_, i): Coord => [lon, lat0 + (i * 10) / METRES_PER_DEG, null]);
const doc = (coords: Coord[], activity?: RouteDocument['activity']): RouteDocument => ({ version: 1, ...(activity ? { activity } : {}), segments: [{ coords }] });
// 3000 m takes 60 s at 1x: 50 m a second.
const FOOT = doc(north(10, 60, 3000));
const DRIVE = doc(north(10, 60, 3000), 'drive');

function setup(options: { route?: RouteDocument; easeMs?: number; mode?: '2d' | '3d' } = {}) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const sink = { setPosition: vi.fn<(p: [number, number] | null) => void>(), setWalked: vi.fn<(l: LineCollection) => void>() };
  const mode = options.mode ?? '3d';
  const controller = new FlyoverController({
    map,
    raf: frames.raf,
    cancelRaf: frames.cancel,
    now: frames.nowFn,
    sink,
    getMode: () => mode,
    showWholeRoute: vi.fn(),
    easeMs: options.easeMs ?? 0,
  });
  const states: FlyoverSnapshot[] = [];
  controller.on('state', (s) => states.push(s));
  controller.setRoute(options.route ?? FOOT);
  states.length = 0;
  const jumps = () => map.calls.filter(([n]) => n === 'jumpTo').length;
  const cameras = () => map.calls.filter(([n]) => n === 'calculateCameraOptionsFromTo') as unknown as Array<[string, [number, number], number, [number, number], number]>;
  /** How far behind the marker, horizontally, and how far above it, the last camera the rig worked out sits. */
  const rig = () => {
    const [, from, fromAlt, to, toAlt] = cameras().at(-1) as NonNullable<ReturnType<typeof cameras>[number]>;
    return { back: haversine(from, to), above: fromAlt - toAlt, fromAlt };
  };
  const lastJump = () => map.calls.filter(([n]) => n === 'jumpTo').at(-1)?.[1] as { zoom?: number } | undefined;
  return { map, frames, controller, states, jumps, rig, lastJump, cameras };
}

describe('a zoom the user makes while the camera follows changes the follow distance', () => {
  it('a zoom gesture while the flyover plays does not detach: the gesture has the camera, one state comes when it ends, and the camera then rides at the new distance', () => {
    const { map, frames, controller, states, jumps, rig } = setup();
    controller.play();
    frames.run(1000);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m, 0);
    expect(rig().above).toBeCloseTo(PRESETS.foot.above_m, 0);
    states.length = 0;
    const data = { originalEvent: { type: 'wheel' } };
    map.fire('movestart', data);
    map.fire('zoomstart', data);
    const during = jumps();
    for (let i = 0; i < 4; i++) {
      map.zoom += 0.25;
      map.fire('zoom', data);
      frames.run(100);
    }
    expect(controller.getState().following).toBe(true);
    expect(controller.getState().playing).toBe(true);
    expect(jumps()).toBe(during); // the flyover leaves the camera to the gesture while it lasts
    expect(states).toEqual([]); // nothing per wheel notch
    map.fire('zoomend', data);
    map.fire('moveend', data);
    expect(states).toHaveLength(1);
    expect(states[0]?.zoomOffset).toBeCloseTo(1, 6);
    expect(states[0]?.following).toBe(true);
    frames.run(10_000);
    expect(jumps()).toBeGreaterThan(during);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
    expect(rig().above).toBeCloseTo(PRESETS.foot.above_m / 2, 0);
    expect(controller.getState().following).toBe(true);
  });

  it('a level out doubles the distance; the playhead never stops', () => {
    const { map, frames, controller, rig } = setup();
    controller.play();
    frames.run(1000);
    const at = controller.getState().progress_m;
    map.fireUserZoom(-1, { type: 'wheel' });
    frames.run(10_000);
    expect(controller.getState().zoomOffset).toBeCloseTo(-1, 6);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m * 2, 0);
    expect(rig().above).toBeCloseTo(PRESETS.foot.above_m * 2, 0);
    expect(controller.getState().progress_m).toBeGreaterThan(at + 90);
  });

  it('the camera moves to a new distance over a fraction of a second while it plays, not in one frame', () => {
    const { frames, controller, rig } = setup({ easeMs: 800 });
    controller.play();
    frames.run(3000);
    controller.setFollowZoom(1);
    frames.frame();
    const early = rig().back;
    expect(early).toBeLessThan(PRESETS.foot.back_m);
    expect(early).toBeGreaterThan(PRESETS.foot.back_m / 2 + 20);
    frames.run(10_000);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
  });

  it('a wheel notch has no browser event on its zoom (MapLibre starts it from a timeout): the notch just seen makes it the user\'s', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(1000);
    map.fireWheel();
    map.fire('movestart', {});
    map.fire('zoomstart', {});
    map.zoom += 1;
    map.fire('zoom', {});
    map.fire('zoomend', {});
    expect(controller.getState().following).toBe(true);
    expect(controller.getState().zoomOffset).toBeCloseTo(1, 6);
  });

  it('a zoom of the flyover\'s own (no browser event, no wheel just seen) is not the user\'s', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(1000);
    map.fire('zoomstart', {});
    map.zoom += 1;
    map.fire('zoom', {});
    map.fire('zoomend', {});
    expect(controller.getState().zoomOffset).toBe(0);
  });

  it('in 2D it is the same number of zoom levels on zoom2d', () => {
    const { map, frames, controller, lastJump } = setup({ mode: '2d' });
    controller.play();
    frames.run(1000);
    expect(lastJump()?.zoom).toBeCloseTo(PRESETS.foot.zoom2d, 6);
    map.fireUserZoom(1.5, { type: 'wheel' });
    frames.run(2000);
    expect(controller.getState().zoomOffset).toBeCloseTo(1.5, 6);
    expect(lastJump()?.zoom).toBeCloseTo(PRESETS.foot.zoom2d + 1.5, 6);
    controller.setFollowZoom(-2);
    frames.run(2000);
    expect(lastJump()?.zoom).toBeCloseTo(PRESETS.foot.zoom2d - 2, 6);
  });

  it('clearance_m still holds: a camera pulled in close stays clear of the ground', () => {
    const { frames, controller, rig } = setup();
    controller.play();
    frames.run(1000);
    controller.setFollowZoom(FOLLOW_ZOOM_MAX);
    frames.run(15_000);
    // 180 m / 8 is 22.5 m above the ground at the marker (100 m), under the 30 m clearance (and the line of sight's margin): the camera is lifted.
    expect(rig().above).toBeGreaterThanOrEqual(PRESETS.foot.clearance_m);
    expect(rig().above).toBeGreaterThan(PRESETS.foot.above_m / 8);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 8, 0);
  });

  it('the drive preset still grows with the speed, on top of the chosen distance', () => {
    const route = doc(north(10, 60, 20_000), 'drive'); // 300 s at 1x: 66.7 m a second, so 4x is 267 m a second and the preset grows by about 1.6
    const { frames, controller, rig } = setup({ route });
    const grown = presetScale(PRESETS.drive, (20_000 / 300) * 4);
    expect(grown).toBeGreaterThan(1.5);
    controller.setSpeed(4);
    controller.play();
    frames.run(15_000);
    expect(rig().back).toBeCloseTo(PRESETS.drive.back_m * grown, 0);
    controller.setFollowZoom(1);
    frames.run(15_000);
    expect(rig().back).toBeCloseTo((PRESETS.drive.back_m * grown) / 2, 0);
    controller.setSpeed(1); // no growth at 66.7 m a second
    frames.run(15_000);
    expect(rig().back).toBeCloseTo(PRESETS.drive.back_m / 2, 0);
  });
});

describe('limits and the method', () => {
  it('setFollowZoom clamps to the limits in both directions, and a value near 0 is 0', () => {
    const { controller } = setup();
    expect([FOLLOW_ZOOM_MIN, FOLLOW_ZOOM_MAX]).toEqual([-3, 3]);
    controller.setFollowZoom(10);
    expect(controller.getState().zoomOffset).toBe(FOLLOW_ZOOM_MAX);
    controller.setFollowZoom(-10);
    expect(controller.getState().zoomOffset).toBe(FOLLOW_ZOOM_MIN);
    controller.setFollowZoom(0.01);
    expect(controller.getState().zoomOffset).toBe(0);
    controller.setFollowZoom(-0.5);
    expect(controller.getState().zoomOffset).toBe(-0.5);
  });

  it('throws a TypeError for a value that is not a finite number, and changes nothing', () => {
    const { controller } = setup();
    controller.setFollowZoom(1);
    for (const bad of [Number.NaN, Infinity, '1', null, undefined]) expect(() => controller.setFollowZoom(bad as never)).toThrow(TypeError);
    expect(controller.getState().zoomOffset).toBe(1);
  });

  it('a gesture past the limit is clamped, and the camera comes back at the limit', () => {
    const { map, frames, controller, rig } = setup();
    controller.play();
    frames.run(1000);
    map.fireUserZoom(5, { type: 'wheel' });
    expect(controller.getState().zoomOffset).toBe(FOLLOW_ZOOM_MAX);
    frames.run(3000);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 8, 0);
    map.fireUserZoom(-9, { type: 'wheel' });
    expect(controller.getState().zoomOffset).toBe(FOLLOW_ZOOM_MIN);
  });

  it('emits state once per change, and not for the same value again', () => {
    const { controller, states } = setup();
    controller.setFollowZoom(1);
    controller.setFollowZoom(1);
    expect(states.map((s) => s.zoomOffset)).toEqual([1]);
    controller.setFollowZoom(0);
    expect(states.map((s) => s.zoomOffset)).toEqual([1, 0]);
  });

  it('is in the state and the snapshot, 0 for the preset\'s own distance', () => {
    const { controller } = setup();
    expect(controller.getState().zoomOffset).toBe(0);
    expect(controller.getSnapshot().zoomOffset).toBe(0);
    controller.setFollowZoom(2);
    expect(controller.getSnapshot().zoomOffset).toBe(2);
  });

  it('does nothing after destroy()', () => {
    const { controller, states } = setup();
    controller.destroy();
    controller.setFollowZoom(2);
    expect(controller.zoomStep(1)).toBe(false);
    expect(states).toEqual([]);
  });

  it('zoomStep takes a zoom button\'s press while the camera follows (also at the limit), and leaves it to the map otherwise', () => {
    const { frames, controller } = setup();
    expect(controller.zoomStep(1)).toBe(false); // standing at the start on the whole route
    controller.play();
    frames.run(500);
    expect(controller.zoomStep(1)).toBe(true);
    expect(controller.getState().zoomOffset).toBe(1);
    expect(controller.zoomStep(-1)).toBe(true);
    expect(controller.getState().zoomOffset).toBe(0);
    controller.setFollowZoom(FOLLOW_ZOOM_MAX);
    expect(controller.zoomStep(1)).toBe(true);
    expect(controller.getState().zoomOffset).toBe(FOLLOW_ZOOM_MAX);
    controller.userMoved();
    expect(controller.zoomStep(-1)).toBe(false);
    expect(controller.getState().zoomOffset).toBe(FOLLOW_ZOOM_MAX);
  });
});

describe('while it does not follow, a zoom is a plain map zoom', () => {
  it.each([
    ['standing at the start on the whole route', (_c: FlyoverController, _f: FakeFrames) => {}],
    [
      'after a stop',
      (c: FlyoverController, f: FakeFrames) => {
        c.play();
        f.run(500);
        c.stop();
      },
    ],
    [
      'at the end',
      (c: FlyoverController, f: FakeFrames) => {
        c.setSpeed(8);
        c.play();
        f.run(30_000);
      },
    ],
    [
      'with the camera let go',
      (c: FlyoverController, f: FakeFrames) => {
        c.play();
        f.run(500);
        c.userMoved();
      },
    ],
  ])('%s: it detaches as it always did and the follow distance is not touched', (_name, arrange) => {
    const { map, frames, controller } = setup();
    controller.setFollowZoom(1);
    arrange(controller, frames);
    map.fireUserZoom(1, { type: 'wheel' });
    expect(controller.getState().following).toBe(false);
    expect(controller.getState().zoomOffset).toBe(1);
  });

  it('paused with the camera let go: a zoom is the map\'s own', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    map.fireUserMove();
    controller.pause();
    map.fireUserZoom(-1, { type: 'wheel' });
    expect(controller.getState().zoomOffset).toBe(0);
    expect(controller.getState().following).toBe(false);
  });
});

describe('paused part way with the camera on the rig, a zoom is the follow distance too', () => {
  it('keeps following, eases the camera to the new distance and plays on from the same metre', () => {
    const { map, frames, controller, rig, states } = setup({ easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.pause();
    const at = controller.getState().progress_m;
    states.length = 0;
    const eases = () => map.calls.filter(([n]) => n === 'easeTo').length;
    const before = eases();
    map.fireUserZoom(1, { type: 'wheel' });
    expect(controller.getState().following).toBe(true);
    expect(controller.getState().playing).toBe(false);
    expect(controller.getState().zoomOffset).toBeCloseTo(1, 6);
    expect(eases()).toBe(before + 1);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
    expect(states).toHaveLength(1);
    controller.play();
    frames.run(3000);
    expect(controller.getState().progress_m).toBeGreaterThan(at + 100);
    expect(controller.getState().following).toBe(true);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
  });

  it('the setter and a zoom button do the same while paused', () => {
    const { map, frames, controller, rig } = setup({ easeMs: 800 });
    controller.play();
    frames.run(2000);
    controller.pause();
    map.calls.length = 0;
    expect(controller.zoomStep(-1)).toBe(true);
    expect(map.calls.filter(([n]) => n === 'easeTo')).toHaveLength(1);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m * 2, 0);
  });
});

describe('the camera comes back to the rig when a zoom gesture ends', () => {
  it('blends from where the gesture left it over the ease, and ends exactly on the rig', () => {
    const { map, frames, controller, jumps, rig, lastJump } = setup({ easeMs: 800 });
    controller.play();
    frames.run(2000); // the first 800 ms are the ease to the rig
    map.fireUserZoom(1, { type: 'wheel' });
    map.zoom = 20; // wherever the map's own zoom put it about the pointer
    const before = jumps();
    frames.run(300);
    expect(jumps()).toBeGreaterThan(before);
    const middle = lastJump()?.zoom as number;
    expect(middle).toBeLessThan(20);
    expect(middle).toBeGreaterThan(14);
    frames.run(1500);
    expect(lastJump()?.zoom).toBe(14); // the fake map's rig camera has the zoom 14 in every case
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
    expect(controller.getState().following).toBe(true);
  });

  it('a zoom during the ease at the start of play stops the ease and the playhead runs from there, still following', () => {
    const { map, frames, controller } = setup({ easeMs: 800 });
    controller.play();
    frames.run(300);
    expect(controller.getState().progress_m).toBe(0); // held for the ease
    map.fireUserZoom(1, { type: 'wheel' });
    expect(controller.getState().following).toBe(true);
    frames.run(1000);
    expect(controller.getState().progress_m).toBeGreaterThan(20);
  });
});

describe('a drag, a rotate and a tilt still detach', () => {
  it('a drag', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    map.fireUserMove();
    expect(controller.getState().following).toBe(false);
    expect(controller.getState().zoomOffset).toBe(0);
  });

  it.each(['rotatestart', 'pitchstart'] as const)('%s', (kind) => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    const data = { originalEvent: { type: 'mousedown' } };
    map.fire('movestart', data);
    map.fire(kind, data);
    expect(controller.getState().following).toBe(false);
  });

  it('a pinch that turns the map past MapLibre\'s threshold is a rotate', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    const pinch = { originalEvent: { type: 'touchmove', touches: [{}, {}] } };
    map.fire('movestart', pinch);
    map.fire('zoomstart', pinch);
    map.fire('rotatestart', pinch);
    expect(controller.getState().following).toBe(false);
  });

  it('a pinch whose midpoint drifts (a dragstart with two touches) is still a pinch', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    const pinch = { originalEvent: { type: 'touchmove', touches: [{}, {}] } };
    map.fire('movestart', pinch);
    map.fire('dragstart', pinch);
    map.fire('zoomstart', pinch);
    map.zoom += 1;
    map.fire('zoom', pinch);
    map.fire('zoomend', pinch);
    map.fire('moveend', pinch);
    expect(controller.getState().following).toBe(true);
    expect(controller.getState().zoomOffset).toBeCloseTo(1, 6);
  });

  it('a one-finger touch drag is a drag', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    const touch = { originalEvent: { type: 'touchmove', touches: [{}] } };
    map.fire('movestart', touch);
    map.fire('dragstart', touch);
    expect(controller.getState().following).toBe(false);
  });

  it('a drag that follows a zoom in the same gesture lets go, and the distance the zoom reached is kept', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    const data = { originalEvent: { type: 'wheel' } };
    map.fire('movestart', data);
    map.fire('zoomstart', data);
    map.zoom += 1;
    map.fire('zoom', data);
    map.fire('dragstart', { originalEvent: { type: 'mousedown' } });
    expect(controller.getState().following).toBe(false);
    expect(controller.getState().zoomOffset).toBeCloseTo(1, 6);
  });

  it('a move that is no zoom and no drag (a key that pans, the compass at north) lets go at the next frame, or at its end when nothing plays', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    map.fire('movestart', { originalEvent: { type: 'keydown' } });
    expect(controller.getState().following).toBe(true); // undecided until the start events have come
    frames.frame();
    expect(controller.getState().following).toBe(false);

    controller.follow();
    controller.pause();
    map.fire('movestart', { originalEvent: { type: 'keydown' } });
    map.fire('moveend', { originalEvent: { type: 'keydown' } });
    expect(controller.getState().following).toBe(false);
  });

  it('«Vis hele ruta», which the host reports with userMoved(), lets go in the middle of a zoom too', () => {
    const { map, frames, controller } = setup();
    controller.play();
    frames.run(500);
    const data = { originalEvent: { type: 'wheel' } };
    map.fire('movestart', data);
    map.fire('zoomstart', data);
    controller.userMoved();
    expect(controller.getState().following).toBe(false);
  });
});

describe('the distance lasts, and «Følg» and play() come back at it', () => {
  it('through pause, seek, stop, a new route and a change of mode', () => {
    const { frames, controller } = setup();
    controller.play();
    frames.run(500);
    controller.setFollowZoom(1.5);
    controller.pause();
    expect(controller.getState().zoomOffset).toBe(1.5);
    controller.seek(1000);
    expect(controller.getState().zoomOffset).toBe(1.5);
    controller.stop();
    expect(controller.getState().zoomOffset).toBe(1.5);
    controller.setRoute(DRIVE);
    expect(controller.getState().zoomOffset).toBe(1.5);
  });

  it('play() after a stop flies at the chosen distance from the first frame', () => {
    const { frames, controller, rig } = setup();
    controller.setFollowZoom(1);
    controller.play();
    frames.frame();
    frames.frame();
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
  });

  it('«Følg» after a drag comes back at the chosen distance, not the preset\'s', () => {
    const { map, frames, controller, rig } = setup({ easeMs: 800 });
    controller.play();
    frames.run(1500);
    controller.setFollowZoom(1);
    frames.run(1000);
    map.fireUserMove();
    frames.run(500);
    controller.follow();
    frames.run(2000);
    expect(controller.getState().following).toBe(true);
    expect(controller.getState().zoomOffset).toBe(1);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m / 2, 0);
  });

  it('a seek while paused draws the camera at the chosen distance', () => {
    const { frames, controller, rig } = setup();
    controller.play();
    frames.run(500);
    controller.pause();
    controller.setFollowZoom(-1);
    controller.seek(1500);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m * 2, 0);
  });

  it('the reset puts it back: the camera returns to the preset\'s own distance', () => {
    const { frames, controller, rig } = setup();
    controller.play();
    frames.run(500);
    controller.setFollowZoom(2);
    frames.run(3000);
    controller.setFollowZoom(0);
    frames.run(3000);
    expect(controller.getState().zoomOffset).toBe(0);
    expect(rig().back).toBeCloseTo(PRESETS.foot.back_m, 0);
  });
});

import { describe, expect, it } from 'vitest';
import { Clock } from '../../src/core/clock.js';

// Timestamps are milliseconds, like the one requestAnimationFrame passes. The clock never reads
// a clock of its own, so every test here is deterministic.

/** A clock over 1000 units that moves 100 units per second at speed 1. */
function makeClock(options: { maxStepMs?: number } = {}): Clock {
  return new Clock({ length: 1000, rate: 100, ...options });
}

/** Ticks every `stepMs` from `from` to `to` (inclusive), like frames at a steady rate. */
function run(clock: Clock, from: number, to: number, stepMs: number): void {
  for (let t = from; t <= to; t += stepMs) clock.tick(t);
}

describe('Clock play and pause', () => {
  it('starts paused at 0 and does not move on tick', () => {
    const clock = makeClock();
    expect(clock.state).toBe('paused');
    expect(clock.position).toBe(0);
    clock.tick(1000);
    clock.tick(2000);
    expect(clock.position).toBe(0);
  });

  it('moves at rate units per second once playing', () => {
    const clock = makeClock();
    clock.play(0);
    run(clock, 50, 1000, 50);
    // One second at 100 units per second.
    expect(clock.position).toBeCloseTo(100, 9);
    expect(clock.state).toBe('playing');
  });

  it('pause freezes the position, and play carries on from it', () => {
    const clock = makeClock();
    clock.play(0);
    run(clock, 50, 500, 50);
    clock.pause(500);
    expect(clock.state).toBe('paused');
    expect(clock.position).toBeCloseTo(50, 9);
    clock.tick(550);
    clock.tick(5000);
    expect(clock.position).toBeCloseTo(50, 9);
    clock.play(6000);
    clock.tick(6050);
    clock.tick(6100);
    expect(clock.position).toBeCloseTo(60, 9);
  });

  it('pause counts the time up to the pause itself', () => {
    const clock = makeClock();
    clock.play(0);
    clock.pause(80);
    expect(clock.position).toBeCloseTo(8, 9);
  });

  it('time between play() and the first tick counts', () => {
    const clock = makeClock();
    clock.play(1000);
    clock.tick(1100);
    expect(clock.position).toBeCloseTo(10, 9);
  });

  it('calling play twice or pause twice changes nothing', () => {
    const clock = makeClock();
    clock.play(0);
    clock.tick(50);
    clock.play(50);
    clock.tick(100);
    expect(clock.position).toBeCloseTo(10, 9);
    clock.pause(100);
    clock.pause(100);
    expect(clock.position).toBeCloseTo(10, 9);
  });
});

describe('Clock speed', () => {
  it.each([0.5, 1, 2, 4, 8])('speed %s moves that many times faster', (speed) => {
    const clock = makeClock();
    clock.setSpeed(speed);
    clock.play(0);
    run(clock, 50, 1000, 50);
    expect(clock.position).toBeCloseTo(100 * speed, 9);
  });

  it('a speed change in the middle applies from that moment on', () => {
    const clock = makeClock();
    clock.play(0);
    run(clock, 50, 500, 50); // 50 units
    clock.setSpeed(4, 500);
    run(clock, 550, 1000, 50); // 0.5 s at 400 units per second
    expect(clock.position).toBeCloseTo(50 + 200, 9);
    expect(clock.speed).toBe(4);
  });

  it('while playing, setSpeed needs the timestamp: without it, it throws and changes nothing', () => {
    const clock = makeClock();
    clock.play(0);
    clock.tick(100);
    expect(() => clock.setSpeed(4)).toThrowError(/timestamp|now/);
    expect(clock.speed).toBe(1);
    expect(() => clock.setSpeed(4, Number.NaN)).toThrowError();
    expect(clock.speed).toBe(1);
    clock.setSpeed(4, 100);
    expect(clock.speed).toBe(4);
  });

  it('while paused, setSpeed does not need a timestamp', () => {
    const clock = makeClock();
    clock.setSpeed(2);
    expect(clock.speed).toBe(2);
    clock.play(0);
    clock.pause(0);
    clock.setSpeed(0.5);
    expect(clock.speed).toBe(0.5);
  });

  it('rejects a speed that is not a positive finite number', () => {
    const clock = makeClock();
    expect(() => clock.setSpeed(0)).toThrowError(RangeError);
    expect(() => clock.setSpeed(-1)).toThrowError(RangeError);
    expect(() => clock.setSpeed(Number.NaN)).toThrowError(RangeError);
    expect(() => clock.setSpeed(Number.POSITIVE_INFINITY)).toThrowError(RangeError);
    expect(clock.speed).toBe(1);
  });
});

describe('Clock seek', () => {
  it('jumps to a position while paused and stays there', () => {
    const clock = makeClock();
    clock.seek(400);
    expect(clock.position).toBe(400);
    clock.tick(1000);
    expect(clock.position).toBe(400);
  });

  it('keeps playing from the new position', () => {
    const clock = makeClock();
    clock.play(0);
    run(clock, 50, 500, 50); // 50
    clock.seek(800);
    expect(clock.position).toBe(800);
    clock.tick(550);
    expect(clock.position).toBeCloseTo(805, 9);
    expect(clock.state).toBe('playing');
  });

  it('seeking backwards while playing works too', () => {
    const clock = makeClock();
    clock.play(0);
    run(clock, 50, 500, 50);
    clock.seek(10);
    clock.tick(550);
    expect(clock.position).toBeCloseTo(15, 9);
  });

  it('clamps to 0 and to the length', () => {
    const clock = makeClock();
    clock.seek(-50);
    expect(clock.position).toBe(0);
    clock.seek(5000);
    expect(clock.position).toBe(1000);
  });

  it('rejects a NaN position with a RangeError and keeps the old position', () => {
    const clock = makeClock();
    clock.seek(300);
    expect(() => clock.seek(Number.NaN)).toThrowError(RangeError);
    expect(clock.position).toBe(300);
  });

  it('fraction is the position as a share of the length', () => {
    const clock = makeClock();
    clock.seek(250);
    expect(clock.fraction).toBe(0.25);
  });
});

describe('Clock bad timestamps', () => {
  it('play() with a non-finite timestamp throws and leaves the clock paused', () => {
    const clock = makeClock();
    expect(() => clock.play(Number.NaN)).toThrowError(RangeError);
    expect(() => clock.play(Number.POSITIVE_INFINITY)).toThrowError(RangeError);
    expect(clock.state).toBe('paused');
    clock.play(0);
    clock.tick(100);
    expect(clock.position).toBeCloseTo(10, 9);
  });

  it('tick() with NaN or Infinity changes nothing and never freezes the clock', () => {
    const clock = makeClock();
    clock.play(0);
    clock.tick(50);
    expect(clock.tick(Number.POSITIVE_INFINITY)).toBeCloseTo(5, 9);
    expect(clock.tick(Number.NaN)).toBeCloseTo(5, 9);
    expect(clock.tick(Number.NEGATIVE_INFINITY)).toBeCloseTo(5, 9);
    expect(clock.state).toBe('playing');
    clock.tick(100);
    expect(clock.position).toBeCloseTo(10, 9);
  });

  it('pause() with a bad timestamp still pauses, without moving, and play works again after', () => {
    const clock = makeClock();
    clock.play(0);
    clock.tick(50);
    clock.pause(Number.NaN);
    expect(clock.state).toBe('paused');
    expect(clock.position).toBeCloseTo(5, 9);
    clock.play(1000);
    clock.tick(1050);
    expect(clock.position).toBeCloseTo(10, 9);
  });
});

describe('Clock end', () => {
  it('stops at the length and reports ended', () => {
    const clock = makeClock({ maxStepMs: 60_000 });
    clock.play(0);
    clock.tick(20_000);
    expect(clock.position).toBe(1000);
    expect(clock.state).toBe('ended');
    clock.tick(30_000);
    expect(clock.position).toBe(1000);
  });

  it('play after the end starts again from 0', () => {
    const clock = makeClock({ maxStepMs: 60_000 });
    clock.play(0);
    clock.tick(20_000);
    clock.play(21_000);
    expect(clock.state).toBe('playing');
    expect(clock.position).toBe(0);
    clock.tick(21_100);
    expect(clock.position).toBeCloseTo(10, 9);
  });

  it('seek(length) while playing makes the state read ended at once', () => {
    const clock = makeClock();
    clock.play(0);
    clock.tick(50);
    clock.seek(1000);
    expect(clock.state).toBe('ended');
    expect(clock.position).toBe(1000);
    clock.tick(100);
    expect(clock.position).toBe(1000);
    clock.seek(5000);
    expect(clock.state).toBe('ended');
  });

  it('play() at the end, even if paused there, starts again from 0', () => {
    const clock = makeClock();
    clock.seek(1000);
    expect(clock.state).toBe('paused');
    clock.play(0);
    expect(clock.position).toBe(0);
    clock.tick(100);
    expect(clock.position).toBeCloseTo(10, 9);
  });

  it('seeking back from the end leaves it paused', () => {
    const clock = makeClock({ maxStepMs: 60_000 });
    clock.play(0);
    clock.tick(20_000);
    clock.seek(500);
    expect(clock.state).toBe('paused');
    expect(clock.position).toBe(500);
  });

  it('a zero-length clock is ended as soon as it plays', () => {
    const clock = new Clock({ length: 0, rate: 1 });
    clock.play(0);
    clock.tick(100);
    expect(clock.position).toBe(0);
    expect(clock.state).toBe('ended');
  });
});

describe('Clock time step clamp', () => {
  it('a long gap between frames moves the position by at most maxStepMs', () => {
    const clock = makeClock({ maxStepMs: 100 });
    clock.play(0);
    clock.tick(16);
    // The tab was hidden for a minute: the next frame arrives at t = 60 s.
    clock.tick(60_000);
    // 16 ms and then at most 100 ms of movement, at 100 units per second.
    expect(clock.position).toBeCloseTo(((16 + 100) / 1000) * 100, 9);
    // And playback carries on normally after that.
    clock.tick(60_016);
    expect(clock.position).toBeCloseTo(((16 + 100 + 16) / 1000) * 100, 9);
  });

  it('has a default clamp so a hidden tab never jumps the playback', () => {
    const clock = makeClock();
    clock.play(0);
    clock.tick(10 * 60_000);
    expect(clock.position).toBeLessThanOrEqual(100 * 0.25);
    expect(clock.position).toBeGreaterThan(0);
  });

  it('the clamp is real time, so a faster speed still scales the clamped step', () => {
    const clock = makeClock({ maxStepMs: 100 });
    clock.setSpeed(4);
    clock.play(0);
    clock.tick(60_000);
    expect(clock.position).toBeCloseTo(0.1 * 100 * 4, 9);
  });

  it('a timestamp that goes backwards does not move the position', () => {
    const clock = makeClock();
    clock.play(1000);
    clock.tick(1050);
    clock.tick(900);
    expect(clock.position).toBeCloseTo(5, 9);
    clock.tick(950); // still behind the last timestamp
    expect(clock.position).toBeCloseTo(5, 9);
    clock.tick(1100);
    expect(clock.position).toBeCloseTo(10, 9);
  });
});

describe('Clock determinism', () => {
  it('the same timestamps always give the same positions, for frame-by-frame export', () => {
    const frames = Array.from({ length: 200 }, (_v, i) => i * (1000 / 30));
    const record = (): number[] => {
      const clock = makeClock();
      clock.setSpeed(2);
      clock.play(frames[0] as number);
      return frames.map((t) => clock.tick(t));
    };
    expect(record()).toEqual(record());
  });

  it('tick returns the new position', () => {
    const clock = makeClock();
    clock.play(0);
    expect(clock.tick(100)).toBeCloseTo(10, 9);
    expect(clock.tick(200)).toBe(clock.position);
  });

  it('exporting at a fixed frame step matches real time frame by frame', () => {
    // 40 fps: a 25 ms step is exact in floating point. 100 units per second over 1000 units
    // is 10 s, which is 400 frames. A clock that runs too fast or too slow fails one of these.
    const clock = makeClock({ maxStepMs: 100 });
    clock.play(0);
    for (let frame = 1; frame <= 399; frame++) {
      clock.tick(frame * 25);
      if (frame === 200) expect(clock.position).toBe(500);
    }
    expect(clock.position).toBe(997.5);
    expect(clock.state).toBe('playing');
    clock.tick(400 * 25);
    expect(clock.position).toBe(1000);
    expect(clock.state).toBe('ended');
  });
});

describe('Clock construction', () => {
  it('rejects a bad length or rate', () => {
    expect(() => new Clock({ length: -1 })).toThrowError(RangeError);
    expect(() => new Clock({ length: Number.NaN })).toThrowError(RangeError);
    expect(() => new Clock({ length: 10, rate: 0 })).toThrowError(RangeError);
    expect(() => new Clock({ length: 10, maxStepMs: 0 })).toThrowError(RangeError);
  });

  it('rate defaults to 1 unit per second', () => {
    const clock = new Clock({ length: 10 });
    clock.play(0);
    clock.tick(100);
    expect(clock.position).toBeCloseTo(0.1, 9);
  });
});

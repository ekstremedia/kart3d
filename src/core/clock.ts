/**
 * A playback clock that is driven entirely by timestamps passed in.
 *
 * It never reads the time itself: no requestAnimationFrame, no Date.now. The host calls
 * `tick(now)` once per frame with a millisecond timestamp (the one requestAnimationFrame gives
 * is fine), so the same list of timestamps always gives the same list of positions, and a test
 * needs no real time.
 *
 * The clock is generic: `position` is a number in [0, length], in whatever unit the host picks
 * (metres along a route, or seconds of a recording). `rate` is how many units pass per real
 * second at speed 1. The flyover maps the position to metres.
 */

export type ClockState = 'paused' | 'playing' | 'ended';

export interface ClockOptions {
  /** Total length, in position units. 0 or more. */
  length: number;
  /** Position units per real second at speed 1. Default 1. */
  rate?: number;
  /** Starting speed multiplier. Default 1. The UI offers 0.5, 1, 2, 4 and 8. */
  speed?: number;
  /**
   * The most real time, in milliseconds, one tick can advance. Default 100.
   * A tab that was hidden for a minute produces one frame with a 60 s gap; without this clamp
   * the playback would jump a minute ahead.
   */
  maxStepMs?: number;
}

export const DEFAULT_MAX_STEP_MS = 100;

function assertPositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${String(value)}.`);
  }
}

/** The flyover's playback clock (internal, not exported from the package entries). */
export class Clock {
  readonly length: number;
  readonly rate: number;
  readonly maxStepMs: number;

  #position = 0;
  #speed: number;
  #state: ClockState = 'paused';
  /** Timestamp of the last tick, play or pause. Only meaningful while playing. */
  #last = 0;

  constructor(options: ClockOptions) {
    const { length, rate = 1, speed = 1, maxStepMs = DEFAULT_MAX_STEP_MS } = options;
    if (!Number.isFinite(length) || length < 0) {
      throw new RangeError(`length must be a finite number of 0 or more, got ${String(length)}.`);
    }
    assertPositive(rate, 'rate');
    assertPositive(speed, 'speed');
    assertPositive(maxStepMs, 'maxStepMs');
    this.length = length;
    this.rate = rate;
    this.maxStepMs = maxStepMs;
    this.#speed = speed;
  }

  get position(): number {
    return this.#position;
  }

  /** Position as a share of the length, 0 to 1. A zero-length clock is at 0. */
  get fraction(): number {
    return this.length === 0 ? 0 : this.#position / this.length;
  }

  get speed(): number {
    return this.#speed;
  }

  get state(): ClockState {
    return this.#state;
  }

  /**
   * Starts or resumes at timestamp `now` (finite, or it throws a RangeError and nothing changes).
   * At the end it starts again from 0. Time that passed while paused is not counted. Calling it
   * while already playing only catches up to `now`.
   */
  play(now: number): void {
    if (!Number.isFinite(now)) {
      throw new RangeError(`play() needs a finite timestamp in milliseconds, got ${String(now)}.`);
    }
    if (this.#state === 'playing') {
      this.tick(now);
      return;
    }
    if (this.#state === 'ended' || this.#position >= this.length) this.#position = 0;
    this.#state = 'playing';
    this.#last = now;
  }

  /**
   * Catches up to timestamp `now`, then stops. Calling it while not playing does nothing. A
   * timestamp that is not finite is ignored: the clock still stops, without catching up.
   */
  pause(now: number): void {
    if (this.#state !== 'playing') return;
    this.tick(now);
    // tick may have ended the clock; that is a stop too.
    if (this.#state === 'playing') this.#state = 'paused';
  }

  /** Jumps to `position`, clamped to [0, length]. Keeps playing if it was playing. */
  seek(position: number): void {
    if (Number.isNaN(position)) {
      throw new RangeError('position must be a number, got NaN.');
    }
    this.#position = Math.min(this.length, Math.max(0, position));
    if (this.#state === 'ended' && this.#position < this.length) this.#state = 'paused';
    else if (this.#state === 'playing' && this.#position >= this.length) this.#state = 'ended';
  }

  /**
   * Sets the speed multiplier. While playing, `now` is required: the time up to this moment is
   * counted at the old speed first, so the change applies from now on and not backwards. While
   * paused or ended, `now` is not needed. Throws, and changes nothing, on a bad speed or on a
   * missing or non-finite `now` while playing.
   */
  setSpeed(speed: number, now?: number): void {
    assertPositive(speed, 'speed');
    if (this.#state === 'playing') {
      if (now === undefined) {
        throw new TypeError('setSpeed() needs the current timestamp (now) while the clock is playing.');
      }
      if (!Number.isFinite(now)) {
        throw new RangeError(`setSpeed() needs a finite timestamp in milliseconds, got ${String(now)}.`);
      }
      this.tick(now);
    }
    this.#speed = speed;
  }

  /**
   * Moves the clock forward to timestamp `now` and returns the new position.
   *
   * The step since the last tick is clamped to [0, maxStepMs], so a long gap (a hidden tab)
   * does not jump the playback, and a timestamp that goes backwards does not move it. A
   * timestamp that is not finite (NaN, Infinity) is ignored and not remembered, so it can never
   * freeze the clock. When not playing it does nothing. Reaching the length stops the clock with state 'ended'.
   */
  tick(now: number): number {
    if (this.#state !== 'playing' || !Number.isFinite(now)) return this.#position;
    const raw = now - this.#last;
    const step = raw > 0 ? Math.min(raw, this.maxStepMs) : 0;
    if (now > this.#last) this.#last = now;
    this.#position += (step / 1000) * this.rate * this.#speed;
    if (this.#position >= this.length) {
      this.#position = this.length;
      this.#state = 'ended';
    }
    return this.#position;
  }
}

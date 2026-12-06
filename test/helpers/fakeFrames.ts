/** A requestAnimationFrame the test drives by hand: `run(ms)` plays frames of about 60 fps, the way a browser would. */
export class FakeFrames {
  now = 1000;
  private nextId = 1;
  private pending = new Map<number, (now: number) => void>();
  /** How many callbacks were ever scheduled: a second loop shows up here. */
  scheduled = 0;

  raf = (cb: (now: number) => void): number => {
    const id = this.nextId++;
    this.scheduled++;
    this.pending.set(id, cb);
    return id;
  };
  cancel = (handle: unknown): void => {
    this.pending.delete(handle as number);
  };
  nowFn = (): number => this.now;

  get pendingCount(): number {
    return this.pending.size;
  }

  /** One frame, `dt` ms after the last: runs everything scheduled before this call (not what it schedules). */
  frame(dt = 1000 / 60): void {
    this.now += dt;
    const due = [...this.pending.entries()];
    this.pending.clear();
    for (const [, cb] of due) cb(this.now);
  }

  /** Frames of `step` ms until `ms` have passed. */
  run(ms: number, step = 1000 / 60): void {
    const end = this.now + ms;
    while (this.now + 1e-9 < end) this.frame(Math.min(step, end - this.now));
  }

  /** Time passes with no frame at all (a hidden tab). */
  skip(ms: number): void {
    this.now += ms;
  }
}

export class FakeVisibility {
  isHidden = false;
  private listeners = new Set<() => void>();
  hidden = (): boolean => this.isHidden;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  set(hidden: boolean): void {
    this.isHidden = hidden;
    for (const l of [...this.listeners]) l();
  }
  get listenerCount(): number {
    return this.listeners.size;
  }
}

// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountProfile } from '../../src/ui/profile.js';
import type { ProfileHost } from '../../src/ui/profile.js';
import { en, nb } from '../../src/ui/strings.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';
import type { ProfileData } from '../../src/core/profile.js';
import type { FlyoverProgress, FlyoverState } from '../../src/flyover/types.js';

const DATA: ProfileData = {
  length_m: 10_000,
  source: 'route',
  distances_m: [0, 5000, 10_000],
  heights_m: [100, 300, 200],
  min_m: 100,
  max_m: 300,
};

function flyoverState(over: Partial<FlyoverState> = {}): FlyoverState {
  return {
    hasRoute: true, playing: false, pausedByUser: false, ended: false, speed: 1, length_m: 10_000, progress_m: 0,
    duration_s: 80, preset: 'foot', position: null, altitude: null, failed: false, ...over,
  };
}

function fakeHost(initial: ProfileInfo = { status: 'ready', data: DATA }, flyover: Partial<FlyoverState> = {}) {
  const profileListeners = new Set<(i: ProfileInfo) => void>();
  const progressListeners = new Set<(p: FlyoverProgress) => void>();
  let state = flyoverState(flyover);
  const host = {
    getProfile: () => initial,
    getFlyover: () => state,
    on: vi.fn((event: string, fn: never) => {
      const set = (event === 'profile' ? profileListeners : progressListeners) as Set<never>;
      set.add(fn);
      return () => set.delete(fn);
    }),
    play: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
  };
  return {
    host: host as unknown as ProfileHost,
    raw: host,
    profileListeners,
    progressListeners,
    setProfile(info: ProfileInfo) {
      initial = info;
      for (const l of [...profileListeners]) l(info);
    },
    progress(progress_m: number) {
      state = { ...state, progress_m };
      for (const l of [...progressListeners]) l({ progress_m, fraction: progress_m / 10_000, position: null, altitude: null, heading: null });
    },
    setPlaying(playing: boolean) {
      state = { ...state, playing };
    },
  };
}

let rectWidth = 400;
beforeEach(() => {
  rectWidth = 400;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: rectWidth, bottom: 84, width: rectWidth, height: 84, toJSON: () => ({}) }));
});
afterEach(() => vi.restoreAllMocks());

function mount(host: ProfileHost, strings = nb) {
  const parent = document.createElement('div');
  document.body.append(parent);
  const unmount = mountProfile(host, parent, strings);
  const root = parent.querySelector('.kart3d-profile') as HTMLElement;
  return { parent, unmount, root, canvas: root.querySelector('canvas') as HTMLCanvasElement, note: root.querySelector('.kart3d-profile-note') as HTMLElement };
}

const pointer = (type: string, clientX: number, pointerId = 1) => {
  const e = new MouseEvent(type, { clientX, clientY: 40, button: 0, bubbles: true, cancelable: true });
  Object.defineProperty(e, 'pointerId', { value: pointerId });
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
  return e;
};

describe('mountProfile: what it shows', () => {
  it('is a slider with a name, a range, a value and text, and a canvas that the page cannot scroll with', () => {
    const { host } = fakeHost();
    const { root, canvas } = mount(host);
    expect(root.getAttribute('role')).toBe('slider');
    expect(root.getAttribute('aria-label')).toBe('Høydeprofil');
    expect(root.getAttribute('aria-valuemin')).toBe('0');
    expect(root.getAttribute('aria-valuemax')).toBe('10000');
    expect(root.getAttribute('aria-valuenow')).toBe('0');
    expect(root.getAttribute('aria-valuetext')).toBe('0 km / 10 km');
    expect(root.tabIndex).toBe(0);
    expect(canvas.style.touchAction).toBe('none');
    expect(canvas.hidden).toBe(false);
  });

  it('follows the playhead: the value and its text', () => {
    const f = fakeHost();
    const { root } = mount(f.host, en);
    f.progress(2500);
    expect(root.getAttribute('aria-valuenow')).toBe('2500');
    expect(root.getAttribute('aria-valuetext')).toBe('2.5 km / 10 km');
  });

  it('a progress event only moves the marker: it does not resize the canvas or read the computed styles again', () => {
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true }) as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    const f = fakeHost();
    const { canvas } = mount(f.host);
    let sizeSets = 0;
    let w = canvas.width;
    let h = canvas.height;
    Object.defineProperty(canvas, 'width', { get: () => w, set: (v: number) => { sizeSets++; w = v; } });
    Object.defineProperty(canvas, 'height', { get: () => h, set: (v: number) => { sizeSets++; h = v; } });
    const styles = vi.spyOn(globalThis, 'getComputedStyle');
    for (let i = 1; i <= 50; i++) f.progress(i * 100);
    expect(sizeSets).toBe(0);
    expect(styles).not.toHaveBeenCalled();
    // A new profile, or a new width, does redraw from scratch.
    f.setProfile({ status: 'ready', data: { ...DATA, max_m: 400 } });
    expect(sizeSets).toBeGreaterThan(0);
    expect(styles).toHaveBeenCalled();
  });

  it('is not shown without a route', () => {
    const { root } = mount(fakeHost({ status: 'none', data: null }).host);
    expect(root.hidden).toBe(true);
  });

  it('says it is loading, then shows the profile when the data comes', () => {
    const f = fakeHost({ status: 'loading', data: null });
    const { root, note, canvas } = mount(f.host);
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(nb.profileLoading);
    expect(canvas.hidden).toBe(true);
    f.setProfile({ status: 'ready', data: DATA });
    expect(note.hidden).toBe(true);
    expect(canvas.hidden).toBe(false);
    expect(root.getAttribute('aria-valuemax')).toBe('10000');
  });

  it('when the terrain tiles cannot be had: one small note, no canvas, nothing thrown', () => {
    const f = fakeHost({ status: 'ready', data: DATA });
    const { note, canvas, root } = mount(f.host);
    expect(() => f.setProfile({ status: 'unavailable', data: null })).not.toThrow();
    expect(note.textContent).toBe(nb.profileUnavailable);
    expect(canvas.hidden).toBe(true);
    expect(root.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('mountProfile: a tap or a drag moves the camera', () => {
  // 400 px wide: the plot runs from x = 38 to x = 390 (352 px) over 10 km.
  it('a tap seeks to that distance', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 214));
    expect(f.raw.seek).toHaveBeenLastCalledWith(5000);
    root.dispatchEvent(pointer('pointerup', 214));
    expect(f.raw.play).not.toHaveBeenCalled(); // it was not playing: it stays paused where it was put
    expect(f.raw.pause).not.toHaveBeenCalled();
  });

  it('a drag seeks along the way, clamped to the ends', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 38));
    root.dispatchEvent(pointer('pointermove', 126));
    root.dispatchEvent(pointer('pointermove', 9999));
    root.dispatchEvent(pointer('pointermove', -50));
    expect(f.raw.seek.mock.calls.map((c) => c[0])).toEqual([0, 2500, 10_000, 0]);
  });

  it('while playing, the drag pauses it, and playing goes on from where the finger was lifted', () => {
    const f = fakeHost(undefined, { playing: true });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 126));
    expect(f.raw.pause).toHaveBeenCalledOnce();
    root.dispatchEvent(pointer('pointermove', 214));
    root.dispatchEvent(pointer('pointerup', 214));
    expect(f.raw.play).toHaveBeenCalledOnce();
  });

  it('a pointer move without a press does nothing; a second pointer is ignored', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointermove', 100));
    expect(f.raw.seek).not.toHaveBeenCalled();
    root.dispatchEvent(pointer('pointerdown', 100, 1));
    root.dispatchEvent(pointer('pointermove', 200, 2));
    expect(f.raw.seek).toHaveBeenCalledTimes(1);
  });

  it('a cancelled pointer (the browser took the touch) ends the drag and resumes if it was playing', () => {
    const f = fakeHost(undefined, { playing: true });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 100));
    root.dispatchEvent(pointer('pointercancel', 100));
    expect(f.raw.play).toHaveBeenCalledOnce();
    root.dispatchEvent(pointer('pointermove', 200));
    expect(f.raw.seek).toHaveBeenCalledTimes(1);
  });

  it('does nothing when there is no profile to point at', () => {
    const f = fakeHost({ status: 'unavailable', data: null });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 100));
    expect(f.raw.seek).not.toHaveBeenCalled();
  });
});

describe('mountProfile: keyboard', () => {
  const key = (root: HTMLElement, k: string, shiftKey = false) => root.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }));

  it('arrows move 1 % (10 % with shift), Home and End go to the ends, and the page does not scroll for them', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    f.progress(5000);
    key(root, 'ArrowRight');
    key(root, 'ArrowLeft', true);
    key(root, 'End');
    key(root, 'Home');
    expect(f.raw.seek.mock.calls.map((c) => c[0])).toEqual([5100, 4000, 10_000, 0]);
    const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    root.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('clamps at the ends and ignores other keys', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    f.progress(9950);
    key(root, 'ArrowRight');
    expect(f.raw.seek).toHaveBeenLastCalledWith(10_000);
    const other = new KeyboardEvent('keydown', { key: 'a', cancelable: true, bubbles: true });
    root.dispatchEvent(other);
    expect(other.defaultPrevented).toBe(false);
  });
});

describe('mountProfile: unmount', () => {
  it('removes the element and every listener it added', () => {
    const f = fakeHost();
    const { unmount, parent, root } = mount(f.host);
    expect(f.profileListeners.size + f.progressListeners.size).toBe(2);
    unmount();
    expect(parent.children).toHaveLength(0);
    expect(f.profileListeners.size + f.progressListeners.size).toBe(0);
    root.dispatchEvent(pointer('pointerdown', 100));
    expect(f.raw.seek).not.toHaveBeenCalled();
  });
});

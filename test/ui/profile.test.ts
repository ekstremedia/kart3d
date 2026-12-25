// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountProfile } from '../../src/ui/profile.js';
import type { ProfileHost, ProfileTheme } from '../../src/ui/profile.js';
import { THEME_FALLBACKS } from '../../src/ui/profileDraw.js';
import { layoutProfile } from '../../src/ui/profileLayout.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import type { Theme } from '../../src/map/mapTheme.js';
import { en, nb } from '../../src/ui/strings.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';
import type { ProfileData } from '../../src/core/profile.js';
import type { RouteCursor } from '../../src/core/cursor.js';
import type { FlyoverProgress, FlyoverState } from '../../src/flyover/types.js';
import { canvasSpy } from '../helpers/canvasSpy.js';
import { FlyoverController } from '../../src/flyover/FlyoverController.js';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames } from '../helpers/fakeFrames.js';
import type { Coord } from '../../src/core/route.js';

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
    hasRoute: true, playing: false, following: true, northUp: false, zoomOffset: 0, ended: false, speed: 1, length_m: 10_000, progress_m: 0,
    duration_s: 80, preset: 'foot', position: null, altitude: null, failed: false, ...over,
  };
}

function fakeHost(initial: ProfileInfo = { status: 'ready', data: DATA }, flyover: Partial<FlyoverState> = {}) {
  const profileListeners = new Set<(i: ProfileInfo) => void>();
  const progressListeners = new Set<(p: FlyoverProgress) => void>();
  const cursorListeners = new Set<(c: RouteCursor | null) => void>();
  let state = flyoverState(flyover);
  let cursorNow: RouteCursor | null = null;
  const host = {
    getProfile: () => initial,
    getFlyover: () => state,
    getCursor: () => cursorNow,
    on: vi.fn((event: string, fn: never) => {
      const set = (event === 'profile' ? profileListeners : event === 'cursor' ? cursorListeners : progressListeners) as Set<never>;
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
    cursorListeners,
    /** The host's cursor moves to `distance` metres (or is cleared), as the viewer's `cursor` event says. */
    cursor(distance: number | null) {
      cursorNow = distance === null ? null : { distance, position: [10, 60] };
      for (const l of [...cursorListeners]) l(cursorNow);
    },
    setProfile(info: ProfileInfo) {
      initial = info;
      for (const l of [...profileListeners]) l(info);
    },
    progress(progress_m: number) {
      state = { ...state, progress_m };
      for (const l of [...progressListeners]) l({ progress_m, fraction: progress_m / 10_000, position: null, altitude: null, heading: null, course: null });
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

/** The viewer's theme as the profile sees it: which one is on screen, and a refresh the test fires by hand. */
function fakeTheme(initial: Theme = 'light') {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    host: {
      theme: () => current,
      onThemeRefresh: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    } satisfies ProfileTheme,
    listeners,
    set(theme: Theme) {
      current = theme;
      for (const l of [...listeners]) l();
    },
  };
}

function mount(host: ProfileHost, strings = nb, theme: ProfileTheme = fakeTheme().host, shown = true) {
  const parent = document.createElement('div');
  document.body.append(parent);
  const control = mountProfile(host, parent, strings, theme, { shown });
  // The dock puts the toggle in its row; here it goes next to the profile.
  parent.append(control.toggle);
  const root = parent.querySelector('.kart3d-profile') as HTMLElement;
  return {
    parent,
    unmount: control.dispose,
    toggle: control.toggle,
    root,
    canvas: root.querySelector('canvas') as HTMLCanvasElement,
    note: root.querySelector('.kart3d-profile-note') as HTMLElement,
    bar: root.querySelector('.kart3d-scrub') as HTMLElement,
    readout: root.querySelector('.kart3d-profile-readout') as HTMLElement,
    sliders: () => parent.querySelectorAll('[role="slider"]').length,
  };
}

/** A 2D context that remembers every colour set on it, in order. */
function recordingContext() {
  const colors: Array<[string, string]> = [];
  const ctx = new Proxy(
    {},
    {
      get: (_target, name) => (name === 'measureText' ? () => ({ width: 30 }) : () => {}),
      set: (_target, name, value) => {
        if (name === 'strokeStyle' || name === 'fillStyle') colors.push([String(name), String(value)]);
        return true;
      },
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  return colors;
}

const pointer = (type: string, clientX: number, pointerId = 1, pointerType = 'touch') => {
  const e = new MouseEvent(type, { clientX, clientY: 40, button: 0, bubbles: true, cancelable: true });
  Object.defineProperty(e, 'pointerId', { value: pointerId });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  return e;
};
const mouse = (type: string, clientX: number) => pointer(type, clientX, 1, 'mouse');

describe('mountProfile: what it shows', () => {
  it('is a slider with a name, a range, a value and text, and a canvas that the page cannot scroll with', () => {
    const { host } = fakeHost();
    const { root, canvas } = mount(host);
    expect(root.getAttribute('role')).toBe('slider');
    expect(root.getAttribute('aria-label')).toBe('Høydeprofil');
    expect(root.getAttribute('aria-valuemin')).toBe('0');
    expect(root.getAttribute('aria-valuemax')).toBe('10000');
    expect(root.getAttribute('aria-valuenow')).toBe('0');
    expect(root.getAttribute('aria-valuetext')).toBe('0,0 km / 10 km, høyde 100 m');
    expect(root.tabIndex).toBe(0);
    expect(canvas.style.touchAction).toBe('none');
    expect(canvas.hidden).toBe(false);
  });

  it('follows the playhead: the value, and its text with the height there and the language\'s decimal separator', () => {
    const f = fakeHost();
    const { root } = mount(f.host, en);
    f.progress(2500);
    expect(root.getAttribute('aria-valuenow')).toBe('2500');
    expect(root.getAttribute('aria-valuetext')).toBe('2.5 km / 10 km, elevation 200 m');
  });

  it('says «0,4 km / 10 km» with the Norwegian comma, and the height after it', () => {
    const f = fakeHost();
    const { root } = mount(f.host, nb);
    f.progress(400);
    expect(root.getAttribute('aria-valuetext')).toBe('0,4 km / 10 km, høyde 116 m');
  });

  it('gives no height in the value text where the profile has none: in a hole with no heights', () => {
    const hole: ProfileData = { ...DATA, distances_m: [0, 2000, 4000, 6000, 8000, 10_000], heights_m: [100, 150, null, null, 250, 300], min_m: 100, max_m: 300 };
    const f = fakeHost({ status: 'ready', data: hole });
    const { root } = mount(f.host);
    f.progress(5000);
    expect(root.getAttribute('aria-valuetext')).toBe('5,0 km / 10 km');
  });

  it('is drawn at the pixel ratio and its size in CSS pixels is the element\'s: crisp at 1, 2 and 3 (and no more than 3)', () => {
    for (const [ratio, canvasWidth] of [[1, 400], [2, 800], [3, 1200], [5, 1200]] as const) {
      vi.stubGlobal('devicePixelRatio', ratio);
      const spy = canvasSpy();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
      const { canvas, unmount } = mount(fakeHost().host);
      expect(canvas.width, `ratio ${ratio}`).toBe(canvasWidth);
      expect(canvas.style.width).toBe('400px');
      const used = Math.min(3, ratio);
      expect(spy.calls('setTransform').at(-1)?.args).toEqual([used, 0, 0, used, 0, 0]);
      expect(canvas.height).toBe(Math.round(84 * used));
      unmount();
    }
    vi.unstubAllGlobals();
  });

  it('is lower on a narrow container and higher on a wide one', () => {
    const heights = [320, 480, 700].map((width) => {
      rectWidth = width;
      const m = mount(fakeHost().host);
      const h = m.canvas.style.height;
      m.unmount();
      return h;
    });
    expect(heights).toEqual(['72px', '84px', '100px']);
  });

  it('writes the kilometres on the axis with the language\'s decimal separator (a 1,5 km route: 0,2 and 1,4 in Norwegian)', () => {
    const short: ProfileData = { length_m: 1500, source: 'route', distances_m: [0, 750, 1500], heights_m: [100, 300, 200], min_m: 100, max_m: 300 };
    for (const [strings, second, last] of [[nb, '0,2', '1,4'], [en, '0.2', '1.4']] as const) {
      const spy = canvasSpy();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
      mount(fakeHost({ status: 'ready', data: short }).host, strings).unmount();
      const texts = spy.calls('fillText').map((op) => op.args[0]);
      expect(texts, strings.decimalSeparator).toContain(second);
      expect(texts).toContain(last);
    }
  });

  describe('the room for the height labels', () => {
    // The labels are measured, so the test says how wide a font makes them: 7 px a character.
    const heights = (min: number, max: number): ProfileData => ({ length_m: 10_000, source: 'route', distances_m: [0, 5000, 10_000], heights_m: [min, max, min], min_m: min, max_m: max });
    const drawn = (data: ProfileData, charWidth = 7) => {
      const spy = canvasSpy({ charWidth });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
      const m = mount(fakeHost({ status: 'ready', data }).host);
      m.unmount();
      return spy.calls('fillText').filter((op) => String(op.args[0]).endsWith(' m')).map((op) => ({ text: String(op.args[0]), right: op.args[1] as number }));
    };

    it.each([[100, 2469], [-12, 8848], [-12, 90]])('a route from %i m to %i m: no height label starts left of the canvas', (min, max) => {
      const labels = drawn(heights(min, max));
      expect(labels.length).toBeGreaterThan(0);
      for (const { text, right } of labels) expect(right - text.length * 7, text).toBeGreaterThanOrEqual(0);
    });

    it('moves the plot in for a wide label, so a tap on it means the distance it is drawn at', () => {
      const f = fakeHost({ status: 'ready', data: heights(100, 8848) });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasSpy({ charWidth: 7 }).ctx as never);
      const { root } = mount(f.host);
      // "8848 m" is 42 px, the gap 8, the margin 2: the plot starts at 52 and is 338 px wide over 10 km.
      root.dispatchEvent(pointer('pointerdown', 52 + 169));
      expect(f.raw.seek).toHaveBeenLastCalledWith(5000);
    });

    it('keeps the plot where it was when the labels are short, and does not let a huge font swallow it', () => {
      const short = drawn(heights(100, 300), 6);
      expect([...new Set(short.map((l) => l.right))]).toEqual([36]); // the old fixed room: the labels end 8 px left of a plot that starts at 44
      const huge = drawn(heights(100, 300), 40); // "300 m" would be 200 px wide
      expect(Math.max(...huge.map((l) => l.right))).toBeLessThanOrEqual(96 - 8);
    });
  });

  it('draws again at the new pixel ratio when the page moves to another screen or is zoomed', () => {
    const queries: Array<{ media: string; listeners: Set<() => void> }> = [];
    vi.stubGlobal('matchMedia', (media: string) => {
      const query = { media, listeners: new Set<() => void>() };
      queries.push(query);
      return { media, addEventListener: (_: string, fn: () => void) => query.listeners.add(fn), removeEventListener: (_: string, fn: () => void) => query.listeners.delete(fn) };
    });
    vi.stubGlobal('devicePixelRatio', 1);
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const { canvas, unmount } = mount(fakeHost().host);
    try {
      expect(queries.map((q) => q.media)).toEqual(['(resolution: 1dppx)']);
      expect(canvas.width).toBe(400);
      vi.stubGlobal('devicePixelRatio', 2);
      for (const l of [...(queries[0] as { listeners: Set<() => void> }).listeners]) l();
      expect(canvas.width).toBe(800);
      expect(spy.calls('setTransform').at(-1)?.args).toEqual([2, 0, 0, 2, 0, 0]);
      // The query that fired is let go, and the new ratio is watched.
      expect((queries[0] as { listeners: Set<() => void> }).listeners.size).toBe(0);
      expect(queries.map((q) => q.media)).toEqual(['(resolution: 1dppx)', '(resolution: 2dppx)']);
      expect((queries[1] as { listeners: Set<() => void> }).listeners.size).toBe(1);
      unmount();
      expect((queries[1] as { listeners: Set<() => void> }).listeners.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('draws the marker on the curve at the playhead\'s height, and moves it with the playhead', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const f = fakeHost();
    mount(f.host);
    const layout = layoutProfile(DATA, { width: 400, height: 84, padLeft: 44, padRight: 10, padTop: 8, padBottom: 18, decimalSeparator: ',' });
    const dotAt = () => spy.calls('arc').at(-1)?.args.slice(0, 2);
    expect(dotAt()).toEqual([layout.x(0), layout.y(100)]);
    f.progress(5000);
    expect(dotAt()).toEqual([layout.x(5000), layout.y(300)]);
    f.progress(7500); // half way down the second slope: 250 m
    expect(dotAt()).toEqual([layout.x(7500), layout.y(250)]);
  });

  it('the fill stops at a break: nothing is filled or stroked from one stretch to the next', () => {
    const gap: ProfileData = { ...DATA, distances_m: [0, 2000, 4000, 4000, 4000, 7000, 10_000], heights_m: [100, 150, 200, null, 300, 250, 200], min_m: 100, max_m: 300 };
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    mount(fakeHost({ status: 'ready', data: gap }).host);
    const layout = layoutProfile(gap, { width: 400, height: 84, padLeft: 44, padRight: 10, padTop: 8, padBottom: 18, decimalSeparator: ',' });
    const [before, after] = [layout.y(200), layout.y(300)];
    const shapes = spy.ops.filter((op) => op.name === 'clip' || op.name === 'stroke').flatMap((op) => op.path);
    expect(shapes.length).toBeGreaterThan(3);
    for (const shape of shapes) {
      const ys = shape.filter((p) => p[0] === layout.x(4000)).map((p) => p[1]);
      expect(ys.includes(before) && ys.includes(after)).toBe(false);
    }
  });

  it('a progress event only moves the marker: it does not resize the canvas or read the computed styles again', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasSpy().ctx as never);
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

  it('is not shown without a route: no slider, no toggle', () => {
    const m = mount(fakeHost({ status: 'none', data: null }, { hasRoute: false, length_m: 0 }).host);
    expect(m.root.hidden).toBe(true);
    expect(m.toggle.hidden).toBe(true);
  });

  it('says it is loading and the scrub bar stands in, then shows the profile when the data comes', () => {
    const f = fakeHost({ status: 'loading', data: null });
    const m = mount(f.host);
    const { root, note, canvas, bar } = m;
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(nb.profileLoading);
    expect(canvas.hidden).toBe(true);
    expect(bar.hidden).toBe(false);
    expect(m.sliders()).toBe(1);
    f.setProfile({ status: 'ready', data: DATA });
    expect(note.hidden).toBe(true);
    expect(canvas.hidden).toBe(false);
    expect(bar.hidden).toBe(true);
    expect(m.sliders()).toBe(1);
    expect(root.getAttribute('aria-valuemax')).toBe('10000');
  });

  it('keeps the canvas\'s whole height while loading, so the dock is as tall as it will be, and reserves nothing when no profile can come', () => {
    const f = fakeHost({ status: 'loading', data: null });
    const { root, canvas } = mount(f.host);
    const reserved = root.style.minHeight;
    expect(reserved).toMatch(/^\d+px$/);
    f.setProfile({ status: 'ready', data: DATA });
    expect(canvas.style.height).toBe(reserved); // the same height the canvas has once the data is there
    expect(root.style.minHeight).toBe('');
    f.setProfile({ status: 'loading', data: null });
    expect(root.style.minHeight).toBe(reserved);
    f.setProfile({ status: 'unavailable', data: null });
    expect(root.style.minHeight).toBe('');
    f.setProfile({ status: 'none', data: null });
    expect(root.style.minHeight).toBe('');
  });

  it('reserves the height that matches the container\'s width, so the dock is as tall loading as ready at any width', () => {
    for (const width of [320, 480, 700]) {
      rectWidth = width;
      const f = fakeHost({ status: 'loading', data: null });
      const { root, canvas, unmount } = mount(f.host);
      const reserved = root.style.minHeight;
      f.setProfile({ status: 'ready', data: DATA });
      expect(canvas.style.height, `${width} px`).toBe(reserved);
      unmount();
    }
  });

  it('reserves nothing while the profile is hidden: the dock is lower then, and the fit measures it so', () => {
    const f = fakeHost({ status: 'loading', data: null });
    const { root } = mount(f.host, nb, fakeTheme().host, false);
    expect(root.style.minHeight).toBe('');
  });

  it('is sized in the call that shows it, also when it was hidden (no width) until then', () => {
    // A hidden element has no box, as in a browser; the observer that would measure it later has not run.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const width = this.hidden ? 0 : 400;
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 84, width, height: 84, toJSON: () => ({}) };
    });
    let observed: () => void = () => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { observed = callback; }
      observe(): void {}
      disconnect(): void {}
    });
    try {
      const f = fakeHost({ status: 'none', data: null });
      const { canvas } = mount(f.host);
      observed(); // the observer reports the hidden element: width 0
      f.setProfile({ status: 'ready', data: DATA });
      expect(canvas.style.height).toBe('84px');
      expect(canvas.style.width).toBe('400px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('when the terrain tiles cannot be had: one small note, no canvas, the scrub bar still there, nothing thrown', () => {
    const f = fakeHost({ status: 'ready', data: DATA });
    const m = mount(f.host);
    expect(() => f.setProfile({ status: 'unavailable', data: null })).not.toThrow();
    expect(m.note.textContent).toBe(nb.profileUnavailable);
    expect(m.canvas.hidden).toBe(true);
    expect(m.bar.hidden).toBe(false);
    expect(m.sliders()).toBe(1);
    // The route has a length without heights, so the slider is not disabled: seeking does not need the profile.
    expect(m.root.getAttribute('aria-disabled')).toBe('false');
    expect(m.root.getAttribute('aria-valuemax')).toBe('10000');
    expect(m.root.getAttribute('aria-valuetext')).toBe('0,0 km / 10 km');
  });
});

describe('mountProfile: the toggle', () => {
  it('is a button in the dock named for what a press does, with aria-expanded telling the truth', () => {
    const { toggle } = mount(fakeHost().host);
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe(nb.profileHide);
    expect(toggle.title).toBe(nb.profileHide);
  });

  it('hides the graph and leaves the scrub bar: the same single slider, with its own name', () => {
    const m = mount(fakeHost().host);
    const slider = m.parent.querySelector('[role="slider"]');
    expect(m.root.getAttribute('aria-label')).toBe(nb.profileLabel);
    m.toggle.click();
    expect(m.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(m.toggle.getAttribute('aria-label')).toBe(nb.profileShow);
    expect(m.canvas.hidden).toBe(true);
    expect(m.bar.hidden).toBe(false);
    expect(m.sliders()).toBe(1);
    expect(m.parent.querySelector('[role="slider"]')).toBe(slider);
    expect(m.root.getAttribute('aria-label')).toBe(nb.scrubLabel);
    m.toggle.click();
    expect(m.toggle.getAttribute('aria-expanded')).toBe('true');
    expect(m.canvas.hidden).toBe(false);
    expect(m.bar.hidden).toBe(true);
    expect(m.sliders()).toBe(1);
    expect(m.root.getAttribute('aria-label')).toBe(nb.profileLabel);
  });

  it('starts hidden when it is told to: the bar, not the graph, and the toggle says so', () => {
    const m = mount(fakeHost().host, en, fakeTheme().host, false);
    expect(m.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(m.toggle.getAttribute('aria-label')).toBe(en.profileShow);
    expect(m.canvas.hidden).toBe(true);
    expect(m.bar.hidden).toBe(false);
    expect(m.sliders()).toBe(1);
  });

  it('draws the graph again, at the size it has now, when it is shown after being hidden', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const m = mount(fakeHost().host, nb, fakeTheme().host, false);
    expect(spy.ops).toHaveLength(0); // hidden: nothing is drawn
    m.toggle.click();
    expect(spy.calls('clearRect')).toHaveLength(1);
    expect(m.canvas.style.height).toBe('84px');
  });

  it('while hidden, the loading and unavailable notes are not shown (the visitor did not ask for the graph)', () => {
    const f = fakeHost({ status: 'loading', data: null });
    const m = mount(f.host, nb, fakeTheme().host, false);
    expect(m.note.hidden).toBe(true);
    f.setProfile({ status: 'unavailable', data: null });
    expect(m.note.hidden).toBe(true);
    m.toggle.click();
    expect(m.note.hidden).toBe(false);
    expect(m.note.textContent).toBe(nb.profileUnavailable);
  });

  it('is there while there is a route and gone while there is none', () => {
    const f = fakeHost({ status: 'none', data: null });
    const m = mount(f.host);
    expect(m.toggle.hidden).toBe(true);
    f.setProfile({ status: 'loading', data: null });
    expect(m.toggle.hidden).toBe(false);
    f.setProfile({ status: 'none', data: null });
    expect(m.toggle.hidden).toBe(true);
    expect(m.sliders()).toBe(1); // the element stays; it is hidden
    expect(m.root.hidden).toBe(true);
  });
});

describe('mountProfile: the scrub bar seeks like the graph', () => {
  // 400 px wide: the bar's track runs from x = 14 to x = 386 (372 px) over 10 km.
  const hiddenMount = (info?: ProfileInfo) => {
    const f = fakeHost(info);
    return { f, ...mount(f.host, nb, fakeTheme().host, false) };
  };

  it('a tap on the bar seeks, a drag scrubs, clamped to the ends', () => {
    const { f, root } = hiddenMount();
    root.dispatchEvent(pointer('pointerdown', 200));
    expect(f.raw.seek).toHaveBeenLastCalledWith(5000);
    root.dispatchEvent(pointer('pointermove', 9999));
    root.dispatchEvent(pointer('pointermove', -20));
    root.dispatchEvent(pointer('pointerup', -20));
    expect(f.raw.seek.mock.calls.map((c) => c[0])).toEqual([5000, 10_000, 0]);
  });

  it('works with no profile at all, from the route\'s own length: loading and unavailable', () => {
    for (const status of ['loading', 'unavailable'] as const) {
      const f = fakeHost({ status, data: null });
      const { root } = mount(f.host);
      root.dispatchEvent(pointer('pointerdown', 200));
      expect(f.raw.seek, status).toHaveBeenLastCalledWith(5000);
      root.dispatchEvent(pointer('pointerup', 200));
    }
  });

  it('pauses while dragging and plays on after, and ignores a second pointer', () => {
    const f = fakeHost(undefined, { playing: true });
    const { root } = mount(f.host, nb, fakeTheme().host, false);
    root.dispatchEvent(pointer('pointerdown', 100, 1));
    expect(f.raw.pause).toHaveBeenCalledOnce();
    root.dispatchEvent(pointer('pointermove', 300, 2));
    expect(f.raw.seek).toHaveBeenCalledTimes(1);
    root.dispatchEvent(pointer('pointercancel', 100, 1));
    expect(f.raw.play).toHaveBeenCalledOnce();
  });

  it('the keyboard steps it', () => {
    const { f, root } = hiddenMount();
    f.progress(5000);
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(f.raw.seek.mock.calls.map((c) => c[0])).toEqual([5100, 10_000]);
  });

  it('shows the playhead: the thumb and the walked part follow the progress, nothing is measured', () => {
    const { f, bar } = hiddenMount();
    const thumb = bar.querySelector('.kart3d-scrub-thumb') as HTMLElement;
    const walked = bar.querySelector('.kart3d-scrub-walked') as HTMLElement;
    expect(thumb.style.left).toBe('0%');
    f.progress(2500);
    expect(thumb.style.left).toBe('25%');
    expect(walked.style.width).toBe('25%');
    f.progress(10_000);
    expect(thumb.style.left).toBe('100%');
  });

  it('does nothing without a route (no length to point at)', () => {
    const f = fakeHost({ status: 'none', data: null }, { hasRoute: false, length_m: 0 });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 100));
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(f.raw.seek).not.toHaveBeenCalled();
  });
});

describe('mountProfile: the readout', () => {
  // 400 px wide: the plot runs from x = 44 to x = 390 (346 px) over 10 km. At x = 100 the place is 1618.5 m along, 165 m high.
  it('shows the distance and the height on hover with a mouse, and does not seek', () => {
    const f = fakeHost();
    const { root, readout } = mount(f.host);
    expect(readout.hidden).toBe(true);
    root.dispatchEvent(mouse('pointermove', 100));
    expect(readout.hidden).toBe(false);
    expect(readout.textContent).toBe('1,6 km · 165 m');
    expect(readout.getAttribute('aria-hidden')).toBe('true');
    expect(f.raw.seek).not.toHaveBeenCalled();
    expect(f.raw.pause).not.toHaveBeenCalled();
  });

  it('says it with the language\'s separator, and leaves the height out where the profile has none', () => {
    const f = fakeHost();
    const m = mount(f.host, en);
    m.root.dispatchEvent(mouse('pointermove', 100));
    expect(m.readout.textContent).toBe('1.6 km · 165 m');
    f.setProfile({ status: 'ready', data: { ...DATA, distances_m: [0, 2000, 4000, 6000, 8000, 10_000], heights_m: [100, 150, null, null, 250, 300], min_m: 100, max_m: 300 } });
    m.root.dispatchEvent(mouse('pointermove', 217)); // 5 km: in the hole
    expect(m.readout.textContent).toBe('5.0 km');
  });

  it('shows nothing time-shaped', () => {
    const { root, readout } = mount(fakeHost().host);
    root.dispatchEvent(mouse('pointermove', 217));
    expect(readout.textContent).not.toMatch(/:|\bs\b|\bmin\b|sek/);
  });

  it('follows the pointer: its place is the pointer\'s x (the stylesheet keeps it inside the profile at the ends)', () => {
    const { root, readout } = mount(fakeHost().host);
    root.dispatchEvent(mouse('pointermove', 200));
    expect(readout.style.getPropertyValue('--k3d-readout-x')).toBe('200px');
    root.dispatchEvent(mouse('pointermove', 2));
    expect(readout.style.getPropertyValue('--k3d-readout-x')).toBe('2px');
  });

  it('draws a hairline under a hovering pointer, and takes it away when the pointer leaves', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const { root, readout } = mount(fakeHost().host);
    // The hover's hairline is the one in the muted colour, at the pointer's x.
    const hairlines = () => spy.calls('stroke').filter((op) => op.strokeStyle === THEME_FALLBACKS.light.muted);
    expect(hairlines()).toHaveLength(0);
    root.dispatchEvent(mouse('pointermove', 100));
    expect(hairlines()).toHaveLength(1);
    expect(hairlines()[0]?.path.at(-1)?.[0]?.[0]).toBeCloseTo(100, 1);
    spy.ops.length = 0;
    root.dispatchEvent(mouse('pointerleave', 100));
    expect(readout.hidden).toBe(true);
    expect(spy.calls('clearRect')).toHaveLength(1); // redrawn without it
    expect(hairlines()).toHaveLength(0);
  });

  it('while scrubbing it shows the place under the finger, and a touch lifted takes it away', () => {
    const f = fakeHost();
    const { root, readout } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 100));
    expect(readout.hidden).toBe(false);
    expect(readout.textContent).toBe('1,6 km · 165 m');
    root.dispatchEvent(pointer('pointermove', 217));
    expect(readout.textContent).toBe('5,0 km · 300 m');
    root.dispatchEvent(pointer('pointerup', 217));
    expect(readout.hidden).toBe(true);
  });

  it('a mouse that scrubs goes on hovering after the button is up', () => {
    const f = fakeHost();
    const { root, readout } = mount(f.host);
    root.dispatchEvent(mouse('pointerdown', 100));
    root.dispatchEvent(mouse('pointerup', 100));
    expect(readout.hidden).toBe(false);
    expect(f.raw.seek).toHaveBeenCalledTimes(1);
    root.dispatchEvent(mouse('pointerleave', 100));
    expect(readout.hidden).toBe(true);
  });

  it('a mouse button let go outside the profile does not leave the readout and the hairline at the edge', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const { root, readout } = mount(fakeHost().host);
    const hairlines = () => spy.calls('stroke').filter((op) => op.strokeStyle === THEME_FALLBACKS.light.muted);
    root.dispatchEvent(mouse('pointerdown', 100));
    root.dispatchEvent(mouse('pointermove', 900)); // dragged out past the right edge (the pointer is captured)
    spy.ops.length = 0;
    root.dispatchEvent(mouse('pointerup', 900));
    expect(readout.hidden).toBe(true);
    expect(hairlines()).toHaveLength(0);
  });

  it('a new profile (another route, or none) clears the readout and the hairline of the old one', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const f = fakeHost();
    const { root, readout } = mount(f.host);
    const hairlines = () => spy.calls('stroke').filter((op) => op.strokeStyle === THEME_FALLBACKS.light.muted);
    root.dispatchEvent(mouse('pointermove', 100));
    expect(readout.hidden).toBe(false);
    spy.ops.length = 0;
    f.setProfile({ status: 'ready', data: { ...DATA, length_m: 2000, distances_m: [0, 1000, 2000] } });
    expect(readout.hidden).toBe(true);
    expect(hairlines()).toHaveLength(0);
    root.dispatchEvent(mouse('pointermove', 100));
    expect(readout.hidden).toBe(false);
    f.setProfile({ status: 'none', data: null });
    expect(readout.hidden).toBe(true);
  });

  it('a cancelled touch takes it away too', () => {
    const { root, readout } = mount(fakeHost().host);
    root.dispatchEvent(pointer('pointerdown', 100));
    root.dispatchEvent(pointer('pointercancel', 100));
    expect(readout.hidden).toBe(true);
  });

  it('a finger that is not pressing shows nothing (there is no hover on touch)', () => {
    const { root, readout } = mount(fakeHost().host);
    root.dispatchEvent(pointer('pointermove', 100));
    expect(readout.hidden).toBe(true);
  });

  it('is on the scrub bar too, and goes when the graph is hidden or shown', () => {
    const f = fakeHost();
    const m = mount(f.host);
    m.root.dispatchEvent(mouse('pointermove', 200));
    expect(m.readout.hidden).toBe(false);
    m.toggle.click();
    expect(m.readout.hidden).toBe(true);
    m.root.dispatchEvent(mouse('pointermove', 200)); // on the bar: 14 + 186 = 5 km
    expect(m.readout.textContent).toBe('5,0 km · 300 m');
  });

  it('moving the pointer does not read the styles again or resize the canvas', () => {
    recordingContext();
    const { root, canvas } = mount(fakeHost().host);
    let sizeSets = 0;
    let w = canvas.width;
    Object.defineProperty(canvas, 'width', { get: () => w, set: (v: number) => { sizeSets++; w = v; } });
    const styles = vi.spyOn(globalThis, 'getComputedStyle');
    for (let x = 60; x < 300; x += 10) root.dispatchEvent(mouse('pointermove', x));
    expect(styles).not.toHaveBeenCalled();
    expect(sizeSets).toBe(0);
  });
});

describe('mountProfile: the theme', () => {
  /** The colours the canvas drew with: the stroke and fill styles set while drawing, without the repeats. */
  const used = (colors: Array<[string, string]>) => new Set(colors.map(([, value]) => value));

  it.each(['light', 'dark'] as const)('draws with the %s theme\'s defaults when the host set no variable', (theme) => {
    const colors = recordingContext();
    mount(fakeHost().host, nb, fakeTheme(theme).host);
    const fallbacks = THEME_FALLBACKS[theme];
    for (const color of [fallbacks.accent, fallbacks.fg, fallbacks.muted, fallbacks.border, fallbacks.bg]) expect(used(colors), color).toContain(color);
    const other = THEME_FALLBACKS[theme === 'light' ? 'dark' : 'light'];
    expect(used(colors)).not.toContain(other.accent);
  });

  // happy-dom does not inherit custom properties from an ancestor, so the host's variables are put on the profile itself with a
  // rule. That an ancestor's value reaches it is a browser matter, checked in runs 1 and 19 of the browser checks
  // (demo/scripts/verify/).
  const hostRule = (css: string) => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    return style;
  };
  afterEach(() => document.head.querySelectorAll('style').forEach((s) => s.remove()));

  it('a variable the host set wins in both themes, any CSS colour', () => {
    const colors = recordingContext();
    const theme = fakeTheme('dark');
    hostRule('.kart3d-profile { --kart3d-accent: oklch(0.8 0.09 288); --kart3d-fg: color-mix(in oklab, #1f2430 86%, transparent); }');
    mount(fakeHost().host, nb, theme.host);
    expect(used(colors)).toContain('oklch(0.8 0.09 288)');
    expect(used(colors)).toContain('color-mix(in oklab, #1f2430 86%, transparent)');
    expect(used(colors)).not.toContain(THEME_FALLBACKS.dark.accent);
    colors.length = 0;
    theme.set('light');
    expect(used(colors)).toContain('oklch(0.8 0.09 288)');
    expect(used(colors)).not.toContain(THEME_FALLBACKS.light.accent);
  });

  it('draws again, from scratch, in the new theme\'s colours when the theme changes', () => {
    const colors = recordingContext();
    const theme = fakeTheme('light');
    mount(fakeHost().host, nb, theme.host);
    expect(used(colors)).toContain(THEME_FALLBACKS.light.accent);
    colors.length = 0;
    theme.set('dark');
    expect(used(colors)).toContain(THEME_FALLBACKS.dark.accent);
    expect(used(colors)).toContain(THEME_FALLBACKS.dark.fg);
    expect(used(colors)).not.toContain(THEME_FALLBACKS.light.accent);
  });

  it('reads the host\'s variables again on a refresh with the same theme (the host\'s palette changed)', () => {
    const colors = recordingContext();
    const theme = fakeTheme('light');
    mount(fakeHost().host, nb, theme.host);
    hostRule('.kart3d-profile { --kart3d-accent: rgb(1, 2, 3); }');
    colors.length = 0;
    theme.set('light');
    expect(used(colors)).toContain('rgb(1, 2, 3)');
  });

  it('reads the computed styles once per refresh, not per progress event', () => {
    recordingContext();
    const f = fakeHost();
    const theme = fakeTheme('light');
    mount(f.host, nb, theme.host);
    const styles = vi.spyOn(globalThis, 'getComputedStyle');
    for (let i = 1; i <= 30; i++) f.progress(i * 100);
    expect(styles).not.toHaveBeenCalled();
    theme.set('dark');
    const afterRefresh = styles.mock.calls.length;
    expect(afterRefresh).toBeGreaterThan(0);
    for (let i = 31; i <= 60; i++) f.progress(i * 100);
    expect(styles.mock.calls.length).toBe(afterRefresh);
  });

  it('a refresh with no profile drawn yet throws nothing, and the next profile has the new colours', () => {
    const colors = recordingContext();
    const f = fakeHost({ status: 'loading', data: null });
    const theme = fakeTheme('light');
    mount(f.host, nb, theme.host);
    expect(() => theme.set('dark')).not.toThrow();
    f.setProfile({ status: 'ready', data: DATA });
    expect(used(colors)).toContain(THEME_FALLBACKS.dark.accent);
  });

  it('stops listening to the theme on unmount', () => {
    const theme = fakeTheme('light');
    const { unmount } = mount(fakeHost().host, nb, theme.host);
    expect(theme.listeners.size).toBe(1);
    unmount();
    expect(theme.listeners.size).toBe(0);
  });
});

describe('mountProfile: a tap or a drag moves the camera', () => {
  // 400 px wide: the plot runs from x = 44 to x = 390 (346 px) over 10 km.
  it('a tap seeks to that distance', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 217));
    expect(f.raw.seek).toHaveBeenLastCalledWith(5000);
    root.dispatchEvent(pointer('pointerup', 217));
    expect(f.raw.play).not.toHaveBeenCalled(); // it was not playing: it stays paused where it was put
    expect(f.raw.pause).not.toHaveBeenCalled();
  });

  it('a drag seeks along the way, clamped to the ends', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 44));
    root.dispatchEvent(pointer('pointermove', 130.5));
    root.dispatchEvent(pointer('pointermove', 9999));
    root.dispatchEvent(pointer('pointermove', -50));
    expect(f.raw.seek.mock.calls.map((c) => c[0])).toEqual([0, 2500, 10_000, 0]);
  });

  it('while playing, the drag pauses it, and playing goes on from where the finger was lifted', () => {
    const f = fakeHost(undefined, { playing: true });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 130.5));
    expect(f.raw.pause).toHaveBeenCalledOnce();
    root.dispatchEvent(pointer('pointermove', 217));
    root.dispatchEvent(pointer('pointerup', 217));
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

  it('a second finger that presses while one drags does not take the drag over: the first finger\'s lift is what plays on', () => {
    const f = fakeHost(undefined, { playing: true });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 100, 1));
    f.setPlaying(false); // the viewer is paused by the first press
    root.dispatchEvent(pointer('pointerdown', 300, 2));
    expect(f.raw.seek).toHaveBeenCalledTimes(1); // the second press did not seek ...
    root.dispatchEvent(pointer('pointerup', 300, 2));
    expect(f.raw.play).not.toHaveBeenCalled(); // ... and its lift does not end the drag
    root.dispatchEvent(pointer('pointermove', 150, 1));
    expect(f.raw.seek).toHaveBeenCalledTimes(2); // the first finger still drags
    root.dispatchEvent(pointer('pointerup', 150, 1));
    expect(f.raw.play).toHaveBeenCalledOnce(); // it was playing before the first press, so it plays on
    expect(f.raw.pause).toHaveBeenCalledOnce();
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

  it('while the user has the camera, a drag leaves the flyover playing: pausing and playing again would bring the camera back to the rig', () => {
    const f = fakeHost(undefined, { playing: true, following: false });
    const { root } = mount(f.host);
    root.dispatchEvent(pointer('pointerdown', 100));
    root.dispatchEvent(pointer('pointermove', 200));
    root.dispatchEvent(pointer('pointerup', 200));
    expect(f.raw.seek).toHaveBeenCalledTimes(2);
    expect(f.raw.pause).not.toHaveBeenCalled();
    expect(f.raw.play).not.toHaveBeenCalled();
  });

  it('known edge: scrubbing a detached flyover to the end and back snaps the camera to the rig and leaves playback paused', () => {
    const map = new FakeMap();
    map.emitMoveEvents = true;
    map.terrainHeight = () => 100;
    const frames = new FakeFrames();
    const controller = new FlyoverController({
      map,
      raf: frames.raf,
      cancelRaf: frames.cancel,
      now: frames.nowFn,
      sink: { setPosition: () => {}, setWalked: () => {} },
      getMode: () => '3d',
      showWholeRoute: () => {},
      easeMs: 0,
    });
    controller.setRoute({ version: 1, segments: [{ coords: Array.from({ length: 991 }, (_, i): Coord => [10, 60 + (i * 10) / 111195.0802, null]) }] });
    const host = {
      getProfile: () => ({ status: 'ready', data: DATA }),
      getFlyover: () => controller.getState(),
      on: (event: string, fn: never) => (event === 'progress' ? controller.on('progress', fn) : () => {}),
      play: () => controller.play(),
      pause: () => controller.pause(),
      seek: (metres: number) => controller.seek(metres),
    } as unknown as ProfileHost;
    const { root } = mount(host);
    const jumps = () => map.calls.filter(([n]) => n === 'jumpTo').length;

    controller.play();
    frames.run(500);
    map.fireUserMove();
    expect(controller.getState().following).toBe(false);
    const before = jumps();

    root.dispatchEvent(pointer('pointerdown', 399)); // the end: the flyover was playing, detached, so it is not paused first
    expect(controller.getState().ended).toBe(true);
    expect(controller.getState().playing).toBe(false);
    expect(jumps()).toBe(before); // still detached: the camera was left alone
    root.dispatchEvent(pointer('pointermove', 100)); // and back: the flyover is no longer playing, so a seek moves the camera
    root.dispatchEvent(pointer('pointerup', 100));
    expect(jumps()).toBe(before + 1);
    expect(controller.getState().following).toBe(true);
    expect(controller.getState().ended).toBe(false);
    expect(controller.getState().playing).toBe(false); // the drag did not pause it, so nothing plays it on at the lift
    expect(frames.pendingCount).toBe(0);
  });

  it('a hover that has not pressed does not seek, and a press does', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    root.dispatchEvent(mouse('pointermove', 217));
    expect(f.raw.seek).not.toHaveBeenCalled();
    root.dispatchEvent(mouse('pointerdown', 217));
    expect(f.raw.seek).toHaveBeenLastCalledWith(5000);
  });

  it('a press with the right mouse button does nothing', () => {
    const f = fakeHost();
    const { root } = mount(f.host);
    const e = mouse('pointerdown', 217);
    Object.defineProperty(e, 'button', { value: 2 });
    root.dispatchEvent(e);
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
  it('removes the element, the toggle and every listener it added', () => {
    const f = fakeHost();
    const theme = fakeTheme();
    const { unmount, parent, root, toggle } = mount(f.host, nb, theme.host);
    expect(f.profileListeners.size + f.progressListeners.size).toBe(2);
    expect(theme.listeners.size).toBe(1);
    unmount();
    expect(parent.children).toHaveLength(0);
    expect(f.profileListeners.size + f.progressListeners.size).toBe(0);
    expect(theme.listeners.size).toBe(0);
    root.dispatchEvent(pointer('pointerdown', 100));
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(f.raw.seek).not.toHaveBeenCalled();
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true'); // nothing listens to it any more
  });

  it('leaves no ResizeObserver, and no window listener without one', () => {
    const disconnected = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe(): void {}
      disconnect = disconnected;
    });
    try {
      mount(fakeHost().host).unmount();
      expect(disconnected).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
    vi.stubGlobal('ResizeObserver', undefined); // an old browser: the window's resize event stands in
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    mount(fakeHost().host).unmount();
    expect(add.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
    expect(remove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});

describe('mountProfile: the host\'s cursor', () => {
  const tickAt = (spy: ReturnType<typeof canvasSpy>) => spy.calls('stroke').filter((op) => op.strokeStyle === MAP_COLOR_DEFAULTS.light.cursor || op.strokeStyle === MAP_COLOR_DEFAULTS.dark.cursor);
  const layout = () => layoutProfile(DATA, { width: 400, height: 84, padLeft: 44, padRight: 10, padTop: 8, padBottom: 18, decimalSeparator: ',' });

  it('draws a tick at the cursor\'s distance on the graph, moves it, and takes it away with null', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const f = fakeHost();
    mount(f.host);
    expect(tickAt(spy)).toHaveLength(0);
    f.cursor(2500);
    const last = () => spy.ops.slice(spy.ops.map((op) => op.name).lastIndexOf('setTransform'));
    expect(last().filter((op) => op.name === 'stroke' && op.strokeStyle === MAP_COLOR_DEFAULTS.light.cursor && op.path[0]?.[0]?.[0] === layout().x(2500))).toHaveLength(1);
    f.cursor(7500);
    expect(last().filter((op) => op.name === 'stroke' && op.strokeStyle === MAP_COLOR_DEFAULTS.light.cursor && op.path[0]?.[0]?.[0] === layout().x(7500))).toHaveLength(1);
    f.cursor(null);
    expect(last().filter((op) => op.strokeStyle === MAP_COLOR_DEFAULTS.light.cursor)).toHaveLength(0);
  });

  it('a cursor the viewer already had when the profile was made is drawn at once', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const f = fakeHost();
    f.cursor(5000);
    mount(f.host);
    expect(tickAt(spy).length).toBeGreaterThan(0);
  });

  it('is in the dark theme\'s colour after a theme change, and it changes nothing about the playhead or the slider', () => {
    const spy = canvasSpy();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(spy.ctx as never);
    const f = fakeHost();
    const theme = fakeTheme('light');
    const { root } = mount(f.host, nb, theme.host);
    f.progress(1000);
    const value = root.getAttribute('aria-valuenow');
    f.cursor(4000);
    theme.set('dark');
    expect(spy.calls('stroke').some((op) => op.strokeStyle === MAP_COLOR_DEFAULTS.dark.cursor)).toBe(true);
    expect(root.getAttribute('aria-valuenow')).toBe(value);
    expect(f.raw.seek).not.toHaveBeenCalled();
  });

  it('the scrub bar has the tick too, where there is no graph: hidden, loading or unavailable; it takes no pointer and is not read out', () => {
    for (const info of [undefined, { status: 'loading', data: null } as ProfileInfo]) {
      const f = fakeHost(info);
      const { bar } = mount(f.host, nb, fakeTheme().host, false);
      const tick = bar.querySelector('.kart3d-scrub-cursor') as HTMLElement;
      expect(tick.hidden).toBe(true);
      f.cursor(2500);
      expect(tick.hidden).toBe(false);
      expect(tick.style.left).toBe('25%');
      expect(tick.style.background).not.toBe('');
      expect(tick.getAttribute('aria-hidden')).toBe('true');
      f.cursor(20_000); // beyond the length: at the end, never outside the bar
      expect(tick.style.left).toBe('100%');
      f.cursor(null);
      expect(tick.hidden).toBe(true);
    }
  });

  it('listens once and stops with the profile', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasSpy().ctx as never);
    const f = fakeHost();
    const { unmount } = mount(f.host);
    expect(f.cursorListeners.size).toBe(1);
    unmount();
    expect(f.cursorListeners.size).toBe(0);
  });
});

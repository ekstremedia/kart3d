// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { en, nb } from '../../src/ui/strings.js';
import { uiOptions } from '../helpers/uiOptions.js';
import type { MapViewer, RouteViewerState as ViewerState } from '../../src/map/viewer.js';
import type { CutEvent, FlyoverSnapshot, FlyoverState } from '../../src/flyover/types.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';

const flyover = (over: Partial<FlyoverSnapshot> = {}): FlyoverSnapshot => ({
  hasRoute: true, playing: false, following: true, northUp: false, zoomOffset: 0, ended: false, speed: 1, length_m: 5000,
  duration_s: 40, preset: 'foot', failed: false, ...over,
});

function fakeFlyoverViewer(initial: Partial<ViewerState> = {}) {
  let state: ViewerState = { basemap: 'topo', mode: '3d', theme: 'light', terrain: 'ok', ready: true, flyover: flyover(), ...initial };
  let progress_m = 0;
  let profile: ProfileInfo = { status: 'none', data: null };
  const listeners = new Map<string, Set<(p: never) => void>>();
  const raw = {
    getState: () => ({ ...state }),
    getSources: () => DEFAULT_SOURCES,
    on: vi.fn((event: string, fn: (p: never) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)?.add(fn);
      return () => listeners.get(event)?.delete(fn);
    }),
    setMode: vi.fn(), setBasemap: vi.fn(), fitRoute: vi.fn(),
    play: vi.fn(), pause: vi.fn(), follow: vi.fn(), stop: vi.fn(), setSpeed: vi.fn(), seek: vi.fn(),
    getFlyover: () => (state.flyover ? ({ ...state.flyover, progress_m, position: null, altitude: null } satisfies FlyoverState) : null),
    getProfile: (): ProfileInfo => profile,
  };
  return {
    raw,
    viewer: raw as unknown as MapViewer,
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    push(patch: Partial<ViewerState>) {
      state = { ...state, ...patch };
      for (const l of [...(listeners.get('state') ?? [])]) l({ ...state } as never);
    },
    /** The playhead moves: a `progress` event. */
    progress(metres: number) {
      progress_m = metres;
      for (const l of [...(listeners.get('progress') ?? [])]) l({ progress_m: metres, fraction: metres / 5000, position: null, altitude: null, heading: null } as never);
    },
    emit(event: string, payload: unknown) {
      for (const l of [...(listeners.get(event) ?? [])]) l(payload as never);
    },
    /** The route's profile changes: a `profile` event. */
    setProfile(info: ProfileInfo) {
      profile = info;
      for (const l of [...(listeners.get('profile') ?? [])]) l(info as never);
    },
  };
}

function mount(initial: Partial<ViewerState> = {}, opts: { controls?: boolean; strings?: typeof nb; profile?: boolean; height?: number } = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  // A browser lays the element out; happy-dom does not, so its height is said here.
  if (opts.height !== undefined) element.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 600, bottom: opts.height as number, width: 600, height: opts.height as number, toJSON: () => ({}) });
  const f = fakeFlyoverViewer(initial);
  const ui = uiOptions(opts.controls ?? true, opts.profile === undefined ? {} : { profile: opts.profile });
  const unmount = mountUi(f.viewer, element, opts.strings ?? nb, ui.options);
  const q = <T extends Element>(sel: string) => element.querySelector(sel) as T;
  const qa = <T extends Element>(sel: string) => [...element.querySelectorAll(sel)] as T[];
  const speedMenu = () => qa<HTMLElement>('.kart3d-popover').find((p) => p.getAttribute('aria-label') === (opts.strings ?? nb).speedLabel) as HTMLElement;
  const key = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { element, q, qa, unmount, ui, speedMenu, key, ...f };
}

const flyoverButtons = (m: ReturnType<typeof mount>) => [m.q<HTMLButtonElement>('.kart3d-play'), m.q<HTMLButtonElement>('.kart3d-stop'), m.q<HTMLButtonElement>('.kart3d-speed')];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the flyover buttons (the dock\'s row)', () => {
  it('«Spill av», «Stopp», the speed, and no «Følg» to begin with', () => {
    const { q } = mount();
    expect(q('.kart3d-play').getAttribute('aria-label')).toBe('Spill av');
    expect(q('.kart3d-stop').getAttribute('aria-label')).toBe('Stopp');
    expect(q('.kart3d-speed').getAttribute('aria-label')).toBe('Hastighet: 1×');
    expect(q<HTMLElement>('.kart3d-follow').hidden).toBe(true);
    expect(q('.kart3d-flyover').getAttribute('aria-label')).toBe('Flyvning');
  });

  it('every button has a tooltip equal to its name, and the icons are SVG', () => {
    const { qa } = mount();
    for (const b of qa<HTMLButtonElement>('.kart3d-flyover button, .kart3d-follow')) {
      expect(b.title, b.className).toBe(b.getAttribute('aria-label'));
      expect(b.querySelector('svg')?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    }
  });

  it('says it in English when asked to', () => {
    const { q } = mount({}, { strings: en });
    expect(q('.kart3d-play').getAttribute('aria-label')).toBe('Play');
    expect(q('.kart3d-stop').getAttribute('aria-label')).toBe('Stop');
    expect(q('.kart3d-follow').textContent).toBe('Follow');
    expect(q('.kart3d-speed').getAttribute('aria-label')).toBe('Speed: 1×');
  });

  it('the play button is the pause button: it asks for play, then for pause, following the state, with the icon', () => {
    const m = mount();
    const play = m.q<HTMLButtonElement>('.kart3d-play');
    expect(play.querySelector('.kart3d-icon-play')).not.toBeNull();
    play.click();
    expect(m.raw.play).toHaveBeenCalledOnce();
    m.push({ flyover: flyover({ playing: true }) });
    expect(play.getAttribute('aria-label')).toBe('Pause');
    expect(play.title).toBe('Pause');
    expect(play.getAttribute('aria-pressed')).toBe('true');
    expect(play.querySelector('.kart3d-icon-pause')).not.toBeNull();
    expect(play.querySelector('.kart3d-icon-play')).toBeNull();
    play.click();
    expect(m.raw.pause).toHaveBeenCalledOnce();
    m.push({ flyover: flyover({ playing: false }) });
    expect(play.getAttribute('aria-label')).toBe('Spill av');
    expect(play.querySelector('.kart3d-icon-play')).not.toBeNull();
  });

  it('stop asks the viewer', () => {
    const m = mount();
    m.q<HTMLButtonElement>('.kart3d-stop').click();
    expect(m.raw.stop).toHaveBeenCalledOnce();
  });

  it('«Følg» shows while the flyover plays and the user has the camera, and asks the viewer to follow', () => {
    const m = mount();
    const follow = m.q<HTMLButtonElement>('.kart3d-follow');
    m.push({ flyover: flyover({ playing: true, following: true }) });
    expect(follow.hidden).toBe(true); // playing, the camera on the rig: nothing to bring back
    m.push({ flyover: flyover({ playing: true, following: false }) });
    expect(follow.hidden).toBe(false);
    expect(follow.getAttribute('aria-label')).toBe('Følg');
    expect(follow.querySelector('.kart3d-icon-follow')).not.toBeNull();
    follow.click();
    expect(m.raw.follow).toHaveBeenCalledOnce();
    m.push({ flyover: flyover({ playing: true, following: true }) });
    expect(follow.hidden).toBe(true);
  });

  it('«Følg» goes away on pause, on stop and at the end, even with the camera still detached', () => {
    const m = mount();
    const follow = m.q<HTMLElement>('.kart3d-follow');
    m.push({ flyover: flyover({ playing: true, following: false }) });
    expect(follow.hidden).toBe(false);
    m.push({ flyover: flyover({ playing: false, following: false }) }); // paused
    expect(follow.hidden).toBe(true);
    m.push({ flyover: flyover({ playing: true, following: false }) });
    m.push({ flyover: flyover({ playing: false, following: true }) }); // stopped
    expect(follow.hidden).toBe(true);
    m.push({ flyover: flyover({ playing: true, following: false }) });
    m.push({ flyover: flyover({ playing: false, following: false, ended: true }) });
    expect(follow.hidden).toBe(true);
  });

  it('«Følg» does not show when the flyover cannot run', () => {
    const m = mount();
    m.push({ flyover: flyover({ playing: true, following: false }), error: { code: 'webgl_lost', message: 'x' } });
    expect(m.q<HTMLElement>('.kart3d-follow').hidden).toBe(true);
  });

  it('the key C presses «Følg» while it shows, and does nothing while it is hidden', () => {
    const m = mount();
    const map = document.createElement('div');
    map.tabIndex = 0;
    m.element.append(map);
    m.key(map, 'c');
    expect(m.raw.follow).not.toHaveBeenCalled();
    m.push({ flyover: flyover({ playing: true, following: false }) });
    m.key(map, 'c');
    m.key(map, 'C');
    expect(m.raw.follow).toHaveBeenCalledTimes(2);
  });

  it('shows the speed the viewer has, on the button and in the list', () => {
    const m = mount();
    m.push({ flyover: flyover({ speed: 2 }) });
    expect(m.q('.kart3d-speed').textContent).toBe('2×');
    expect(m.q('.kart3d-speed').getAttribute('aria-label')).toBe('Hastighet: 2×');
    expect([...m.speedMenu().querySelectorAll('button')].map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'false', 'false']);
  });

  it('writes a speed with the language\'s decimal separator: the button, its name and the list («0,5×» in Norwegian, «0.5×» in English)', () => {
    for (const [strings, label, speedWord, mark] of [[nb, '0,5×', 'Hastighet', 'Hastighet: 0,5×'], [en, '0.5×', 'Speed', 'Speed: 0.5×']] as const) {
      const m = mount({}, { strings });
      m.push({ flyover: flyover({ speed: 0.5 }) });
      expect(m.q('.kart3d-speed').textContent, speedWord).toBe(label);
      expect(m.q('.kart3d-speed').getAttribute('aria-label')).toBe(mark);
      expect([...m.speedMenu().querySelectorAll('button')].map((i) => i.textContent)[0]).toBe(label);
      m.unmount();
    }
  });

  it('shows the readout, metres flown over the route\'s length, at the progress event\'s rate, with the language\'s decimal separator', () => {
    const m = mount();
    const readout = m.q('.kart3d-readout');
    expect(readout.textContent).toBe('0,0 / 5,0 km');
    m.progress(1234);
    expect(readout.textContent).toBe('1,2 / 5,0 km');
    m.progress(5000);
    expect(readout.textContent).toBe('5,0 / 5,0 km');
    m.push({ flyover: flyover({ length_m: 12_000 }) });
    expect(readout.textContent).toBe('5,0 / 12 km');
    const english = mount({}, { strings: en });
    english.progress(400);
    expect(english.q('.kart3d-readout').textContent).toBe('0.4 / 5.0 km');
  });

  it('has no readout without a route, and none that shows a time', () => {
    const m = mount({ flyover: flyover({ hasRoute: false, length_m: 0 }) });
    expect(m.q('.kart3d-readout').textContent).toBe('');
    m.push({ flyover: flyover() });
    m.progress(2500);
    expect(m.q('.kart3d-readout').textContent).not.toMatch(/:|\bs\b|\bmin\b|sek/);
  });
});

describe('the speed list', () => {
  it('has 0.5x 1x 2x 4x 8x, opens from the speed button above it, and a choice asks the viewer', () => {
    const m = mount();
    const speed = m.q<HTMLButtonElement>('.kart3d-speed');
    expect(speed.getAttribute('aria-haspopup')).toBe('menu');
    speed.click();
    expect(speed.getAttribute('aria-expanded')).toBe('true');
    const items = [...m.speedMenu().querySelectorAll('button')];
    expect(items.map((i) => i.textContent)).toEqual(['0,5×', '1×', '2×', '4×', '8×']);
    expect(items.map((i) => i.dataset.value)).toEqual(['0.5', '1', '2', '4', '8']); // the value is the number, not the label
    items[4]?.click();
    expect(m.raw.setSpeed).toHaveBeenCalledWith(8);
    expect(m.speedMenu().hidden).toBe(true);
    expect(document.activeElement).toBe(speed);
  });

  it('is moved in with the arrow keys and closed with Escape, which gives the focus back', () => {
    const m = mount();
    const speed = m.q<HTMLButtonElement>('.kart3d-speed');
    speed.click();
    const items = [...m.speedMenu().querySelectorAll('button')];
    expect(document.activeElement).toBe(items[1]); // the current speed, 1x
    m.key(items[1] as Element, 'ArrowDown');
    expect(document.activeElement).toBe(items[2]);
    m.key(items[2] as Element, 'Escape');
    expect(m.speedMenu().hidden).toBe(true);
    expect(document.activeElement).toBe(speed);
    expect(m.raw.setSpeed).not.toHaveBeenCalled();
  });

  it('closes on a press outside', () => {
    const m = mount();
    m.q<HTMLButtonElement>('.kart3d-speed').click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(m.speedMenu().hidden).toBe(true);
  });

  it('closes when the flyover can no longer run', () => {
    const m = mount();
    m.q<HTMLButtonElement>('.kart3d-speed').click();
    m.push({ error: { code: 'webgl_lost', message: 'x' } });
    expect(m.speedMenu().hidden).toBe(true);
  });
});

describe('what is disabled when', () => {
  it('is disabled without a route, and without a map', () => {
    const m = mount({ flyover: flyover({ hasRoute: false }) });
    const disabled = () => flyoverButtons(m).map((e) => e.disabled);
    expect(disabled()).toEqual([true, true, true]);
    m.push({ flyover: flyover() });
    expect(disabled()).toEqual([false, false, false]);
    m.push({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: 'x' } });
    expect(disabled()).toEqual([true, true, true]);
  });

  it('is disabled while the graphics context is lost (the flyover is paused and must not run), and back when it is restored; the rail is not', () => {
    const m = mount();
    const disabled = () => flyoverButtons(m).map((e) => e.disabled);
    m.push({ error: { code: 'webgl_lost', message: 'x' } });
    expect(disabled()).toEqual([true, true, true]);
    expect(m.q<HTMLButtonElement>('.kart3d-fit').disabled).toBe(false);
    expect(m.q<HTMLButtonElement>('.kart3d-zoom-in').disabled).toBe(false);
    m.push({ error: undefined });
    expect(disabled()).toEqual([false, false, false]);
  });

  it('controls: false draws no flyover buttons, no profile and no fade, and listens to nothing extra', () => {
    const m = mount({}, { controls: false });
    expect(m.q('.kart3d-flyover')).toBeNull();
    expect(m.q('.kart3d-follow')).toBeNull();
    expect(m.q('.kart3d-profile')).toBeNull();
    expect(m.q('.kart3d-fade')).toBeNull();
    expect(m.listenerCount()).toBe(1);
  });

  it('unmount removes the buttons, the pill, the profile and the fade, and every listener', () => {
    const m = mount();
    expect(m.q('.kart3d-profile')).not.toBeNull();
    expect(m.q('.kart3d-follow')).not.toBeNull();
    m.unmount();
    expect(m.element.children).toHaveLength(0);
    expect(m.listenerCount()).toBe(0);
  });
});

describe('the profile in the dock: the toggle and the one slider', () => {
  const DATA = { length_m: 5000, source: 'route' as const, distances_m: [0, 5000], heights_m: [100, 200], min_m: 100, max_m: 200 };
  const ready: ProfileInfo = { status: 'ready', data: DATA };
  /** The sliders a visitor can reach: the ones not hidden. */
  const sliders = (m: ReturnType<typeof mount>) => m.qa<HTMLElement>('[role="slider"]').filter((s) => !s.hidden);

  it('has the toggle last in the dock\'s row, named by the strings, with aria-expanded', () => {
    const m = mount();
    m.setProfile(ready);
    const row = m.q('.kart3d-flyover');
    const toggle = row.lastElementChild as HTMLButtonElement;
    expect(toggle.classList.contains('kart3d-profile-toggle')).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe(nb.profileHide);
    expect(row.children[row.children.length - 2]).toBe(m.q('.kart3d-speed'));
  });

  it('is shown by default, and hides the graph for the scrub bar with one press', () => {
    // A browser lays the profile out at the dock's width; happy-dom does not.
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 84, width: 400, height: 84, toJSON: () => ({}) });
    try {
      const m = mount({}, { profile: true }); // the mock lays the viewer's element out 84 px high too: say shown
      m.setProfile(ready);
      expect(m.q<HTMLElement>('.kart3d-profile-canvas').hidden).toBe(false);
      m.q<HTMLButtonElement>('.kart3d-profile-toggle').click();
      expect(m.q<HTMLElement>('.kart3d-profile-canvas').hidden).toBe(true);
      expect(m.q<HTMLElement>('.kart3d-scrub').hidden).toBe(false);
      expect(m.q('.kart3d-profile-toggle').getAttribute('aria-expanded')).toBe('false');
      expect(sliders(m)).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('`profile: false` starts it hidden, `profile: true` shown, in a container of any height', () => {
    const hidden = mount({}, { profile: false, height: 800 });
    hidden.setProfile(ready);
    expect(hidden.q('.kart3d-profile-toggle').getAttribute('aria-expanded')).toBe('false');
    const shown = mount({}, { profile: true, height: 300 });
    shown.setProfile(ready);
    expect(shown.q('.kart3d-profile-toggle').getAttribute('aria-expanded')).toBe('true');
  });

  it('by default it starts hidden in a short container (under 420 px) and shown above it; a container with no height yet counts as tall', () => {
    for (const [height, expanded] of [[300, 'false'], [419, 'false'], [420, 'true'], [900, 'true'], [undefined, 'true']] as const) {
      const m = mount({}, { height });
      m.setProfile(ready);
      expect(m.q('.kart3d-profile-toggle').getAttribute('aria-expanded'), `${height} px`).toBe(expanded);
    }
  });

  it('there is exactly one slider while a route is shown, whatever state its profile is in, and none without a route', () => {
    const m = mount();
    expect(sliders(m)).toHaveLength(0); // no profile yet: no route
    for (const info of [{ status: 'loading', data: null }, ready, { status: 'unavailable', data: null }, ready] as ProfileInfo[]) {
      m.setProfile(info);
      expect(sliders(m), info.status).toHaveLength(1);
      m.q<HTMLButtonElement>('.kart3d-profile-toggle').click();
      expect(sliders(m), `${info.status} hidden`).toHaveLength(1);
      m.q<HTMLButtonElement>('.kart3d-profile-toggle').click();
    }
    m.setProfile({ status: 'none', data: null });
    expect(sliders(m)).toHaveLength(0);
    expect(m.q<HTMLElement>('.kart3d-profile-toggle').hidden).toBe(true);
  });

  it('seeking works in every state: the graph, the bar while hidden, loading and unavailable', () => {
    const m = mount();
    const root = m.q<HTMLElement>('.kart3d-profile');
    root.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 84, width: 400, height: 84, toJSON: () => ({}) });
    const press = (): void => {
      const e = new MouseEvent('pointerdown', { clientX: 200, clientY: 40, button: 0, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'pointerId', { value: 1 });
      Object.defineProperty(e, 'pointerType', { value: 'touch' });
      root.dispatchEvent(e);
      root.dispatchEvent(Object.assign(new MouseEvent('pointerup', { clientX: 200, bubbles: true }), { pointerId: 1, pointerType: 'touch' }));
    };
    for (const info of [{ status: 'loading', data: null }, ready, { status: 'unavailable', data: null }] as ProfileInfo[]) {
      m.setProfile(info);
      for (const hide of [false, true]) {
        if (hide) m.q<HTMLButtonElement>('.kart3d-profile-toggle').click();
        m.raw.seek.mockClear();
        press();
        expect(m.raw.seek, `${info.status}${hide ? ', hidden' : ''}`).toHaveBeenCalledOnce();
        if (hide) m.q<HTMLButtonElement>('.kart3d-profile-toggle').click();
      }
    }
  });

  it('controls: false has no toggle and no slider', () => {
    const m = mount({}, { controls: false });
    expect(m.q('.kart3d-profile-toggle')).toBeNull();
    expect(m.qa('[role="slider"]')).toHaveLength(0);
  });

  it('unmount takes the toggle away with the rest, and its listeners', () => {
    const m = mount();
    m.setProfile(ready);
    m.unmount();
    expect(m.qa('button')).toHaveLength(0);
    expect(m.listenerCount()).toBe(0);
  });
});

describe('the fade over a cut', () => {
  it('starts when the flyover reports a cut, lasts as long as the event says, and ends', () => {
    const m = mount();
    const fade = m.q<HTMLElement>('.kart3d-fade');
    expect(fade.classList.contains('kart3d-fading')).toBe(false);
    const cut: CutEvent = { at_m: 1500, duration_ms: 500, from: [10, 60], to: [10.5, 61] };
    m.emit('cut', cut);
    expect(fade.classList.contains('kart3d-fading')).toBe(true);
    expect(fade.style.getPropertyValue('--k3d-cut-ms')).toBe('500ms');
    vi.advanceTimersByTime(499);
    expect(fade.classList.contains('kart3d-fading')).toBe(true);
    vi.advanceTimersByTime(2);
    expect(fade.classList.contains('kart3d-fading')).toBe(false);
  });

  it('a pending fade is cleared on unmount: no timer is left', () => {
    const m = mount();
    m.emit('cut', { at_m: 1, duration_ms: 500, from: [0, 0], to: [1, 1] });
    m.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

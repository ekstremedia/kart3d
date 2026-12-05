// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { en, nb } from '../../src/ui/strings.js';
import type { MapViewer, RouteViewerState as ViewerState } from '../../src/map/viewer.js';
import type { CutEvent, FlyoverSnapshot } from '../../src/flyover/types.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';

const flyover = (over: Partial<FlyoverSnapshot> = {}): FlyoverSnapshot => ({
  hasRoute: true, playing: false, pausedByUser: false, ended: false, speed: 1, length_m: 5000,
  duration_s: 40, preset: 'foot', failed: false, ...over,
});

function fakeFlyoverViewer(initial: Partial<ViewerState> = {}) {
  let state: ViewerState = { basemap: 'topo', mode: '3d', terrain: 'ok', ready: true, flyover: flyover(), ...initial };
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
    play: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), setSpeed: vi.fn(), seek: vi.fn(),
    getFlyover: () => state.flyover ?? null,
    getProfile: (): ProfileInfo => ({ status: 'none', data: null }),
  };
  return {
    raw,
    viewer: raw as unknown as MapViewer,
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    push(patch: Partial<ViewerState>) {
      state = { ...state, ...patch };
      for (const l of [...(listeners.get('state') ?? [])]) l({ ...state } as never);
    },
    emit(event: string, payload: unknown) {
      for (const l of [...(listeners.get(event) ?? [])]) l(payload as never);
    },
  };
}

function mount(initial: Partial<ViewerState> = {}, opts: { controls?: boolean; strings?: typeof nb } = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const f = fakeFlyoverViewer(initial);
  const unmount = mountUi(f.viewer, element, opts.strings ?? nb, { controls: opts.controls ?? true });
  const q = <T extends Element>(sel: string) => element.querySelector(sel) as T;
  return { element, q, unmount, ...f };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the flyover buttons', () => {
  it('«Spill av», «Stopp», a speed select with 0.5x 1x 2x 4x, and no «Fortsett» to begin with', () => {
    const { q } = mount();
    expect(q('.kart3d-play').textContent).toBe('Spill av');
    expect(q('.kart3d-stop').textContent).toBe('Stopp');
    const speed = q<HTMLSelectElement>('.kart3d-speed');
    expect([...speed.options].map((o) => o.value)).toEqual(['0.5', '1', '2', '4']);
    expect([...speed.options].map((o) => o.textContent)).toEqual(['0.5×', '1×', '2×', '4×']);
    expect(speed.getAttribute('aria-label')).toBe('Hastighet');
    expect(q<HTMLElement>('.kart3d-resume').hidden).toBe(true);
  });

  it('says it in English when asked to', () => {
    const { q } = mount({}, { strings: en });
    expect(q('.kart3d-play').textContent).toBe('Play');
    expect(q('.kart3d-stop').textContent).toBe('Stop');
    expect(q('.kart3d-resume').textContent).toBe('Continue');
  });

  it('the play button is the pause button: it asks for play, then for pause, following the state', () => {
    const m = mount();
    const play = m.q<HTMLButtonElement>('.kart3d-play');
    play.click();
    expect(m.raw.play).toHaveBeenCalledOnce();
    m.push({ flyover: flyover({ playing: true }) });
    expect(play.textContent).toBe('Pause');
    expect(play.getAttribute('aria-pressed')).toBe('true');
    play.click();
    expect(m.raw.pause).toHaveBeenCalledOnce();
    m.push({ flyover: flyover({ playing: false }) });
    expect(play.textContent).toBe('Spill av');
  });

  it('stop and speed ask the viewer', () => {
    const m = mount();
    m.q<HTMLButtonElement>('.kart3d-stop').click();
    expect(m.raw.stop).toHaveBeenCalledOnce();
    const speed = m.q<HTMLSelectElement>('.kart3d-speed');
    speed.value = '4';
    speed.dispatchEvent(new Event('change'));
    expect(m.raw.setSpeed).toHaveBeenCalledWith(4);
  });

  it('«Fortsett» shows after the user moved the map, and asks the viewer to resume', () => {
    const m = mount();
    m.push({ flyover: flyover({ pausedByUser: true }) });
    const resume = m.q<HTMLButtonElement>('.kart3d-resume');
    expect(resume.hidden).toBe(false);
    resume.click();
    expect(m.raw.resume).toHaveBeenCalledOnce();
    m.push({ flyover: flyover({ pausedByUser: false, playing: true }) });
    expect(resume.hidden).toBe(true);
  });

  it('shows the speed the viewer has', () => {
    const m = mount();
    m.push({ flyover: flyover({ speed: 2 }) });
    expect(m.q<HTMLSelectElement>('.kart3d-speed').value).toBe('2');
  });

  it('is disabled without a route, and without a map', () => {
    const m = mount({ flyover: flyover({ hasRoute: false }) });
    const disabled = () => [m.q<HTMLButtonElement>('.kart3d-play'), m.q<HTMLButtonElement>('.kart3d-stop'), m.q<HTMLSelectElement>('.kart3d-speed')].map((e) => e.disabled);
    expect(disabled()).toEqual([true, true, true]);
    m.push({ flyover: flyover() });
    expect(disabled()).toEqual([false, false, false]);
    m.push({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: 'x' } });
    expect(disabled()).toEqual([true, true, true]);
  });

  it('is disabled while the graphics context is lost (the flyover is paused and must not run), and back when it is restored; the rest of the toolbar is not', () => {
    const m = mount();
    const disabled = () => [m.q<HTMLButtonElement>('.kart3d-play'), m.q<HTMLButtonElement>('.kart3d-stop'), m.q<HTMLSelectElement>('.kart3d-speed')].map((e) => e.disabled);
    m.push({ error: { code: 'webgl_lost', message: 'x' } });
    expect(disabled()).toEqual([true, true, true]);
    expect(m.q<HTMLButtonElement>('.kart3d-fit').disabled).toBe(false);
    m.push({ error: undefined });
    expect(disabled()).toEqual([false, false, false]);
  });

  it('controls: false draws no flyover buttons, no profile and no fade, and listens to nothing extra', () => {
    const m = mount({}, { controls: false });
    expect(m.q('.kart3d-flyover')).toBeNull();
    expect(m.q('.kart3d-profile')).toBeNull();
    expect(m.q('.kart3d-fade')).toBeNull();
    expect(m.listenerCount()).toBe(1);
  });

  it('unmount removes the buttons, the profile and the fade, and every listener', () => {
    const m = mount();
    expect(m.q('.kart3d-profile')).not.toBeNull();
    m.unmount();
    expect(m.element.children).toHaveLength(0);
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
    expect(fade.style.getPropertyValue('--kart3d-cut-ms')).toBe('500ms');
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

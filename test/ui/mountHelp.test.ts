// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import { en, nb } from '../../src/ui/strings.js';
import { uiOptions } from '../helpers/uiOptions.js';
import type { MapViewer, RouteViewerState as ViewerState } from '../../src/map/viewer.js';
import type { FlyoverSnapshot, FlyoverState } from '../../src/flyover/types.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';

// The «?» button, the help and the keyboard shortcuts as a visitor meets them: a mounted interface over a fake route viewer
// and a map element with a canvas in it (outside the overlay, as MapLibre's is).

const snapshot = (over: Partial<FlyoverSnapshot> = {}): FlyoverSnapshot => ({
  hasRoute: true, playing: false, following: true, northUp: false, zoomOffset: 0, ended: false, speed: 1, length_m: 5000, duration_s: 40, preset: 'foot', failed: false, ...over,
});
const DATA = { length_m: 5000, source: 'route' as const, distances_m: [0, 5000], heights_m: [100, 200], min_m: 100, max_m: 200 };
const READY: ProfileInfo = { status: 'ready', data: DATA };

/** A route as the card and the help care about it: there is one, or there is not. */
const ROUTE = { title: 'A walk', stats: {} } as never;

function mount(opts: { state?: Partial<ViewerState>; controls?: boolean; plain?: boolean; strings?: typeof nb; route?: boolean; sources?: typeof DEFAULT_SOURCES; profile?: ProfileInfo; ui?: Parameters<typeof uiOptions>[1] } = {}) {
  let state: ViewerState = { basemap: 'topo', mode: '3d', theme: 'light', terrain: 'ok', ready: true, flyover: snapshot(), ...opts.state };
  let profile: ProfileInfo = opts.profile ?? { status: 'none', data: null };
  let route: unknown = opts.route === false ? null : ROUTE;
  const listeners = new Map<string, Set<(p: never) => void>>();
  const raw = {
    getState: () => ({ ...state }),
    getSources: () => opts.sources ?? DEFAULT_SOURCES,
    on: vi.fn((event: string, fn: (p: never) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)?.add(fn);
      return () => listeners.get(event)?.delete(fn);
    }),
    setMode: vi.fn(), setBasemap: vi.fn(),
    ...(opts.plain
      ? {}
      : {
          fitRoute: vi.fn(), play: vi.fn(), pause: vi.fn(), follow: vi.fn(), stop: vi.fn(), setSpeed: vi.fn(), seek: vi.fn(),
          getFlyover: () => (state.flyover ? ({ ...state.flyover, progress_m: 0, position: null, altitude: null } satisfies FlyoverState) : null),
          getProfile: (): ProfileInfo => profile,
          getRoute: () => route,
        }),
  };
  const element = document.createElement('div');
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  element.append(canvas);
  const outside = document.createElement('button');
  document.body.append(element, outside);
  const themeListeners = new Set<() => void>();
  const ui = uiOptions(opts.controls ?? true, {
    ...opts.ui,
    onThemeRefresh: (listener) => {
      themeListeners.add(listener);
      return () => themeListeners.delete(listener);
    },
  });
  const unmount = mountUi(raw as unknown as MapViewer, element, opts.strings ?? nb, ui.options);
  const q = <T extends Element>(sel: string) => element.querySelector(sel) as T;
  const qa = <T extends Element>(sel: string) => [...element.querySelectorAll(sel)] as T[];
  const key = (target: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  return {
    raw, element, canvas, outside, q, qa, key, unmount, ui,
    push(patch: Partial<ViewerState>) {
      state = { ...state, ...patch };
      for (const l of [...(listeners.get('state') ?? [])]) l({ ...state } as never);
    },
    setRoute(next: boolean) {
      route = next ? ROUTE : null;
    },
    setProfile(info: ProfileInfo) {
      profile = info;
      for (const l of [...(listeners.get('profile') ?? [])]) l(info as never);
    },
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    themeListeners,
    /** The viewer says the theme was applied (or asked for again). */
    refreshTheme: () => [...themeListeners].forEach((l) => l()),
    layer: () => q<HTMLElement>('.kart3d-help'),
    helpButton: () => q<HTMLButtonElement>('.kart3d-help-button'),
  };
}
type Mounted = ReturnType<typeof mount>;

/** Every call the viewer got, so a test can say «exactly this, once». */
const calls = (m: Mounted): string[] =>
  (['play', 'pause', 'follow', 'stop', 'setSpeed', 'seek', 'fitRoute', 'setMode', 'setBasemap'] as const).flatMap((name) => {
    const fn = (m.raw as unknown as Record<string, { mock?: { calls: unknown[][] } }>)[name];
    return (fn?.mock?.calls ?? []).map((args) => `${name}(${args.join(',')})`);
  });

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('the «?» button and the help in the interface', () => {
  it('«?» is the last button of the rail, named by the strings', () => {
    const m = mount();
    const last = m.qa<HTMLButtonElement>('.kart3d-rail button').at(-1);
    expect(last).toBe(m.helpButton());
    expect(last?.getAttribute('aria-label')).toBe('Hjelp');
    expect(mount({ strings: en }).helpButton().getAttribute('aria-label')).toBe('Help');
  });

  it('is inside the viewer\'s element, in the overlay, so the host\'s variables reach it', () => {
    const m = mount();
    expect(m.layer().parentElement).toBe(m.q('.kart3d-ui'));
    expect(m.element.contains(m.layer())).toBe(true);
  });

  it('opens from the button with the whole story in order, and every word is the host\'s language', () => {
    const m = mount({ strings: en, profile: READY });
    m.helpButton().click();
    expect(m.qa('.kart3d-help h3').map((h) => h.textContent)).toEqual(['The map', 'The flyover', 'The elevation profile', 'View', 'Legend', 'Keyboard', 'Map data']);
    expect(m.layer().textContent).toContain('Speed Chooses how fast the flyover goes: 0.5× · 1× · 2× · 4× · 8×');
  });

  it('shows the credits as links that open safely, the same ones the credits line shows', () => {
    const m = mount();
    m.helpButton().click();
    const links = m.qa<HTMLAnchorElement>('.kart3d-help-data a');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(m.qa<HTMLAnchorElement>('.kart3d-credits a').map((a) => a.getAttribute('href')));
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener noreferrer');
    }
  });

  it('draws the legend in the colours of the light theme, and of the dark theme after a theme change', () => {
    const m = mount();
    const colors = () => Object.fromEntries(m.qa<HTMLElement>('.kart3d-swatch').map((s) => [s.className.split('-').pop(), s.style.getPropertyValue('--k3d-swatch')]));
    m.helpButton().click();
    expect(colors()).toMatchObject({ route: MAP_COLOR_DEFAULTS.light.route, walked: MAP_COLOR_DEFAULTS.light.walked, start: MAP_COLOR_DEFAULTS.light.start });
    m.layer().querySelector<HTMLButtonElement>('.kart3d-help-close')?.click();
    m.push({ theme: 'dark' });
    m.helpButton().click();
    expect(colors().walked).toBe(MAP_COLOR_DEFAULTS.dark.walked);
  });

  it('repaints the swatches when the theme changes while the help is open', () => {
    const m = mount();
    const walked = () => m.q<HTMLElement>('.kart3d-swatch-walked').style.getPropertyValue('--k3d-swatch');
    m.helpButton().click();
    expect(walked()).toBe(MAP_COLOR_DEFAULTS.light.walked);
    m.push({ theme: 'dark' });
    m.refreshTheme();
    expect(walked()).toBe(MAP_COLOR_DEFAULTS.dark.walked);
  });

  it('has no help, no «?» button and no keys with controls: false', () => {
    const m = mount({ controls: false });
    expect(m.helpButton()).toBeNull();
    expect(m.layer()).toBeNull();
    m.key(m.canvas, '?', { shiftKey: true });
    m.key(m.canvas, 'k');
    expect(calls(m)).toEqual([]);
  });

  it('describes a viewer without a route as a plain map: no flyover, profile or legend, and no keys it does not have', () => {
    const m = mount({ plain: true });
    m.helpButton().click();
    expect(m.qa('.kart3d-help h3').map((h) => h.textContent)).toEqual(['Kartet', 'Visning', 'Tastatur', 'Kartdata']);
    expect(m.qa('.kart3d-help-keyboard kbd').map((k) => k.textContent)).toEqual(['3', 'L', 'E', '?', 'Esc', 'Piltaster', '+', '-']);
  });

  it('hides the keyboard where there is no keyboard to speak of (a phone), and puts the touch gestures first', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const m = mount();
    m.helpButton().click();
    expect(m.q('.kart3d-help-keyboard')).toBeNull();
    expect(m.qa('.kart3d-help-map h4').map((h) => h.textContent)).toEqual(['Berøring', 'Mus']);
    // The keys still work for whoever has one.
    m.layer().querySelector<HTMLButtonElement>('.kart3d-help-close')?.click();
    m.key(m.canvas, 's');
    expect(calls(m)).toEqual(['stop()']);
  });
});

describe('the help is modal, and does not touch the flyover', () => {
  it('opens with the `?` key from the map, focus moves in, Escape closes it and focus goes to «?»', () => {
    const m = mount();
    m.canvas.focus();
    const event = m.key(m.canvas, '?', { shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(m.layer().hidden).toBe(false);
    expect(document.activeElement).toBe(m.q('.kart3d-help-panel'));
    m.key(document.activeElement as Element, 'Escape');
    expect(m.layer().hidden).toBe(true);
    expect(document.activeElement).toBe(m.helpButton());
  });

  it('opening and closing it while playing changes nothing in the flyover: no call, no state change', () => {
    const m = mount({ state: { flyover: snapshot({ playing: true }) } });
    const before = m.raw.getState();
    m.helpButton().click();
    m.layer().querySelector<HTMLButtonElement>('.kart3d-help-close')?.click();
    m.helpButton().click();
    m.key(m.q('.kart3d-help-panel'), 'Escape');
    expect(calls(m)).toEqual([]);
    expect(m.raw.getState()).toEqual(before);
    expect(m.q('.kart3d-play').getAttribute('aria-label')).toBe(nb.pause); // still playing
  });

  it('takes the keys while open: K, S and the others do nothing', () => {
    const m = mount();
    m.helpButton().click();
    for (const key of ['k', 's', 'f', '3', 'l', ',', '.', ' ']) m.key(m.q('.kart3d-help-panel'), key);
    m.key(m.canvas, 'k');
    expect(calls(m)).toEqual([]);
  });

  it('is gone after unmount, with no listener left on the viewer', () => {
    const m = mount();
    m.helpButton().click();
    m.unmount();
    expect(m.element.querySelector('.kart3d-help')).toBeNull();
    expect(m.listenerCount()).toBe(0);
    m.key(m.canvas, 'k');
    expect(calls(m)).toEqual([]);
  });
});

describe('the keyboard shortcuts in the interface: each does what its button does, once', () => {
  it('K and Space (on the map) play, and K pauses again; the call is the button\'s own', () => {
    const m = mount();
    m.key(m.canvas, 'k');
    m.key(m.canvas, ' ');
    expect(calls(m)).toEqual(['play()', 'play()']);
    const playing = mount({ state: { flyover: snapshot({ playing: true }) } });
    playing.key(playing.canvas, 'k');
    expect(calls(playing)).toEqual(['pause()']);
  });

  it('S stops, F shows the whole route, 3 asks for 2D (and for 3D from 2D)', () => {
    const m = mount();
    m.key(m.canvas, 's');
    m.key(m.canvas, 'f');
    m.key(m.canvas, '3');
    expect(calls(m)).toEqual(['stop()', 'fitRoute()', 'setMode(2d)']);
    const flat = mount({ state: { mode: '2d' } });
    flat.key(flat.canvas, '3');
    expect(calls(flat)).toEqual(['setMode(3d)']);
  });

  it('`,` and `.` step down and up the speeds 0.5, 1, 2, 4, 8, and stop at the ends', () => {
    const m = mount();
    m.key(m.canvas, ',');
    m.key(m.canvas, '.');
    expect(calls(m)).toEqual(['setSpeed(0.5)', 'setSpeed(2)']);
    const slowest = mount({ state: { flyover: snapshot({ speed: 0.5 }) } });
    slowest.key(slowest.canvas, ',');
    expect(calls(slowest)).toEqual([]);
    const fastest = mount({ state: { flyover: snapshot({ speed: 8 }) } });
    fastest.key(fastest.canvas, '.');
    expect(calls(fastest)).toEqual([]);
    fastest.key(fastest.canvas, ',');
    expect(calls(fastest)).toEqual(['setSpeed(4)']);
    const fourTimes = mount({ state: { flyover: snapshot({ speed: 4 }) } });
    fourTimes.key(fourTimes.canvas, '.');
    expect(calls(fourTimes)).toEqual(['setSpeed(8)']);
  });

  it('H shows and hides the profile through its button, L opens the map layers list', () => {
    const m = mount();
    m.setProfile(READY);
    const toggle = m.q<HTMLButtonElement>('.kart3d-profile-toggle');
    const was = toggle.getAttribute('aria-expanded');
    m.key(m.canvas, 'h');
    expect(toggle.getAttribute('aria-expanded')).not.toBe(was);
    m.key(m.canvas, 'h');
    expect(toggle.getAttribute('aria-expanded')).toBe(was);
    m.key(m.canvas, 'l');
    expect(m.q<HTMLButtonElement>('.kart3d-layers').getAttribute('aria-expanded')).toBe('true');
    expect(m.q<HTMLElement>('.kart3d-popover').hidden).toBe(false);
  });

  it('does nothing for the flyover keys with no route, or while the buttons are disabled; H does nothing with no profile', () => {
    const m = mount({ state: { flyover: snapshot({ hasRoute: false }) } });
    for (const key of ['k', 's', ',', '.', ' ', 'h']) m.key(m.canvas, key);
    expect(calls(m)).toEqual([]);
    const noMap = mount({ state: { error: { code: 'webgl_missing', message: 'x' }, flyover: snapshot() } });
    for (const key of ['k', 's', 'f', '3', ',']) noMap.key(noMap.canvas, key);
    expect(calls(noMap)).toEqual([]);
  });

  it('a plain map has only 3, L and `?`: the flyover keys do nothing', () => {
    const m = mount({ plain: true });
    for (const key of ['k', 's', 'f', 'h', ',', '.', ' ']) m.key(m.canvas, key);
    expect(calls(m)).toEqual([]);
    m.key(m.canvas, '3');
    expect(calls(m)).toEqual(['setMode(2d)']);
  });

  it('is deaf from the page, with a modifier, and in a text field or a list inside the viewer', () => {
    const m = mount();
    m.key(m.outside, 'k');
    m.key(m.outside, '?', { shiftKey: true });
    m.key(m.canvas, 'k', { ctrlKey: true });
    m.key(m.canvas, 's', { metaKey: true });
    m.key(m.canvas, 'f', { altKey: true });
    const field = document.createElement('input');
    m.q('.kart3d-ui').append(field);
    m.key(field, 'k');
    m.q<HTMLButtonElement>('.kart3d-layers').click();
    m.key(m.q('.kart3d-menuitem'), 's');
    expect(calls(m)).toEqual([]);
    expect(m.layer().hidden).toBe(true);
  });

  it('Space on a button is that button\'s own: it does not play', () => {
    const m = mount();
    m.key(m.q('.kart3d-fit'), ' ');
    m.key(m.q('.kart3d-stop'), ' ');
    expect(calls(m)).toEqual([]);
    m.key(m.q('.kart3d-stop'), 'k');
    expect(calls(m)).toEqual(['play()']);
  });

  it('`?` on a Nordic layout (Shift and keyCode 187) opens the help and MapLibre\'s own handler, on the canvas container under the element, never sees it', () => {
    const m = mount();
    const container = document.createElement('div'); // MapLibre's canvas container: its KeyboardHandler zooms on 187 and 171
    const zoom = vi.fn();
    container.addEventListener('keydown', zoom);
    m.canvas.replaceWith(container);
    container.append(m.canvas);
    m.canvas.focus();
    m.key(m.canvas, '?', { shiftKey: true, keyCode: 187 });
    expect(m.layer().hidden).toBe(false);
    expect(zoom).not.toHaveBeenCalled();
    m.key(m.q('.kart3d-help-panel'), 'Escape');
    m.key(m.canvas, '+', { keyCode: 187 }); // a plain + is the map's
    expect(zoom).toHaveBeenCalledTimes(1);
  });
});

describe('the help is modal to the rest of the viewer, and says what the viewer has when it opens', () => {
  it('makes the rail, the card, the dock and the canvas inert while open, not the credits line, and gives them back on close', () => {
    const m = mount();
    const inertOf = () => ({ top: m.q('.kart3d-top').hasAttribute('inert'), dock: m.q('.kart3d-dock').hasAttribute('inert'), canvas: m.canvas.hasAttribute('inert'), credits: m.q('.kart3d-credits').closest('[inert]') !== null, layer: m.layer().closest('[inert]') !== null });
    expect(inertOf()).toEqual({ top: false, dock: false, canvas: false, credits: false, layer: false });
    m.helpButton().click();
    expect(inertOf()).toEqual({ top: true, dock: true, canvas: true, credits: false, layer: false });
    m.key(m.q('.kart3d-help-panel'), 'Escape');
    expect(inertOf()).toEqual({ top: false, dock: false, canvas: false, credits: false, layer: false });
    expect(document.activeElement).toBe(m.helpButton());
  });

  it('gives the canvas back when the viewer is destroyed with the help open', () => {
    const m = mount();
    m.helpButton().click();
    expect(m.canvas.hasAttribute('inert')).toBe(true);
    m.unmount();
    expect(m.canvas.hasAttribute('inert')).toBe(false);
    expect(m.element.querySelector('[inert]')).toBeNull();
  });

  it('Escape closes it with focus on a credit link (a click on one leaves it there), and Tab from there goes back into the sheet', () => {
    const m = mount();
    m.helpButton().click();
    const link = m.q<HTMLAnchorElement>('.kart3d-credits a');
    link.focus();
    expect(m.key(link, 'Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(m.q('.kart3d-help-close'));
    link.focus();
    m.key(link, 'Escape');
    expect(m.layer().hidden).toBe(true);
    expect(document.activeElement).toBe(m.helpButton());
  });

  it('has the profile\'s section and its H key only while the profile has its toggle: with no data they are left out, and they come when the data does', () => {
    const m = mount();
    const headings = () => m.qa('.kart3d-help h3').map((h) => h.textContent);
    const hRow = () => m.qa('.kart3d-help-keyboard kbd').map((k) => k.textContent).includes('H');
    m.helpButton().click();
    expect(headings()).not.toContain('Høydeprofilen');
    expect(hRow()).toBe(false);
    m.key(m.q('.kart3d-help-panel'), 'Escape');
    m.setProfile(READY);
    m.helpButton().click();
    expect(headings()).toContain('Høydeprofilen');
    expect(hRow()).toBe(true);
  });

  it('has no profile section and no H key where the host turned the toggle off, whether the profile starts shown or hidden: the help describes what the visitor can operate', () => {
    for (const profile of [true, false]) {
      const m = mount({ ui: { profile, profileToggle: false } });
      m.setProfile(READY);
      m.helpButton().click();
      expect(m.qa('.kart3d-help h3').map((h) => h.textContent)).not.toContain('Høydeprofilen');
      expect(m.qa('.kart3d-help-keyboard kbd').map((k) => k.textContent)).not.toContain('H');
      // The slider itself is still there: only the button is not.
      expect(m.q('.kart3d-profile')).not.toBeNull();
      expect(m.q('.kart3d-profile-toggle')).toBeNull();
    }
  });

  describe('with one basemap only (a host that draws its own map)', () => {
    const one = { basemaps: { own: { tiles: 'https://host.example/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 14, attribution: 'Host' } }, terrain: DEFAULT_SOURCES.terrain };

    it('leaves the L key out of the help\'s keyboard list and the layers row out of the view section, and keeps the other keys', () => {
      const m = mount({ sources: one, state: { basemap: 'own' } });
      m.helpButton().click();
      const keys = m.qa('.kart3d-help-keyboard kbd').map((k) => k.textContent);
      expect(keys).not.toContain('L');
      expect(keys).toContain('3');
      expect(m.qa('.kart3d-help-view .kart3d-help-term').map((t) => t.textContent)).not.toContain(nb.basemapLabel);
      expect(m.qa('.kart3d-help-view .kart3d-help-term').map((t) => t.textContent)).toContain(`${nb.mode2d} / ${nb.mode3d}`);
    });

    it('does nothing for the L key: no list opens, nothing is thrown, the viewer is not asked for another basemap', () => {
      const m = mount({ sources: one, state: { basemap: 'own' } });
      expect(m.q('.kart3d-layers')).toBeNull();
      expect(() => m.key(m.canvas, 'l')).not.toThrow();
      expect(m.qa<HTMLElement>('.kart3d-popover').every((p) => p.hidden)).toBe(true); // the speed list is the only popover, and it is closed
      expect(m.raw.setBasemap).not.toHaveBeenCalled();
    });
  });

  it('has the legend only when a route is shown: a route viewer with none leaves it out, and has it once there is one', () => {
    const m = mount({ route: false });
    const headings = () => m.qa('.kart3d-help h3').map((h) => h.textContent);
    m.helpButton().click();
    expect(headings()).not.toContain('Tegnforklaring');
    expect(m.qa('.kart3d-swatch')).toEqual([]);
    m.key(m.q('.kart3d-help-panel'), 'Escape');
    m.setRoute(true);
    m.helpButton().click();
    expect(headings()).toContain('Tegnforklaring');
    expect(m.qa('.kart3d-swatch').length).toBeGreaterThan(0);
  });

  it('follows the basemap while it is open: the map data are the credits line\'s, after setBasemap too, and a swap while closed shows at the next open', () => {
    const topo = DEFAULT_SOURCES.basemaps.topo;
    const sources = {
      ...DEFAULT_SOURCES,
      basemaps: { topo: { ...topo, attribution: '<a href="https://a.example/">Alpha</a>' }, alt: { ...topo, attribution: '<a href="https://b.example/">Beta</a>' } },
    } as typeof DEFAULT_SOURCES;
    const m = mount({ sources });
    const helpLinks = () => m.qa<HTMLAnchorElement>('.kart3d-help-data a').map((a) => a.getAttribute('href'));
    const lineLinks = () => m.qa<HTMLAnchorElement>('.kart3d-credits a').map((a) => a.getAttribute('href'));
    m.helpButton().click();
    expect(helpLinks()).toEqual(lineLinks());
    expect(helpLinks()).toContain('https://a.example/');
    m.push({ basemap: 'alt' }); // setBasemap while the sheet is open
    expect(lineLinks()).toContain('https://b.example/');
    expect(helpLinks()).toEqual(lineLinks());
    expect(helpLinks()).not.toContain('https://a.example/');
    m.key(m.q('.kart3d-help-panel'), 'Escape');
    m.push({ basemap: 'topo' });
    m.helpButton().click();
    expect(helpLinks()).toEqual(lineLinks());
    expect(helpLinks()).toContain('https://a.example/');
  });
});

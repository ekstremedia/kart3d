// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { en, nb } from '../../src/ui/strings.js';
import { uiOptions } from '../helpers/uiOptions.js';
import type { SourcesConfig } from '../../src/map/sources.js';
import type { RouteDocument } from '../../src/core/route.js';
import type { FlyoverSnapshot } from '../../src/flyover/types.js';
import type { MapViewer, ViewerState } from '../../src/map/viewer.js';

/** The part of a viewer the interface talks to, with the calls recorded. */
function fakeViewer(initial: Partial<ViewerState> = {}, options: { fit?: boolean; northUp?: boolean; sources?: SourcesConfig } = {}) {
  let state: ViewerState = { basemap: 'topo', mode: '3d', theme: 'light', terrain: 'ok', ready: true, ...initial };
  const listeners = new Set<(s: ViewerState) => void>();
  const viewer = {
    getState: () => ({ ...state }),
    getSources: () => options.sources ?? DEFAULT_SOURCES,
    on: vi.fn((_event: string, fn: (s: ViewerState) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }),
    setMode: vi.fn(),
    setBasemap: vi.fn(),
    ...(options.fit ? { fitRoute: vi.fn() } : {}),
    ...(options.northUp ? { setNorthUp: vi.fn() } : {}),
  };
  return {
    viewer: viewer as unknown as MapViewer & { fitRoute?: () => void },
    raw: viewer,
    listeners,
    push(patch: Partial<ViewerState>) {
      state = { ...state, ...patch };
      for (const l of [...listeners]) l({ ...state });
    },
  };
}

function mount(initial: Partial<ViewerState> = {}, opts: { controls?: boolean; fit?: boolean; fullscreen?: boolean; credits?: boolean; northUp?: boolean; strings?: typeof nb; sources?: SourcesConfig } = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const fake = fakeViewer(initial, opts);
  const ui = uiOptions(opts.controls ?? true, {
    ...(opts.fullscreen === undefined ? {} : { fullscreen: opts.fullscreen }),
    ...(opts.credits === undefined ? {} : { credits: opts.credits }),
  });
  const unmount = mountUi(fake.viewer, element, opts.strings ?? nb, ui.options);
  const q = <T extends Element>(sel: string) => element.querySelector(sel) as T;
  const qa = <T extends Element>(sel: string) => [...element.querySelectorAll(sel)] as T[];
  return { element, unmount, q, qa, ui, ...fake };
}

const railButtons = (m: ReturnType<typeof mount>) => m.qa<HTMLButtonElement>('.kart3d-rail button');

describe('mountUi: credits', () => {
  it('draws «© Kartverket» and the terrain credit with its label, as links that open safely', () => {
    const { q } = mount();
    expect(q('.kart3d-credits').textContent).toBe('© Kartverket | Terreng: Mapterhorn, © Kartverket');
    const links = [...q('.kart3d-credits').querySelectorAll('a')] as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://www.kartverket.no/', 'https://mapterhorn.com/attribution']);
    for (const a of links) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toBe('noopener noreferrer');
    }
  });

  it('uses the host\'s language for the label', () => {
    const { q } = mount({}, { strings: en });
    expect(q('.kart3d-credits').textContent).toContain('Terrain: Mapterhorn');
  });

  it('shows a translated label as text: markup and an ampersand in it never become elements', () => {
    const label = '<img src=x onerror="document.title=1"> & <b>Terreng</b>';
    const { q, qa } = mount({}, { strings: { ...nb, terrainCreditLabel: label } });
    expect(q('.kart3d-credits').textContent).toBe(`© Kartverket | ${label}: Mapterhorn, © Kartverket`);
    expect(qa('.kart3d-credits img, .kart3d-credits b')).toEqual([]);
    expect(qa('.kart3d-credits a')).toHaveLength(2);
  });

  it('is drawn with controls: false too, and there is no rail and no dock then', () => {
    const { q } = mount({}, { controls: false });
    expect(q('.kart3d-credits').textContent).toContain('© Kartverket');
    expect(q('.kart3d-rail')).toBeNull();
    expect(q('.kart3d-dock')).toBeNull();
  });

  it('is drawn again when the basemap changes and its credit differs', () => {
    const sources: SourcesConfig = {
      basemaps: {
        a: { tiles: 'x', tileSize: 256, maxzoom: 10, attribution: 'Credit A' },
        b: { tiles: 'y', tileSize: 256, maxzoom: 10, attribution: 'Credit B' },
      },
      terrain: DEFAULT_SOURCES.terrain,
    };
    const { q, push } = mount({ basemap: 'a' }, { sources });
    expect(q('.kart3d-credits').textContent).toContain('Credit A');
    push({ basemap: 'b' });
    expect(q('.kart3d-credits').textContent).toContain('Credit B');
    expect(q('.kart3d-credits').textContent).not.toContain('Credit A');
  });

  it('is not rebuilt when something else changes', () => {
    const { q, push } = mount();
    const before = q('.kart3d-credits').firstElementChild;
    push({ terrain: 'ok', ready: true, mode: '2d' });
    expect(q('.kart3d-credits').firstElementChild).toBe(before);
  });

  it('draws one credits line by default, and none for a host that passed credits: false', () => {
    expect(mount().qa('.kart3d-credits')).toHaveLength(1);
    expect(mount({}, { credits: true }).qa('.kart3d-credits')).toHaveLength(1);
    const off = mount({}, { credits: false });
    expect(off.qa('.kart3d-credits')).toHaveLength(0);
    off.push({ basemap: 'toporaster' }); // a basemap change with no line to draw it on does not throw
    expect(off.qa('.kart3d-credits')).toHaveLength(0);
  });

  it('keeps the help working without the credits line: its map data still list the credits', () => {
    const off = mount({}, { credits: false });
    off.q<HTMLButtonElement>('.kart3d-rail button[aria-label="Hjelp"]').click();
    expect(off.q('.kart3d-help').textContent).toContain('© Kartverket');
    expect(off.qa('.kart3d-credits')).toHaveLength(0);
  });
});

describe('mountUi: the rail', () => {
  it('has the map layers, 2D/3D, the compass and zoom, and «Vis hele ruta» only for a viewer that can fit a route', () => {
    const names = (m: ReturnType<typeof mount>) => railButtons(m).map((b) => b.getAttribute('aria-label'));
    expect(names(mount())).toEqual(['Kartlag', 'Visning: 3D', 'Nord opp', 'Zoom inn', 'Zoom ut', 'Fullskjerm', 'Hjelp']);
    expect(names(mount({}, { fit: true }))).toEqual(['Kartlag', 'Visning: 3D', 'Vis hele ruta', 'Nord opp', 'Zoom inn', 'Zoom ut', 'Fullskjerm', 'Hjelp']);
    expect(names(mount({}, { strings: en, fit: true }))).toEqual(['Map layer', 'View: 3D', 'Show whole route', 'North up', 'Zoom in', 'Zoom out', 'Full screen', 'Help']);
  });

  it('has no map layers button where there is one basemap only: a list of one is no choice (a host that draws its own map)', () => {
    const one: SourcesConfig = { basemaps: { own: { tiles: 'https://host.example/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 14, attribution: 'Host' } }, terrain: DEFAULT_SOURCES.terrain };
    const m = mount({ basemap: 'own' }, { fit: true, sources: one });
    expect(railButtons(m).map((b) => b.getAttribute('aria-label'))).toEqual(['Visning: 3D', 'Vis hele ruta', 'Nord opp', 'Zoom inn', 'Zoom ut', 'Fullskjerm', 'Hjelp']);
    expect(m.q('.kart3d-layers')).toBeNull();
    // Nothing else leans on the button: a state change is drawn, and unmounting is clean (the L key is in test/ui/mountHelp.test.ts).
    m.push({ mode: '2d' });
    m.unmount();
    expect(m.q('.kart3d-rail')).toBeNull();
  });

  it('has no full-screen button when the fullscreen option is off', () => {
    const m = mount({}, { fit: true, fullscreen: false });
    expect(railButtons(m).map((b) => b.getAttribute('aria-label'))).toEqual(['Kartlag', 'Visning: 3D', 'Vis hele ruta', 'Nord opp', 'Zoom inn', 'Zoom ut', 'Hjelp']);
    expect(m.q('.kart3d-fullscreen')).toBeNull();
  });

  it('is a labelled group, at the inline end of the top zone, beside the card slot and the status line', () => {
    const { q } = mount();
    expect(q('.kart3d-rail').getAttribute('role')).toBe('group');
    expect(q('.kart3d-rail').getAttribute('aria-label')).toBe('Kartkontroller');
    expect([...q('.kart3d-top').children].map((c) => c.className.split(' ')[0])).toEqual(['kart3d-top-main', 'kart3d-rail']);
    expect([...q('.kart3d-top-main').children].map((c) => c.className.split(' ')[0])).toEqual(['kart3d-card-slot', 'kart3d-status']);
  });

  it('gives every button a name and a tooltip, with icons built as SVG', () => {
    const m = mount({}, { fit: true });
    for (const b of railButtons(m)) {
      expect(b.getAttribute('aria-label'), b.className).toBeTruthy();
      expect(b.title).toBe(b.getAttribute('aria-label'));
      expect(b.type).toBe('button');
    }
    for (const svg of m.qa<SVGElement>('.kart3d-rail svg')) {
      expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
    // The 2D/3D button has its word instead of an icon; the others have an icon each.
    expect(m.q('.kart3d-mode svg')).toBeNull();
    expect(m.q('.kart3d-mode').textContent).toBe('3D');
    expect(m.qa('.kart3d-rail button svg')).toHaveLength(railButtons(m).length - 1);
  });

  it('opens the list of basemaps from the layers button: by their names, the current one marked, a choice asks the viewer', () => {
    const m = mount({ basemap: 'toporaster' });
    const layers = m.q<HTMLButtonElement>('.kart3d-layers');
    expect(layers.getAttribute('aria-haspopup')).toBe('menu');
    expect(layers.getAttribute('aria-expanded')).toBe('false');
    layers.click();
    expect(layers.getAttribute('aria-expanded')).toBe('true');
    const menu = m.qa<HTMLElement>('.kart3d-popover').find((p) => p.getAttribute('aria-label') === nb.basemapLabel) as HTMLElement;
    expect(menu.hidden).toBe(false);
    const items = [...menu.querySelectorAll('button')];
    expect(items.map((i) => [i.dataset.value, i.textContent, i.getAttribute('aria-checked')])).toEqual([
      ['topo', 'Kart', 'false'],
      ['toporaster', 'Turkart', 'true'],
      ['topograatone', 'Gråtone', 'false'],
    ]);
    items[2]?.click();
    expect(m.raw.setBasemap).toHaveBeenCalledWith('topograatone');
    expect(menu.hidden).toBe(true);
    expect(layers.getAttribute('aria-expanded')).toBe('false');
    // The list follows the state.
    m.push({ basemap: 'topograatone' });
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
  });

  it('has 2D/3D as one toggle: pressed in 3D, a press asks for the other mode', () => {
    const m = mount({ mode: '3d' });
    const mode = m.q<HTMLButtonElement>('.kart3d-mode');
    expect(m.qa('.kart3d-mode')).toHaveLength(1);
    expect(mode.getAttribute('aria-label')).toContain(nb.modeLabel);
    expect(mode.getAttribute('aria-pressed')).toBe('true');
    mode.click();
    expect(m.raw.setMode).toHaveBeenLastCalledWith('2d');
    m.push({ mode: '2d' });
    expect(mode.getAttribute('aria-pressed')).toBe('false');
    mode.click();
    expect(m.raw.setMode).toHaveBeenLastCalledWith('3d');
  });

  it('does not show 3D as on when the terrain is unavailable (the map is flat), and a press asks for 3D again', () => {
    const m = mount({ mode: '2d', terrain: 'unavailable' });
    const mode = m.q<HTMLButtonElement>('.kart3d-mode');
    expect(mode.getAttribute('aria-pressed')).toBe('false');
    expect(mode.disabled).toBe(false);
    mode.click();
    expect(m.raw.setMode).toHaveBeenCalledWith('3d');
  });

  it('calls fitRoute from «Vis hele ruta»', () => {
    const m = mount({}, { fit: true });
    m.q<HTMLButtonElement>('.kart3d-fit').click();
    expect((m.raw as unknown as { fitRoute: ReturnType<typeof vi.fn> }).fitRoute).toHaveBeenCalledOnce();
  });

  it('turns the compass needle to the bearing at all times (also while it is the flyover that turns the map)', () => {
    const m = mount();
    const needle = m.q<SVGElement>('.kart3d-compass .kart3d-needle');
    expect(needle.style.transform).toBe('rotate(0deg)');
    m.ui.cam.turnTo(90);
    expect(needle.style.transform).toBe('rotate(-90deg)');
    m.ui.cam.turnTo(-20);
    expect(needle.style.transform).toBe('rotate(20deg)');
  });

  it('starts the needle at the bearing the map has', () => {
    const element = document.createElement('div');
    const ui = uiOptions(true);
    ui.cam.turnTo(45);
    mountUi(fakeViewer().viewer, element, nb, ui.options);
    expect((element.querySelector('.kart3d-needle') as SVGElement).style.transform).toBe('rotate(-45deg)');
  });

  it('asks the camera for north up, and for zoom, handing it the event that asked', () => {
    const m = mount();
    m.q<HTMLButtonElement>('.kart3d-compass').click();
    m.q<HTMLButtonElement>('.kart3d-zoom-in').click();
    m.q<HTMLButtonElement>('.kart3d-zoom-out').click();
    expect(m.ui.cam.camera.resetNorth).toHaveBeenCalledOnce();
    expect(m.ui.cam.camera.zoomIn).toHaveBeenCalledOnce();
    expect(m.ui.cam.camera.zoomOut).toHaveBeenCalledOnce();
    expect(m.ui.cam.camera.resetNorth.mock.calls[0]?.[0]).toBeInstanceOf(Event);
  });

  describe('the compass during a flyover (north up in 2D)', () => {
    const flyover = (over: Partial<FlyoverSnapshot> = {}): FlyoverSnapshot => ({
      hasRoute: true, playing: true, following: true, northUp: false, zoomOffset: 0, ended: false, speed: 1, length_m: 5000, duration_s: 40, preset: 'foot', failed: false, ...over,
    });
    const compassOf = (m: ReturnType<typeof mount>) => m.q<HTMLButtonElement>('.kart3d-compass');
    const withFlyover = (over: Partial<FlyoverSnapshot> = {}, mode: '2d' | '3d' = '2d') => {
      const m = mount({ mode, ...({ flyover: flyover(over) } as object) }, { northUp: true });
      return { m, setNorthUp: (m.raw as unknown as { setNorthUp: ReturnType<typeof vi.fn> }).setNorthUp };
    };

    it('a press while a 2D flyover follows switches north up and asks the camera for nothing', () => {
      const { m, setNorthUp } = withFlyover();
      compassOf(m).click();
      expect(setNorthUp).toHaveBeenCalledExactlyOnceWith(true);
      expect(m.ui.cam.camera.resetNorth).not.toHaveBeenCalled();
      m.push({ ...({ flyover: flyover({ northUp: true }) } as object) });
      compassOf(m).click();
      expect(setNorthUp).toHaveBeenLastCalledWith(false);
      expect(m.ui.cam.camera.resetNorth).not.toHaveBeenCalled();
    });

    it('is pressed while north up is on in 2D, and its name says what a press does then', () => {
      const { m } = withFlyover();
      expect(compassOf(m).getAttribute('aria-pressed')).toBe('false');
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassLabel);
      expect(compassOf(m).title).toBe(nb.compassLabel);
      m.push({ ...({ flyover: flyover({ northUp: true }) } as object) });
      expect(compassOf(m).getAttribute('aria-pressed')).toBe('true');
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassTurnLabel);
      expect(compassOf(m).title).toBe(nb.compassTurnLabel);
      m.push({ ...({ flyover: flyover({ northUp: false }) } as object) });
      expect(compassOf(m).getAttribute('aria-pressed')).toBe('false');
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassLabel);
    });

    it('has its names in English too', () => {
      const element = document.createElement('div');
      const ui = uiOptions(true);
      const fake = fakeViewer({ mode: '2d', ...({ flyover: flyover({ northUp: true }) } as object) }, { northUp: true });
      mountUi(fake.viewer, element, en, ui.options);
      expect(element.querySelector('.kart3d-compass')?.getAttribute('aria-label')).toBe('Turn the map with the route');
      fake.push({ ...({ flyover: flyover({ northUp: false }) } as object) });
      expect(element.querySelector('.kart3d-compass')?.getAttribute('aria-label')).toBe('North up');
    });

    it.each([
      ['paused', { playing: false }],
      ['detached', { following: false }],
      ['idle', { playing: false, hasRoute: false }],
    ])('while %s a press is the plain north-up move, with the event that asked', (_name, over) => {
      const { m, setNorthUp } = withFlyover(over);
      compassOf(m).click();
      expect(setNorthUp).not.toHaveBeenCalled();
      expect(m.ui.cam.camera.resetNorth).toHaveBeenCalledOnce();
      expect(m.ui.cam.camera.resetNorth.mock.calls[0]?.[0]).toBeInstanceOf(Event);
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassLabel);
    });

    it('paused (or idle) with north up on in 2D: the button is still pressed (the choice lasts), its name is the plain one, and a press is the plain move', () => {
      const { m, setNorthUp } = withFlyover({ northUp: true, playing: false });
      expect(compassOf(m).getAttribute('aria-pressed')).toBe('true');
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassLabel);
      expect(compassOf(m).title).toBe(nb.compassLabel);
      compassOf(m).click();
      expect(setNorthUp).not.toHaveBeenCalled();
      expect(m.ui.cam.camera.resetNorth).toHaveBeenCalledOnce();
      // Playing again: the same button now switches it back.
      m.push({ ...({ flyover: flyover({ northUp: true, playing: true }) } as object) });
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassTurnLabel);
    });

    it('in a 3D flyover a press is the plain north-up move (which detaches the flyover), never the switch, and the name is the plain one', () => {
      const { m, setNorthUp } = withFlyover({ northUp: true }, '3d');
      expect(compassOf(m).getAttribute('aria-pressed')).toBe('false');
      expect(compassOf(m).getAttribute('aria-label')).toBe(nb.compassLabel);
      compassOf(m).click();
      expect(setNorthUp).not.toHaveBeenCalled();
      expect(m.ui.cam.camera.resetNorth).toHaveBeenCalledOnce();
      expect(m.ui.cam.camera.resetNorth.mock.calls[0]?.[0]).toBeInstanceOf(Event);
    });

    it('a map viewer with no flyover has a plain compass: no pressed state, a press is north up', () => {
      const m = mount({ mode: '2d' });
      expect(compassOf(m).hasAttribute('aria-pressed')).toBe(false);
      compassOf(m).click();
      expect(m.ui.cam.camera.resetNorth).toHaveBeenCalledOnce();
    });
  });

  it('is disabled when there is no map (no WebGL), the list is closed, and nothing is asked', () => {
    const m = mount({}, { fit: true });
    m.q<HTMLButtonElement>('.kart3d-layers').click();
    expect(railButtons(m).every((b) => !b.disabled)).toBe(true);
    m.push({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: nb.webglMissing } });
    // Everything but «Hjelp» and «Fullskjerm»: the help says how the interface works, which it can with no map as well, and full
    // screen is the page's (a viewer in the CSS full screen must always be able to leave it).
    const [help, fullscreen, ...mapButtons] = railButtons(m).reverse();
    expect(mapButtons.every((b) => b.disabled)).toBe(true);
    expect(help?.getAttribute('aria-label')).toBe('Hjelp');
    expect(help?.disabled).toBe(false);
    expect(fullscreen?.getAttribute('aria-label')).toBe('Fullskjerm');
    expect(fullscreen?.disabled).toBe(false);
    expect(m.qa<HTMLElement>('.kart3d-popover').every((p) => p.hidden)).toBe(true);
    for (const b of mapButtons) b.click();
    expect(m.raw.setMode).not.toHaveBeenCalled();
    expect(m.ui.cam.camera.zoomIn).not.toHaveBeenCalled();
  });

  it('stays usable while the graphics context is lost: only the flyover controls are disabled then', () => {
    const m = mount({}, { fit: true });
    m.push({ error: { code: 'webgl_lost', message: nb.webglLost } });
    expect(railButtons(m).every((b) => !b.disabled)).toBe(true);
  });

  it('with controls: false draws none of it, adds no listener of any kind, and there is no zoom or compass', () => {
    const element = document.createElement('div');
    const ui = uiOptions(false);
    const f = fakeViewer();
    // Every place a listener could go: the page, the window, the viewer's element and any node (the prototype covers the nodes made).
    const addDocument = vi.spyOn(document, 'addEventListener');
    const addWindow = vi.spyOn(window, 'addEventListener');
    const addElement = vi.spyOn(element, 'addEventListener');
    const addAny = vi.spyOn(HTMLElement.prototype, 'addEventListener');
    mountUi(f.viewer, element, nb, ui.options);
    expect(element.querySelector('.kart3d-rail')).toBeNull();
    expect(element.querySelector('.kart3d-dock')).toBeNull();
    expect(element.querySelector('.kart3d-compass, .kart3d-zoom, .kart3d-popover, .kart3d-fade')).toBeNull();
    expect(element.querySelector('button')).toBeNull();
    expect(f.listeners.size).toBe(1); // the state, for the credits and the messages
    expect(ui.cam.camera.onBearing).not.toHaveBeenCalled();
    expect(ui.coverage).not.toHaveBeenCalled();
    expect(addDocument).not.toHaveBeenCalled();
    expect(addWindow).not.toHaveBeenCalled();
    expect(addElement).not.toHaveBeenCalled();
    expect(addAny).not.toHaveBeenCalled();
    // The control: the same spy does see the listeners of the interface with controls.
    mount({}, { fit: true });
    expect(addAny).toHaveBeenCalled();
    addDocument.mockRestore();
    addWindow.mockRestore();
    addElement.mockRestore();
    addAny.mockRestore();
  });
});

describe('mountUi: messages', () => {
  const status = (q: <T extends Element>(s: string) => T) => q<HTMLElement>('.kart3d-status');
  const alert = (q: <T extends Element>(s: string) => T) => q<HTMLElement>('.kart3d-alert');

  it('shows nothing when all is well', () => {
    const { q } = mount();
    expect(status(q).hidden).toBe(true);
    expect(alert(q).hidden).toBe(true);
  });

  it('shows a plain terrain-unavailable status, as info', () => {
    const { q } = mount({ mode: '2d', terrain: 'unavailable' });
    expect(status(q).hidden).toBe(false);
    expect(status(q).textContent).toBe(nb.terrainUnavailable);
    expect(status(q).dataset.kind).toBe('info');
    expect(status(q).getAttribute('role')).toBe('status');
  });

  it('says terrain is loading, quietly, as info', () => {
    const { q } = mount({ terrain: 'loading' });
    expect(status(q).textContent).toBe(nb.terrainLoading);
    expect(status(q).dataset.kind).toBe('info');
  });

  it('shows a failing basemap as an error status', () => {
    const { q } = mount({ error: { code: 'tiles_failed', message: nb.tilesFailed } });
    expect(status(q).textContent).toBe(nb.tilesFailed);
    expect(status(q).dataset.kind).toBe('error');
  });

  it('puts the no-WebGL message in the alert, not the status line, with the state\'s text', () => {
    const { q } = mount({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: 'Ingen WebGL' } });
    expect(alert(q).hidden).toBe(false);
    expect(alert(q).textContent).toBe('Ingen WebGL');
    expect(status(q).hidden).toBe(true);
    expect(alert(q).getAttribute('role')).toBe('alert');
  });

  it('clears a message when the state recovers', () => {
    const { q, push } = mount({ error: { code: 'tiles_failed', message: nb.tilesFailed } });
    push({ error: undefined });
    expect(status(q).hidden).toBe(true);
  });

  it('is drawn with controls: false too', () => {
    const { q } = mount({ mode: '2d', terrain: 'unavailable' }, { controls: false });
    expect(status(q).textContent).toBe(nb.terrainUnavailable);
  });

  it('exposes mode and terrain as data attributes on the element', () => {
    const { element, push } = mount();
    expect(element.dataset.kart3dMode).toBe('3d');
    push({ mode: '2d', terrain: 'off' });
    expect(element.dataset.kart3dMode).toBe('2d');
    expect(element.dataset.kart3dTerrain).toBe('off');
  });
});

describe('mountUi: the theme', () => {
  it.each(['light', 'dark'] as const)('puts data-kart3d-theme="%s" on the element from mount, before any state change', (theme) => {
    const { element } = mount({ theme });
    expect(element.dataset.kart3dTheme).toBe(theme);
    expect(element.getAttribute('data-kart3d-theme')).toBe(theme);
  });

  it('follows the state, with controls and without', () => {
    for (const controls of [true, false]) {
      const { element, push } = mount({ theme: 'light' }, { controls });
      push({ theme: 'dark' });
      expect(element.dataset.kart3dTheme).toBe('dark');
      push({ theme: 'light' });
      expect(element.dataset.kart3dTheme).toBe('light');
    }
  });

  it('is there while an error shows, as it is the same for every state', () => {
    const { element, push } = mount({ theme: 'dark' });
    push({ error: { code: 'webgl_missing', message: 'x' }, terrain: 'unavailable' });
    expect(element.dataset.kart3dTheme).toBe('dark');
  });

  it('is removed on unmount, with the other data attributes', () => {
    const { element, unmount } = mount({ theme: 'dark' });
    unmount();
    expect(element.dataset.kart3dTheme).toBeUndefined();
    expect(element.dataset.kart3dMode).toBeUndefined();
    expect(element.dataset.kart3dTerrain).toBeUndefined();
  });

  it('hands the profile the viewer\'s theme refreshes, and lets go of them on unmount', () => {
    const element = document.createElement('div');
    document.body.append(element);
    const { viewer } = fakeViewer();
    const off = vi.fn();
    const onThemeRefresh = vi.fn(() => off);
    const withProfile = Object.assign(viewer, { getProfile: () => ({ status: 'none' }), getFlyover: () => null, seek: vi.fn(), play: vi.fn(), pause: vi.fn(), on: vi.fn(() => () => {}) });
    mountUi(withProfile as unknown as MapViewer, element, nb, uiOptions(true, { onThemeRefresh }).options)();
    expect(onThemeRefresh).toHaveBeenCalledOnce(); // the profile's
    expect(off).toHaveBeenCalledOnce();
  });
});

describe('mountUi: unmount', () => {
  it('removes everything it added, and stops listening', () => {
    const m = mount({}, { fit: true });
    expect(m.element.classList.contains('kart3d-root')).toBe(true);
    expect(m.listeners.size).toBe(1);
    expect(m.ui.cam.listenerCount()).toBe(1);
    m.unmount();
    expect(m.element.children).toHaveLength(0);
    expect(m.element.classList.contains('kart3d-root')).toBe(false);
    expect(m.element.dataset.kart3dMode).toBeUndefined();
    expect(m.listeners.size).toBe(0);
    expect(m.ui.cam.listenerCount()).toBe(0);
  });

  it('takes back what it said it covers', () => {
    const m = mount({}, { fit: true });
    expect(m.ui.hasCoverage()).toBe(true);
    m.unmount();
    expect(m.ui.hasCoverage()).toBe(false);
  });

  it('closes an open list and leaves no listener on the page', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const addWindow = vi.spyOn(window, 'addEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const m = mount({}, { fit: true });
    m.q<HTMLButtonElement>('.kart3d-layers').click();
    const presses = add.mock.calls.filter(([type]) => type === 'pointerdown');
    const resizes = addWindow.mock.calls.filter(([type]) => type === 'resize');
    expect(presses).toHaveLength(1);
    expect(resizes).toHaveLength(1);
    m.unmount();
    // The functions that were added are the ones removed, on the page and on the window.
    expect(remove.mock.calls.filter(([type, fn]) => type === 'pointerdown' && fn === presses[0]?.[1])).toHaveLength(1);
    expect(removeWindow.mock.calls.filter(([type, fn]) => type === 'resize' && fn === resizes[0]?.[1])).toHaveLength(1);
    add.mockRestore();
    remove.mockRestore();
    addWindow.mockRestore();
    removeWindow.mockRestore();
  });

  it('a click on a removed button no longer reaches the viewer or the camera', () => {
    const m = mount({}, { fit: true });
    const buttons = railButtons(m);
    m.unmount();
    for (const b of buttons) b.click();
    expect(m.raw.setMode).not.toHaveBeenCalled();
    expect(m.raw.setBasemap).not.toHaveBeenCalled();
    expect((m.raw as unknown as { fitRoute: ReturnType<typeof vi.fn> }).fitRoute).not.toHaveBeenCalled();
    expect(m.ui.cam.camera.zoomIn).not.toHaveBeenCalled();
    expect(m.ui.cam.camera.resetNorth).not.toHaveBeenCalled();
  });

  it('mounting again after unmounting works and leaves one interface', () => {
    const element = document.createElement('div');
    const a = fakeViewer();
    mountUi(a.viewer, element, nb, uiOptions(true).options)();
    const b = fakeViewer();
    mountUi(b.viewer, element, nb, uiOptions(true).options);
    expect(element.querySelectorAll('.kart3d-ui')).toHaveLength(1);
  });
});

describe('mountUi: the route card', () => {
  /** A route viewer that can change its route and tell the interface, as `RouteViewer` does. */
  function mountCard(options: { controls?: boolean; route?: RouteDocument | null; withRoute?: boolean; routeCard?: boolean } = {}) {
    const element = document.createElement('div');
    document.body.append(element);
    const f = fakeViewer();
    let current: RouteDocument | null = options.route ?? null;
    const listeners = new Set<() => void>();
    const viewer = Object.assign(f.raw, {
      getProfile: () => ({ status: 'none' }),
      getFlyover: () => ({ length_m: 5000 }),
      seek: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
      follow: vi.fn(),
      stop: vi.fn(),
      setSpeed: vi.fn(),
      fitRoute: vi.fn(),
      ...(options.withRoute === false ? {} : { getRoute: () => current }),
    });
    const ui = uiOptions(options.controls ?? true, {
      ...(options.routeCard === undefined ? {} : { routeCard: options.routeCard }),
      onRouteChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    const unmount = mountUi(viewer as unknown as MapViewer, element, nb, ui.options);
    return {
      element,
      ui,
      unmount,
      listeners,
      slot: element.querySelector('.kart3d-card-slot') as HTMLElement,
      setRoute(next: RouteDocument | null) {
        current = next;
        for (const listener of [...listeners]) listener();
      },
    };
  }
  const TRIP: RouteDocument = { version: 1, title: 'Rundtur', segments: [{ coords: [[10, 60, 1], [10.1, 60, 2]] }], stats: { ascent_m: 120 } };

  it('is in the top left slot, with the title and the figures, for a route that has them', () => {
    const m = mountCard({ route: TRIP });
    expect(m.slot.querySelector('.kart3d-card .kart3d-card-title')?.textContent).toBe('Rundtur');
    expect([...m.slot.querySelectorAll('.kart3d-card-value')].map((n) => n.textContent)).toEqual(['5,0 km', '120 m']);
  });

  it('follows setRoute: replaces the card, and removes it for null', () => {
    const m = mountCard();
    expect((m.slot.querySelector('.kart3d-card') as HTMLElement).hidden).toBe(true);
    m.setRoute(TRIP);
    expect((m.slot.querySelector('.kart3d-card') as HTMLElement).hidden).toBe(false);
    m.setRoute({ ...TRIP, title: 'Ny tur' });
    expect(m.slot.querySelector('.kart3d-card-title')?.textContent).toBe('Ny tur');
    m.setRoute(null);
    expect((m.slot.querySelector('.kart3d-card') as HTMLElement).hidden).toBe(true);
    expect(m.slot.querySelector('.kart3d-card-title')).toBeNull();
  });

  it('is not drawn headless (controls: false), and not for a viewer that has no route', () => {
    expect(mountCard({ route: TRIP, controls: false }).slot.childElementCount).toBe(0);
    expect(mountCard({ route: TRIP, withRoute: false }).slot.childElementCount).toBe(0);
  });

  it('is left out when the host turned it off (routeCard: false), with the rail, the dock and the status line still there', () => {
    const m = mountCard({ route: TRIP, routeCard: false });
    expect(m.slot.childElementCount).toBe(0);
    expect(m.element.querySelector('.kart3d-card')).toBeNull();
    expect(m.element.querySelector('.kart3d-rail')).not.toBeNull();
    expect(m.element.querySelector('.kart3d-dock')).not.toBeNull();
    expect(m.element.querySelector('.kart3d-status')).not.toBeNull();
    // It does not listen to the route either: nothing to keep up.
    expect(m.listeners.size).toBe(0);
    m.setRoute({ ...TRIP, title: 'Ny tur' });
    expect(m.slot.childElementCount).toBe(0);
  });

  it('is on when routeCard is true or not given', () => {
    expect(mountCard({ route: TRIP, routeCard: true }).slot.querySelector('.kart3d-card')).not.toBeNull();
    expect(mountCard({ route: TRIP }).slot.querySelector('.kart3d-card')).not.toBeNull();
  });

  it('is counted where the fit leaves room: the part of the map under the slot is covered, down to the card\'s bottom edge', () => {
    const m = mountCard({ route: TRIP });
    const rect = (top: number, bottom: number, width = 300) => ({ top, bottom, left: 0, right: width, width, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    (m.element.querySelector('.kart3d-ui') as HTMLElement).getBoundingClientRect = () => rect(0, 600);
    m.slot.getBoundingClientRect = () => rect(8, 92);
    expect(m.ui.covered()?.top).toBe(92);
    m.slot.getBoundingClientRect = () => rect(0, 0, 0); // no card: nothing covered
    expect(m.ui.covered()?.top).toBe(0);
  });

  it('stops listening and removes the card on unmount', () => {
    const m = mountCard({ route: TRIP });
    expect(m.listeners.size).toBe(1);
    m.unmount();
    expect(m.listeners.size).toBe(0);
    expect(m.element.querySelector('.kart3d-card')).toBeNull();
  });
});

describe('mountUi: the zones (so that nothing in one can overlap another however it wraps)', () => {
  const order = (parent: Element) => [...parent.children].map((c) => c.className.split(' ')[0]);

  /** A route viewer: it can fly, and has a profile. */
  function mountRoute(controls = true) {
    const element = document.createElement('div');
    document.body.append(element);
    const f = fakeViewer();
    const viewer = Object.assign(f.raw, {
      getProfile: () => ({ status: 'none' }),
      getFlyover: () => null,
      seek: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
      follow: vi.fn(),
      stop: vi.fn(),
      setSpeed: vi.fn(),
      fitRoute: vi.fn(),
    });
    const ui = uiOptions(controls);
    mountUi(viewer as unknown as MapViewer, element, nb, ui.options);
    return { element, ui };
  }

  it('the profile is the top of the dock, the flyover\'s row under it, and the dock is above the credits in the bottom zone', () => {
    const { element } = mountRoute();
    const bottom = element.querySelector('.kart3d-bottom') as Element;
    expect(order(bottom)).toEqual(['kart3d-dock', 'kart3d-credits']);
    expect(order(bottom.querySelector('.kart3d-dock') as Element)).toEqual(['kart3d-profile-slot', 'kart3d-flyover']);
    expect(bottom.querySelector('.kart3d-profile-slot .kart3d-profile')).not.toBeNull();
  });

  it('leaves the profile\'s toggle out when the host turned it off, and keeps the profile (the slider) and the flyover row', () => {
    const element = document.createElement('div');
    document.body.append(element);
    const f = fakeViewer();
    const viewer = Object.assign(f.raw, {
      getProfile: () => ({ status: 'none' }),
      getFlyover: () => null,
      seek: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
      follow: vi.fn(),
      stop: vi.fn(),
      setSpeed: vi.fn(),
      fitRoute: vi.fn(),
    });
    mountUi(viewer as unknown as MapViewer, element, nb, uiOptions(true, { profile: false, profileToggle: false }).options);
    expect(element.querySelector('.kart3d-profile-toggle')).toBeNull();
    expect(element.querySelector('.kart3d-profile-slot .kart3d-profile')).not.toBeNull();
    expect(element.querySelector('.kart3d-flyover')).not.toBeNull();
    // The toggle is there by default.
    const other = document.createElement('div');
    document.body.append(other);
    mountUi(viewer as unknown as MapViewer, other, nb, uiOptions(true).options);
    expect(other.querySelector('.kart3d-profile-toggle')).not.toBeNull();
  });

  it('«Følg» is a pill in the top zone, which ends just above the dock, not in the dock', () => {
    const { element } = mountRoute();
    expect(element.querySelector('.kart3d-top > .kart3d-follow')).not.toBeNull();
    expect(element.querySelector('.kart3d-dock .kart3d-follow')).toBeNull();
  });

  it('a viewer without a route has no dock', () => {
    const { q } = mount();
    expect(q('.kart3d-dock')).toBeNull();
    expect(order(q('.kart3d-bottom'))).toEqual(['kart3d-credits']);
  });

  it('with controls: false there is no rail and no dock, and the status line and the credits stay', () => {
    const { q } = mount({}, { controls: false });
    expect(order(q('.kart3d-top'))).toEqual(['kart3d-top-main']);
    expect(order(q('.kart3d-top-main'))).toEqual(['kart3d-card-slot', 'kart3d-status']);
    expect(order(q('.kart3d-bottom'))).toEqual(['kart3d-credits']);
  });

  it('says what it covers: the dock and credits at the bottom, the rail at the side it is on, the card slot at the top', () => {
    const m = mount({}, { fit: true });
    const rect = (x: number, y: number, w: number, h: number): DOMRect => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) });
    const ui = m.q<HTMLElement>('.kart3d-ui');
    ui.getBoundingClientRect = () => rect(0, 0, 390, 844);
    m.q<HTMLElement>('.kart3d-bottom').getBoundingClientRect = () => rect(0, 660, 390, 184);
    m.q<HTMLElement>('.kart3d-rail').getBoundingClientRect = () => rect(334, 8, 48, 300);
    expect(m.ui.covered()).toEqual({ top: 0, right: 56, bottom: 184, left: 0 });
    // A card in its slot covers a band at the top; the rail moved to the other side (a right-to-left page) covers the left.
    m.q<HTMLElement>('.kart3d-card-slot').getBoundingClientRect = () => rect(8, 8, 200, 64);
    m.q<HTMLElement>('.kart3d-rail').getBoundingClientRect = () => rect(8, 8, 48, 300);
    expect(m.ui.covered()).toEqual({ top: 72, right: 0, bottom: 184, left: 56 });
  });
});

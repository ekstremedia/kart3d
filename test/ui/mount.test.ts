// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { en, nb } from '../../src/ui/strings.js';
import type { SourcesConfig } from '../../src/map/sources.js';
import type { MapViewer, ViewerState } from '../../src/map/viewer.js';

/** The part of a viewer the interface talks to, with the calls recorded. */
function fakeViewer(initial: Partial<ViewerState> = {}, options: { fit?: boolean; sources?: SourcesConfig } = {}) {
  let state: ViewerState = { basemap: 'topo', mode: '3d', terrain: 'ok', ready: true, ...initial };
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

function mount(initial: Partial<ViewerState> = {}, opts: { controls?: boolean; fit?: boolean; strings?: typeof nb; sources?: SourcesConfig } = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const fake = fakeViewer(initial, opts);
  const unmount = mountUi(fake.viewer, element, opts.strings ?? nb, { controls: opts.controls ?? true });
  const q = <T extends Element>(sel: string) => element.querySelector(sel) as T;
  return { element, unmount, q, ...fake };
}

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

  it('is drawn with controls: false too, and there is no toolbar then', () => {
    const { q } = mount({}, { controls: false });
    expect(q('.kart3d-credits').textContent).toContain('© Kartverket');
    expect(q('.kart3d-toolbar')).toBeNull();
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
});

describe('mountUi: toolbar', () => {
  it('lists the basemaps by their names and selects the current one', () => {
    const { q } = mount({ basemap: 'toporaster' });
    const select = q<HTMLSelectElement>('.kart3d-select');
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([
      ['topo', 'Kart'],
      ['toporaster', 'Turkart'],
      ['topograatone', 'Gråtone'],
    ]);
    expect(select.value).toBe('toporaster');
    expect(select.getAttribute('aria-label')).toBe(nb.basemapLabel);
  });

  it('asks the viewer when the user changes basemap or mode', () => {
    const { q, raw } = mount();
    const select = q<HTMLSelectElement>('.kart3d-select');
    select.value = 'topograatone';
    select.dispatchEvent(new Event('change'));
    expect(raw.setBasemap).toHaveBeenCalledWith('topograatone');
    const [b2d, b3d] = [...element(q).querySelectorAll('.kart3d-segmented button')] as HTMLButtonElement[];
    b2d?.click();
    expect(raw.setMode).toHaveBeenCalledWith('2d');
    b3d?.click();
    expect(raw.setMode).toHaveBeenCalledWith('3d');
  });

  it('marks the current mode as pressed and follows the state', () => {
    const { q, push } = mount({ mode: '3d' });
    const pressed = () => [...q('.kart3d-segmented').querySelectorAll('button')].map((b) => `${b.textContent}:${b.getAttribute('aria-pressed')}`);
    expect(pressed()).toEqual(['2D:false', '3D:true']);
    push({ mode: '2d' });
    expect(pressed()).toEqual(['2D:true', '3D:false']);
  });

  it('has «Vis hele ruta» only for a viewer that can fit a route, and it calls fitRoute', () => {
    expect(mount().q('.kart3d-fit')).toBeNull();
    const m = mount({}, { fit: true });
    expect(m.q('.kart3d-fit').textContent).toBe('Vis hele ruta');
    m.q<HTMLButtonElement>('.kart3d-fit').click();
    expect((m.raw as unknown as { fitRoute: ReturnType<typeof vi.fn> }).fitRoute).toHaveBeenCalledOnce();
  });

  it('is disabled when there is no map (no WebGL)', () => {
    const m = mount({}, { fit: true });
    const disabled = () => [...m.element.querySelectorAll('select, button')].map((e) => (e as HTMLButtonElement).disabled);
    expect(disabled().every((d) => !d)).toBe(true);
    m.push({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: nb.webglMissing } });
    expect(disabled().every(Boolean)).toBe(true);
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

  it('exposes mode and terrain as data attributes on the element', () => {
    const { element, push } = mount();
    expect(element.dataset.kart3dMode).toBe('3d');
    push({ mode: '2d', terrain: 'off' });
    expect(element.dataset.kart3dMode).toBe('2d');
    expect(element.dataset.kart3dTerrain).toBe('off');
  });
});

describe('mountUi: unmount', () => {
  it('removes everything it added, and stops listening', () => {
    const m = mount({}, { fit: true });
    expect(m.element.classList.contains('kart3d-root')).toBe(true);
    expect(m.listeners.size).toBe(1);
    m.unmount();
    expect(m.element.children).toHaveLength(0);
    expect(m.element.classList.contains('kart3d-root')).toBe(false);
    expect(m.element.dataset.kart3dMode).toBeUndefined();
    expect(m.listeners.size).toBe(0);
  });

  it('a click on a removed button no longer reaches the viewer', () => {
    const m = mount({}, { fit: true });
    const buttons = [...m.element.querySelectorAll('button')] as HTMLButtonElement[];
    const select = m.q<HTMLSelectElement>('.kart3d-select');
    m.unmount();
    for (const b of buttons) b.click();
    select.dispatchEvent(new Event('change'));
    expect(m.raw.setMode).not.toHaveBeenCalled();
    expect(m.raw.setBasemap).not.toHaveBeenCalled();
    expect((m.raw as unknown as { fitRoute: ReturnType<typeof vi.fn> }).fitRoute).not.toHaveBeenCalled();
  });

  it('mounting again after unmounting works and leaves one interface', () => {
    const element = document.createElement('div');
    const a = fakeViewer();
    mountUi(a.viewer, element, nb, { controls: true })();
    const b = fakeViewer();
    mountUi(b.viewer, element, nb, { controls: true });
    expect(element.querySelectorAll('.kart3d-ui')).toHaveLength(1);
  });
});

describe('mountUi: the two stacks (so a wrapped toolbar or wrapped credits never overlap their neighbour)', () => {
  const order = (parent: Element) => [...parent.children].map((c) => c.className.split(' ')[0]);

  it('the toolbar and the status line are in one top stack, toolbar first', () => {
    const { q } = mount();
    expect(order(q('.kart3d-top'))).toEqual(['kart3d-toolbar', 'kart3d-status']);
  });

  it('the profile is above the credits in the bottom stack', () => {
    const element = document.createElement('div');
    document.body.append(element);
    const f = fakeViewer();
    const viewer = Object.assign(f.raw, {
      getProfile: () => ({ status: 'none' }),
      getFlyover: () => null,
      seek: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
    });
    mountUi(viewer as unknown as MapViewer, element, nb, { controls: true });
    const bottom = element.querySelector('.kart3d-bottom') as Element;
    expect(order(bottom)).toEqual(['kart3d-profile-slot', 'kart3d-credits']);
    expect(bottom.querySelector('.kart3d-profile-slot .kart3d-profile')).not.toBeNull();
  });

  it('with controls: false there is no toolbar and the status line stays', () => {
    const { q } = mount({}, { controls: false });
    expect(order(q('.kart3d-top'))).toEqual(['kart3d-status']);
  });
});

function element(q: <T extends Element>(s: string) => T): Element {
  return q('.kart3d-ui');
}

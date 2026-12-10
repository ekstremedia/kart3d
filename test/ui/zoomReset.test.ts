// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { en, nb } from '../../src/ui/strings.js';
import { uiOptions } from '../helpers/uiOptions.js';
import type { FlyoverSnapshot } from '../../src/flyover/types.js';
import type { MapViewer, ViewerState } from '../../src/map/viewer.js';

const flyover = (over: Partial<FlyoverSnapshot> = {}): FlyoverSnapshot => ({
  hasRoute: true, playing: true, following: true, northUp: false, zoomOffset: 0, ended: false, speed: 1, length_m: 5000, duration_s: 40, preset: 'foot', failed: false, ...over,
});

function mount(options: { route?: boolean; flyover?: FlyoverSnapshot; strings?: typeof nb; error?: ViewerState['error'] } = {}) {
  let state = { basemap: 'topo', mode: '3d', theme: 'light', terrain: 'ok', ready: true, ...(options.error ? { error: options.error } : {}), ...(options.flyover ? { flyover: options.flyover } : {}) } as ViewerState;
  const listeners = new Set<(s: ViewerState) => void>();
  const setFollowZoom = vi.fn();
  const viewer = {
    getState: () => ({ ...state }),
    getSources: () => DEFAULT_SOURCES,
    on: vi.fn((_event: string, fn: (s: ViewerState) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }),
    setMode: vi.fn(),
    setBasemap: vi.fn(),
    ...(options.route ? { fitRoute: vi.fn(), setNorthUp: vi.fn(), setFollowZoom } : {}),
  };
  const element = document.createElement('div');
  document.body.append(element);
  mountUi(viewer as unknown as MapViewer, element, options.strings ?? nb, uiOptions(true).options);
  return {
    element,
    setFollowZoom,
    reset: () => element.querySelector<HTMLButtonElement>('.kart3d-zoom-reset'),
    rail: () => [...element.querySelectorAll<HTMLButtonElement>('.kart3d-rail button')],
    push(patch: Record<string, unknown>) {
      state = { ...state, ...patch } as ViewerState;
      for (const listener of [...listeners]) listener({ ...state });
    },
  };
}

describe('the rail\'s reset of the camera distance', () => {
  it('is not there on a map viewer, which has no flyover', () => {
    expect(mount().reset()).toBeNull();
  });

  it('is hidden while the distance is the preset\'s own, and while there is no flyover state', () => {
    const m = mount({ route: true, flyover: flyover() });
    expect(m.reset()?.hidden).toBe(true);
    m.push({ flyover: undefined });
    expect(m.reset()?.hidden).toBe(true);
  });

  it.each([1, -2, 0.5])('is shown while the distance is %s levels from the preset\'s, and hidden again when it is back', (zoomOffset) => {
    const m = mount({ route: true, flyover: flyover() });
    m.push({ flyover: flyover({ zoomOffset }) });
    expect(m.reset()?.hidden).toBe(false);
    m.push({ flyover: flyover({ zoomOffset: 0 }) });
    expect(m.reset()?.hidden).toBe(true);
  });

  it('is shown whether or not the flyover plays or follows: the distance lasts', () => {
    const m = mount({ route: true, flyover: flyover({ zoomOffset: 1, playing: false, following: false }) });
    expect(m.reset()?.hidden).toBe(false);
  });

  it('puts the distance back with setFollowZoom(0) when pressed', () => {
    const m = mount({ route: true, flyover: flyover({ zoomOffset: 2 }) });
    m.reset()?.click();
    expect(m.setFollowZoom).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('is the rail\'s last button, so showing or hiding it moves none above it', () => {
    const m = mount({ route: true, flyover: flyover() });
    const before = m.rail();
    expect(before.at(-1)).toBe(m.reset());
    const others = before.slice(0, -1);
    m.push({ flyover: flyover({ zoomOffset: 1 }) });
    expect(m.rail().slice(0, -1)).toEqual(others);
    expect(m.rail().at(-1)).toBe(m.reset());
    m.push({ flyover: flyover({ zoomOffset: 0 }) });
    expect(m.rail().slice(0, -1)).toEqual(others);
  });

  it('is not one of the zoom buttons the stylesheet hides on a touch screen, and has a name in both languages', () => {
    const m = mount({ route: true, flyover: flyover({ zoomOffset: 1 }) });
    expect(m.reset()?.classList.contains('kart3d-zoom')).toBe(false);
    expect(m.reset()?.getAttribute('aria-label')).toBe(nb.zoomReset);
    expect(m.reset()?.title).toBe(nb.zoomReset);
    const english = mount({ route: true, flyover: flyover({ zoomOffset: 1 }), strings: en });
    expect(english.reset()?.getAttribute('aria-label')).toBe('Reset camera distance');
    expect(nb.zoomReset).toBe('Tilbakestill kameraavstand');
  });

  it('is disabled with no map, like the rest of the rail', () => {
    const m = mount({ route: true, flyover: flyover({ zoomOffset: 1 }), error: { code: 'webgl_missing', message: 'x' } });
    expect(m.reset()?.disabled).toBe(true);
  });
});

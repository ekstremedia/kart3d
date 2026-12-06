// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import type { MapColors, Theme } from '../../src/map/mapTheme.js';

// The legend reads the colours from the same place the map's route layers do (`readMapColors(element, theme)`, which the real
// deps hand to the viewer): a host's `--kart3d-route` or `--kart3d-walked` shows in the swatches. Here that reading is replaced
// by one that answers with a host's colours, to see that the help asks it for the viewer's own element and its theme on screen.
const read = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/colors.js', () => ({ readMapColors: read }));

const { mountUi } = await import('../../src/ui/mount.js');
const { DEFAULT_SOURCES } = await import('../../src/map/sources.js');
const { nb } = await import('../../src/ui/strings.js');
const { uiOptions } = await import('../helpers/uiOptions.js');

const host = (theme: Theme): MapColors => ({ ...MAP_COLOR_DEFAULTS[theme], route: 'rgb(10, 20, 30)', walked: 'rgba(40, 50, 60, 0.5)' });

afterEach(() => {
  read.mockReset();
  document.body.replaceChildren();
});

describe('the legend and a host\'s colours', () => {
  it('shows the host\'s route and walked colours, read from the viewer\'s element for the theme on screen', () => {
    read.mockImplementation((_element: Element, theme: Theme) => host(theme));
    let theme: Theme = 'light';
    const listeners = new Set<() => void>();
    const viewer = {
      getState: () => ({ basemap: 'topo', mode: '3d', theme, terrain: 'ok', ready: true }),
      getSources: () => DEFAULT_SOURCES,
      on: () => () => {},
      setMode: vi.fn(),
      setBasemap: vi.fn(),
      fitRoute: vi.fn(),
      // A route viewer: its flyover is what the walked line and the position dot are for.
      play: vi.fn(),
      pause: vi.fn(),
      stop: vi.fn(),
      setSpeed: vi.fn(),
      getFlyover: () => null,
      getRoute: () => ({ title: 'A walk', stats: {} }), // a route is shown: that is when the legend is there
    };
    const element = document.createElement('div');
    document.body.append(element);
    const { options } = uiOptions(true, {
      onThemeRefresh: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    mountUi(viewer as never, element, nb, options);
    const swatch = (kind: string) => (element.querySelector(`.kart3d-swatch-${kind}`) as HTMLElement).style.getPropertyValue('--k3d-swatch');

    (element.querySelector('.kart3d-help-button') as HTMLButtonElement).click();
    expect(read).toHaveBeenCalledWith(element, 'light');
    expect(swatch('route')).toBe('rgb(10, 20, 30)');
    expect(swatch('walked')).toBe('rgba(40, 50, 60, 0.5)');
    expect(swatch('start')).toBe(MAP_COLOR_DEFAULTS.light.start);

    theme = 'dark';
    for (const listener of listeners) listener();
    expect(read).toHaveBeenLastCalledWith(element, 'dark');
    expect(swatch('route')).toBe('rgb(10, 20, 30)');
    expect(swatch('position')).toBe(MAP_COLOR_DEFAULTS.dark.position);
  });
});

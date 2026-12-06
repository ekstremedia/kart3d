// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { readMapColors, toRgb } from '../../src/ui/colors.js';
import type { ColorContext } from '../../src/ui/colors.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';

/**
 * A canvas context that behaves like the browser's for what the conversion uses: a colour it cannot parse is ignored and
 * `fillStyle` keeps what it had; one it can parse is drawn into one pixel and read back. It knows `#rrggbb`, `rgb()`,
 * `rgba()` and, to stand in for a colour space the page's JS cannot compute, `oklch(0.8 0.09 288)` (186, 181, 245 in Chrome)
 * and `color-mix(in oklab, #1f2430 86%, transparent)` (31, 36, 48 at alpha 0.86, as Chrome reads it back).
 */
function fakeContext(): ColorContext {
  const known = new Map<string, [number, number, number, number]>([
    ['oklch(0.8 0.09 288)', [186, 181, 245, 255]],
    ['color-mix(in oklab, #1f2430 86%, transparent)', [31, 36, 48, 219]],
  ]);
  const parse = (text: string): [number, number, number, number] | null => {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text);
    if (hex) return [parseInt(hex[1] as string, 16), parseInt(hex[2] as string, 16), parseInt(hex[3] as string, 16), 255];
    const rgb = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/.exec(text);
    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), Math.round(Number(rgb[4] ?? 1) * 255)];
    return known.get(text) ?? null;
  };
  let current: [number, number, number, number] = [0, 0, 0, 255];
  let text = '#000000';
  let pixel: [number, number, number, number] = [0, 0, 0, 0];
  return {
    get fillStyle() {
      return text;
    },
    set fillStyle(value: unknown) {
      const parsed = parse(String(value));
      if (!parsed) return; // ignored, as the browser does
      current = parsed;
      text = String(value);
    },
    clearRect() {
      pixel = [0, 0, 0, 0];
    },
    fillRect() {
      pixel = current;
    },
    getImageData() {
      return { data: pixel };
    },
  };
}

describe('toRgb: any CSS colour as something MapLibre parses', () => {
  const context = fakeContext();
  it.each([
    ['#e63946', 'rgb(230, 57, 70)'],
    ['rgb(1, 2, 3)', 'rgb(1, 2, 3)'],
    ['oklch(0.8 0.09 288)', 'rgb(186, 181, 245)'],
    ['  #000000  ', 'rgb(0, 0, 0)'],
    ['#ffffff', 'rgb(255, 255, 255)'],
  ])('%s becomes %s', (value, expected) => {
    expect(toRgb(value, context)).toBe(expected);
  });

  it('keeps the transparency as an rgba() alpha (color-mix() is not in MapLibre)', () => {
    expect(toRgb('color-mix(in oklab, #1f2430 86%, transparent)', context)).toBe('rgba(31, 36, 48, 0.859)');
  });

  it.each(['', '   ', 'not a colour', 'var(--missing)', '#12'])('is null for %j, and never throws', (value) => {
    expect(toRgb(value, context)).toBeNull();
  });

  it('is null where there is no canvas', () => {
    expect(toRgb('#ffffff', null)).toBeNull();
  });

  it('is null, not a throw, when the canvas fails', () => {
    const broken: ColorContext = {
      get fillStyle(): unknown {
        throw new Error('no canvas');
      },
      set fillStyle(_value: unknown) {},
      clearRect() {},
      fillRect() {},
      getImageData() {
        return { data: [] };
      },
    };
    expect(toRgb('#ffffff', broken)).toBeNull();
  });
});

describe('readMapColors: the route and the walked line from the element', () => {
  const context = fakeContext();
  const on = (vars: Record<string, string>): HTMLElement => {
    const element = document.createElement('div');
    document.body.append(element);
    for (const [name, value] of Object.entries(vars)) element.style.setProperty(name, value);
    return element;
  };

  it.each(['light', 'dark'] as const)('is the %s theme\'s defaults when the host set nothing', (theme) => {
    expect(readMapColors(on({}), theme, context)).toEqual(MAP_COLOR_DEFAULTS[theme]);
  });

  it('reads --kart3d-route and --kart3d-walked, converted', () => {
    const colors = readMapColors(on({ '--kart3d-route': 'oklch(0.8 0.09 288)', '--kart3d-walked': 'rgb(1, 2, 3)' }), 'light', context);
    expect(colors).toEqual({ ...MAP_COLOR_DEFAULTS.light, route: 'rgb(186, 181, 245)', walked: 'rgb(1, 2, 3)' }); // the rest is the theme's, not the host's
  });

  it('walks in the accent when --kart3d-walked is not set', () => {
    const colors = readMapColors(on({ '--kart3d-accent': 'oklch(0.8 0.09 288)' }), 'dark', context);
    expect(colors.walked).toBe('rgb(186, 181, 245)');
    expect(colors.route).toBe(MAP_COLOR_DEFAULTS.dark.route);
  });

  it('--kart3d-walked wins over the accent', () => {
    expect(readMapColors(on({ '--kart3d-accent': '#111111', '--kart3d-walked': '#222222' }), 'light', context).walked).toBe('rgb(34, 34, 34)');
  });

  it('a colour the browser cannot parse gives way to the next one and in the end to the default, and throws nothing', () => {
    const element = on({ '--kart3d-route': 'banana', '--kart3d-walked': 'var(--nope)', '--kart3d-accent': 'also not a colour' });
    expect(readMapColors(element, 'dark', context)).toEqual(MAP_COLOR_DEFAULTS.dark);
    expect(readMapColors(on({ '--kart3d-walked': 'banana', '--kart3d-accent': '#333333' }), 'light', context).walked).toBe('rgb(51, 51, 51)');
  });

  it('with no canvas gives the defaults', () => {
    expect(readMapColors(on({ '--kart3d-route': '#123456' }), 'light', null)).toEqual(MAP_COLOR_DEFAULTS.light);
  });
});

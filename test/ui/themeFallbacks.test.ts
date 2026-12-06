import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { THEME_FALLBACKS } from '../../src/ui/profileDraw.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';

// The stylesheet's defaults are the single description of the interface's colours, per theme. Two other places carry a copy
// because they cannot use CSS: the profile canvas (THEME_FALLBACKS) and the map's route and walked line (MAP_COLOR_DEFAULTS).
// They must stay the same as the stylesheet in both themes.
const css = readFileSync(fileURLToPath(new URL('../../src/ui/kart3d.css', import.meta.url)), 'utf8');
const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** The internal defaults (--k3d-*) declared in the rules `selector { ... }`, as name -> value. */
function block(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  const start = `\n${selector} {`;
  let rules = 0;
  for (let at = withoutComments.indexOf(start); at >= 0; at = withoutComments.indexOf(start, at + 1)) {
    rules++;
    const body = withoutComments.slice(withoutComments.indexOf('{', at) + 1, withoutComments.indexOf('}', at));
    for (const declaration of body.split(';')) {
      const colon = declaration.indexOf(':');
      if (colon > 0 && declaration.trim().startsWith('--k3d-')) out[declaration.slice(0, colon).trim()] = declaration.slice(colon + 1).trim();
    }
  }
  expect(rules, `a rule for ${selector}`).toBeGreaterThan(0);
  return out;
}

/** `transparent`, `currentColor` and the CSS named colours (CSS Color Level 4). */
const COLOUR_KEYWORDS = new Set(
  (
    'transparent currentcolor aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue ' +
    'cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue ' +
    'darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green ' +
    'greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey ' +
    'lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid ' +
    'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange ' +
    'orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
    'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
  ).split(' '),
);

const DEFAULTS = {
  light: block('.kart3d-root'),
  dark: block(".kart3d-root[data-kart3d-theme='dark']"),
} as const;

describe.each(['light', 'dark'] as const)('the %s theme: the canvas and the map have the stylesheet\'s defaults', (theme) => {
  it.each(['accent', 'fg', 'muted', 'border', 'bg'] as const)('the profile canvas\'s %s', (name) => {
    expect(THEME_FALLBACKS[theme][name]).toBe(DEFAULTS[theme][`--k3d-${name}`]);
  });

  it('the walked line is the accent, and the route has its own default', () => {
    expect(MAP_COLOR_DEFAULTS[theme].walked).toBe(DEFAULTS[theme]['--k3d-accent']);
    expect(MAP_COLOR_DEFAULTS[theme].route).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('the stylesheet\'s defaults', () => {
  it('give both themes the same set of colours', () => {
    expect(Object.keys(DEFAULTS.dark).sort()).toEqual(Object.keys(DEFAULTS.light).sort());
    expect(Object.keys(DEFAULTS.light).length).toBeGreaterThanOrEqual(11);
  });

  it('give the two themes different surfaces, text and accents', () => {
    for (const name of ['--k3d-fg', '--k3d-muted', '--k3d-bg', '--k3d-border', '--k3d-accent', '--k3d-info-bg', '--k3d-error-bg', '--k3d-alert-bg']) {
      expect(DEFAULTS.dark[name], name).not.toBe(DEFAULTS.light[name]);
    }
  });

  it('are the only place a colour is written: every use reads the host\'s variable and then a default', () => {
    // Take the two default blocks out, and nothing that names a colour may be left.
    const rest = withoutComments
      .replace(/\.kart3d-root \{[^}]*--k3d-[^}]*\}/, '')
      .replace(/\.kart3d-root\[data-kart3d-theme='dark'\] \{[^}]*--k3d-[^}]*\}/, '');
    expect(rest).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|color-mix|color|hwb|lab|lch|light-dark)\(/);
    // ... and no colour keyword in any value (`border: 1px solid red` as much as `color: red`): `transparent` and
    // `currentColor` too, since a host cannot reach those with a variable either. Words inside var() are names, not colours.
    const keywords: string[] = [];
    for (const [, property, value] of rest.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)/g)) {
      for (const token of value.replace(/var\([^)]*\)/g, '').split(/[^a-zA-Z-]+/)) {
        if (COLOUR_KEYWORDS.has(token.toLowerCase())) keywords.push(`${property}: ${token}`);
      }
    }
    expect(keywords).toEqual([]);
  });

  it('the keyword list catches what it should (so the test above is not vacuous)', () => {
    for (const word of ['red', 'white', 'transparent', 'currentcolor', 'rebeccapurple', 'darkslategray']) expect(COLOUR_KEYWORDS.has(word)).toBe(true);
    for (const word of ['none', 'auto', 'solid', 'inherit', 'pointer']) expect(COLOUR_KEYWORDS.has(word)).toBe(false);
  });

  it('never declare a public variable on the viewer\'s own elements (that would shadow a value on an ancestor)', () => {
    const declared = [...withoutComments.matchAll(/(?:^|[;{\s])(--kart3d-[a-z-]+)\s*:/g)].map((m) => m[1]);
    expect(declared).toEqual([]);
  });

  it('nor does the code set one on an element, in an inline style or a style string (internal --k3d-* variables only)', () => {
    const dir = fileURLToPath(new URL('../../src/', import.meta.url));
    const files = ['ui', 'map', 'route'].flatMap((d) => readdirSync(`${dir}${d}`).filter((f) => f.endsWith('.ts')).map((f) => `${dir}${d}/${f}`));
    expect(files.length).toBeGreaterThan(20);
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      // setProperty('--kart3d-x', …), a '--kart3d-x: …' string, or a style/cssText assignment that mentions one.
      if (/setProperty\(\s*['"`]--kart3d-|['"`]--kart3d-[a-z-]+\s*:|(?:cssText|setAttribute\(\s*['"]style['"])[^;\n]*--kart3d-/.test(text)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
    // The control: the same pattern does find the declaration it is looking for.
    expect(/setProperty\(\s*['"`]--kart3d-/.test("el.style.setProperty('--kart3d-cut-ms', '5ms')")).toBe(true);
  });

  it('gives the status line no pointer events (a drag that starts on it must reach the map), and the dock does not clip', () => {
    const rule = (selector: string): string => {
      const found = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).split(',').map((s) => s.trim()).includes(selector));
      return found.map((m) => m[2]).join(';');
    };
    expect(rule('.kart3d-status')).toMatch(/pointer-events:\s*none/);
    // No rule that gives pointer events back to the status line, whether by its own name or as a child of the top zone.
    expect(withoutComments).not.toMatch(/\.kart3d-top-main\s*>\s*\*[^{]*\{[^}]*pointer-events:\s*auto/);
    expect(rule('.kart3d-dock')).not.toMatch(/overflow:\s*hidden/);
  });

  it.each([
    '--kart3d-fg',
    '--kart3d-muted',
    '--kart3d-bg',
    '--kart3d-border',
    '--kart3d-shadow',
    '--kart3d-accent',
    '--kart3d-accent-fg',
    '--kart3d-info-bg',
    '--kart3d-error-bg',
    '--kart3d-fade',
  ])('%s is read with the theme\'s own default as its fallback', (name) => {
    const internal = name.replace('--kart3d-', '--k3d-');
    expect(withoutComments).toContain(`var(${name}, var(${internal}))`);
    expect(DEFAULTS.light[internal], internal).toBeDefined();
    expect(DEFAULTS.dark[internal], internal).toBeDefined();
  });

  it('no-WebGL panel has a default of its own in both themes', () => {
    expect(withoutComments).toContain('background: var(--k3d-alert-bg)');
    expect(DEFAULTS.light['--k3d-alert-bg']).toBeDefined();
    expect(DEFAULTS.dark['--k3d-alert-bg']).toBeDefined();
  });
});

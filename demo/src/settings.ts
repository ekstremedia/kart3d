// What the demo reads from its address and from its own storage: the options of the address (?controls=0, ?hud=1,
// ?theme=..., ?marker=arrow, ?marker=layer, ?antialias=1, ?cursor=1, ?hostMap=1) and the visitor's theme choice. Plain data in, plain data out, so it runs and is tested in Node (test/demo/).
// The library never reads or writes storage; the demo may, for its own choice only.

/** The demo's theme choice. `auto` follows the visitor's system setting (the viewer's `theme: 'auto'`). */
export type ThemeChoice = 'auto' | 'light' | 'dark';

/** The choices in the order the switch goes through them. */
export const THEME_CHOICES: readonly ThemeChoice[] = ['auto', 'light', 'dark'];

/** The key the choice is kept under in `localStorage`. */
export const THEME_STORAGE_KEY = 'kart3d-demo-theme';

export interface DemoQuery {
  /** `?controls=0` turns the built-in controls off (the headless mode, for checking it). */
  controls: boolean;
  /** `?hud=1` shows rolling frame times (docs/performance.md). */
  hud: boolean;
  /** `?theme=light|dark|auto` forces a theme for this visit, for checks and screenshots; it is never stored. */
  theme: ThemeChoice | null;
  /** `?marker=arrow` gives the viewer an arrow element of the page's own as its marker, in place of the round one (`marker` option). */
  marker: boolean;
  /** `?marker=layer` gives the viewer a plain shaded 3D arrow the page draws itself in the map's WebGL pass (`marker: { layer }`), in place of the round one. */
  markerLayer: boolean;
  /** `?antialias=1` makes the map's WebGL context with `antialias` (the `antialias` option), which smooths the 3D arrow's edges. */
  antialias: boolean;
  /** `?markerStart=1` (with `marker=arrow` or `marker=layer`) shows the marker at the start of the route while nothing plays (`showAtStart`). */
  markerStart: boolean;
  /** `?markerTurn=0` (with `marker=arrow`) leaves the turning to the page: the arrow is not rotated by the viewer (`turn: false`). */
  markerTurn: boolean;
  /** `?cursor=1` adds a strip under the map with a slider that moves the viewer's cursor along the route (`setCursor`), as a host's own graph would. */
  cursor: boolean;
  /** `?hostMap=1` shows a map viewer the page draws its own live layers on (`createMapViewer` with `hostCamera`, `getMap`, `onStyleLoad`, `poseAt`) instead of a route; see hostMap.ts. */
  hostMap: boolean;
}

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return THEME_CHOICES.includes(value as ThemeChoice);
}

export function parseQuery(search: string): DemoQuery {
  const query = new URLSearchParams(search);
  const theme = query.get('theme');
  return {
    controls: query.get('controls') !== '0',
    hud: query.get('hud') === '1',
    theme: isThemeChoice(theme) ? theme : null,
    marker: query.get('marker') === 'arrow',
    markerLayer: query.get('marker') === 'layer',
    antialias: query.get('antialias') === '1',
    markerStart: query.get('markerStart') === '1',
    markerTurn: query.get('markerTurn') !== '0',
    cursor: query.get('cursor') === '1',
    hostMap: query.get('hostMap') === '1',
  };
}

/** The theme to start with: the one the address forces, else the one the visitor chose last time, else `auto`. */
export function readTheme(storage: Pick<Storage, 'getItem'> | null, query: DemoQuery): ThemeChoice {
  if (query.theme) return query.theme;
  try {
    const stored = storage?.getItem(THEME_STORAGE_KEY);
    if (isThemeChoice(stored)) return stored;
  } catch {
    // A browser that refuses storage (private mode, blocked cookies): the choice just does not last.
  }
  return 'auto';
}

/** Remember the visitor's choice. Never throws: a storage that refuses only means the choice does not last. */
export function saveTheme(storage: Pick<Storage, 'setItem'> | null, choice: ThemeChoice): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // See readTheme.
  }
}

/** The choice after this one: auto, light, dark, auto, ... */
export function nextTheme(choice: ThemeChoice): ThemeChoice {
  return THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length] as ThemeChoice;
}

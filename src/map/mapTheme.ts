/**
 * The theme of the map itself: what the light and the dark theme change in the MapLibre style
 * (the background, the sky and the dimming of the basemap) and the default colours of the route.
 * Pure data, so it is checked in plain Node. The colours of the interface are in `ui/kart3d.css`.
 */

/** The resolved theme: what is on screen. */
export type Theme = 'light' | 'dark';

/** What a host asks for: a theme, or `auto` for the visitor's system setting. */
export type ThemeSetting = 'auto' | Theme;

/** Anything that is not 'light' or 'dark' is `auto`. */
export function normaliseThemeSetting(value: unknown): ThemeSetting {
  return value === 'light' || value === 'dark' ? value : 'auto';
}

export const BACKGROUND_LAYER = 'kart3d-background';

/** The paint properties a basemap raster gets. Light sets MapLibre's own defaults, so going back to light restores the original look exactly. */
export interface RasterPaint {
  'raster-brightness-max': number;
  'raster-saturation': number;
  'raster-contrast': number;
}

export interface SkyPaint {
  'sky-color': string;
  'horizon-color': string;
  'fog-color': string;
  'sky-horizon-blend': number;
  'horizon-fog-blend': number;
  'fog-ground-blend': number;
}

export interface MapTheme {
  /** Under the basemap: what shows where a tile has not loaded. */
  readonly background: string;
  readonly sky: Readonly<SkyPaint>;
  readonly raster: Readonly<RasterPaint>;
}

/**
 * Dark is a night sky, a dark background and a dimmed basemap (MapLibre mixes brightness-min and
 * brightness-max after hue, saturation and contrast, so a brightness-max under 1 darkens without
 * inverting). Every colour is a plain hex colour: MapLibre's own parser reads it as it is.
 * Frozen all the way down: MapLibre keeps and returns the objects it is given, so the viewer hands it copies.
 */
export const MAP_THEMES: Readonly<Record<Theme, Readonly<MapTheme>>> = Object.freeze({
  light: Object.freeze({
    background: '#dfe6ea',
    sky: Object.freeze({
      'sky-color': '#9ec8f0',
      'horizon-color': '#e8eef4',
      'fog-color': '#e8eef4',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.5,
    }),
    raster: Object.freeze({ 'raster-brightness-max': 1, 'raster-saturation': 0, 'raster-contrast': 0 }),
  }),
  dark: Object.freeze({
    background: '#141a26',
    sky: Object.freeze({
      'sky-color': '#0b1220',
      'horizon-color': '#2a3550',
      'fog-color': '#1b2233',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.5,
    }),
    raster: Object.freeze({ 'raster-brightness-max': 0.62, 'raster-saturation': -0.25, 'raster-contrast': 0.08 }),
  }),
});

/**
 * The raster paint of a basemap in a theme. In the dark theme every basemap is dimmed, except one whose source says `keepInDark` (it has a
 * dark look of its own): that one keeps MapLibre's own raster paint, which is what the light theme sets. The style is built with this, a
 * theme change sets it again, and a basemap switch only shows the layer, so all three agree.
 */
export function rasterPaintFor(theme: Theme, keepInDark: boolean | undefined): Readonly<RasterPaint> {
  return theme === 'dark' && keepInDark === true ? MAP_THEMES.light.raster : MAP_THEMES[theme].raster;
}

/**
 * The colours the map draws the route layers with, in a form MapLibre's own parser reads: a hex colour (the
 * defaults) or `rgb()`/`rgba()` (a host's colour, converted by the browser). `route` and `walked` follow the
 * host's CSS variables; the rest are the theme's own and are not host settings. Everything the route layers
 * draw is here, so a legend can read the colours that are actually on the map.
 */
export interface MapColors {
  /** The route line. */
  route: string;
  /** The part of the route already flown. */
  walked: string;
  /** The wide line under the route line. */
  casing: string;
  /** The marker at the start of the route. */
  start: string;
  /** The marker at the end of the route. */
  end: string;
  /** The ring round the start and end markers. */
  markerStroke: string;
  /** The position marker of the flyover. */
  position: string;
  /** The ring round the position marker. */
  positionStroke: string;
  /** The host's cursor marker (`setCursor`), also the tick on the elevation profile. Not the position marker's yellow: a viewer shows both at once. */
  cursor: string;
  /** The ring round the cursor marker. */
  cursorStroke: string;
}

/**
 * The colours of the route layers when the host has set nothing: for `route` and `walked`, neither
 * `--kart3d-route` nor `--kart3d-walked` (and, for the walked line, not `--kart3d-accent` either). The walked
 * line is the accent, so its default is the accent's default; a test compares the two with `ui/kart3d.css`.
 * The other colours are the same in both themes for now.
 */
export const MAP_COLOR_DEFAULTS: Readonly<Record<Theme, Readonly<MapColors>>> = Object.freeze({
  light: Object.freeze({
    route: '#e63946',
    walked: '#1d4ed8',
    casing: '#ffffff',
    start: '#2a9d4a',
    end: '#111111',
    markerStroke: '#ffffff',
    position: '#ffd400',
    positionStroke: '#111111',
    cursor: '#7c3aed',
    cursorStroke: '#ffffff',
  }),
  dark: Object.freeze({
    route: '#e63946',
    walked: '#7aa2ff',
    casing: '#ffffff',
    start: '#2a9d4a',
    end: '#111111',
    markerStroke: '#ffffff',
    position: '#ffd400',
    positionStroke: '#111111',
    cursor: '#b79cff',
    cursorStroke: '#ffffff',
  }),
});

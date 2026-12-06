/**
 * Reads colours from the page for the map. MapLibre's colour parser is not the browser's: it reads
 * hex, `rgb()`, `rgba()`, `oklch()` and `color()`, but not `color-mix()` or `var()`. So a colour a
 * host gives (any CSS colour) is converted by the browser itself: drawn on a 1 x 1 canvas and read
 * back as `rgb()` or `rgba()`. Only called when a viewer is mounted, never at import time.
 */

import { MAP_COLOR_DEFAULTS } from '../map/mapTheme.js';
import type { MapColors, Theme } from '../map/mapTheme.js';

/** The part of a canvas 2D context the conversion uses. */
export interface ColorContext {
  fillStyle: unknown;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> };
}

let shared: ColorContext | null | undefined;

/** One 1 x 1 canvas for the page's life, made on first use. Null where there is no canvas (then no colour converts). */
function sharedContext(): ColorContext | null {
  if (shared === undefined) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      shared = canvas.getContext('2d', { willReadFrequently: true }) as ColorContext | null;
    } catch {
      shared = null;
    }
  }
  return shared;
}

/**
 * Any CSS colour as `rgb(r, g, b)` or, when it is not opaque, `rgba(r, g, b, a)`, as the browser sees it. Null for a string the
 * browser cannot parse as a colour (and for an empty one). Never throws.
 */
export function toRgb(value: string, context: ColorContext | null = sharedContext()): string | null {
  const text = value.trim();
  if (!text || !context) return null;
  try {
    // A canvas ignores a colour it cannot parse and keeps the one it had. So set the same value over two different colours:
    // if the two read back differently, the value was ignored.
    context.fillStyle = '#000000';
    context.fillStyle = text;
    const overBlack = context.fillStyle;
    context.fillStyle = '#ffffff';
    context.fillStyle = text;
    if (context.fillStyle !== overBlack) return null;
    context.clearRect(0, 0, 1, 1);
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = Array.from(context.getImageData(0, 0, 1, 1).data);
    if (a === 255) return `rgb(${r}, ${g}, ${b})`;
    return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
  } catch {
    return null;
  }
}

/** A CSS variable of an element as MapLibre-readable colour, or null when it is not set or not a colour. */
function variable(style: CSSStyleDeclaration, name: string, context: ColorContext | null): string | null {
  return toRgb(style.getPropertyValue(name), context);
}

/**
 * The colours of the route and of the walked line for an element: `--kart3d-route`, and `--kart3d-walked` or else
 * `--kart3d-accent` (the walked line is the accent unless the host says otherwise). A variable that is not set, or not a
 * colour the browser can parse, gives way to the next one and in the end to the theme's own default.
 */
export function readMapColors(element: Element, theme: Theme, context: ColorContext | null = sharedContext()): MapColors {
  const style = getComputedStyle(element);
  const defaults = MAP_COLOR_DEFAULTS[theme];
  return {
    ...defaults,
    route: variable(style, '--kart3d-route', context) ?? defaults.route,
    walked: variable(style, '--kart3d-walked', context) ?? variable(style, '--kart3d-accent', context) ?? defaults.walked,
  };
}

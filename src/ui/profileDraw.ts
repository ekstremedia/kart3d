/**
 * What the elevation profile's canvas shows, drawn from a `ProfileLayout`: the area under the line (the accent, fading down,
 * stronger behind the playhead), quiet grid lines at the lowest and the highest height, the line, the axis labels, a hairline
 * under the pointer, and the playhead's dot on the curve with a hairline down to the axis. A gap in the route is a break: no
 * line and no fill across one (the layout hands over one path per stretch).
 *
 * The canvas cannot use CSS variables with fallbacks, so the colours are read from the element once per theme refresh and fall
 * back to `THEME_FALLBACKS`. Transparency is `globalAlpha`: a colour string is never parsed, since a host's colour may be
 * `oklch()` or `color-mix()`.
 */

import { MAP_COLOR_DEFAULTS } from '../map/mapTheme.js';
import type { Theme } from '../map/mapTheme.js';
import type { ProfileLayout } from './profileLayout.js';

/**
 * The colours the canvas uses, per theme, when the host has not set the matching CSS variable. A canvas cannot use
 * `var(--x, fallback)`, so they are written here, and they are the same values as the defaults in `kart3d.css` (a test
 * compares the two files, in both themes).
 */
export const THEME_FALLBACKS = {
  light: {
    accent: '#1d4ed8',
    fg: '#1b1f23',
    muted: '#4b5563',
    border: 'rgba(0, 0, 0, 0.18)',
    bg: 'rgba(255, 255, 255, 0.86)',
  },
  dark: {
    accent: '#7aa2ff',
    fg: '#e6eaf2',
    muted: '#9aa4b5',
    border: 'rgba(255, 255, 255, 0.16)',
    bg: 'rgba(27, 32, 44, 0.82)',
  },
} as const satisfies Record<Theme, Record<string, string>>;

/** The colours and the font of one drawing, as the host's variables and the theme give them. */
export interface ProfileColors {
  accent: string;
  /** The text colour: the lowest and the highest height. */
  fg: string;
  /** The kilometre labels and the hairline under a pointer. */
  muted: string;
  grid: string;
  /** The surface: the ring round the playhead's dot. */
  bg: string;
  /** The tick of the host's cursor: the map's cursor colour in this theme, so the tick and the marker on the map read as one. */
  cursor: string;
  font: string;
}

/** A theme colour from the element's CSS variables, or the fallback. */
function themeColor(style: CSSStyleDeclaration, name: string, fallback: string): string {
  return style.getPropertyValue(name).trim() || fallback;
}

/** Reads the colours from the element (one `getComputedStyle`): the host's variables first, then the theme's defaults. */
export function readProfileColors(element: Element, theme: Theme): ProfileColors {
  const fallbacks = THEME_FALLBACKS[theme];
  const style = getComputedStyle(element);
  return {
    accent: themeColor(style, '--kart3d-accent', fallbacks.accent),
    fg: themeColor(style, '--kart3d-fg', fallbacks.fg),
    muted: themeColor(style, '--kart3d-muted', fallbacks.muted),
    grid: themeColor(style, '--kart3d-border', fallbacks.border),
    bg: themeColor(style, '--kart3d-bg', fallbacks.bg),
    cursor: MAP_COLOR_DEFAULTS[theme].cursor,
    font: `11px ${themeColor(style, '--kart3d-font', 'system-ui, sans-serif')}`,
  };
}

/** A place on the profile: where the playhead (or the pointer) is. `y` is null where the profile has no height there (a gap). */
export interface ProfileMark {
  x: number;
  y: number | null;
}

export interface ProfileScene {
  layout: ProfileLayout;
  /** The size of the canvas in CSS pixels, and the pixel ratio it is drawn at. */
  width: number;
  height: number;
  dpr: number;
  /** The playhead. */
  marker: ProfileMark;
  /** Where a fine pointer hovers, if it does. */
  hover: ProfileMark | null;
  /** The host's cursor (`setCursor`), if it has one: a tick through the whole plot, with a ring where it crosses the curve. */
  cursor?: ProfileMark | null;
}

export interface ProfileLabels {
  unitKm: string;
  unitM: string;
}

/** The gap (px) between a height label and the plot it belongs to, and the margin kept at the canvas's left edge. */
const LABEL_GAP_PX = 8;
const LABEL_EDGE_PX = 2;

/**
 * How far (px) from the canvas's left edge the plot must start for these height labels to be drawn whole: the widest label, the gap
 * to the plot and a small margin. The font is the host's, so the labels are measured, not guessed.
 */
export function labelRoom(ctx: CanvasRenderingContext2D, texts: readonly string[], font: string): number {
  ctx.font = font;
  const widest = Math.max(0, ...texts.map((text) => ctx.measureText(text).width));
  return Math.ceil(widest) + LABEL_GAP_PX + LABEL_EDGE_PX;
}

/** The fill is drawn in horizontal bands of this height (px), each a little fainter than the one above: a fade without a colour parsed. */
const BAND_PX = 3;
/** How strong the fill is at the top of the plot (as `globalAlpha`), ahead of the playhead and behind it (added over the first). */
const FILL_ALPHA = 0.3;
const WALKED_ALPHA = 0.45;
/** The line ahead of the playhead is fainter than the part behind it. */
const AHEAD_LINE_ALPHA = 0.7;
const MARKER_RADIUS = 4;
const MARKER_RING = 2;
/** The host's cursor tick: a line this wide (px) through the plot, and a ring on the curve (an open ring, not the playhead's solid dot). */
const CURSOR_TICK_PX = 2;
const CURSOR_RING_RADIUS = 4;
const CURSOR_RING_PX = 2;

type Path = Array<[number, number]>;

/**
 * Fills the area between a path and the axis, fading from the top of the plot to nothing at the axis. The bands cover only the
 * path's own x range (a route with many gaps would otherwise fill the whole plot once per stretch), or, with `until`, only the
 * part of it up to that x: the polygon clip makes the picture the same either way.
 */
function fillArea(ctx: CanvasRenderingContext2D, layout: ProfileLayout, path: Path, color: string, alpha: number, until: number | null): void {
  const { top, height } = layout.plot;
  const bottom = top + height;
  const first = path[0] as [number, number];
  const last = path[path.length - 1] as [number, number];
  const from = first[0];
  const to = until === null ? last[0] : Math.min(last[0], until);
  if (to <= from) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(first[0], bottom);
  for (const [px, py] of path) ctx.lineTo(px, py);
  ctx.lineTo(last[0], bottom);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = color;
  for (let y = top; y < bottom; y += BAND_PX) {
    const t = (y + BAND_PX / 2 - top) / height;
    ctx.globalAlpha = alpha * (1 - Math.min(1, t));
    ctx.fillRect(from, y, to - from, BAND_PX);
  }
  ctx.restore();
}

function strokePaths(ctx: CanvasRenderingContext2D, paths: Path[], color: string): void {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  for (const path of paths) {
    if (path.length === 1) {
      const [px, py] = path[0] as [number, number];
      ctx.fillRect(px - 1, py - 1, 2, 2);
      continue;
    }
    ctx.beginPath();
    path.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
  }
}

function hairline(ctx: CanvasRenderingContext2D, x: number, from: number, to: number): void {
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, from);
  ctx.lineTo(x, to);
  ctx.stroke();
}

export function drawProfile(ctx: CanvasRenderingContext2D, scene: ProfileScene, colors: ProfileColors, labels: ProfileLabels): void {
  const { layout, marker, hover } = scene;
  const { left, top, width, height } = layout.plot;
  const bottom = top + height;
  ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
  ctx.clearRect(0, 0, scene.width, scene.height);
  ctx.globalAlpha = 1;
  ctx.font = colors.font;

  // The area under the line: all of it, then the part behind the playhead again, stronger.
  for (const path of layout.paths) {
    if (path.length < 2) continue;
    fillArea(ctx, layout, path, colors.accent, FILL_ALPHA, null);
    if (marker.x > left) fillArea(ctx, layout, path, colors.accent, WALKED_ALPHA, marker.x);
  }

  // Quiet grid lines at the lowest and the highest height, and the axis.
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  for (const t of layout.yTicks) {
    ctx.beginPath();
    ctx.moveTo(left, t.y);
    ctx.lineTo(left + width, t.y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left + width, bottom);
  ctx.stroke();

  // Labels: the heights (with their unit) at the left of their lines, and the kilometres under the axis.
  ctx.fillStyle = colors.fg;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const t of layout.yTicks) ctx.fillText(`${t.label} ${labels.unitM}`, left - LABEL_GAP_PX, t.y);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // The unit goes with the first label, «0 km»: a corner of its own would sit on the 0.
  for (const t of layout.xTicks) ctx.fillText(t.value === 0 ? `${t.label} ${labels.unitKm}` : t.label, t.x, bottom + 3);

  // The line: fainter ahead of the playhead, full behind it.
  ctx.globalAlpha = AHEAD_LINE_ALPHA;
  strokePaths(ctx, layout.paths, colors.accent);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, Math.max(0, marker.x - left), scene.height);
  ctx.clip();
  strokePaths(ctx, layout.paths, colors.accent);
  ctx.restore();

  // Under a fine pointer: a hairline and a small dot, quieter than the playhead.
  if (hover) {
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = colors.muted;
    hairline(ctx, hover.x, top, bottom);
    if (hover.y !== null) {
      ctx.fillStyle = colors.muted;
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, MARKER_RADIUS - 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The host's cursor: a tick through the whole plot and, on the curve, an open ring (under the playhead, which stays the most important mark).
  const cursor = scene.cursor;
  if (cursor) {
    ctx.strokeStyle = colors.cursor;
    ctx.lineWidth = CURSOR_TICK_PX;
    ctx.beginPath();
    ctx.moveTo(cursor.x, top);
    ctx.lineTo(cursor.x, bottom);
    ctx.stroke();
    if (cursor.y !== null) {
      ctx.fillStyle = colors.bg;
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, CURSOR_RING_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = CURSOR_RING_PX;
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, CURSOR_RING_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // The playhead: a dot on the curve with a ring of the surface colour round it, and a hairline down to the axis. In a gap there is no curve to sit on: the hairline spans the plot.
  ctx.strokeStyle = colors.accent;
  hairline(ctx, marker.x, marker.y ?? top, bottom);
  if (marker.y !== null) {
    ctx.fillStyle = colors.bg;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, MARKER_RADIUS + MARKER_RING, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, MARKER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
}

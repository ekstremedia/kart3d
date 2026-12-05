/**
 * The elevation profile under the map, on a canvas: the timeline of the flyover. A marker follows
 * the playhead; a tap or a drag on it moves the camera to that place (pointer events, so it works
 * with a finger; `touch-action: none` keeps the page from scrolling instead). It is also a
 * keyboard slider (`role="slider"`, arrow keys, Home and End).
 *
 * While the user drags, the flyover is paused; if it was playing it plays on from where the finger
 * was lifted. A profile that cannot be made (the terrain tiles were not reachable) shows one small
 * note and nothing else: flying does not depend on it.
 *
 * The geometry is in `profileLayout.ts` and the data in `core/profile.ts`; this file only draws
 * and wires events.
 */

import type { FlyoverProgress, FlyoverState } from '../flyover/types.js';
import type { ProfileInfo } from '../terrain/profileLoader.js';
import { distanceAtX, formatKm, keyboardDelta, layoutProfile } from './profileLayout.js';
import type { ProfileLayout } from './profileLayout.js';
import type { Strings } from './strings.js';

/** The part of a route viewer the profile uses. */
export interface ProfileHost {
  getProfile(): ProfileInfo;
  getFlyover(): FlyoverState | null;
  on(event: 'profile', listener: (info: ProfileInfo) => void): () => void;
  on(event: 'progress', listener: (progress: FlyoverProgress) => void): () => void;
  play(): void;
  pause(): void;
  seek(metres: number): void;
}

export function hasProfile(viewer: object): viewer is ProfileHost {
  const v = viewer as Partial<ProfileHost>;
  return typeof v.getProfile === 'function' && typeof v.seek === 'function' && typeof v.getFlyover === 'function';
}

const PAD = { left: 38, right: 10, top: 8, bottom: 18 };
const HEIGHT_PX = 84;
/** The top strip where the «m» unit is drawn (11 px text at y 0): height labels stay below it. */
const UNIT_BAND = 12;
/** The profile is not drawn narrower than this (px): there is nothing to read in less. */
const MIN_WIDTH_PX = 40;
/** The profile canvas is drawn at the screen's pixel ratio, at most this. */
const MAX_DEVICE_PIXEL_RATIO = 3;

/**
 * The colours the canvas uses when the host has not set the matching CSS variable. A canvas cannot
 * use `var(--x, fallback)`, so they are written here, and they are the same values as the
 * fallbacks in `kart3d.css` (a test compares the two files).
 */
export const THEME_FALLBACKS = {
  accent: '#1d4ed8',
  fg: '#1b1f23',
  muted: '#4b5563',
  border: 'rgba(0, 0, 0, 0.18)',
} as const;

/** A theme colour from the element's CSS variables, or the fallback. */
function themeColor(element: Element, name: string, fallback: string): string {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return value || fallback;
}

export function mountProfile(viewer: ProfileHost, parent: HTMLElement, strings: Strings): () => void {
  const root = document.createElement('div');
  root.className = 'kart3d-profile';
  root.tabIndex = 0;
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-label', strings.profileLabel);
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-orientation', 'horizontal');
  const canvas = document.createElement('canvas');
  canvas.className = 'kart3d-profile-canvas';
  canvas.style.touchAction = 'none';
  const note = document.createElement('div');
  note.className = 'kart3d-profile-note';
  note.setAttribute('role', 'status');
  root.append(canvas, note);
  parent.append(root);

  let info: ProfileInfo = viewer.getProfile();
  let layout: ProfileLayout | null = null;
  let progress_m = viewer.getFlyover()?.progress_m ?? 0;
  let width = 0;
  let scrubbing: { pointerId: number; wasPlaying: boolean } | null = null;
  const cleanups: Array<() => void> = [];

  // What only changes with the data or the size is made once per change, not once per progress event: the layout, the
  // canvas size (setting it clears the canvas) and the theme (each read is a getComputedStyle). `dirty` says to redo them.
  let dirty = true;
  let dpr = 1;
  let theme: { accent: string; fg: string; muted: string; grid: string; font: string } | null = null;
  const attributes = new Map<string, string>();
  const setAttr = (name: string, value: string): void => {
    if (attributes.get(name) === value) return;
    attributes.set(name, value);
    root.setAttribute(name, value);
  };

  const valueText = (): string => {
    const length = info.data?.length_m ?? 0;
    return `${formatKm(progress_m)} ${strings.unitKm} / ${formatKm(length)} ${strings.unitKm}`;
  };

  const draw = (): void => {
    const data = info.data;
    root.hidden = info.status === 'none';
    note.hidden = info.status === 'ready' || info.status === 'none';
    note.textContent = info.status === 'loading' ? strings.profileLoading : info.status === 'unavailable' ? strings.profileUnavailable : '';
    canvas.hidden = !data;
    setAttr('aria-valuemax', String(Math.round(data?.length_m ?? 0)));
    setAttr('aria-valuenow', String(Math.round(progress_m)));
    setAttr('aria-valuetext', valueText());
    setAttr('aria-disabled', String(!data));
    if (!data || width < MIN_WIDTH_PX) {
      layout = null;
      dirty = true;
      return;
    }
    if (dirty || !layout) {
      dirty = false;
      dpr = Math.max(1, Math.min(MAX_DEVICE_PIXEL_RATIO, globalThis.devicePixelRatio || 1));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(HEIGHT_PX * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${HEIGHT_PX}px`;
      layout = layoutProfile(data, { width, height: HEIGHT_PX, padLeft: PAD.left, padRight: PAD.right, padTop: PAD.top, padBottom: PAD.bottom, unitBand: UNIT_BAND });
      theme = {
        accent: themeColor(root, '--kart3d-accent', THEME_FALLBACKS.accent),
        fg: themeColor(root, '--kart3d-fg', THEME_FALLBACKS.fg),
        muted: themeColor(root, '--kart3d-muted', THEME_FALLBACKS.muted),
        grid: themeColor(root, '--kart3d-border', THEME_FALLBACKS.border),
        font: `11px ${themeColor(root, '--kart3d-font', 'system-ui, sans-serif')}`,
      };
    }
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx || !layout || !theme) return;
    const { accent, fg, muted, grid } = theme;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, HEIGHT_PX);
    ctx.font = theme.font;
    ctx.lineWidth = 1;
    // Grid and labels.
    ctx.fillStyle = muted;
    ctx.strokeStyle = grid;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const t of layout.yTicks) {
      ctx.beginPath();
      ctx.moveTo(layout.plot.left, t.y);
      ctx.lineTo(layout.plot.left + layout.plot.width, t.y);
      ctx.stroke();
      ctx.fillText(t.label, layout.plot.left - 4, t.y);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of layout.xTicks) ctx.fillText(t.label, t.x, layout.plot.top + layout.plot.height + 3);
    // The units, in the corner left of the axes: «m» above the height labels, «km» under them.
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(strings.unitKm, PAD.left - 10, layout.plot.top + layout.plot.height + 3);
    ctx.fillText(strings.unitM, PAD.left - 4, 0); // the band the height ticks keep clear of (UNIT_BAND)
    // The profile: one line per stretch, with a break at every gap.
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    for (const path of layout.paths) {
      if (path.length === 1) {
        const [px, py] = path[0] as [number, number];
        ctx.fillStyle = fg;
        ctx.fillRect(px - 1, py - 1, 2, 2);
        continue;
      }
      ctx.beginPath();
      path.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();
    }
    // The marker at the playhead.
    const mx = layout.x(progress_m);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, layout.plot.top);
    ctx.lineTo(mx, layout.plot.top + layout.plot.height);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(mx, layout.plot.top + layout.plot.height, 4, 0, Math.PI * 2);
    ctx.fill();
  };

  const measure = (): void => {
    const w = Math.round(root.getBoundingClientRect().width || root.clientWidth || 0);
    if (w !== width) {
      width = w;
      dirty = true;
      draw();
    }
  };

  const offProfile = viewer.on('profile', (next) => {
    info = next;
    dirty = true;
    draw();
  });
  const offProgress = viewer.on('progress', (p) => {
    progress_m = p.progress_m;
    // Only the marker and the slider value change: redraw.
    draw();
  });
  cleanups.push(offProfile, offProgress);

  // Pointer: tap or drag moves the camera to that place.
  const seekTo = (event: PointerEvent): void => {
    if (!layout) return;
    const rect = canvas.getBoundingClientRect();
    viewer.seek(distanceAtX(layout, event.clientX - rect.left));
  };
  const onDown = (event: PointerEvent): void => {
    if (!layout || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    root.focus({ preventScroll: true });
    const wasPlaying = !!viewer.getFlyover()?.playing;
    if (wasPlaying) viewer.pause();
    scrubbing = { pointerId: event.pointerId, wasPlaying };
    try {
      root.setPointerCapture(event.pointerId);
    } catch {
      // A synthetic event has no pointer to capture: dragging still works while the pointer stays over the profile.
    }
    seekTo(event);
  };
  const onMove = (event: PointerEvent): void => {
    if (scrubbing && event.pointerId === scrubbing.pointerId) seekTo(event);
  };
  const onUp = (event: PointerEvent): void => {
    if (!scrubbing || event.pointerId !== scrubbing.pointerId) return;
    const { wasPlaying } = scrubbing;
    scrubbing = null;
    try {
      root.releasePointerCapture(event.pointerId);
    } catch {
      // Not captured.
    }
    if (wasPlaying) viewer.play();
  };
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  cleanups.push(
    () => root.removeEventListener('pointerdown', onDown),
    () => root.removeEventListener('pointermove', onMove),
    () => root.removeEventListener('pointerup', onUp),
    () => root.removeEventListener('pointercancel', onUp),
  );

  // Keyboard: arrows, page keys, Home and End.
  const onKey = (event: KeyboardEvent): void => {
    const length = info.data?.length_m ?? 0;
    const delta = length > 0 ? keyboardDelta(event.key, event.shiftKey, length) : null;
    if (delta === null) return;
    event.preventDefault();
    const target = delta === Infinity ? length : delta === -Infinity ? 0 : progress_m + delta;
    viewer.seek(Math.min(length, Math.max(0, target)));
  };
  root.addEventListener('keydown', onKey);
  cleanups.push(() => root.removeEventListener('keydown', onKey));

  // Size: follows the element.
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    cleanups.push(() => observer.disconnect());
  } else {
    const onResize = (): void => measure();
    window.addEventListener('resize', onResize);
    cleanups.push(() => window.removeEventListener('resize', onResize));
  }
  measure();
  draw();

  return () => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    root.remove();
  };
}

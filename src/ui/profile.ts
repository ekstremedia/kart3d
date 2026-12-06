/**
 * The elevation profile in the dock, on a canvas: the timeline of the flyover. A marker on the curve follows the playhead; a
 * press or a drag moves the camera to that place (pointer events, so it works with a finger; `touch-action: none` keeps the page
 * from scrolling instead). While scrubbing, and on hover with a fine pointer, a small readout says the distance and the height at
 * that place. It is also a keyboard slider (`role="slider"`, arrow keys, Page Up and Page Down, Home and End).
 *
 * There is always exactly one slider for the playhead while a route is shown, and it is this element. It has two faces: the
 * graph, and, where there is no graph (the visitor hid it with the button in the dock, its heights are on their way, or they
 * could not be had), a slim scrub bar with a thumb. Pointer, keyboard and value text are the same in both. A route has a length
 * without heights, so seeking never depends on the profile.
 *
 * While the user drags, the flyover is paused; if it was playing it plays on from where the finger was lifted. (Not when the user has
 * moved the camera away from it: that flyover is left playing, so that letting go does not bring the camera back.)
 *
 * The geometry is in `profileLayout.ts`, the drawing in `profileDraw.ts`, the bar in `scrubBar.ts` and the data in
 * `core/profile.ts`; this file wires events, state and the DOM.
 */

import type { RouteCursor } from '../core/cursor.js';
import { profileHeightAt } from '../core/profile.js';
import type { FlyoverProgress, FlyoverState } from '../flyover/types.js';
import { MAP_COLOR_DEFAULTS } from '../map/mapTheme.js';
import type { Theme } from '../map/mapTheme.js';
import type { ProfileInfo } from '../terrain/profileLoader.js';
import { iconButton, setLabel } from './buttons.js';
import { el } from './dom.js';
import { drawProfile, labelRoom, readProfileColors } from './profileDraw.js';
import type { ProfileColors } from './profileDraw.js';
import { distanceAtX, keyboardDelta, layoutProfile, profileHeight, readoutText, valueText } from './profileLayout.js';
import type { ProfileLayout, Span } from './profileLayout.js';
import { createReadout } from './profileReadout.js';
import { SCRUB_PAD_PX, createScrubBar } from './scrubBar.js';
import type { Strings } from './strings.js';

/** The part of a route viewer the profile uses. */
export interface ProfileHost {
  getProfile(): ProfileInfo;
  getFlyover(): FlyoverState | null;
  on(event: 'profile', listener: (info: ProfileInfo) => void): () => void;
  on(event: 'progress', listener: (progress: FlyoverProgress) => void): () => void;
  /** The host's cursor (`setCursor`): drawn as a tick, and only drawn, never acted on. */
  on(event: 'cursor', listener: (cursor: RouteCursor | null) => void): () => void;
  /** Optional: a host without it (a test's stand-in) simply has no cursor. The route viewer has it. */
  getCursor?(): RouteCursor | null;
  play(): void;
  pause(): void;
  seek(metres: number): void;
}

export function hasProfile(viewer: object): viewer is ProfileHost {
  const v = viewer as Partial<ProfileHost>;
  return typeof v.getProfile === 'function' && typeof v.seek === 'function' && typeof v.getFlyover === 'function';
}

/** The room (px) round the plot. `left` is the least: it grows to fit the height labels (a four-digit height is wider), up to `MAX_PAD_LEFT` and this share of the width. */
const PAD = { left: 44, right: 10, top: 8, bottom: 18 };
const MAX_PAD_LEFT = 96;
const MAX_PAD_LEFT_SHARE = 0.4;
/** The profile is not drawn narrower than this (px): there is nothing to read in less. The scrub bar stands in. */
const MIN_WIDTH_PX = 40;
/** The profile canvas is drawn at the screen's pixel ratio, at most this. */
const MAX_DEVICE_PIXEL_RATIO = 3;

/** What the profile needs to follow the theme: which one is on screen, and when to read its colours again. */
export interface ProfileTheme {
  theme(): Theme;
  /** Calls the listener when the theme changes or is set again with the same value. Returns the unsubscribe function. */
  onThemeRefresh(listener: () => void): () => void;
}

export interface ProfileMountOptions {
  /** Whether the graph starts shown (the visitor can change it with the toggle). */
  shown: boolean;
}

export interface ProfileControl {
  /** The dock's button that shows and hides the graph: `aria-expanded`, named for what a press does. Hidden while there is no route. */
  toggle: HTMLButtonElement;
  dispose(): void;
}

/** Pointers that hover without pressing: a mouse and a pen. A finger has no hover. */
const isFinePointer = (event: PointerEvent): boolean => event.pointerType === 'mouse' || event.pointerType === 'pen';

export function mountProfile(viewer: ProfileHost, parent: HTMLElement, strings: Strings, themeHost: ProfileTheme, options: ProfileMountOptions): ProfileControl {
  const root = el('div', 'kart3d-profile');
  root.tabIndex = 0;
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-orientation', 'horizontal');
  const canvas = el('canvas', 'kart3d-profile-canvas');
  canvas.style.touchAction = 'none';
  const bar = createScrubBar();
  const note = el('div', 'kart3d-profile-note');
  note.setAttribute('role', 'status');
  const readout = createReadout();
  root.append(canvas, bar.element, note, readout.element);
  parent.append(root);

  const toggle = iconButton('kart3d-profile-toggle', '', 'profile');

  let info: ProfileInfo = viewer.getProfile();
  let shown = options.shown;
  let layout: ProfileLayout | null = null;
  let progress_m = viewer.getFlyover()?.progress_m ?? 0;
  /** The route's length: the profile's, or the flyover's where the profile has no data. Changes with the route, which always sends a `profile` event. */
  let length_m = 0;
  let width = 0;
  let scrubbing: { pointerId: number; wasPlaying: boolean } | null = null;
  /** The distance under a hovering pointer, drawn on the graph, or null. */
  let hover_m: number | null = null;
  /** The host's cursor (`setCursor`): the distance a tick is drawn at, or null. */
  let cursor_m: number | null = viewer.getCursor?.()?.distance ?? null;
  const cleanups: Array<() => void> = [];

  // What only changes with the data, the size or the theme is made once per change, not once per progress event: the layout, the
  // canvas size (setting it clears the canvas) and the colours (each read is a getComputedStyle). `dirty` says to redo them.
  let dirty = true;
  let dpr = 1;
  let canvasHeight = profileHeight(0);
  let colors: ProfileColors | null = null;
  const attributes = new Map<string, string>();
  const setAttr = (name: string, value: string): void => {
    if (attributes.get(name) === value) return;
    attributes.set(name, value);
    root.setAttribute(name, value);
  };

  const refreshLength = (): void => {
    length_m = info.data?.length_m ?? viewer.getFlyover()?.length_m ?? 0;
  };

  /** Where a pixel position (from the profile's left edge) means a place on the route, in the face that is showing. */
  const currentSpan = (): Span | null => {
    if (length_m <= 0) return null;
    if (layout && !canvas.hidden) return layout;
    return { plot: { left: SCRUB_PAD_PX, width: Math.max(1, width - 2 * SCRUB_PAD_PX) }, length_m };
  };

  const syncToggle = (): void => {
    setLabel(toggle, shown ? strings.profileHide : strings.profileShow);
    toggle.setAttribute('aria-expanded', String(shown));
  };

  const draw = (): void => {
    const data = info.data;
    const none = info.status === 'none';
    root.hidden = none;
    toggle.hidden = none;
    // Not measured yet (it was hidden, so it had no width): measure now, so the canvas has its size in this very call.
    if (!root.hidden && width === 0) {
      width = Math.round(root.getBoundingClientRect().width || 0);
      dirty = true;
    }
    const graph = shown && !!data && width >= MIN_WIDTH_PX;
    if (canvas.hidden === graph) dirty = true; // the face changed: the canvas is made again when it comes back
    canvas.hidden = !graph;
    bar.element.hidden = graph || none;
    const waiting = shown && (info.status === 'loading' || info.status === 'unavailable');
    note.hidden = !waiting;
    note.textContent = !waiting ? '' : info.status === 'loading' ? strings.profileLoading : strings.profileUnavailable;
    // While the heights are on their way the graph is not there yet, but its place is kept (its whole height, not just the
    // note's line and the bar): the dock is as tall as it will be, so the part of the map it covers is the same when the opening
    // view is fitted, and the route does not end up under the profile when it arrives. With no profile to come (`unavailable`,
    // `none`) or with it hidden nothing is reserved.
    canvasHeight = profileHeight(width);
    const reserved = shown && info.status === 'loading' ? `${canvasHeight}px` : '';
    if (root.style.minHeight !== reserved) root.style.minHeight = reserved;

    const height_m = profileHeightAt(data, progress_m);
    setAttr('aria-label', graph ? strings.profileLabel : strings.scrubLabel);
    setAttr('aria-valuemax', String(Math.round(length_m)));
    setAttr('aria-valuenow', String(Math.round(progress_m)));
    setAttr('aria-valuetext', valueText(strings, progress_m, length_m, height_m));
    setAttr('aria-disabled', String(length_m <= 0));
    bar.update(length_m > 0 ? progress_m / length_m : 0);
    const cursorShown = cursor_m !== null && length_m > 0 ? Math.min(1, Math.max(0, cursor_m / length_m)) : null;
    bar.cursor(cursorShown, MAP_COLOR_DEFAULTS[themeHost.theme()].cursor);
    if (!graph || !data) {
      layout = null;
      dirty = true;
      return;
    }
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (dirty || !layout) {
      dirty = false;
      dpr = Math.max(1, Math.min(MAX_DEVICE_PIXEL_RATIO, globalThis.devicePixelRatio || 1));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(canvasHeight * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${canvasHeight}px`;
      colors = readProfileColors(root, themeHost.theme());
      const box = { width, height: canvasHeight, padLeft: PAD.left, padRight: PAD.right, padTop: PAD.top, padBottom: PAD.bottom, decimalSeparator: strings.decimalSeparator };
      layout = layoutProfile(data, box);
      // The height labels are measured in the host's font: where they are wider than the room at the left, the plot starts further in.
      if (ctx) {
        const room = labelRoom(ctx, layout.yTicks.map((t) => `${t.label} ${strings.unitM}`), colors.font);
        const padLeft = Math.max(PAD.left, Math.min(room, MAX_PAD_LEFT, Math.floor(width * MAX_PAD_LEFT_SHARE)));
        if (padLeft !== PAD.left) layout = layoutProfile(data, { ...box, padLeft });
      }
    }
    if (!ctx || !layout || !colors) return;
    const plot = layout;
    const markAt = (metres: number, h: number | null) => ({ x: plot.x(metres), y: h === null ? null : plot.y(h) });
    const hover = hover_m === null ? null : markAt(hover_m, profileHeightAt(data, hover_m));
    const cursor = cursor_m === null ? null : markAt(cursor_m, profileHeightAt(data, cursor_m));
    drawProfile(ctx, { layout: plot, width, height: canvasHeight, dpr, marker: markAt(progress_m, height_m), hover, cursor }, colors, strings);
  };

  const measure = (): void => {
    const w = Math.round(root.getBoundingClientRect().width || root.clientWidth || 0);
    if (w !== width) {
      width = w;
      dirty = true;
      draw();
    }
  };

  /** Hides the readout and the hairline under the pointer. */
  const hideReadout = (): void => {
    readout.hide();
    if (hover_m !== null) {
      hover_m = null;
      draw();
    }
  };

  const setShown = (next: boolean): void => {
    if (next === shown) return;
    shown = next;
    dirty = true;
    hideReadout();
    syncToggle();
    draw();
  };
  const onToggle = (): void => setShown(!shown);
  toggle.addEventListener('click', onToggle);
  cleanups.push(() => toggle.removeEventListener('click', onToggle));

  const offProfile = viewer.on('profile', (next) => {
    info = next;
    dirty = true;
    refreshLength();
    // A new route or none: a place the pointer pointed at on the old one means nothing on this.
    readout.hide();
    hover_m = null;
    draw();
  });
  const offProgress = viewer.on('progress', (p) => {
    progress_m = p.progress_m;
    // Only the marker and the slider value change: redraw.
    draw();
  });
  // A theme change: the colours are read again (the variables may have changed with it), and the canvas is drawn from scratch.
  const offTheme = themeHost.onThemeRefresh(() => {
    dirty = true;
    draw();
  });
  // The host's cursor: a tick, nothing more. It runs the full draw() (the canvas is painted again, as for the playhead); it is not throttled.
  const offCursor = viewer.on('cursor', (next) => {
    cursor_m = next ? next.distance : null;
    draw();
  });
  cleanups.push(offProfile, offProgress, offTheme, offCursor);

  // Pointer: a press or a drag moves the camera to that place; a fine pointer over it only shows the readout.
  const distanceOf = (event: PointerEvent): { x: number; metres: number } | null => {
    const span = currentSpan();
    if (!span) return null;
    const x = event.clientX - root.getBoundingClientRect().left;
    return { x, metres: distanceAtX(span, x) };
  };
  const showReadout = (x: number, metres: number): void => readout.show(x, readoutText(strings, metres, profileHeightAt(info.data, metres)));
  const hoverAt = (event: PointerEvent): void => {
    const at = distanceOf(event);
    if (!at) return;
    hover_m = at.metres;
    showReadout(at.x, at.metres);
    draw();
  };
  const seekTo = (event: PointerEvent): void => {
    const at = distanceOf(event);
    if (!at) return;
    viewer.seek(at.metres);
    showReadout(at.x, at.metres);
  };
  const onDown = (event: PointerEvent): void => {
    // A second finger while one is dragging: the first keeps the drag (its lift is what plays on).
    if (scrubbing || !currentSpan() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    root.focus({ preventScroll: true });
    // Holding the playhead for the drag is for a flyover whose camera follows. When the user has the camera, a pause and the play
    // after it would bring the camera back to the rig (play always does): the playhead goes on under the finger instead, and only
    // the marker moves.
    const flyover = viewer.getFlyover();
    const wasPlaying = !!flyover?.playing && flyover.following !== false;
    if (wasPlaying) viewer.pause();
    scrubbing = { pointerId: event.pointerId, wasPlaying };
    try {
      root.setPointerCapture(event.pointerId);
    } catch {
      // A synthetic event has no pointer to capture: dragging still works while the pointer stays over the profile.
    }
    hover_m = null; // the playhead is under the pointer now
    seekTo(event);
  };
  const isInside = (event: PointerEvent): boolean => {
    const box = root.getBoundingClientRect();
    return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  };
  const onMove = (event: PointerEvent): void => {
    if (scrubbing) {
      if (event.pointerId === scrubbing.pointerId) seekTo(event);
    } else if (isFinePointer(event)) {
      hoverAt(event);
    }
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
    // A finger lifts and is gone; a mouse that is still over the profile goes on hovering (one lifted outside it is not hovering).
    if (event.type === 'pointerup' && isFinePointer(event) && isInside(event)) hoverAt(event);
    else hideReadout();
  };
  const onLeave = (): void => {
    if (!scrubbing) hideReadout();
  };
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('pointerleave', onLeave);
  cleanups.push(
    () => root.removeEventListener('pointerdown', onDown),
    () => root.removeEventListener('pointermove', onMove),
    () => root.removeEventListener('pointerup', onUp),
    () => root.removeEventListener('pointercancel', onUp),
    () => root.removeEventListener('pointerleave', onLeave),
  );

  // Keyboard: arrows, page keys, Home and End.
  const onKey = (event: KeyboardEvent): void => {
    const delta = length_m > 0 ? keyboardDelta(event.key, event.shiftKey, length_m) : null;
    if (delta === null) return;
    event.preventDefault();
    const target = delta === Infinity ? length_m : delta === -Infinity ? 0 : progress_m + delta;
    viewer.seek(Math.min(length_m, Math.max(0, target)));
  };
  root.addEventListener('keydown', onKey);
  cleanups.push(() => root.removeEventListener('keydown', onKey));

  // The pixel ratio changes when the window moves to another screen or the page is zoomed: the canvas is made again at the new one.
  // A media query for the ratio holds only until the ratio changes, so it is set up again after each change.
  if (typeof globalThis.matchMedia === 'function') {
    let stop = (): void => {};
    const watchRatio = (): void => {
      const query = globalThis.matchMedia(`(resolution: ${globalThis.devicePixelRatio || 1}dppx)`);
      const onChange = (): void => {
        stop();
        dirty = true;
        draw();
        watchRatio();
      };
      query.addEventListener('change', onChange);
      stop = () => query.removeEventListener('change', onChange);
    };
    watchRatio();
    cleanups.push(() => stop());
  }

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
  refreshLength();
  syncToggle();
  measure();
  draw();

  return {
    toggle,
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup();
      root.remove();
      toggle.remove();
    },
  };
}

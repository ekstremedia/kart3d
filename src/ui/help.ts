/**
 * The help: a modal dialog opened by the «?» button in the rail (or the `?` key). A bottom sheet on a narrow container, a centred
 * panel on a wide one (the stylesheet decides), scrollable, and inside the viewer's element, so the host's variables reach it and
 * it never leaves the box of a small embed. It is a `div` with `role="dialog"` and `aria-modal`, not a `<dialog>` opened with
 * `showModal()`: that goes to the browser's top layer, which is the whole window, not the viewer's box.
 *
 * It is named by its visible heading; focus moves in when it opens and stays in (Tab wraps), and while it is open the rest of the
 * viewer (the rail, the dock, the map) is `inert`, so nothing under the dim part can take focus or a key press. Escape, the close
 * button and a press outside close it, and focus goes back to the button that opened it. The sheet stops above the credits line
 * (`reserve`), which stays on screen and live: a click on a credit link leaves focus there, so Escape and Tab are heard on the
 * viewer's element while the help is open, not only on the layer. Opening it touches nothing else: a flyover under way goes on.
 * What it says is `helpContent.ts`; this file draws it.
 */

import type { MapColors } from '../map/mapTheme.js';
import { el } from './dom.js';
import { iconButton } from './buttons.js';
import type { HelpGroup, HelpRow, HelpSection, Swatch } from './helpContent.js';
import type { Strings } from './strings.js';

export interface Help {
  isOpen(): boolean;
  open(): void;
  /** Closes the help and gives focus back to its button. */
  close(): void;
  /** Builds the map data again, from `credits()`: for a basemap that changed while the help is open. Does nothing when it is closed. */
  refreshCredits(): void;
  /** Removes the sheet and every listener; focus is left where it is. */
  dispose(): void;
}

export interface HelpOptions {
  strings: Strings;
  /** The «?» button: it opens the help, says `aria-expanded`, and gets focus back. */
  button: HTMLButtonElement;
  /** The overlay the sheet is added to. It must be a positioned element. */
  overlay: HTMLElement;
  /** The viewer's element: while the help is open, Escape and Tab are heard here (so also with focus on a credit link) and stray focus is called back. */
  host: HTMLElement;
  /** What is made `inert` while the help is open (the rail, the dock, the map): asked each time it opens. The credits line is left out, and stays live. */
  inert(): HTMLElement[];
  /** What to say, asked each time the help opens (the device and the map on show may have changed). */
  sections(): HelpSection[];
  /** The credits of the map on show, one element each, for the map data. */
  credits(): HTMLElement[];
  /** The colours the map draws the route layers with now. Read when the help opens and when the theme is refreshed. */
  colors(): MapColors;
  /** Calls the listener when the theme changes (or is set again with the same value). Returns the unsubscribe function. */
  onThemeRefresh(listener: () => void): () => void;
  /** An element whose height the sheet leaves free at the bottom: the credits line. */
  reserve: HTMLElement;
}

/** What the device is, as far as the help cares: where a touch screen is the main input, its gestures come first; where there is no keyboard to speak of, the keys are left out. */
export interface DeviceHints {
  touchFirst: boolean;
  keyboard: boolean;
}

/**
 * A coarse main pointer (a finger) puts the touch gestures first. A keyboard is taken to be there when any input can hover or is
 * fine (a mouse, a trackpad, a pen): a phone or a tablet on its own has neither, one with a trackpad or a mouse has. Without
 * `matchMedia` nothing is known, and the help assumes a mouse and a keyboard.
 */
export function readDeviceHints(): DeviceHints {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return { touchFirst: false, keyboard: true };
  return {
    touchFirst: window.matchMedia('(pointer: coarse)').matches,
    keyboard: window.matchMedia('(any-pointer: fine), (any-hover: hover)').matches,
  };
}

/** The colours of a swatch: its fill, and the ring round it (a line has the wide white casing under it, a dot the ring the map draws). */
function swatchColors(kind: Swatch, c: MapColors): [fill: string, ring: string] {
  switch (kind) {
    case 'route':
      return [c.route, c.casing];
    case 'walked':
      return [c.walked, c.casing];
    case 'start':
      return [c.start, c.markerStroke];
    case 'end':
      return [c.end, c.markerStroke];
    case 'position':
      return [c.position, c.positionStroke];
  }
}

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex="0"]';
const SCROLL_KEYS: ReadonlySet<string> = new Set(['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' ']);

/** Makes the id of each help's heading its own: the dialog and its body are named by it. */
let instances = 0;

export function createHelp(options: HelpOptions): Help {
  const { strings, button, overlay, host } = options;

  const layer = el('div', 'kart3d-help');
  layer.hidden = true;
  const panel = el('div', 'kart3d-help-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.tabIndex = -1;
  const head = el('div', 'kart3d-help-head');
  const title = el('h2', 'kart3d-help-title', strings.helpTitle);
  title.id = `kart3d-help-title-${++instances}`;
  panel.setAttribute('aria-labelledby', title.id); // the visible heading names the dialog: no second copy of the words
  const closeButton = iconButton('kart3d-help-close', strings.helpClose, 'close');
  head.append(title, closeButton);
  const body = el('div', 'kart3d-help-body');
  body.tabIndex = 0; // a keyboard can scroll it
  body.setAttribute('role', 'region'); // a tab stop that is read out needs a name
  body.setAttribute('aria-labelledby', title.id);
  panel.append(head, body);
  layer.append(panel);
  overlay.append(layer);

  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');

  let open = false;
  let swatches: Array<{ element: HTMLElement; kind: Swatch }> = [];
  let offTheme: (() => void) | null = null;
  let observer: ResizeObserver | null = null;
  let creditList: HTMLElement | null = null;
  /** What this help made inert (not what the host had), to give back. */
  let inerted: HTMLElement[] = [];

  const row = (item: HelpRow): HTMLElement => {
    const li = el('li', 'kart3d-help-row');
    if (item.swatch) {
      const swatch = el('span', `kart3d-swatch kart3d-swatch-${item.swatch}`);
      swatch.setAttribute('aria-hidden', 'true');
      swatches.push({ element: swatch, kind: item.swatch });
      li.append(swatch);
    }
    if (item.keys) {
      const keys = el('span', 'kart3d-help-keys');
      item.keys.forEach((key, i) => {
        if (i > 0) keys.append(document.createTextNode(' / '));
        keys.append(el('kbd', 'kart3d-key', key));
      });
      li.append(keys);
    }
    const text = el('span', 'kart3d-help-text');
    if (item.term) text.append(el('strong', 'kart3d-help-term', item.term), document.createTextNode(' '));
    text.append(document.createTextNode(item.text));
    li.append(text);
    return li;
  };

  const group = (item: HelpGroup): HTMLElement => {
    const wrap = el('div', 'kart3d-help-group');
    if (item.label) wrap.append(el('h4', 'kart3d-help-label', item.label));
    const list = el('ul', 'kart3d-help-list');
    list.append(...item.rows.map(row));
    wrap.append(list);
    return wrap;
  };

  const section = (item: HelpSection): HTMLElement => {
    const wrap = el('section', `kart3d-help-section kart3d-help-${item.id}`);
    wrap.append(el('h3', 'kart3d-help-heading', item.heading));
    if (item.intro) wrap.append(el('p', 'kart3d-help-intro', item.intro));
    if (item.id === 'data') {
      creditList = el('ul', 'kart3d-help-list');
      fillCredits(creditList);
      wrap.append(creditList);
    } else wrap.append(...item.groups.map(group));
    return wrap;
  };

  /** The credits of the map on show, one row each. */
  const fillCredits = (list: HTMLElement): void => {
    list.replaceChildren(
      ...options.credits().map((credit) => {
        const li = el('li', 'kart3d-help-row');
        li.append(credit);
        return li;
      }),
    );
  };

  /** Paints the swatches in the colours the map draws now. */
  const paintSwatches = (): void => {
    const colors = options.colors();
    for (const { element, kind } of swatches) {
      const [fill, ring] = swatchColors(kind, colors);
      element.style.setProperty('--k3d-swatch', fill);
      element.style.setProperty('--k3d-swatch-ring', ring);
    }
  };

  const reserveHeight = (): void => {
    layer.style.setProperty('--k3d-help-reserve', `${Math.ceil(options.reserve.getBoundingClientRect().height)}px`);
  };

  const focusables = (): HTMLElement[] => [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => !node.hidden);

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    // With focus on the panel (where it lands, so that its name is read) the scroll keys have no scroller of their own and would scroll
    // the host's page: the body is where they scroll, so focus goes there first (the browser acts on the key after this handler).
    if (SCROLL_KEYS.has(event.key) && event.composedPath()[0] === panel) body.focus({ preventScroll: true });
    if (event.key !== 'Tab') return;
    const items = focusables();
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const at = event.composedPath()[0];
    const outside = !items.includes(at as HTMLElement);
    if (event.shiftKey && (at === panel || at === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (at === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  };
  // Stray focus (a click on a credit link left it on the credits line, which stays live; anything else in the viewer is inert, but
  // not every browser knows `inert`): back into the panel, unless it is on the credits line or outside the viewer altogether.
  const onFocusin = (event: FocusEvent): void => {
    const at = event.composedPath()[0];
    if (!(at instanceof Node) || layer.contains(at) || options.reserve.contains(at)) return;
    panel.focus();
  };
  // A press on the dim part, outside the panel, closes it when it is over (the click), not when it starts: the browser moves focus
  // to the page as the press goes down, which would undo the focus `close` gives back to «?». It is a press outside only if it went
  // down and up on the dim part itself: a drag that began inside the panel (to scroll, to select) and ended on the dim part is
  // not, and neither is one that began on the dim part and ended on the panel (the click then lands on the layer, the common
  // ancestor, so the click's target alone cannot tell).
  let pressedOutside = false;
  let releasedOutside = false;
  const onPointerdown = (event: Event): void => {
    pressedOutside = event.target === layer;
    releasedOutside = false;
  };
  const onPointerup = (event: Event): void => {
    releasedOutside = event.target === layer;
  };
  const onLayerClick = (event: Event): void => {
    const outside = pressedOutside && releasedOutside && event.target === layer;
    pressedOutside = false;
    releasedOutside = false;
    if (outside) close();
  };
  // A wheel on the dim part or the header has nothing to scroll in the sheet, and would scroll the host's page (a wheel's default
  // goes to the nearest scrollable ancestor, and `overscroll-behavior` only holds a scroller's own overscroll): not that. The body's
  // own wheel is left alone; at its ends `overscroll-behavior: contain` keeps it from the page.
  const onWheel = (event: WheelEvent): void => {
    if (!(event.target instanceof Node) || !body.contains(event.target)) event.preventDefault();
  };
  const onButton = (): void => {
    if (open) close();
    else show();
  };
  const onClose = (): void => close();

  function show(): void {
    if (open) return;
    open = true;
    swatches = [];
    body.replaceChildren(...options.sections().map(section));
    body.scrollTop = 0;
    paintSwatches();
    reserveHeight();
    layer.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    inerted = options.inert().filter((node) => !node.hasAttribute('inert'));
    for (const node of inerted) node.setAttribute('inert', '');
    host.addEventListener('keydown', onKeydown);
    host.addEventListener('focusin', onFocusin);
    offTheme = options.onThemeRefresh(paintSwatches);
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(reserveHeight);
      observer.observe(options.reserve);
    }
    panel.focus();
  }

  function stop(): void {
    open = false;
    layer.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    host.removeEventListener('keydown', onKeydown);
    host.removeEventListener('focusin', onFocusin);
    for (const node of inerted) node.removeAttribute('inert');
    inerted = [];
    creditList = null;
    offTheme?.();
    offTheme = null;
    observer?.disconnect();
    observer = null;
  }

  function close(): void {
    if (!open) return;
    stop();
    button.focus();
  }

  button.addEventListener('click', onButton);
  closeButton.addEventListener('click', onClose);
  layer.addEventListener('pointerdown', onPointerdown);
  layer.addEventListener('pointerup', onPointerup);
  layer.addEventListener('click', onLayerClick);
  layer.addEventListener('wheel', onWheel, { passive: false }); // it cancels the wheel, so it cannot be passive

  return {
    isOpen: () => open,
    open: show,
    close,
    refreshCredits() {
      if (open && creditList) fillCredits(creditList);
    },
    dispose() {
      if (open) stop();
      button.removeEventListener('click', onButton);
      closeButton.removeEventListener('click', onClose);
      layer.removeEventListener('pointerdown', onPointerdown);
      layer.removeEventListener('pointerup', onPointerup);
      layer.removeEventListener('click', onLayerClick);
      layer.removeEventListener('wheel', onWheel);
      button.removeAttribute('aria-haspopup');
      button.removeAttribute('aria-expanded');
      layer.remove();
    },
  };
}

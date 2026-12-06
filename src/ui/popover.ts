/**
 * A small list of choices that opens from a button (the map layers, the flyover speed). It is a menu of radio items: the button
 * says `aria-haspopup` and `aria-expanded`, the arrow keys move in the list, Escape closes it and gives focus back to the
 * button, a press anywhere else closes it, and so does choosing. It is placed beside or above its button and kept inside the
 * overlay it lives in, however small that is.
 */

import { el } from './dom.js';

export interface PopoverItem {
  value: string;
  label: string;
}

export interface PopoverOptions {
  /** The button that opens it. */
  anchor: HTMLButtonElement;
  /** The overlay the list is added to and stays inside. It must be a positioned element. */
  host: HTMLElement;
  /** The list's name for screen readers. */
  label: string;
  items: readonly PopoverItem[];
  /** Beside the button (a button in the rail, the list opens towards the map), or above it (a button in the dock). */
  placement: 'beside' | 'above';
  /** The user chose an item. The list closes after this. */
  onChoose(value: string): void;
}

export interface Popover {
  /** Marks which item is the current one. */
  setValue(value: string): void;
  isOpen(): boolean;
  /** Closes the list, without moving focus. */
  close(): void;
  /** Closes the list and removes it and every listener. */
  dispose(): void;
}

/** Space kept between the list and its button, and between the list and the edge of the overlay, in pixels. */
const GAP_PX = 6;
const EDGE_PX = 8;

/** The list that is open in an overlay: opening another one closes it. */
const openOnHost = new WeakMap<HTMLElement, Popover>();

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(value, Math.max(low, high)));

export function createPopover(options: PopoverOptions): Popover {
  const { anchor, host, placement } = options;
  const menu = el('div', 'kart3d-popover');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', options.label);
  menu.hidden = true;
  const items = options.items.map((item) => {
    const button = el('button', 'kart3d-menuitem', item.label);
    button.type = 'button';
    button.tabIndex = -1;
    button.setAttribute('role', 'menuitemradio');
    button.setAttribute('aria-checked', 'false');
    button.dataset.value = item.value;
    return button;
  });
  menu.append(...items);
  host.append(menu);
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'false');

  let open = false;
  let value: string | null = null;
  // Set by a press on the list or on its button, which the page-wide listener below reads. A press is not told apart by the path
  // the page-wide listener sees: from there a press inside a closed shadow root is retargeted to the root's host, with the list
  // out of the path, so the list would close before the click that chooses.
  let pressedInside = false;
  const onInsidePress = (): void => {
    pressedInside = true;
  };

  const place = (): void => {
    menu.style.left = '0px';
    menu.style.top = '0px';
    const h = host.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    let left: number;
    let top: number;
    if (placement === 'beside') {
      const before = a.left - h.left;
      const after = h.right - a.right;
      const fitsBefore = before >= m.width + GAP_PX + EDGE_PX;
      left = fitsBefore || before >= after ? a.left - GAP_PX - m.width - h.left : a.right + GAP_PX - h.left;
      top = a.top - h.top;
    } else {
      const above = a.top - h.top;
      const below = h.bottom - a.bottom;
      const fitsAbove = above >= m.height + GAP_PX + EDGE_PX;
      top = fitsAbove || above >= below ? a.top - GAP_PX - m.height - h.top : a.bottom + GAP_PX - h.top;
      left = a.right - m.width - h.left;
    }
    menu.style.left = `${clamp(left, EDGE_PX, h.width - m.width - EDGE_PX)}px`;
    menu.style.top = `${clamp(top, EDGE_PX, h.height - m.height - EDGE_PX)}px`;
  };

  // In the bubbling phase, so the list's and the button's own listeners have run first (and set `pressedInside`).
  const onOutside = (event: Event): void => {
    const path = event.composedPath();
    const inside = pressedInside || path.includes(menu) || path.includes(anchor);
    pressedInside = false;
    if (!inside) close(false);
  };
  const onResize = (): void => close(false);

  function close(returnFocus: boolean): void {
    if (!open) return;
    open = false;
    menu.hidden = true;
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside);
    window.removeEventListener('resize', onResize);
    if (openOnHost.get(host) === self) openOnHost.delete(host);
    if (returnFocus) anchor.focus();
  }

  function show(): void {
    if (open) return;
    openOnHost.get(host)?.close(); // one list at a time in an overlay
    open = true;
    pressedInside = false;
    menu.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    place();
    document.addEventListener('pointerdown', onOutside);
    window.addEventListener('resize', onResize);
    openOnHost.set(host, self);
    (items.find((i) => i.dataset.value === value) ?? items[0])?.focus();
  }

  const onAnchorClick = (): void => (open ? close(true) : show());
  const onAnchorKey = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    show();
  };
  const move = (from: number, step: number): void => items[(from + step + items.length) % items.length]?.focus();
  const onMenuKey = (event: KeyboardEvent): void => {
    // The item the key went to. Not `document.activeElement`: inside a shadow root that is the root's host.
    const at = items.indexOf(event.target as HTMLButtonElement);
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        move(at, 1);
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        move(at, -1);
        break;
      case 'Home':
        items[0]?.focus();
        break;
      case 'End':
        items[items.length - 1]?.focus();
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        // Leave the list for the button, and let the key carry on from there.
        close(true);
        return;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  const onMenuClick = (event: Event): void => {
    const item = (event.target as Element).closest<HTMLElement>('.kart3d-menuitem');
    if (!item || !menu.contains(item)) return;
    close(true);
    options.onChoose(item.dataset.value ?? '');
  };

  anchor.addEventListener('click', onAnchorClick);
  anchor.addEventListener('keydown', onAnchorKey);
  anchor.addEventListener('pointerdown', onInsidePress);
  menu.addEventListener('keydown', onMenuKey);
  menu.addEventListener('click', onMenuClick);
  menu.addEventListener('pointerdown', onInsidePress);

  const self: Popover = {
    setValue(next) {
      value = next;
      for (const item of items) item.setAttribute('aria-checked', String(item.dataset.value === next));
    },
    isOpen: () => open,
    close: () => close(false),
    dispose() {
      close(false);
      anchor.removeEventListener('click', onAnchorClick);
      anchor.removeEventListener('keydown', onAnchorKey);
      anchor.removeEventListener('pointerdown', onInsidePress);
      anchor.removeAttribute('aria-haspopup');
      anchor.removeAttribute('aria-expanded');
      menu.remove();
    },
  };
  return self;
}

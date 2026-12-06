// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPopover } from '../../src/ui/popover.js';
import type { Popover } from '../../src/ui/popover.js';

const ITEMS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
];

function setup(placement: 'beside' | 'above' = 'beside') {
  const host = document.createElement('div');
  const anchor = document.createElement('button');
  const other = document.createElement('button');
  host.append(anchor);
  document.body.append(host, other);
  const onChoose = vi.fn();
  const popover = createPopover({ anchor, host, label: 'Layers', items: ITEMS, placement, onChoose });
  popover.setValue('b');
  const menu = host.querySelector('.kart3d-popover') as HTMLElement;
  const items = [...menu.querySelectorAll('button')] as HTMLButtonElement[];
  const key = (target: Element, k: string) => {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  return { host, anchor, other, popover, menu, items, onChoose, key };
}

let current: Popover | null = null;
afterEach(() => {
  current?.dispose();
  current = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('the popover list', () => {
  it('is a closed menu of radio items to begin with, and its button says so', () => {
    const { anchor, menu, items, popover } = setup();
    current = popover;
    expect(menu.hidden).toBe(true);
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.getAttribute('aria-label')).toBe('Layers');
    expect(items.map((i) => [i.textContent, i.getAttribute('role'), i.getAttribute('aria-checked')])).toEqual([
      ['Alpha', 'menuitemradio', 'false'],
      ['Beta', 'menuitemradio', 'true'],
      ['Gamma', 'menuitemradio', 'false'],
    ]);
    expect(anchor.getAttribute('aria-haspopup')).toBe('menu');
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens from its button, with focus on the current item, and a second press closes it', () => {
    const { anchor, menu, items, popover } = setup();
    current = popover;
    anchor.click();
    expect(popover.isOpen()).toBe(true);
    expect(menu.hidden).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(items[1]);
    anchor.click();
    expect(popover.isOpen()).toBe(false);
    expect(menu.hidden).toBe(true);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens with the arrow keys on its button too', () => {
    const { anchor, key, popover } = setup();
    current = popover;
    const event = key(anchor, 'ArrowDown');
    expect(event.defaultPrevented).toBe(true);
    expect(popover.isOpen()).toBe(true);
  });

  it('closes on a choice, hands the value over, and focus goes back to the button', () => {
    const { anchor, items, popover, onChoose } = setup();
    current = popover;
    anchor.click();
    items[2]?.click();
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('c');
    expect(popover.isOpen()).toBe(false);
    expect(document.activeElement).toBe(anchor);
  });

  it('closes on Escape and focus returns to the button, and nothing is chosen', () => {
    const { anchor, menu, items, popover, onChoose, key } = setup();
    current = popover;
    anchor.click();
    const event = key(items[1] as HTMLElement, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(popover.isOpen()).toBe(false);
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(anchor);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('closes on a press outside, but not on a press inside the list or on its own button', () => {
    const { anchor, other, menu, items, popover } = setup();
    current = popover;
    anchor.click();
    items[0]?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    menu.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    anchor.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(popover.isOpen()).toBe(true);
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(popover.isOpen()).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });

  it('moves with the arrow keys, wrapping round, and with Home and End', () => {
    const { anchor, items, key, popover } = setup();
    current = popover;
    anchor.click();
    expect(document.activeElement).toBe(items[1]);
    key(items[1] as HTMLElement, 'ArrowDown');
    expect(document.activeElement).toBe(items[2]);
    key(items[2] as HTMLElement, 'ArrowDown');
    expect(document.activeElement).toBe(items[0]);
    key(items[0] as HTMLElement, 'ArrowUp');
    expect(document.activeElement).toBe(items[2]);
    key(items[2] as HTMLElement, 'Home');
    expect(document.activeElement).toBe(items[0]);
    key(items[0] as HTMLElement, 'End');
    expect(document.activeElement).toBe(items[2]);
  });

  it('Tab leaves the list for the button and does not swallow the key', () => {
    const { anchor, items, key, popover } = setup();
    current = popover;
    anchor.click();
    const event = key(items[1] as HTMLElement, 'Tab');
    expect(event.defaultPrevented).toBe(false);
    expect(popover.isOpen()).toBe(false);
    expect(document.activeElement).toBe(anchor);
  });

  it('follows setValue', () => {
    const { items, popover } = setup();
    current = popover;
    popover.setValue('c');
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
  });

  it('stays inside its overlay: beside the button when there is room, on the other side when there is not, never past an edge', () => {
    const { host, anchor, menu, popover } = setup('beside');
    current = popover;
    const rect = (x: number, y: number, w: number, h: number): DOMRect => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) });
    host.getBoundingClientRect = () => rect(0, 0, 320, 400);
    menu.getBoundingClientRect = () => rect(0, 0, 160, 140);
    // The rail's button at the right edge: the list opens to its left.
    anchor.getBoundingClientRect = () => rect(268, 20, 44, 44);
    anchor.click();
    expect(Number.parseFloat(menu.style.left)).toBe(268 - 6 - 160);
    expect(Number.parseFloat(menu.style.top)).toBe(20);
    anchor.click();
    // A button near the left edge: no room before it, so after it.
    anchor.getBoundingClientRect = () => rect(8, 380, 44, 44);
    anchor.click();
    expect(Number.parseFloat(menu.style.left)).toBe(52 + 6);
    // ... and not below the bottom of the overlay.
    expect(Number.parseFloat(menu.style.top)).toBe(400 - 140 - 8);
  });

  it('opens above a button in the dock, with its right edge on the button\'s, and below it when there is no room above', () => {
    const { host, anchor, menu, popover } = setup('above');
    current = popover;
    const rect = (x: number, y: number, w: number, h: number): DOMRect => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) });
    host.getBoundingClientRect = () => rect(0, 0, 390, 700);
    menu.getBoundingClientRect = () => rect(0, 0, 100, 180);
    anchor.getBoundingClientRect = () => rect(300, 620, 70, 44);
    anchor.click();
    expect(Number.parseFloat(menu.style.top)).toBe(620 - 6 - 180);
    expect(Number.parseFloat(menu.style.left)).toBe(370 - 100);
    anchor.click();
    anchor.getBoundingClientRect = () => rect(300, 20, 70, 44);
    anchor.click();
    expect(Number.parseFloat(menu.style.top)).toBe(20 + 44 + 6);
  });

  it('dispose removes the list, closes it and removes every listener it put on the page', () => {
    const { anchor, host, other, popover, onChoose } = setup();
    const addDocument = vi.spyOn(document, 'addEventListener');
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    const addWindow = vi.spyOn(window, 'addEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    anchor.click();
    const pressListener = addDocument.mock.calls.find(([type]) => type === 'pointerdown')?.[1];
    const resizeListener = addWindow.mock.calls.find(([type]) => type === 'resize')?.[1];
    expect(pressListener).toBeTypeOf('function');
    expect(resizeListener).toBeTypeOf('function');
    popover.dispose();
    // The very functions that were added are the ones taken away.
    expect(removeDocument.mock.calls.filter(([type, fn]) => type === 'pointerdown' && fn === pressListener)).toHaveLength(1);
    expect(removeWindow.mock.calls.filter(([type, fn]) => type === 'resize' && fn === resizeListener)).toHaveLength(1);
    expect(host.querySelector('.kart3d-popover')).toBeNull();
    expect(anchor.hasAttribute('aria-haspopup')).toBe(false);
    anchor.click();
    expect(popover.isOpen()).toBe(false);
    expect(onChoose).not.toHaveBeenCalled();
    removeDocument.mockClear();
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    window.dispatchEvent(new Event('resize'));
    expect(removeDocument).not.toHaveBeenCalled(); // nothing of ours is left to react
    addDocument.mockRestore();
    removeDocument.mockRestore();
    addWindow.mockRestore();
    removeWindow.mockRestore();
  });

  it('only one list is open in an overlay: opening a second closes the first, with no press in between', () => {
    const host = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    host.append(first, second);
    document.body.append(host);
    const a = createPopover({ anchor: first, host, label: 'A', items: ITEMS, placement: 'beside', onChoose: vi.fn() });
    const b = createPopover({ anchor: second, host, label: 'B', items: ITEMS, placement: 'above', onChoose: vi.fn() });
    first.click();
    expect(a.isOpen()).toBe(true);
    second.click(); // a click with no pointerdown before it (a key, a screen reader)
    expect(a.isOpen()).toBe(false);
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(b.isOpen()).toBe(true);
    first.click();
    expect(b.isOpen()).toBe(false);
    expect(a.isOpen()).toBe(true);
    a.dispose();
    b.dispose();
  });

  describe.each(['open', 'closed'] as const)('in a %s shadow root', (mode) => {
    function inShadow() {
      const shadowHost = document.createElement('div');
      document.body.append(shadowHost);
      const root = shadowHost.attachShadow({ mode });
      const host = document.createElement('div');
      const anchor = document.createElement('button');
      host.append(anchor);
      root.append(host);
      const popover = createPopover({ anchor, host, label: 'Layers', items: ITEMS, placement: 'beside', onChoose: vi.fn() });
      popover.setValue('a');
      const items = [...host.querySelectorAll<HTMLButtonElement>('.kart3d-menuitem')];
      return { shadowHost, root, anchor, popover, items };
    }
    const key = (target: Element, k: string): void => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
    };

    it('the arrow keys walk the items (document.activeElement is the root\'s host there)', () => {
      const { root, anchor, popover, items } = inShadow();
      current = popover;
      anchor.click();
      expect(root.activeElement).toBe(items[0]);
      key(items[0] as HTMLElement, 'ArrowDown');
      expect(root.activeElement).toBe(items[1]);
      key(items[1] as HTMLElement, 'ArrowDown');
      expect(root.activeElement).toBe(items[2]);
      key(items[2] as HTMLElement, 'ArrowDown');
      expect(root.activeElement).toBe(items[0]);
      key(items[0] as HTMLElement, 'ArrowUp');
      expect(root.activeElement).toBe(items[2]);
    });

    it('a press on an item or on the button does not close the list before the click, and a press elsewhere does', () => {
      const { shadowHost, root, anchor, popover, items } = inShadow();
      current = popover;
      anchor.click();
      // What a page-wide listener is told in a browser about a press inside a closed root: the path leaves out what is in the root.
      if (mode === 'closed') {
        const real = Event.prototype.composedPath;
        vi.spyOn(Event.prototype, 'composedPath').mockImplementation(function (this: Event) {
          const path = real.call(this);
          return this.currentTarget === document ? path.filter((node) => !(node instanceof Node && node.getRootNode() === root)) : path;
        });
      }
      const press = (target: Element): void => {
        target.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
      };
      press(items[1] as HTMLElement);
      expect(popover.isOpen()).toBe(true);
      press(anchor);
      expect(popover.isOpen()).toBe(true);
      shadowHost.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true })); // on the page, the host's own box
      expect(popover.isOpen()).toBe(false);
    });
  });
});

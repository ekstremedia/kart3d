// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { SHORTCUT_KEYS, availableShortcuts, mountShortcuts } from '../../src/ui/shortcuts.js';
import type { ShortcutId, ShortcutTargets } from '../../src/ui/shortcuts.js';

type ButtonId = Exclude<keyof ShortcutTargets, 'speed'>;
const BUTTONS: ButtonId[] = ['play', 'stop', 'fit', 'mode', 'profile', 'layers', 'fullscreen', 'help'];

/** A viewer's element: the map's canvas (outside the overlay) and the overlay with a button for each shortcut, a text field and a list. */
function setup() {
  const element = document.createElement('div');
  // MapLibre's canvas container is inside the viewer's element, so its own key handler runs before one on the element (bubbling).
  const container = document.createElement('div');
  const reached = vi.fn<() => void>(); // MapLibre's KeyboardHandler, standing in: it zooms on `+` and on the same key with Shift
  container.addEventListener('keydown', reached);
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  container.append(canvas);
  const overlay = document.createElement('div');
  const buttons = {} as Record<ButtonId, HTMLButtonElement>;
  const clicks = {} as Record<ButtonId, Mock<() => void>>;
  for (const id of BUTTONS) {
    const button = document.createElement('button');
    clicks[id] = vi.fn<() => void>();
    button.addEventListener('click', clicks[id]);
    buttons[id] = button;
    overlay.append(button);
  }
  const field = document.createElement('input');
  const editable = document.createElement('div');
  editable.setAttribute('contenteditable', 'true');
  const menu = document.createElement('div');
  menu.className = 'kart3d-popover';
  const menuItem = document.createElement('button');
  menu.append(menuItem);
  overlay.append(field, editable, menu);
  element.append(container, overlay);
  const outside = document.createElement('button'); // somewhere else on the page
  document.body.append(element, outside);
  const speed = { enabled: vi.fn(() => true), step: vi.fn() };
  let helpOpen = false;
  const stop = mountShortcuts({ element, overlay, targets: { ...buttons, speed }, helpOpen: () => helpOpen });
  const press = (target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const total = () => BUTTONS.reduce((n, id) => n + clicks[id]!.mock.calls.length, 0) + speed.step.mock.calls.length;
  return { element, canvas, reached, overlay, buttons, clicks, speed, field, editable, menuItem, outside, press, total, stop, setHelpOpen: (open: boolean) => (helpOpen = open) };
}

afterEach(() => document.body.replaceChildren());

const KEY_TO_BUTTON: Array<[string, ButtonId]> = [
  ['k', 'play'],
  ['s', 'stop'],
  ['f', 'fit'],
  ['3', 'mode'],
  ['h', 'profile'],
  ['l', 'layers'],
  ['e', 'fullscreen'],
  ['?', 'help'],
];

describe('the shortcuts', () => {
  it.each(KEY_TO_BUTTON)('%s presses the %s button once, from the map and from a button in the viewer, and keeps the page from reacting', (key, id) => {
    const t = setup();
    const fromMap = t.press(t.canvas, key, key === '?' ? { shiftKey: true } : {});
    expect(t.clicks[id]).toHaveBeenCalledTimes(1);
    expect(fromMap.defaultPrevented).toBe(true);
    t.press(t.buttons.stop, key, key === '?' ? { shiftKey: true } : {});
    expect(t.clicks[id]).toHaveBeenCalledTimes(2);
    expect(t.total()).toBe(2);
  });

  it('K and Space both play and pause, and a capital K (Caps Lock) does too', () => {
    const t = setup();
    t.press(t.canvas, 'K');
    t.press(t.canvas, ' ');
    expect(t.clicks.play).toHaveBeenCalledTimes(2);
  });

  it('Space plays only while the map itself has focus: on a button it is that button\'s own, and so on a slider, a link, a field', () => {
    const t = setup();
    t.press(t.buttons.fit, ' ');
    t.press(t.buttons.play, ' ');
    const slider = document.createElement('div');
    slider.setAttribute('role', 'slider');
    t.overlay.append(slider);
    t.press(slider, ' ');
    t.press(t.field, ' ');
    expect(t.total()).toBe(0);
    const space = t.press(t.canvas, ' ');
    expect(t.clicks.play).toHaveBeenCalledTimes(1);
    expect(space.defaultPrevented).toBe(true);
  });

  it('`,` and `.` step the speed down and up, once each, only while the speed button is enabled', () => {
    const t = setup();
    t.press(t.canvas, ',');
    t.press(t.canvas, '.');
    expect(t.speed.step.mock.calls).toEqual([[-1], [1]]);
    t.speed.enabled.mockReturnValue(false);
    const event = t.press(t.canvas, '.');
    expect(t.speed.step).toHaveBeenCalledTimes(2);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does nothing for a button that is disabled or hidden, and lets the key through', () => {
    const t = setup();
    t.buttons.play.disabled = true;
    t.buttons.profile.hidden = true;
    const k = t.press(t.canvas, 'k');
    t.press(t.canvas, 'h');
    expect(t.total()).toBe(0);
    expect(k.defaultPrevented).toBe(false);
  });

  it('does nothing for a shortcut the viewer does not have (no target)', () => {
    const element = document.createElement('div');
    const overlay = document.createElement('div');
    const canvas = document.createElement('canvas');
    element.append(canvas, overlay);
    document.body.append(element);
    const mode = document.createElement('button');
    const onClick = vi.fn();
    mode.addEventListener('click', onClick);
    mountShortcuts({ element, overlay, targets: { mode }, helpOpen: () => false });
    for (const key of ['k', 's', 'f', 'h', ',', '.', ' ']) canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(onClick).not.toHaveBeenCalled();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is deaf to the page: a key pressed outside the viewer does nothing', () => {
    const t = setup();
    for (const [key] of KEY_TO_BUTTON) t.press(t.outside, key);
    t.press(t.outside, ',');
    expect(t.total()).toBe(0);
  });

  it('is deaf while a text field has the key, or a list (a menu) does', () => {
    const t = setup();
    for (const [key] of KEY_TO_BUTTON) {
      t.press(t.field, key);
      t.press(t.editable, key);
      t.press(t.menuItem, key);
    }
    t.press(t.field, ',');
    t.press(t.menuItem, '.');
    expect(t.total()).toBe(0);
  });

  it('is deaf while the help is open, and works again when it closes', () => {
    const t = setup();
    t.setHelpOpen(true);
    t.press(t.canvas, 'k');
    t.press(t.canvas, '?', { shiftKey: true });
    expect(t.total()).toBe(0);
    t.setHelpOpen(false);
    t.press(t.canvas, 'k');
    expect(t.clicks.play).toHaveBeenCalledTimes(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])('is deaf with %o held (the browser\'s and the page\'s own shortcuts)', (modifier) => {
    const t = setup();
    for (const [key] of KEY_TO_BUTTON) t.press(t.canvas, key, modifier);
    t.press(t.canvas, ',', modifier);
    t.press(t.canvas, ' ', modifier);
    expect(t.total()).toBe(0);
  });

  it('leaves Shift and the arrows to the map: Shift with any key but `?` does nothing', () => {
    const t = setup();
    for (const [key] of KEY_TO_BUTTON.filter(([k]) => k !== '?')) t.press(t.canvas, key, { shiftKey: true });
    t.press(t.canvas, 'ArrowLeft', { shiftKey: true });
    expect(t.total()).toBe(0);
  });

  it('does not take a key MapLibre\'s keyboard handler uses: the arrows, + - =', () => {
    const t = setup();
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', '+', '-', '=', '_']) {
      const event = t.press(t.canvas, key);
      expect(event.defaultPrevented, key).toBe(false);
    }
    expect(t.total()).toBe(0);
    const used = Object.values(SHORTCUT_KEYS).flat();
    for (const key of ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', '+', '-', '=', '_']) expect(used).not.toContain(key);
  });

  // MapLibre 6.21's KeyboardHandler zooms on keyCode 61, 107, 171 and 187 (and does not look at Shift): on a Nordic layout `?` is
  // Shift and the key that is `+` elsewhere (187 in Chrome, 171 in Firefox). The help keeps `?`, and keeps that press from the map.
  it.each([187, 171])('`?` on a Nordic layout (Shift and keyCode %i) opens the help and the map\'s own key handler never sees it', (keyCode) => {
    const t = setup();
    const event = t.press(t.canvas, '?', { shiftKey: true, keyCode });
    expect(t.clicks.help).toHaveBeenCalledTimes(1);
    expect(t.reached).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('control: a plain `+` (the same keyCode) does reach the map\'s handler, and so does every key the shortcuts do not take', () => {
    const t = setup();
    t.press(t.canvas, '+', { keyCode: 187 });
    t.press(t.canvas, '=', { keyCode: 187 });
    t.press(t.canvas, 'ArrowUp', { keyCode: 38 });
    expect(t.reached).toHaveBeenCalledTimes(3);
    expect(t.total()).toBe(0);
  });

  it('keeps `?` from the map only when it acts: with no help button, a disabled or hidden one, the help open, a field or a list having the key, or a modifier, the key goes on as before', () => {
    const t = setup();
    t.buttons.help.disabled = true;
    t.press(t.canvas, '?', { shiftKey: true, keyCode: 187 });
    t.buttons.help.disabled = false;
    t.buttons.help.hidden = true;
    t.press(t.canvas, '?', { shiftKey: true, keyCode: 187 });
    t.buttons.help.hidden = false;
    t.setHelpOpen(true);
    t.press(t.canvas, '?', { shiftKey: true, keyCode: 187 });
    t.setHelpOpen(false);
    t.press(t.canvas, '?', { shiftKey: true, ctrlKey: true, keyCode: 187 });
    t.press(t.canvas, '?', { shiftKey: true, isComposing: true, keyCode: 187 });
    expect(t.reached).toHaveBeenCalledTimes(5);
    expect(t.total()).toBe(0);
    // Not under the map's container, so a field or a list never reaches it: they are only not acted on.
    const field = t.press(t.field, '?', { shiftKey: true });
    const menu = t.press(t.menuItem, '?', { shiftKey: true });
    expect(field.defaultPrevented || menu.defaultPrevented).toBe(false);
    expect(t.total()).toBe(0);
    const bare = document.createElement('div');
    const overlay = document.createElement('div');
    const container = document.createElement('div');
    const reached = vi.fn();
    container.addEventListener('keydown', reached);
    bare.append(container, overlay);
    document.body.append(bare);
    mountShortcuts({ element: bare, overlay, targets: {}, helpOpen: () => false });
    container.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true }));
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('a held `?` (auto-repeat) is not kept from the map either, and stopping the shortcuts stops the capture too', () => {
    const t = setup();
    t.press(t.canvas, '?', { shiftKey: true, repeat: true });
    expect(t.reached).toHaveBeenCalledTimes(1);
    t.stop();
    t.press(t.canvas, '?', { shiftKey: true });
    expect(t.reached).toHaveBeenCalledTimes(2);
    expect(t.total()).toBe(0);
  });

  it('is deaf while a composition (an IME) has the key: isComposing, and keyCode 229 (Safari\'s first keydown of one, which says isComposing false)', () => {
    const t = setup();
    for (const [key] of KEY_TO_BUTTON) {
      t.press(t.canvas, key, { isComposing: true });
      t.press(t.canvas, key, { keyCode: 229 });
    }
    t.press(t.canvas, '?', { shiftKey: true, keyCode: 229 });
    expect(t.total()).toBe(0);
    t.press(t.canvas, 'k', { keyCode: 75 });
    expect(t.clicks.play).toHaveBeenCalledTimes(1);
  });

  it('ignores a held key (auto-repeat) and a key already handled by someone else', () => {
    const t = setup();
    t.press(t.canvas, 'k', { repeat: true });
    const handled = new KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true });
    t.canvas.addEventListener('keydown', (e) => e.preventDefault(), { once: true });
    t.canvas.dispatchEvent(handled);
    expect(t.total()).toBe(0);
  });

  it('stops listening when it is stopped', () => {
    const t = setup();
    t.stop();
    t.press(t.canvas, 'k');
    expect(t.total()).toBe(0);
  });

  it('lists the shortcuts a viewer has by what it has', () => {
    expect(availableShortcuts({ flyover: true, profile: true, fit: true, fullscreen: true })).toEqual<ShortcutId[]>(['play', 'stop', 'follow', 'fit', 'mode', 'profile', 'layers', 'fullscreen', 'slower', 'faster', 'help']);
    expect(availableShortcuts({ flyover: true, profile: true, fit: true, fullscreen: false })).not.toContain('fullscreen');
    expect(availableShortcuts({ flyover: false, profile: false, fit: false, fullscreen: false })).toEqual<ShortcutId[]>(['mode', 'layers', 'help']);
    // No list of basemaps to open (one basemap only): no key for it.
    expect(availableShortcuts({ flyover: false, profile: false, fit: false, fullscreen: false, layers: false })).toEqual<ShortcutId[]>(['mode', 'help']);
    expect(availableShortcuts({ flyover: false, profile: false, fit: false, fullscreen: false, layers: true })).toContain('layers');
  });
});

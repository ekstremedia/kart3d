// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FULLSCREEN_FALLBACK_CLASS, createFullscreen } from '../../src/ui/fullscreen.js';
import { fakeFullscreenApi } from '../helpers/fakeFullscreen.js';

const root = document.documentElement;
const restores: Array<() => void> = [];

function viewerElement(): HTMLElement {
  const element = document.createElement('div');
  document.body.append(element);
  return element;
}

/** An element in a page whose browser has the Fullscreen API (faked). */
function withApi() {
  const element = viewerElement();
  const api = fakeFullscreenApi(element);
  restores.push(api.restore);
  const fullscreen = createFullscreen(element);
  restores.push(() => fullscreen.dispose());
  const changes = vi.fn();
  fullscreen.onChange(changes);
  return { element, api, fullscreen, changes };
}

/** An element in a page whose browser has no element full screen: `document.fullscreenEnabled` is false (iPhone Safari). */
function withoutApi(enabled = false) {
  const element = viewerElement();
  const api = fakeFullscreenApi(element, enabled);
  restores.push(api.restore);
  const fullscreen = createFullscreen(element);
  restores.push(() => fullscreen.dispose());
  const changes = vi.fn();
  fullscreen.onChange(changes);
  return { element, api, fullscreen, changes };
}

const escape = (init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  document.body.dispatchEvent(event);
  return event;
};

afterEach(() => {
  // Last made, first undone: a controller is disposed (and the page put back) before its fake API goes.
  for (const restore of restores.splice(0).reverse()) restore();
  document.body.replaceChildren();
  root.removeAttribute('style');
  document.body.removeAttribute('style');
  vi.restoreAllMocks();
  for (const name of ['scrollX', 'scrollY'] as const) Reflect.deleteProperty(window, name);
});

describe('full screen with the Fullscreen API', () => {
  it('a press asks for full screen on the viewer\'s own element, and the state follows the browser, not the press', async () => {
    const { element, api, fullscreen, changes } = withApi();
    fullscreen.toggle();
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(api.requestFullscreen.mock.contexts[0]).toBe(element);
    expect(fullscreen.active()).toBe(false);
    expect(changes).not.toHaveBeenCalled();
    await api.grant();
    expect(fullscreen.active()).toBe(true);
    expect(fullscreen.mode()).toBe('native');
    expect(changes).toHaveBeenCalledTimes(1);
    // No class, no scroll lock: the browser does the sizing.
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(root.style.overflow).toBe('');
  });

  it('a second press leaves with exitFullscreen, and the state flips when the browser says it has', async () => {
    const { api, fullscreen, changes } = withApi();
    fullscreen.toggle();
    await api.grant();
    fullscreen.toggle();
    expect(api.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(fullscreen.active()).toBe(false);
    expect(fullscreen.mode()).toBeNull();
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('an exit the browser made (Escape, its own button) is seen too', async () => {
    const { api, fullscreen, changes } = withApi();
    fullscreen.toggle();
    await api.grant();
    api.exitByBrowser();
    expect(fullscreen.active()).toBe(false);
    expect(changes).toHaveBeenCalledTimes(2);
    expect(api.exitFullscreen).not.toHaveBeenCalled();
  });

  it('another element in full screen is not this one: the state stays off, and a press asks again', () => {
    const { element, api, fullscreen } = withApi();
    Object.defineProperty(document, 'fullscreenElement', { get: () => document.body, configurable: true });
    expect(fullscreen.active()).toBe(false);
    fullscreen.toggle();
    expect(api.requestFullscreen.mock.contexts[0]).toBe(element);
  });

  it('a refused request leaves the visitor with the CSS full screen, not with nothing', async () => {
    const { element, api, fullscreen, changes } = withApi();
    fullscreen.toggle();
    await api.refuse();
    expect(fullscreen.mode()).toBe('fallback');
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(true);
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('a press while the browser has not answered is ignored; one refusal and one grant after it give the CSS full screen and then the real one', async () => {
    const { element, api, fullscreen } = withApi();
    fullscreen.toggle();
    fullscreen.toggle(); // the first request is still waiting: this one asks for nothing and leaves nothing
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(api.exitFullscreen).not.toHaveBeenCalled();
    await api.refuse();
    expect(fullscreen.mode()).toBe('fallback');
    fullscreen.toggle(); // leaves the CSS one
    expect(fullscreen.active()).toBe(false);
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    fullscreen.toggle();
    expect(api.requestFullscreen).toHaveBeenCalledTimes(2);
    await api.grant();
    expect(fullscreen.mode()).toBe('native');
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
  });

  it('a browser full screen that arrives while the CSS one is on ends the CSS one: the two never stack', async () => {
    const { element, api, fullscreen, changes } = withApi();
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
    fullscreen.toggle(); // no API right now: the CSS one
    expect(fullscreen.mode()).toBe('fallback');
    await api.grant(); // the host called requestFullscreen on the element itself
    expect(fullscreen.mode()).toBe('native');
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(root.hasAttribute('style')).toBe(false);
    expect(changes).toHaveBeenCalledTimes(1); // on, and it stayed on: no flicker through "off"
  });

  it('a notification is made once for a change, not for a repeated fullscreenchange', async () => {
    const { api, changes, fullscreen } = withApi();
    fullscreen.toggle();
    await api.grant();
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(changes).toHaveBeenCalledTimes(1);
  });
});

describe('full screen without the Fullscreen API', () => {
  it.each([
    ['document.fullscreenEnabled is false', () => withoutApi(false)],
    [
      'the element has no requestFullscreen',
      () => {
        const made = withoutApi(true);
        Reflect.deleteProperty(made.element, 'requestFullscreen');
        return made;
      },
    ],
  ])('%s: the same press fills the window with CSS, and asks the browser for nothing', (_name, make) => {
    const { element, api, fullscreen, changes } = make();
    fullscreen.toggle();
    expect(api.requestFullscreen).not.toHaveBeenCalled();
    expect(fullscreen.active()).toBe(true);
    expect(fullscreen.mode()).toBe('fallback');
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(true);
    expect(changes).toHaveBeenCalledTimes(1);
    fullscreen.toggle();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(fullscreen.active()).toBe(false);
    expect(api.exitFullscreen).not.toHaveBeenCalled();
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('Escape leaves it, from anywhere in the page, and does nothing once it has left', () => {
    const { element, fullscreen, changes } = withoutApi();
    fullscreen.toggle();
    escape();
    expect(fullscreen.active()).toBe(false);
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(changes).toHaveBeenCalledTimes(2);
    escape();
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('an Escape something else took (a list, the help) or another key does not leave it', () => {
    const { fullscreen } = withoutApi();
    fullscreen.toggle();
    const taken = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    taken.preventDefault();
    document.body.dispatchEvent(taken);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    escape({ isComposing: true });
    expect(fullscreen.active()).toBe(true);
  });

  it('the page does not scroll behind it, and is as it was afterwards (an inline overflow of the page is put back, none stays none)', () => {
    const plain = withoutApi();
    expect(root.hasAttribute('style')).toBe(false);
    plain.fullscreen.toggle();
    expect(root.style.getPropertyValue('overflow')).toBe('hidden');
    expect(root.style.getPropertyPriority('overflow')).toBe('important');
    plain.fullscreen.toggle();
    expect(root.style.getPropertyValue('overflow')).toBe('');
    expect(root.hasAttribute('style')).toBe(false);

    root.setAttribute('style', 'overflow: scroll; color: red');
    const own = withoutApi();
    own.fullscreen.toggle();
    expect(root.style.getPropertyValue('overflow')).toBe('hidden');
    own.fullscreen.toggle();
    expect(root.style.getPropertyValue('overflow')).toBe('scroll');
    expect(root.style.color).toBe('red');
  });

  it('a page that scrolls on the body is held too, and its own inline overflow is put back', () => {
    document.body.setAttribute('style', 'overflow: auto; height: 4000px');
    const { fullscreen } = withoutApi();
    fullscreen.toggle();
    expect(document.body.style.getPropertyValue('overflow')).toBe('hidden');
    expect(document.body.style.getPropertyPriority('overflow')).toBe('important');
    expect(document.body.style.height).toBe('4000px');
    fullscreen.toggle();
    expect(document.body.style.getPropertyValue('overflow')).toBe('auto');
    expect(document.body.style.getPropertyPriority('overflow')).toBe('');
    expect(document.body.style.height).toBe('4000px');
  });

  it('the window\'s scroll position is put back after the last one leaves, if the browser moved it meanwhile', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    Object.defineProperty(window, 'scrollX', { value: 10, configurable: true, writable: true });
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true, writable: true });
    const first = withoutApi();
    const second = withoutApi();
    first.fullscreen.toggle();
    second.fullscreen.toggle();
    (window as { scrollY: number }).scrollY = 0; // what a browser may do to a page that cannot scroll
    (window as { scrollX: number }).scrollX = 0;
    first.fullscreen.toggle();
    expect(scrollTo).not.toHaveBeenCalled(); // one is still in it
    second.fullscreen.toggle();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(10, 300);
  });

  it('a position that did not move is left alone: no scrollTo', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    Object.defineProperty(window, 'scrollX', { value: 0, configurable: true, writable: true });
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true, writable: true });
    const { fullscreen } = withoutApi();
    fullscreen.toggle();
    fullscreen.toggle();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('Escape that leaves it is used up (preventDefault), so with two viewers in it one Escape leaves one: the first to enter', () => {
    const first = withoutApi();
    const second = withoutApi();
    first.fullscreen.toggle();
    second.fullscreen.toggle();
    const leaving = escape();
    expect(leaving.defaultPrevented).toBe(true);
    expect(first.fullscreen.active()).toBe(false);
    expect(second.fullscreen.active()).toBe(true);
    escape();
    expect(second.fullscreen.active()).toBe(false);
    expect(escape().defaultPrevented).toBe(false); // nothing left to leave: the key is not touched
  });

  it('two viewers in it at once share the lock: the page is put back when the last one leaves', () => {
    const first = withoutApi();
    const second = withoutApi();
    first.fullscreen.toggle();
    second.fullscreen.toggle();
    first.fullscreen.toggle();
    expect(root.style.getPropertyValue('overflow')).toBe('hidden');
    second.fullscreen.toggle();
    expect(root.style.getPropertyValue('overflow')).toBe('');
  });
});

describe('dispose', () => {
  it('while in native full screen: leaves it, stops listening, and tells nobody', async () => {
    const { api, fullscreen, changes } = withApi();
    fullscreen.toggle();
    await api.grant();
    fullscreen.dispose();
    expect(api.exitFullscreen).toHaveBeenCalledTimes(1);
    api.exitByBrowser();
    expect(changes).toHaveBeenCalledTimes(1); // the grant only
    fullscreen.toggle();
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1); // a press after dispose does nothing
  });

  it('while in the CSS full screen: removes the class, puts the page back, drops the Escape listener and tells nobody', () => {
    const { element, fullscreen, changes } = withoutApi();
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    fullscreen.toggle();
    fullscreen.dispose();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(root.hasAttribute('style')).toBe(false);
    expect(changes).toHaveBeenCalledTimes(1); // the entering; not the leaving that dispose made
    for (const type of ['keydown']) {
      expect(removed.mock.calls.filter(([name]) => name === type)).toHaveLength(added.mock.calls.filter(([name]) => name === type).length);
    }
    added.mockRestore();
    removed.mockRestore();
  });

  it('removes the fullscreenchange listener it added, even if it never was in full screen', () => {
    const element = viewerElement();
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const fullscreen = createFullscreen(element);
    fullscreen.dispose();
    fullscreen.dispose(); // twice is harmless
    expect(added.mock.calls.filter(([type]) => type === 'fullscreenchange')).toHaveLength(1);
    expect(removed.mock.calls.filter(([type]) => type === 'fullscreenchange')).toHaveLength(1);
    added.mockRestore();
    removed.mockRestore();
  });

  it('a refusal that comes after dispose does not bring the CSS full screen back', async () => {
    const { element, api, fullscreen } = withApi();
    fullscreen.toggle();
    fullscreen.dispose();
    await api.refuse();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(root.hasAttribute('style')).toBe(false);
  });
});

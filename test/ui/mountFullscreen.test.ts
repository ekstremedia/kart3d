// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountUi } from '../../src/ui/mount.js';
import { DEFAULT_SOURCES } from '../../src/map/sources.js';
import { FULLSCREEN_FALLBACK_CLASS } from '../../src/ui/fullscreen.js';
import { en, nb } from '../../src/ui/strings.js';
import { fakeFullscreenApi } from '../helpers/fakeFullscreen.js';
import { uiOptions } from '../helpers/uiOptions.js';
import type { MapViewer, ViewerState } from '../../src/map/viewer.js';

const restores: Array<() => void> = [];

function mount(opts: { api?: boolean; fullscreen?: boolean; strings?: typeof nb; theme?: 'light' | 'dark' } = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const api = fakeFullscreenApi(element, opts.api ?? true);
  restores.push(api.restore);
  const state: ViewerState = { basemap: 'topo', mode: '3d', theme: opts.theme ?? 'light', terrain: 'ok', ready: true };
  const viewer = {
    getState: () => ({ ...state }),
    getSources: () => DEFAULT_SOURCES,
    on: () => () => {},
    setMode: vi.fn(),
    setBasemap: vi.fn(),
  } as unknown as MapViewer;
  const ui = uiOptions(true, opts.fullscreen === undefined ? {} : { fullscreen: opts.fullscreen });
  const unmount = mountUi(viewer, element, opts.strings ?? nb, ui.options);
  restores.push(unmount); // the CSS full screen keeps a lock on the page across tests until it is left
  const button = () => element.querySelector<HTMLButtonElement>('.kart3d-fullscreen');
  const iconName = () => button()?.querySelector('svg')?.getAttribute('class');
  const q = <T extends Element>(selector: string): T => element.querySelector(selector) as T;
  return { element, api, unmount, button, iconName, q };
}

afterEach(() => {
  for (const restore of restores.splice(0).reverse()) restore();
  document.body.replaceChildren();
  document.documentElement.removeAttribute('style');
});

describe('the full-screen button', () => {
  it('is in the rail, before the help button, named for what a press does and not pressed', () => {
    const { element, button, iconName } = mount();
    const names = [...element.querySelectorAll('.kart3d-rail button')].map((b) => b.getAttribute('aria-label'));
    expect(names.slice(-2)).toEqual(['Fullskjerm', 'Hjelp']);
    expect(button()?.getAttribute('aria-pressed')).toBe('false');
    expect(button()?.title).toBe('Fullskjerm');
    expect(iconName()).toContain('kart3d-icon-fullscreen');
  });

  it('a press asks for full screen on the viewer\'s own element; the button follows fullscreenchange in name, pressed state and icon; a second press leaves', async () => {
    const { element, api, button, iconName } = mount();
    button()?.click();
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(api.requestFullscreen.mock.contexts[0]).toBe(element);
    expect(button()?.getAttribute('aria-pressed')).toBe('false'); // until the browser says so
    await api.grant();
    expect(button()?.getAttribute('aria-pressed')).toBe('true');
    expect(button()?.getAttribute('aria-label')).toBe('Avslutt fullskjerm');
    expect(button()?.title).toBe('Avslutt fullskjerm');
    expect(iconName()).toContain('kart3d-icon-fullscreenExit');
    button()?.click();
    expect(api.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(button()?.getAttribute('aria-pressed')).toBe('false');
    expect(button()?.getAttribute('aria-label')).toBe('Fullskjerm');
    expect(iconName()).toContain('kart3d-icon-fullscreen');
    expect(iconName()).not.toContain('Exit');
  });

  it('sees an exit the browser made (Escape, its own button) and says it in the viewer\'s language', async () => {
    const { api, button } = mount({ strings: en });
    expect(button()?.getAttribute('aria-label')).toBe('Full screen');
    button()?.click();
    await api.grant();
    expect(button()?.getAttribute('aria-label')).toBe('Exit full screen');
    api.exitByBrowser();
    expect(button()?.getAttribute('aria-pressed')).toBe('false');
    expect(button()?.getAttribute('aria-label')).toBe('Full screen');
    expect(api.exitFullscreen).not.toHaveBeenCalled();
  });

  it('is the viewer\'s own element that is full screen, and nothing is moved: it keeps its place, its root class and its theme attribute (the host\'s variables are checked in the browser, verify run 20)', async () => {
    const { element, api, button } = mount({ theme: 'dark' });
    const parent = element.parentElement;
    const next = element.nextSibling;
    button()?.click();
    await api.grant();
    expect(api.requestFullscreen.mock.contexts[0]).toBe(element);
    expect(element.parentElement).toBe(parent);
    expect(element.nextSibling).toBe(next);
    expect(element.dataset.kart3dTheme).toBe('dark');
    expect(element.classList.contains('kart3d-root')).toBe(true);
  });

  it('Escape with the help open closes only the help: the CSS full screen stays on, and the next Escape leaves it', () => {
    const { element, button, q } = mount({ api: false });
    button()?.click();
    q<HTMLButtonElement>('.kart3d-help-button').click();
    const layer = q<HTMLElement>('.kart3d-help');
    expect(layer.hidden).toBe(false);
    const escape = (target: Element) => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    escape(q('.kart3d-help-panel'));
    expect(layer.hidden).toBe(true);
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(true);
    expect(button()?.getAttribute('aria-pressed')).toBe('true');
    escape(element);
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
  });

  it('Escape with the map layers list open closes only the list: the CSS full screen stays on, and the next Escape leaves it', () => {
    const { element, button, q } = mount({ api: false });
    button()?.click();
    q<HTMLButtonElement>('.kart3d-layers').click();
    const menu = q<HTMLElement>('.kart3d-popover');
    expect(menu.hidden).toBe(false);
    const escape = (target: Element) => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    escape(q('.kart3d-menuitem'));
    expect(menu.hidden).toBe(true);
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(true);
    escape(element);
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
  });

  it('presses from the E key while focus is in the viewer', () => {
    const { element, api } = mount();
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true, cancelable: true }));
    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('without the API the same button fills the window with CSS, the button is pressed, and Escape and the button leave it', () => {
    const { element, api, button } = mount({ api: false });
    button()?.click();
    expect(api.requestFullscreen).not.toHaveBeenCalled();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(true);
    expect(document.documentElement.style.getPropertyValue('overflow')).toBe('hidden');
    expect(button()?.getAttribute('aria-pressed')).toBe('true');
    expect(button()?.getAttribute('aria-label')).toBe('Avslutt fullskjerm');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(document.documentElement.hasAttribute('style')).toBe(false);
    expect(button()?.getAttribute('aria-pressed')).toBe('false');
    button()?.click();
    button()?.click();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
  });

  it('is never disabled, so a viewer that fills the window can always be left', () => {
    const { button } = mount({ api: false });
    expect(button()?.disabled).toBe(false);
  });

  it('is left out when the fullscreen option is off: no button, no key, no listener on the document', () => {
    const added = vi.spyOn(document, 'addEventListener');
    const { element, api, button } = mount({ fullscreen: false });
    expect(button()).toBeNull();
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true, cancelable: true }));
    expect(api.requestFullscreen).not.toHaveBeenCalled();
    expect(added.mock.calls.filter(([type]) => type === 'fullscreenchange')).toHaveLength(0);
    added.mockRestore();
  });

  it('destroy() while in full screen leaves it and removes every listener it added', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const { element, api, button, unmount } = mount();
    button()?.click();
    await api.grant();
    unmount();
    expect(api.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(element.querySelector('.kart3d-fullscreen')).toBeNull();
    const ours = ['fullscreenchange', 'keydown'];
    for (const type of ours) {
      expect(removed.mock.calls.filter(([name]) => name === type)).toHaveLength(added.mock.calls.filter(([name]) => name === type).length);
    }
    added.mockRestore();
    removed.mockRestore();
  });

  it('destroy() in the CSS full screen removes the class and puts the page back', () => {
    const { element, button, unmount } = mount({ api: false });
    button()?.click();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(true);
    unmount();
    expect(element.classList.contains(FULLSCREEN_FALLBACK_CLASS)).toBe(false);
    expect(element.classList.contains('kart3d-root')).toBe(false);
    expect(document.documentElement.hasAttribute('style')).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(element.className).toBe('');
  });
});

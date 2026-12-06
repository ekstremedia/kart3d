// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHelp, readDeviceHints } from '../../src/ui/help.js';
import type { Help } from '../../src/ui/help.js';
import { describeHelp } from '../../src/ui/helpContent.js';
import { MAP_COLOR_DEFAULTS } from '../../src/map/mapTheme.js';
import type { MapColors } from '../../src/map/mapTheme.js';
import { nb } from '../../src/ui/strings.js';

const FEATURES = { flyover: true, profile: true, fit: true, fullscreen: true };

function setup(over: { colors?: () => MapColors; shadow?: boolean } = {}) {
  const root = document.createElement('div');
  const overlay = document.createElement('div');
  const button = document.createElement('button'); // the «?» button
  const before = document.createElement('button');
  const credits = document.createElement('div');
  credits.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 21.2, width: 100, height: 21.2, toJSON: () => ({}) });
  // The live credits line is outside the layer and stays live; the rest of the viewer (the rail, the map) is made inert while the help is open.
  const creditLink = document.createElement('a');
  creditLink.href = 'https://example.org/live-credit';
  creditLink.textContent = 'Live credit';
  credits.append(creditLink);
  const railButton = document.createElement('button');
  const top = document.createElement('div');
  top.append(railButton);
  const map = document.createElement('div'); // MapLibre's canvas container
  const mapButton = document.createElement('button');
  map.append(mapButton);
  overlay.append(top, before, button, credits);
  root.append(map, overlay);
  const outside = document.createElement('button');
  if (over.shadow) {
    // A viewer in a web component: the key events' `target` is the host as seen from the page, `composedPath()` has the real one.
    const shadowHost = document.createElement('div');
    shadowHost.attachShadow({ mode: 'open' }).append(root);
    document.body.append(shadowHost, outside);
  } else document.body.append(root, outside);
  let colors: MapColors = { ...MAP_COLOR_DEFAULTS.light };
  let creditNames = ['credit'];
  const themeListeners = new Set<() => void>();
  const help: Help = createHelp({
    strings: nb,
    button,
    overlay,
    host: root,
    inert: () => [top, map],
    sections: () => describeHelp({ strings: nb, features: FEATURES, route: true, basemaps: ['topo'], touchFirst: false, keyboard: true }),
    credits: () =>
      creditNames.map((name) => {
        const a = document.createElement('a');
        a.href = `https://example.org/${name}`;
        a.textContent = name;
        a.rel = 'noopener noreferrer';
        return a;
      }),
    colors: over.colors ?? (() => colors),
    onThemeRefresh: (listener) => {
      themeListeners.add(listener);
      return () => themeListeners.delete(listener);
    },
    reserve: credits,
  });
  const layer = overlay.querySelector('.kart3d-help') as HTMLElement;
  const panel = layer.querySelector('[role="dialog"]') as HTMLElement;
  const closeButton = layer.querySelector('.kart3d-help-close') as HTMLButtonElement;
  const key = (target: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const down = (target: Element) => target.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
  /** Where the pointer went up (the browser sends this before the click). */
  const release = (target: Element) => target.dispatchEvent(new Event('pointerup', { bubbles: true, composed: true }));
  /** The click that follows a press: its target is the nearest element holding both where it went down and where it went up. */
  const click = (target: Element) => target.dispatchEvent(new Event('click', { bubbles: true, composed: true }));
  /** The end of a press on `target`: up, then the click, both on it. */
  const up = (target: Element) => {
    release(target);
    click(target);
  };
  /** A whole press on `target`: down and up on it. */
  const press = (target: Element) => {
    down(target);
    up(target);
  };
  return {
    root,
    overlay,
    button,
    before,
    outside,
    creditLink,
    railButton,
    mapButton,
    top,
    map,
    setCredits: (...names: string[]) => (creditNames = names),
    help,
    layer,
    panel,
    closeButton,
    key,
    press,
    down,
    up,
    release,
    click,
    themeListeners,
    setColors: (next: Partial<MapColors>) => (colors = { ...colors, ...next }),
    refreshTheme: () => [...themeListeners].forEach((l) => l()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('the help: what it is', () => {
  it('is closed to begin with, a hidden layer in the overlay, and its button says it opens a dialog', () => {
    const { layer, overlay, button, help } = setup();
    expect(layer.hidden).toBe(true);
    expect(layer.parentElement).toBe(overlay);
    expect(help.isOpen()).toBe(false);
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('is a modal dialog named by its visible heading (the heading\'s id, not a copy of the text), with a close button with a name', () => {
    const { panel, closeButton, layer } = setup();
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    const heading = layer.querySelector('h2') as HTMLElement;
    expect(heading.textContent).toBe(nb.helpTitle);
    expect(heading.id).not.toBe('');
    expect(panel.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(panel.hasAttribute('aria-label')).toBe(false);
    expect(closeButton.getAttribute('aria-label')).toBe(nb.helpClose);
    expect(closeButton.type).toBe('button');
  });

  it('gives the scrolling body (a tab stop, so a keyboard can scroll it) a role and the same name, and each viewer\'s heading its own id', () => {
    const first = setup();
    const body = first.layer.querySelector('.kart3d-help-body') as HTMLElement;
    expect(body.getAttribute('role')).toBe('region');
    expect(body.getAttribute('aria-labelledby')).toBe(first.panel.getAttribute('aria-labelledby'));
    const second = setup();
    expect(second.panel.getAttribute('aria-labelledby')).not.toBe(first.panel.getAttribute('aria-labelledby'));
  });

  it('shows the sections of the description, in order, with their rows', () => {
    const { button, layer } = setup();
    button.click();
    expect([...layer.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Kartet', 'Flyvningen', 'Høydeprofilen', 'Visning', 'Tegnforklaring', 'Tastatur', 'Kartdata']);
    expect(layer.querySelector('.kart3d-help-flyover')?.textContent).toContain('Spill av / Pause');
    const keys = [...layer.querySelectorAll('.kart3d-help-keyboard kbd')].map((k) => k.textContent);
    expect(keys.slice(0, 3)).toEqual(['K', 'Mellomrom', 'S']);
  });

  it('shows the map data as links that open safely, built from the credits it is given', () => {
    const { button, layer } = setup();
    button.click();
    const links = [...layer.querySelectorAll('.kart3d-help-data a')] as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.org/credit']);
    expect(links[0]?.rel).toBe('noopener noreferrer');
  });

  it('reads the credits each time it opens, and rebuilds the map data when asked while open (the basemap changed), not when closed', () => {
    const { button, layer, setCredits, help } = setup();
    const hrefs = () => [...layer.querySelectorAll('.kart3d-help-data a')].map((a) => a.getAttribute('href'));
    help.refreshCredits(); // closed: nothing to do
    expect(hrefs()).toEqual([]);
    button.click();
    expect(hrefs()).toEqual(['https://example.org/credit']);
    setCredits('other', 'terrain');
    help.refreshCredits();
    expect(hrefs()).toEqual(['https://example.org/other', 'https://example.org/terrain']);
    help.close();
    setCredits('third');
    help.refreshCredits();
    button.click();
    expect(hrefs()).toEqual(['https://example.org/third']);
  });

  it('keeps the credits line free: the layer stops above it, by its height', () => {
    const { button, layer } = setup();
    button.click();
    expect(layer.style.getPropertyValue('--k3d-help-reserve')).toBe('22px');
  });

  it('follows the credits line when it changes height while the help is open, and stops watching when it closes', () => {
    const observers: Array<{ callback: () => void; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(public callback: () => void) {
          observers.push(this);
        }
      },
    );
    const { button, layer, help } = setup();
    expect(observers).toHaveLength(0);
    button.click();
    expect(observers).toHaveLength(1);
    const credits = observers[0]?.observe.mock.calls[0]?.[0] as HTMLElement;
    credits.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) });
    observers[0]?.callback();
    expect(layer.style.getPropertyValue('--k3d-help-reserve')).toBe('40px');
    help.close();
    expect(observers[0]?.disconnect).toHaveBeenCalledTimes(1);
  });
});

describe('the help: opening, focus and closing', () => {
  it('opens from its button: shown, the button says expanded, and focus moves into the dialog', () => {
    const { button, layer, panel, help } = setup();
    button.focus();
    button.click();
    expect(help.isOpen()).toBe(true);
    expect(layer.hidden).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(panel);
  });

  it('opens from code too (the `?` key presses the button), and opening twice does nothing more', () => {
    const { help, layer, panel } = setup();
    help.open();
    const body = layer.querySelector('.kart3d-help-body')?.firstElementChild;
    help.open();
    expect(layer.querySelector('.kart3d-help-body')?.firstElementChild).toBe(body);
    expect(document.activeElement).toBe(panel);
  });

  it('keeps Tab inside: from the last control it wraps to the first, and Shift+Tab from the first (or the panel) to the last', () => {
    const { button, layer, panel, key, closeButton } = setup();
    button.click();
    const items = [...layer.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]')];
    expect(items[0]).toBe(closeButton);
    const last = items[items.length - 1] as HTMLElement;
    expect(last.tagName).toBe('A'); // the credit link
    last.focus();
    expect(key(last, 'Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton);
    expect(key(closeButton, 'Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    panel.focus();
    key(panel, 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('lets Tab move on between the controls inside (it does not take the key there)', () => {
    const { button, layer, key, closeButton } = setup();
    button.click();
    expect(key(closeButton, 'Tab').defaultPrevented).toBe(false);
    const body = layer.querySelector('.kart3d-help-body') as HTMLElement;
    expect(body.tabIndex).toBe(0); // a keyboard can scroll it
  });

  it('closes on Escape, gives focus back to «?», and keeps the key from the page', () => {
    const { button, layer, panel, key, help } = setup();
    button.click();
    const event = key(panel, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(help.isOpen()).toBe(false);
    expect(layer.hidden).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('closes with the close button, and focus goes back to «?»', () => {
    const { button, closeButton, help } = setup();
    button.click();
    closeButton.focus();
    closeButton.click();
    expect(help.isOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('closes on a press outside the panel (on the dim part), not on a press inside it', () => {
    const { button, layer, panel, press, help } = setup();
    button.click();
    press(panel);
    press(panel.querySelector('h3') as Element);
    expect(help.isOpen()).toBe(true);
    press(layer);
    expect(help.isOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('a press that begins inside the panel and ends on the dim part (a drag to scroll or select) does not close it, and neither does a press that only starts outside', () => {
    const { button, layer, panel, down, up, help } = setup();
    button.click();
    down(panel);
    up(layer);
    expect(help.isOpen()).toBe(true);
    down(layer); // goes down outside, but is not over yet
    expect(help.isOpen()).toBe(true);
    up(layer);
    expect(help.isOpen()).toBe(false);
  });

  it('a press that starts on the dim part and ends on the panel does not close it: the click then lands on the layer, but the pointer went up elsewhere', () => {
    const { button, layer, panel, down, release, click, help } = setup();
    button.click();
    down(layer);
    release(panel);
    click(layer); // the browser's click goes to the nearest element holding both ends of the press: the layer
    expect(help.isOpen()).toBe(true);
    down(layer);
    release(layer);
    click(layer);
    expect(help.isOpen()).toBe(false);
  });

  it('keeps Escape from the page (a document-level listener never hears it), and closes with focus on a credit link too (the credits line stays live)', () => {
    const { button, panel, key, help, creditLink } = setup();
    const page = vi.fn();
    document.addEventListener('keydown', page);
    button.click();
    key(panel, 'Escape');
    expect(page).not.toHaveBeenCalled();
    button.click();
    creditLink.focus(); // a click on a credit link leaves focus there
    expect(document.activeElement).toBe(creditLink);
    const event = key(creditLink, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(page).not.toHaveBeenCalled();
    expect(help.isOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
    key(creditLink, 'Escape'); // closed: the key is the page's again
    expect(page).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', page);
  });

  it('keeps Tab in the ring from a credit link too: forward to the first control in the panel, backward to the last', () => {
    const { button, layer, key, closeButton, creditLink } = setup();
    button.click();
    const items = [...layer.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]')];
    creditLink.focus();
    expect(key(creditLink, 'Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton);
    creditLink.focus();
    expect(key(creditLink, 'Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(items[items.length - 1]);
  });

  it('keeps Tab in the ring inside a shadow root, where a key press\'s target is the host and only composedPath has the real control', () => {
    const { button, layer, key, closeButton } = setup({ shadow: true });
    button.click();
    const shadow = layer.getRootNode() as ShadowRoot;
    expect(shadow.activeElement).toBe(layer.querySelector('[role="dialog"]'));
    const items = [...layer.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]')];
    const last = items[items.length - 1] as HTMLElement;
    last.focus();
    expect(key(last, 'Tab').defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(closeButton);
    expect(key(closeButton, 'Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(last);
  });

  it('makes the rest of the viewer inert while it is open (the rail, the map), not the credits line, and gives it back on close', () => {
    const { button, top, map, overlay, help } = setup();
    const credits = overlay.querySelector('a[href*="live-credit"]')?.parentElement as HTMLElement;
    button.click();
    expect(top.hasAttribute('inert')).toBe(true);
    expect(map.hasAttribute('inert')).toBe(true);
    expect(credits.hasAttribute('inert')).toBe(false);
    help.close();
    expect(top.hasAttribute('inert')).toBe(false);
    expect(map.hasAttribute('inert')).toBe(false);
    button.click(); // and again the next time
    expect(top.hasAttribute('inert')).toBe(true);
  });

  it('removes the inert it set when it is disposed while open (the viewer is destroyed), and leaves alone what the host had made inert itself', () => {
    const { button, top, map, help } = setup();
    map.setAttribute('inert', ''); // the host's own
    button.click();
    expect(top.hasAttribute('inert')).toBe(true);
    help.dispose();
    expect(top.hasAttribute('inert')).toBe(false);
    expect(map.hasAttribute('inert')).toBe(true);
    const again = setup();
    again.map.setAttribute('inert', '');
    again.button.click();
    again.help.close();
    expect(again.map.hasAttribute('inert')).toBe(true);
  });

  it('sends focus that strays out of the layer back into the panel while it is open (the rail under the dim part cannot keep it), but lets a credit link keep it', () => {
    const { button, panel, railButton, mapButton, before, creditLink, outside } = setup();
    button.click();
    railButton.focus();
    expect(document.activeElement).toBe(panel);
    mapButton.focus();
    expect(document.activeElement).toBe(panel);
    before.focus();
    expect(document.activeElement).toBe(panel);
    creditLink.focus();
    expect(document.activeElement).toBe(creditLink);
    outside.focus(); // the page, outside the viewer: not this help's to take back
    expect(document.activeElement).toBe(outside);
  });

  it('keeps a wheel on the dim part and on the header from scrolling the host\'s page behind it, and leaves the body\'s own scrolling alone', () => {
    const { button, layer, panel } = setup();
    const wheel = (target: Element): WheelEvent => {
      const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true, composed: true });
      target.dispatchEvent(event);
      return event;
    };
    button.click();
    expect(wheel(layer).defaultPrevented).toBe(true);
    expect(wheel(panel).defaultPrevented).toBe(true);
    expect(wheel(layer.querySelector('.kart3d-help-head') as Element).defaultPrevented).toBe(true);
    expect(wheel(layer.querySelector('.kart3d-help-body') as Element).defaultPrevented).toBe(false);
    expect(wheel(layer.querySelector('.kart3d-help-heading') as Element).defaultPrevented).toBe(false);
  });

  it('hands the scroll keys to the body when focus is on the panel itself (they would scroll the host\'s page), and takes no other key there', () => {
    const { button, layer, panel, key } = setup();
    const body = layer.querySelector('.kart3d-help-body') as HTMLElement;
    for (const name of ['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp', ' ']) {
      button.click();
      panel.focus();
      const event = key(panel, name);
      expect(document.activeElement, name).toBe(body);
      expect(event.defaultPrevented, name).toBe(false); // the browser's own scroll then goes to the body
      key(body, 'Escape');
    }
    button.click();
    panel.focus();
    key(panel, 'a');
    expect(document.activeElement).toBe(panel);
  });

  it('does not pull focus once it is closed', () => {
    const { button, railButton, help } = setup();
    button.click();
    help.close();
    railButton.focus();
    expect(document.activeElement).toBe(railButton);
  });

  it('opens again, and from the top, after it was closed', () => {
    const { button, layer, key, panel } = setup();
    button.click();
    const body = layer.querySelector('.kart3d-help-body') as HTMLElement;
    body.scrollTop = 120;
    key(panel, 'Escape');
    button.click();
    expect(layer.hidden).toBe(false);
    expect(body.scrollTop).toBe(0);
  });

  it('a press on «?» while it is open closes it (a keyboard user\'s toggle)', () => {
    const { button, help } = setup();
    button.click();
    button.click();
    expect(help.isOpen()).toBe(false);
  });

  it('closing without being open does nothing, and moves no focus', () => {
    const { outside, help } = setup();
    outside.focus();
    help.close();
    expect(document.activeElement).toBe(outside);
  });
});

describe('the help: the legend\'s colours', () => {
  const swatchColors = (layer: HTMLElement) =>
    Object.fromEntries(
      [...layer.querySelectorAll<HTMLElement>('.kart3d-swatch')].map((s) => [s.className.replace('kart3d-swatch kart3d-swatch-', ''), [s.style.getPropertyValue('--k3d-swatch'), s.style.getPropertyValue('--k3d-swatch-ring')]]),
    );

  it('draws each swatch in the colour the map draws it with, the ring in the casing or the marker\'s stroke', () => {
    const { button, layer } = setup();
    const c = MAP_COLOR_DEFAULTS.light;
    button.click();
    expect(swatchColors(layer)).toEqual({
      route: [c.route, c.casing],
      walked: [c.walked, c.casing],
      start: [c.start, c.markerStroke],
      end: [c.end, c.markerStroke],
      position: [c.position, c.positionStroke],
    });
  });

  it('shows a host\'s colours (read at the moment the help opens) and the swatches are hidden from screen readers', () => {
    const { button, layer, setColors } = setup();
    setColors({ route: 'rgb(1, 2, 3)', walked: 'rgba(4, 5, 6, 0.5)' });
    button.click();
    expect(swatchColors(layer).route?.[0]).toBe('rgb(1, 2, 3)');
    expect(swatchColors(layer).walked?.[0]).toBe('rgba(4, 5, 6, 0.5)');
    for (const swatch of layer.querySelectorAll('.kart3d-swatch')) expect(swatch.getAttribute('aria-hidden')).toBe('true');
  });

  it('repaints on a theme change while it is open, and listens only while it is open', () => {
    const { button, layer, setColors, refreshTheme, themeListeners, help } = setup();
    expect(themeListeners.size).toBe(0);
    button.click();
    expect(themeListeners.size).toBe(1);
    setColors({ ...MAP_COLOR_DEFAULTS.dark });
    refreshTheme();
    expect(swatchColors(layer).walked?.[0]).toBe(MAP_COLOR_DEFAULTS.dark.walked);
    help.close();
    expect(themeListeners.size).toBe(0);
  });

  it('reads the colours again each time it opens', () => {
    const { button, layer, setColors, help } = setup();
    button.click();
    help.close();
    setColors({ position: 'rgb(9, 9, 9)' });
    button.click();
    expect(swatchColors(layer).position?.[0]).toBe('rgb(9, 9, 9)');
  });
});

describe('the help: dispose', () => {
  it('removes the layer and every listener and attribute it put on the button', () => {
    const { button, overlay, help, themeListeners } = setup();
    help.dispose();
    expect(overlay.querySelector('.kart3d-help')).toBeNull();
    expect(button.hasAttribute('aria-haspopup')).toBe(false);
    expect(button.hasAttribute('aria-expanded')).toBe(false);
    button.click();
    expect(help.isOpen()).toBe(false);
    expect(themeListeners.size).toBe(0);
  });

  it('while open: stops listening for the theme and does not take focus from where it is', () => {
    const { button, outside, help, themeListeners } = setup();
    button.click();
    outside.focus();
    help.dispose();
    expect(themeListeners.size).toBe(0);
    expect(document.activeElement).toBe(outside);
  });
});

describe('what the help takes the device to be', () => {
  const media = (matches: Record<string, boolean>) =>
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: matches[query] ?? false, media: query }));

  it('a phone (a coarse main pointer, nothing that hovers or is fine) puts touch first and has no keyboard to speak of', () => {
    media({ '(pointer: coarse)': true });
    expect(readDeviceHints()).toEqual({ touchFirst: true, keyboard: false });
  });

  it('a laptop or a desktop (a fine pointer or hover) puts the mouse first and has a keyboard', () => {
    media({ '(any-pointer: fine), (any-hover: hover)': true });
    expect(readDeviceHints()).toEqual({ touchFirst: false, keyboard: true });
  });

  it('a tablet with a trackpad or a mouse is touch first and has a keyboard', () => {
    media({ '(pointer: coarse)': true, '(any-pointer: fine), (any-hover: hover)': true });
    expect(readDeviceHints()).toEqual({ touchFirst: true, keyboard: true });
  });

  it('where nothing can be asked it assumes a mouse and a keyboard', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(readDeviceHints()).toEqual({ touchFirst: false, keyboard: true });
  });
});

import { vi } from 'vitest';

/**
 * The page's Fullscreen API, faked: `document.fullscreenEnabled`, `document.fullscreenElement`, `document.exitFullscreen` and the
 * element's `requestFullscreen`. Like a browser, a request does not change anything by itself: the test calls `grant()` (the browser
 * said yes, `fullscreenchange` fires) or `refuse()`, and `exitByBrowser()` is the visitor leaving with Escape or the browser's own button.
 */
export function fakeFullscreenApi(element: HTMLElement, enabled = true) {
  let current: Element | null = null;
  let pending: { resolve(): void; reject(error: Error): void } | null = null;
  const fire = (): void => {
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  Object.defineProperty(document, 'fullscreenEnabled', { value: enabled, configurable: true });
  Object.defineProperty(document, 'fullscreenElement', { get: () => current, configurable: true });
  const requestFullscreen = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        pending = { resolve, reject };
      }),
  );
  const exitFullscreen = vi.fn(() => {
    current = null;
    fire();
    return Promise.resolve();
  });
  Object.defineProperty(element, 'requestFullscreen', { value: requestFullscreen, configurable: true });
  Object.defineProperty(document, 'exitFullscreen', { value: exitFullscreen, configurable: true });
  return {
    requestFullscreen,
    exitFullscreen,
    /** The browser accepts the pending request. */
    async grant(): Promise<void> {
      current = element;
      pending?.resolve();
      fire();
      await Promise.resolve();
    },
    /** The browser refuses the pending request (no user gesture, a policy). */
    async refuse(): Promise<void> {
      pending?.reject(new TypeError('Permissions check failed'));
      await Promise.resolve();
      await Promise.resolve();
    },
    /** The visitor leaves with Escape or the browser's own control: the page did not ask. */
    exitByBrowser(): void {
      current = null;
      fire();
    },
    /** Takes the fake away again. */
    restore(): void {
      Reflect.deleteProperty(document, 'fullscreenEnabled');
      Reflect.deleteProperty(document, 'fullscreenElement');
      Reflect.deleteProperty(document, 'exitFullscreen');
      Reflect.deleteProperty(element, 'requestFullscreen');
    },
  };
}

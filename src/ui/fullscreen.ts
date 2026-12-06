/**
 * Full screen for the viewer's own element (the map with its whole interface), behind the rail's button.
 *
 * Where the browser can do it, the Fullscreen API: `requestFullscreen()` on the element, `exitFullscreen()` out, and the state
 * is whatever `document.fullscreenElement` says (`fullscreenchange` is heard on the document, so an exit the browser made, with
 * Escape or its own button, is seen too). The element stays where it is in the page, so the host's `--kart3d-*` variables and the
 * theme still apply to it. Only the unprefixed API is used: a browser that has just the `webkit` one (Safari before 16.4, some
 * iPads) gets the CSS full screen below.
 *
 * Where it cannot (`document.fullscreenEnabled` is not true or the method is missing: iPhone Safari, an iframe without
 * `allowfullscreen`, a page whose `Permissions-Policy` forbids it), or when the browser refuses the request, the element fills
 * the window with CSS instead, as MapLibre's own full-screen control does: the class `kart3d-fullscreen-fallback`
 * (`position: fixed`, see `kart3d.css`), the page's scrolling off while it lasts (`overflow: hidden` on `<html>` and `<body>`, and
 * the window's scroll position put back afterwards), and Escape leaves. Everything this adds is taken away again on leaving and
 * on `dispose()`, which also leaves the native full screen if the element is in it.
 *
 * A press while a request is still pending is ignored (the answer decides what the state is), and a native full screen that
 * arrives while the CSS one is on ends the CSS one: the two never stack.
 *
 * Nothing here is read until a button is pressed or a listener is added: the module is safe to import on a server.
 */

/** The class the CSS fallback puts on the viewer's element. */
export const FULLSCREEN_FALLBACK_CLASS = 'kart3d-fullscreen-fallback';

export type FullscreenMode = 'native' | 'fallback';

export interface Fullscreen {
  /** How the element is full screen now: with the Fullscreen API, with CSS, or null when it is not. */
  mode(): FullscreenMode | null;
  /** True while the element is full screen in either way. */
  active(): boolean;
  /** Enters full screen, or leaves it. Ignored while a request to the browser is waiting for its answer. */
  toggle(): void;
  /** Calls the listener whenever `active()` changes, whoever caused it. Returns the unsubscribe function. */
  onChange(listener: () => void): () => void;
  /** Leaves full screen and removes every listener and class this made. Tells no listener: they are dropped first. */
  dispose(): void;
}

/** What the page's scrolling looked like before the first fallback took it away, so that the last one to leave puts it back as it was. */
interface ScrollLock {
  count: number;
  /** The window's scroll position when the first lock was taken. */
  x: number;
  y: number;
  /** Per locked element (`<html>`, `<body>`): its inline `overflow` as it was. */
  saved: Map<HTMLElement, { hadStyleAttribute: boolean; value: string; priority: string }>;
}

/** Per document: two viewers in the fallback at once share one lock, and the last to leave restores the page. */
const scrollLocks = new WeakMap<Document, ScrollLock>();

/** The elements a page scrolls on: `<html>` for the usual page, `<body>` for one that gives the body its own scrolling. */
const scrollRoots = (doc: Document): HTMLElement[] => [doc.documentElement, ...(doc.body ? [doc.body] : [])];

function lockScroll(doc: Document): void {
  const held = scrollLocks.get(doc);
  if (held) {
    held.count += 1;
    return;
  }
  const view = doc.defaultView;
  const lock: ScrollLock = { count: 1, x: view?.scrollX ?? 0, y: view?.scrollY ?? 0, saved: new Map() };
  scrollLocks.set(doc, lock);
  for (const root of scrollRoots(doc)) {
    lock.saved.set(root, { hadStyleAttribute: root.hasAttribute('style'), value: root.style.getPropertyValue('overflow'), priority: root.style.getPropertyPriority('overflow') });
    root.style.setProperty('overflow', 'hidden', 'important');
  }
}

function unlockScroll(doc: Document): void {
  const held = scrollLocks.get(doc);
  if (!held) return;
  held.count -= 1;
  if (held.count > 0) return;
  scrollLocks.delete(doc);
  for (const [root, was] of held.saved) {
    if (was.value === '') root.style.removeProperty('overflow');
    else root.style.setProperty('overflow', was.value, was.priority);
    if (!was.hadStyleAttribute && root.getAttribute('style') === '') root.removeAttribute('style');
  }
  // A page that was scrolled stays where it was, whatever the browser did to the position while it could not scroll.
  const view = doc.defaultView;
  if (view && (view.scrollX !== held.x || view.scrollY !== held.y)) view.scrollTo(held.x, held.y);
}

export function createFullscreen(element: HTMLElement): Fullscreen {
  const doc = element.ownerDocument;
  const listeners = new Set<() => void>();
  let fallback = false;
  let disposed = false;
  let last = false;
  /** A `requestFullscreen()` that the browser has not answered yet. */
  let pending = false;

  /** The browser can put an element in full screen right now. Read at each press: a policy or an `allowfullscreen` is not known until then. */
  const canUseApi = (): boolean => doc.fullscreenEnabled === true && typeof element.requestFullscreen === 'function';
  const nativeActive = (): boolean => doc.fullscreenElement === element;
  const active = (): boolean => nativeActive() || fallback;

  const notify = (): void => {
    const now = active();
    if (now === last) return;
    last = now;
    for (const listener of [...listeners]) listener();
  };

  const onKeydown = (event: KeyboardEvent): void => {
    // A list or the help that took the Escape has stopped it before it got here; one it did not take leaves full screen. The key is
    // used up then (`preventDefault`), so with two viewers in the CSS full screen one Escape leaves one of them, the first to enter.
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    leaveFallback();
  };

  function enterFallback(): void {
    if (fallback || disposed) return;
    fallback = true;
    element.classList.add(FULLSCREEN_FALLBACK_CLASS);
    lockScroll(doc);
    doc.addEventListener('keydown', onKeydown);
    notify();
  }

  function leaveFallback(): void {
    if (!fallback) return;
    fallback = false;
    element.classList.remove(FULLSCREEN_FALLBACK_CLASS);
    doc.removeEventListener('keydown', onKeydown);
    unlockScroll(doc);
    notify();
  }

  const onFullscreenChange = (): void => {
    // The browser's full screen came while the CSS one was on (a request that was answered late, or the host's own call): one is enough.
    if (nativeActive()) leaveFallback();
    notify();
  };
  doc.addEventListener('fullscreenchange', onFullscreenChange);

  /** `requestFullscreen` and `exitFullscreen` return a promise in a current browser and nothing in an old one. */
  const settle = (result: Promise<void> | undefined, onDone?: (refused: boolean) => void): void => {
    if (result && typeof result.then === 'function') result.then(() => onDone?.(false), () => onDone?.(true));
    else onDone?.(false);
  };

  return {
    mode: () => (nativeActive() ? 'native' : fallback ? 'fallback' : null),
    active,
    toggle() {
      if (disposed || pending) return;
      if (nativeActive()) {
        settle(doc.exitFullscreen());
      } else if (fallback) {
        leaveFallback();
      } else if (canUseApi()) {
        pending = true;
        // A refusal (no user gesture, a policy the page did not declare) leaves the visitor with the CSS full screen, not with nothing.
        settle(element.requestFullscreen(), (refused) => {
          pending = false;
          if (refused && !disposed && !nativeActive()) enterFallback();
        });
      } else {
        enterFallback();
      }
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      doc.removeEventListener('fullscreenchange', onFullscreenChange);
      leaveFallback();
      if (nativeActive()) settle(doc.exitFullscreen());
    },
  };
}

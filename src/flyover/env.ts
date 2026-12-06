/**
 * The page's own frame loop, clock, visibility, motion preference and colour scheme, for when a viewer is made
 * without them in its deps. Everything is looked up when called, never at import, so importing the
 * package in plain Node touches nothing.
 */

import type { ViewerDeps } from '../map/viewer.js';

type Frames = NonNullable<ViewerDeps['frames']>;
type Visibility = NonNullable<ViewerDeps['visibility']>;
type SystemTheme = NonNullable<ViewerDeps['systemTheme']>;

interface PageGlobals {
  requestAnimationFrame?: (cb: (now: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  performance?: { now(): number };
  document?: {
    visibilityState?: string;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
  matchMedia?: (query: string) => {
    matches: boolean;
    addEventListener?(type: 'change', listener: () => void): void;
    removeEventListener?(type: 'change', listener: () => void): void;
  };
}

const page = (): PageGlobals => globalThis as unknown as PageGlobals;

export function pageFrames(): Frames {
  return {
    raf: (callback) => {
      const g = page();
      if (g.requestAnimationFrame) return g.requestAnimationFrame(callback);
      return setTimeout(() => callback(pageNow()), 16);
    },
    cancelRaf: (handle) => {
      const g = page();
      if (g.cancelAnimationFrame) g.cancelAnimationFrame(handle as number);
      else clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
    now: pageNow,
  };
}

function pageNow(): number {
  const g = page();
  return g.performance ? g.performance.now() : Date.now();
}

export function pageVisibility(): Visibility {
  return {
    hidden: () => page().document?.visibilityState === 'hidden',
    subscribe: (listener) => {
      const doc = page().document;
      if (!doc) return () => {};
      doc.addEventListener('visibilitychange', listener);
      return () => doc.removeEventListener('visibilitychange', listener);
    },
  };
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** The visitor's system theme, live: the `prefers-color-scheme` media query. Light where the page has none (plain Node). */
export function pageSystemTheme(): SystemTheme {
  const query = () => {
    try {
      return page().matchMedia?.(DARK_QUERY);
    } catch {
      return undefined;
    }
  };
  return {
    current: () => (query()?.matches ? 'dark' : 'light'),
    subscribe: (listener) => {
      const list = query();
      list?.addEventListener?.('change', listener);
      return () => list?.removeEventListener?.('change', listener);
    },
  };
}

export function pageReducedMotion(): boolean {
  const g = page();
  try {
    return g.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

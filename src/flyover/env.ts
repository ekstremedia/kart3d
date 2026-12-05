/**
 * The page's own frame loop, clock, visibility and motion preference, for when a viewer is made
 * without them in its deps. Everything is looked up when called, never at import, so importing the
 * package in plain Node touches nothing.
 */

import type { ViewerDeps } from '../map/viewer.js';

type Frames = NonNullable<ViewerDeps['frames']>;
type Visibility = NonNullable<ViewerDeps['visibility']>;

interface PageGlobals {
  requestAnimationFrame?: (cb: (now: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  performance?: { now(): number };
  document?: {
    visibilityState?: string;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
  matchMedia?: (query: string) => { matches: boolean };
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

export function pageReducedMotion(): boolean {
  const g = page();
  try {
    return g.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

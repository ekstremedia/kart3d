import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageSystemTheme } from '../../src/flyover/env.js';

/** A `prefers-color-scheme` media query the test flips by hand. */
function stubMedia(initiallyDark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: initiallyDark,
    addEventListener: (_type: 'change', listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: 'change', listener: () => void) => listeners.delete(listener),
  };
  const matchMedia = vi.fn((_q: string) => query);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    listeners,
    matchMedia,
    flip(dark: boolean) {
      query.matches = dark;
      for (const l of [...listeners]) l();
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('pageSystemTheme', () => {
  it('is light in plain Node, where there is no media query, and listening does nothing', () => {
    const system = pageSystemTheme();
    expect(system.current()).toBe('light');
    const off = system.subscribe(() => {});
    expect(() => off()).not.toThrow();
  });

  it('asks the prefers-color-scheme media query, every time', () => {
    const media = stubMedia(false);
    const system = pageSystemTheme();
    expect(system.current()).toBe('light');
    media.flip(true);
    expect(system.current()).toBe('dark');
    expect(media.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
  });

  it('tells the listener when the visitor changes the setting, until it unsubscribes', () => {
    const media = stubMedia(false);
    const listener = vi.fn();
    const off = pageSystemTheme().subscribe(listener);
    media.flip(true);
    media.flip(false);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    expect(media.listeners.size).toBe(0);
    media.flip(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('is light, and throws nothing, where matchMedia throws', () => {
    vi.stubGlobal('matchMedia', () => {
      throw new Error('no');
    });
    const system = pageSystemTheme();
    expect(system.current()).toBe('light');
    expect(() => system.subscribe(() => {})()).not.toThrow();
  });
});

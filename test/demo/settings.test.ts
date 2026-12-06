import { describe, expect, it } from 'vitest';
import { THEME_CHOICES, THEME_STORAGE_KEY, nextTheme, parseQuery, readTheme, saveTheme } from '../../demo/src/settings.js';

/** A storage that holds what it is given, and throws on demand (a browser that refuses storage, like private mode in old Safari). */
function fakeStorage(initial: Record<string, string> = {}, throws = false) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key: string): string | null {
      if (throws) throw new DOMException('denied', 'SecurityError');
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      if (throws) throw new DOMException('quota', 'QuotaExceededError');
      data.set(key, value);
    },
  };
}

describe('parseQuery', () => {
  it('has the controls on, no frame-time readout and no forced theme by default', () => {
    expect(parseQuery('')).toEqual({ controls: true, hud: false, theme: null });
  });

  it('turns the controls off only with controls=0, and the readout on only with hud=1', () => {
    expect(parseQuery('?controls=0').controls).toBe(false);
    expect(parseQuery('?controls=1').controls).toBe(true);
    expect(parseQuery('?controls=').controls).toBe(true);
    expect(parseQuery('?hud=1').hud).toBe(true);
    expect(parseQuery('?hud=0').hud).toBe(false);
    expect(parseQuery('?hud=true').hud).toBe(false);
  });

  it('forces a theme with theme=light, dark or auto, and ignores anything else', () => {
    expect(parseQuery('?theme=dark').theme).toBe('dark');
    expect(parseQuery('?theme=light').theme).toBe('light');
    expect(parseQuery('?theme=auto').theme).toBe('auto');
    expect(parseQuery('?theme=Dark').theme).toBeNull();
    expect(parseQuery('?theme=sepia').theme).toBeNull();
    expect(parseQuery('?theme=').theme).toBeNull();
  });

  it('reads the options together', () => {
    expect(parseQuery('?controls=0&hud=1&theme=dark')).toEqual({ controls: false, hud: true, theme: 'dark' });
  });
});

describe('readTheme', () => {
  const noQuery = parseQuery('');

  it('is auto when nothing was chosen', () => {
    expect(readTheme(fakeStorage(), noQuery)).toBe('auto');
    expect(readTheme(null, noQuery)).toBe('auto');
  });

  it('is what the visitor chose last time', () => {
    for (const choice of THEME_CHOICES) expect(readTheme(fakeStorage({ [THEME_STORAGE_KEY]: choice }), noQuery)).toBe(choice);
  });

  it('is forced by the address, over what was stored, and the forcing writes nothing', () => {
    const storage = fakeStorage({ [THEME_STORAGE_KEY]: 'light' });
    expect(readTheme(storage, parseQuery('?theme=dark'))).toBe('dark');
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe('light');
    expect(readTheme(fakeStorage(), parseQuery('?theme=dark'))).toBe('dark');
  });

  it('ignores a stored value it does not know, and a storage that throws', () => {
    expect(readTheme(fakeStorage({ [THEME_STORAGE_KEY]: 'sepia' }), noQuery)).toBe('auto');
    expect(readTheme(fakeStorage({}, true), noQuery)).toBe('auto');
    expect(readTheme(fakeStorage({}, true), parseQuery('?theme=light'))).toBe('light');
  });
});

describe('nextTheme', () => {
  it('goes round auto, light, dark and back', () => {
    expect(nextTheme('auto')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('auto');
  });
});

describe('saveTheme', () => {
  it('writes the choice under the demo\'s own key', () => {
    const storage = fakeStorage();
    saveTheme(storage, 'dark');
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(readTheme(storage, parseQuery(''))).toBe('dark');
  });

  it('does nothing without a storage and never throws when the storage refuses', () => {
    expect(() => saveTheme(null, 'dark')).not.toThrow();
    expect(() => saveTheme(fakeStorage({}, true), 'dark')).not.toThrow();
  });
});

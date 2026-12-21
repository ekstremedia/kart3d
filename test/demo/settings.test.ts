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
    expect(parseQuery('')).toEqual({ controls: true, hud: false, theme: null, marker: false, markerLayer: false, antialias: false, markerStart: false, markerTurn: true, cursor: false, hostMap: false });
  });

  it('gives the viewer the page\'s own 3D arrow only with marker=layer (and not at the same time as the DOM arrow), and antialias only with antialias=1', () => {
    expect(parseQuery('?marker=layer')).toMatchObject({ markerLayer: true, marker: false });
    expect(parseQuery('?marker=arrow')).toMatchObject({ markerLayer: false, marker: true });
    expect(parseQuery('?marker=Layer').markerLayer).toBe(false);
    expect(parseQuery('?marker=').markerLayer).toBe(false);
    expect(parseQuery('?antialias=1').antialias).toBe(true);
    expect(parseQuery('?antialias=0').antialias).toBe(false);
    expect(parseQuery('?antialias=true').antialias).toBe(false);
  });

  it('shows the host-drawn map only with hostMap=1', () => {
    expect(parseQuery('?hostMap=1').hostMap).toBe(true);
    expect(parseQuery('?hostMap=0').hostMap).toBe(false);
    expect(parseQuery('?hostMap=true').hostMap).toBe(false);
    expect(parseQuery('').hostMap).toBe(false);
  });

  it('adds the cursor slider only with cursor=1', () => {
    expect(parseQuery('?cursor=1').cursor).toBe(true);
    expect(parseQuery('?cursor=0').cursor).toBe(false);
    expect(parseQuery('?cursor=').cursor).toBe(false);
    expect(parseQuery('?cursor=true').cursor).toBe(false);
  });

  it('puts the page\'s own arrow on the route only with marker=arrow; markerStart=1 shows it at the start, markerTurn=0 does not let the viewer turn it', () => {
    expect(parseQuery('?marker=arrow').marker).toBe(true);
    expect(parseQuery('?marker=round').marker).toBe(false);
    expect(parseQuery('?marker=').marker).toBe(false);
    expect(parseQuery('?markerStart=1').markerStart).toBe(true);
    expect(parseQuery('?markerStart=0').markerStart).toBe(false);
    expect(parseQuery('?markerTurn=0').markerTurn).toBe(false);
    expect(parseQuery('?markerTurn=1').markerTurn).toBe(true);
    expect(parseQuery('?markerTurn=').markerTurn).toBe(true);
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
    expect(parseQuery('?controls=0&hud=1&theme=dark')).toEqual({ controls: false, hud: true, theme: 'dark', marker: false, markerLayer: false, antialias: false, markerStart: false, markerTurn: true, cursor: false, hostMap: false });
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

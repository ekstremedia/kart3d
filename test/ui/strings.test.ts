import { describe, expect, it } from 'vitest';
import { basemapLabel, en, nb, resolveStrings } from '../../src/ui/strings.js';
import type { Strings } from '../../src/ui/strings.js';

describe('UI strings', () => {
  it('nb and en have the same keys, and no value is empty', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(nb).sort());
    for (const [key, value] of [...Object.entries(nb), ...Object.entries(en)]) {
      expect(value, key).not.toBe('');
    }
  });

  it('has the decimal separator of each language, and names for the profile button', () => {
    expect(nb.decimalSeparator).toBe(',');
    expect(en.decimalSeparator).toBe('.');
    expect(nb.profileHide).not.toBe(nb.profileShow);
    expect(en.profileHide).not.toBe(en.profileShow);
  });

  it('has the route card\'s words in both languages, none of them time-shaped', () => {
    const keys = ['routeCardLabel', 'statDistance', 'statAscent', 'statDescent', 'statHighest'] as const;
    expect(keys.map((key) => nb[key])).toEqual(['Rute', 'Distanse', 'Stigning', 'Nedstigning', 'Høyeste punkt']);
    expect(keys.map((key) => en[key])).toEqual(['Route', 'Distance', 'Ascent', 'Descent', 'Highest point']);
    expect(new Set(keys.map((key) => nb[key])).size).toBe(keys.length);
  });

  it('has the help\'s words in both languages: each key is its own words, not the other language\'s, and none names a time', () => {
    const keys = (Object.keys(nb) as Array<keyof Strings>).filter((key) => /^help|^key[A-Z]/.test(key));
    expect(keys.length).toBeGreaterThanOrEqual(40);
    // Words that are the same in both languages on purpose (a key cap, a name that is the same word).
    const same = new Set<string>(['keyEscape', 'helpLegendStart']);
    for (const key of keys) {
      if (!same.has(key)) expect(nb[key], key).not.toBe(en[key]);
      expect(`${nb[key]} ${en[key]}`, key).not.toMatch(/\b(sekunder?|minutt(er)?|timer?|seconds?|minutes?|hours?)\b/i);
    }
    expect([nb.helpLabel, en.helpLabel]).toEqual(['Hjelp', 'Help']);
    expect([nb.helpClose, en.helpClose]).toEqual(['Lukk', 'Close']);
  });

  it('promises no more of the keys than they do: the map\'s own keys need the map itself to have focus, and tilting needs 3D', () => {
    expect(nb.helpKeyboardIntro).toMatch(/selve kartet har fokus/);
    expect(nb.helpKeyboardIntro).toMatch(/piltaster/i);
    expect(en.helpKeyboardIntro).toMatch(/map itself has focus/);
    expect(en.helpKeyboardIntro).toMatch(/arrow keys/i);
    expect(nb.helpKeyMapMove).toMatch(/i 3D/);
    expect(en.helpKeyMapMove).toMatch(/in 3D/);
    expect(nb.helpKeyMapMove).not.toMatch(/vipper de det\./); // the old text: tilt with Shift, said without a condition
  });

  it('makes the compiler name a help key a full Strings object leaves out (checked by npm run typecheck)', () => {
    const { helpTitle: _left, ...rest } = nb;
    // @ts-expect-error `helpTitle` is missing: the compiler names it
    const incomplete: Strings = rest;
    expect(incomplete).not.toHaveProperty('helpTitle');
  });

  it('makes the compiler name a key a full Strings object leaves out (checked by npm run typecheck)', () => {
    const { statDistance: _left, ...rest } = nb;
    // @ts-expect-error `statDistance` is missing: a host that builds every word itself is told which one it forgot
    const incomplete: Strings = rest;
    expect(incomplete).not.toHaveProperty('statDistance');
  });

  it('says the Norwegian words the interface promises', () => {
    expect(nb.fitRoute).toBe('Vis hele ruta');
    expect(nb.mode2d).toBe('2D');
    expect(nb.mode3d).toBe('3D');
    expect([nb.basemap_topo, nb.basemap_toporaster, nb.basemap_topograatone]).toEqual(['Kart', 'Turkart', 'Gråtone']);
  });

  it('resolveStrings defaults to Norwegian and lets the host override single keys', () => {
    expect(resolveStrings()).toEqual(nb);
    expect(resolveStrings({ fitRoute: 'Show whole route' })).toEqual({ ...nb, fitRoute: 'Show whole route' });
    expect(resolveStrings(en).fitRoute).toBe(en.fitRoute);
  });

  it('ignores an undefined override rather than blanking the string', () => {
    expect(resolveStrings({ fitRoute: undefined }).fitRoute).toBe(nb.fitRoute);
  });
});

describe('the shipped strings are frozen', () => {
  it('nb and en cannot be changed, and what resolveStrings returns is a copy the host may change', () => {
    expect(Object.isFrozen(nb)).toBe(true);
    expect(Object.isFrozen(en)).toBe(true);
    expect(() => {
      (nb as { play: string }).play = 'Start';
    }).toThrow(TypeError);

    const mine = resolveStrings(en);
    expect(mine).not.toBe(en);
    expect(Object.isFrozen(mine)).toBe(false);
    mine.play = 'Start';
    expect(en.play).toBe('Play');
    expect(resolveStrings().play).toBe(nb.play);
  });
});

// docs/hosting.md, «Translating every word»: the snippet there is a sketch (it lists only a few keys), and this is what keeps its claim true.
describe('a host\'s whole Strings object', () => {
  it('has the compiler name a key it left out (checked by tsc: npm run typecheck)', () => {
    const { play: _play, ...withoutPlay } = nb;
    // @ts-expect-error `play` is missing: the error is what tells a host with its own catalogue that a key was added or forgotten
    const incomplete: Strings = withoutPlay;
    const complete: Strings = { ...withoutPlay, play: 'Spill' };
    expect(Object.keys(incomplete).length).toBe(Object.keys(complete).length - 1);
    // Left out of a `Partial`, the key falls back to Norwegian, silently: that is the difference.
    expect(resolveStrings({ ...en, play: undefined } as Partial<Strings>).play).toBe(nb.play);
  });

  it('is a catalogue of text only, one string per key, as a host\'s `t()` gives (every key of `Strings` is a string)', () => {
    const fromCatalogue = (t: (key: string) => string): Strings => Object.fromEntries(Object.keys(nb).map((key) => [key, t(`map.${key}`)])) as unknown as Strings;
    const whole = fromCatalogue((key) => `«${key}»`);
    expect(Object.keys(whole).sort()).toEqual(Object.keys(nb).sort());
    expect(Object.values(whole).every((v) => typeof v === 'string')).toBe(true);
    expect(resolveStrings(whole).play).toBe('«map.play»');
  });
});

describe('basemapLabel', () => {
  it('finds the label of a known basemap and falls back to the id for a host-defined one', () => {
    expect(basemapLabel(nb, 'toporaster')).toBe('Turkart');
    expect(basemapLabel(nb, 'min-egen')).toBe('min-egen');
  });
});

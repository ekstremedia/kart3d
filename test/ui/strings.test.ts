import { describe, expect, it } from 'vitest';
import { basemapLabel, en, nb, resolveStrings } from '../../src/ui/strings.js';

describe('UI strings', () => {
  it('nb and en have the same keys, and no value is empty', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(nb).sort());
    for (const [key, value] of [...Object.entries(nb), ...Object.entries(en)]) {
      expect(value, key).not.toBe('');
    }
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

describe('basemapLabel', () => {
  it('finds the label of a known basemap and falls back to the id for a host-defined one', () => {
    expect(basemapLabel(nb, 'toporaster')).toBe('Turkart');
    expect(basemapLabel(nb, 'min-egen')).toBe('min-egen');
  });
});

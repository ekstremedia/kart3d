import { describe, expect, it } from 'vitest';
import { describeHelp } from '../../src/ui/helpContent.js';
import type { HelpDescription, HelpRow } from '../../src/ui/helpContent.js';
import { SHORTCUT_KEYS, availableShortcuts } from '../../src/ui/shortcuts.js';
import { en, nb } from '../../src/ui/strings.js';

const ROUTE = { flyover: true, profile: true, fit: true, fullscreen: true };
const BASEMAPS = ['topo', 'toporaster', 'topograatone'];

function describeWith(over: Partial<HelpDescription> = {}) {
  return describeHelp({ strings: nb, features: ROUTE, route: true, basemaps: BASEMAPS, touchFirst: false, keyboard: true, ...over });
}
const ids = (over: Partial<HelpDescription> = {}) => describeWith(over).map((s) => s.id);
const rowsOf = (id: string, over: Partial<HelpDescription> = {}): HelpRow[] => describeWith(over).find((s) => s.id === id)?.groups.flatMap((g) => g.rows) ?? [];

describe('what the help says', () => {
  it('has the sections in order: the map, the flyover, the profile, view, legend, keyboard, map data', () => {
    expect(ids()).toEqual(['map', 'flyover', 'profile', 'view', 'legend', 'keyboard', 'data']);
    expect(describeWith().map((s) => s.heading)).toEqual(['Kartet', 'Flyvningen', 'Høydeprofilen', 'Visning', 'Tegnforklaring', 'Tastatur', 'Kartdata']);
  });

  it('describes only what the viewer has: a plain map has no flyover, profile, fit, full screen or legend', () => {
    const plain = { flyover: false, profile: false, fit: false, fullscreen: false };
    expect(ids({ features: plain, route: false })).toEqual(['map', 'view', 'keyboard', 'data']);
    expect(rowsOf('view', { features: plain, route: false }).map((r) => r.term)).toEqual([nb.basemapLabel, `${nb.mode2d} / ${nb.mode3d}`, nb.compassLabel]);
    expect(rowsOf('view').map((r) => r.term)).toContain(nb.fitRoute);
  });

  it('says what the compass does in a 2D flyover, in both languages, only where there is a flyover', () => {
    const plain = { flyover: false, profile: false, fit: false, fullscreen: false };
    const northRow = (strings: typeof nb, features = ROUTE) =>
      rowsOf('view', { strings, features, route: features.flyover }).find((r) => r.term === strings.compassLabel);
    expect(northRow(nb)?.text).toBe(`${nb.helpViewNorth} ${nb.helpViewNorthFlyover}`);
    expect(northRow(en)?.text).toBe(`${en.helpViewNorth} ${en.helpViewNorthFlyover}`);
    expect(northRow(nb, plain)?.text).toBe(nb.helpViewNorth);
    expect(northRow(en, plain)?.text).toBe(en.helpViewNorth);
  });

  it('has the legend only while a route is shown: a route viewer that has none (yet) says nothing of a line and dots that are not there', () => {
    expect(ids({ route: false })).toEqual(['map', 'flyover', 'profile', 'view', 'keyboard', 'data']);
    expect(ids({ route: true })).toContain('legend');
    // the buttons it has are still described: the flyover's and the fit button are there to be pressed
    expect(rowsOf('view', { route: false }).map((r) => r.term)).toContain(nb.fitRoute);
  });

  it('has the profile and its key only where the viewer has a profile (a hidden toggle, no profile to show, is neither)', () => {
    const noProfile = { flyover: true, profile: false, fit: true, fullscreen: true };
    expect(ids({ features: noProfile })).not.toContain('profile');
    const keys = rowsOf('keyboard', { features: noProfile }).flatMap((r) => r.keys ?? []);
    expect(keys).not.toContain('H');
    expect(rowsOf('keyboard').flatMap((r) => r.keys ?? [])).toContain('H');
  });

  it('puts the group that fits the device first: touch where a finger is the main input, the mouse otherwise', () => {
    const labels = (touchFirst: boolean) => describeWith({ touchFirst }).find((s) => s.id === 'map')?.groups.map((g) => g.label);
    expect(labels(false)).toEqual(['Mus', 'Berøring']);
    expect(labels(true)).toEqual(['Berøring', 'Mus']);
  });

  it('describes the gestures MapLibre has on in our map: three for the mouse, four for a finger', () => {
    const groups = describeWith().find((s) => s.id === 'map')?.groups ?? [];
    const [mouse, touch] = groups;
    expect(mouse?.rows.map((r) => r.text)).toEqual([nb.helpMouseDrag, nb.helpMouseWheel, nb.helpMouseTurn]);
    expect(touch?.rows.map((r) => r.text)).toEqual([nb.helpTouchDrag, nb.helpTouchPinch, nb.helpTouchTurn, nb.helpTouchTilt]);
  });

  it('names the flyover\'s buttons with the strings\' own words, and writes the speeds with the language\'s decimal separator', () => {
    expect(rowsOf('flyover').map((r) => r.term)).toEqual(['Spill av / Pause', 'Stopp', 'Hastighet', 'Følg']);
    expect(rowsOf('flyover')[2]?.text).toBe(`${nb.helpFlySpeed} 0,5× · 1× · 2× · 4× · 8×`);
    expect(rowsOf('flyover', { strings: en })[2]?.text).toBe(`${en.helpFlySpeed} 0.5× · 1× · 2× · 4× · 8×`);
    expect(rowsOf('flyover', { strings: { ...nb, play: 'Start', stop: 'Hold' } }).map((r) => r.term)).toEqual(['Start / Pause', 'Hold', 'Hastighet', 'Følg']);
  });

  it('says the profile is the timeline and names its button both ways', () => {
    expect(rowsOf('profile').map((r) => r.term)).toEqual(['Høydeprofil', 'Vis høydeprofil / Skjul høydeprofil']);
  });

  it('lists the map layers by their names, a host\'s own basemap by its id', () => {
    expect(rowsOf('view')[0]?.text).toBe(`${nb.helpViewLayers} Kart, Turkart, Gråtone.`);
    expect(rowsOf('view', { basemaps: ['topo', 'min-egen'] })[0]?.text).toBe(`${nb.helpViewLayers} Kart, min-egen.`);
  });

  it('leaves the map layers row out where the viewer has no basemap list (one basemap only), and the key for it', () => {
    const features = { ...ROUTE, layers: false };
    expect(rowsOf('view', { features, basemaps: ['own'] }).map((r) => r.term)).toEqual([`${nb.mode2d} / ${nb.mode3d}`, nb.fitRoute, nb.compassLabel, `${nb.fullscreenEnter} / ${nb.fullscreenLeave}`]);
    expect(rowsOf('keyboard', { features }).some((r) => r.text === nb.basemapLabel)).toBe(false);
  });

  it('has a legend row with a swatch for the route, the flown part, start, end and the position', () => {
    expect(rowsOf('legend').map((r) => r.swatch)).toEqual(['route', 'walked', 'start', 'end', 'position']);
    expect(rowsOf('legend').map((r) => r.text)).toEqual(['Ruta', 'Delen som er fløyet', 'Start', 'Slutt', 'Der flyvningen er nå']);
    // Without a flyover there is no flown part and no position dot to explain.
    expect(rowsOf('legend', { features: { flyover: false, profile: false, fit: true, fullscreen: true } }).map((r) => r.swatch)).toEqual(['route', 'start', 'end']);
  });

  it('leaves the keyboard out where there is no keyboard to speak of', () => {
    expect(ids({ keyboard: false })).toEqual(['map', 'flyover', 'profile', 'view', 'legend', 'data']);
  });

  it('lists exactly the shortcuts that exist, with their keys, then Escape and the map\'s own keys', () => {
    const rows = rowsOf('keyboard');
    const shortcutRows = availableShortcuts(ROUTE).map((id) => rows.shift()?.keys);
    expect(shortcutRows).toEqual(availableShortcuts(ROUTE).map((id) => SHORTCUT_KEYS[id].map((k) => (k === ' ' ? nb.keySpace : k.toUpperCase()))));
    expect(rows.map((r) => r.keys)).toEqual([[nb.keyEscape], [nb.keyArrows], ['+', '-']]);
    // A plain map has no flyover, profile or fit keys to claim.
    const plain = rowsOf('keyboard', { features: { flyover: false, profile: false, fit: false, fullscreen: false } }).map((r) => r.keys?.join('/'));
    expect(plain).toEqual(['3', 'L', '?', 'Esc', 'Piltaster', '+/-']);
  });

  it('describes the full-screen button, in both languages, with its key, only where the viewer has the button', () => {
    for (const strings of [nb, en]) {
      const row = rowsOf('view', { strings }).find((r) => r.term === `${strings.fullscreenEnter} / ${strings.fullscreenLeave}`);
      expect(row?.text).toBe(strings.helpViewFullscreen);
      expect(rowsOf('keyboard', { strings }).find((r) => r.keys?.join() === 'E')?.text).toBe(`${strings.fullscreenEnter} / ${strings.fullscreenLeave}`);
    }
    const without = { ...ROUTE, fullscreen: false };
    expect(rowsOf('view', { features: without }).map((r) => r.text)).not.toContain(nb.helpViewFullscreen);
    expect(rowsOf('keyboard', { features: without }).flatMap((r) => r.keys ?? [])).not.toContain('E');
  });

  it('writes the key row for Space and K as two key caps', () => {
    expect(rowsOf('keyboard')[0]).toEqual({ keys: ['K', 'Mellomrom'], text: 'Spill av / Pause' });
  });

  it('has the map data section, to be filled with the credits as links', () => {
    expect(describeWith().at(-1)).toEqual({ id: 'data', heading: 'Kartdata', groups: [] });
  });

  it('says every word in English too, and no row has an empty text', () => {
    for (const strings of [nb, en]) {
      for (const section of describeWith({ strings })) {
        expect(section.heading).not.toBe('');
        for (const row of section.groups.flatMap((g) => g.rows)) expect(row.text).not.toBe('');
      }
    }
    expect(describeWith({ strings: en }).map((s) => s.heading)).toEqual(['The map', 'The flyover', 'The elevation profile', 'View', 'Legend', 'Keyboard', 'Map data']);
  });

  it('names no time unit anywhere', () => {
    const all = [nb, en].flatMap((strings) => describeWith({ strings }).flatMap((s) => [s.heading, s.intro ?? '', ...s.groups.flatMap((g) => g.rows.map((r) => `${r.term ?? ''} ${r.text}`))]));
    expect(all.join(' ')).not.toMatch(/\b(sekund|minutt|timer?|seconds?|minutes?|hours?)\b|\d\s?(s|min|t)\b/i);
  });
});

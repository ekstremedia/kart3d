/**
 * What the help says, as plain data (no DOM, tested in Node): sections of groups of rows, every word from the strings. A row has a
 * term (the name of a button, read from the strings so it follows a host's own words), keys (a keyboard row) or a swatch (a legend
 * row), and a text. Only what the viewer has is described, as it is when the help opens: a viewer without a route has no flyover,
 * profile or legend, a route viewer whose route is not shown (yet) has no legend, a profile that has no data and so no toggle is
 * left out, and the keyboard lists the shortcuts that exist (`availableShortcuts`). The renderer is `help.ts`.
 */

import { SPEEDS } from '../flyover/types.js';
import { formatSpeed } from './format.js';
import { SHORTCUT_KEYS, availableShortcuts } from './shortcuts.js';
import type { ShortcutFeatures, ShortcutId } from './shortcuts.js';
import { basemapLabel } from './strings.js';
import type { Strings } from './strings.js';

/** The things the legend shows a swatch for: the map's route layers. */
export type Swatch = 'route' | 'walked' | 'start' | 'end' | 'position';

export interface HelpRow {
  /** The name of a button, or of a part of the interface. */
  term?: string;
  /** The keys of a keyboard row, as they are written on a key cap. */
  keys?: readonly string[];
  /** A legend row: the colour drawn on the map for this. */
  swatch?: Swatch;
  text: string;
}

export interface HelpGroup {
  /** A small heading over the group (the mouse, the touch screen). */
  label?: string;
  rows: HelpRow[];
}

export type HelpSectionId = 'map' | 'flyover' | 'profile' | 'view' | 'legend' | 'keyboard' | 'data';

export interface HelpSection {
  id: HelpSectionId;
  heading: string;
  /** A line before the groups. */
  intro?: string;
  groups: HelpGroup[];
}

export interface HelpDescription {
  strings: Strings;
  /** What the viewer has now: a profile counts only while its toggle is there to press (not hidden for want of data). */
  features: ShortcutFeatures;
  /** A route is on show: only then are there a line and dots for the legend to explain. */
  route: boolean;
  /** The ids of the basemaps the viewer can show, in the order the list has them. */
  basemaps: readonly string[];
  /** The device has a touch screen as its main input: the touch gestures come first. */
  touchFirst: boolean;
  /** The device has a keyboard to speak of: without, the keyboard section is left out. */
  keyboard: boolean;
}

/** What a shortcut does, in words: the name of the button it presses, or the strings' own. */
function shortcutText(id: ShortcutId, s: Strings): string {
  switch (id) {
    case 'play':
      return `${s.play} / ${s.pause}`;
    case 'stop':
      return s.stop;
    case 'follow':
      return s.follow;
    case 'fit':
      return s.fitRoute;
    case 'mode':
      return `${s.mode2d} / ${s.mode3d}`;
    case 'profile':
      return `${s.profileShow} / ${s.profileHide}`;
    case 'layers':
      return s.basemapLabel;
    case 'fullscreen':
      return `${s.fullscreenEnter} / ${s.fullscreenLeave}`;
    case 'slower':
      return s.helpKeySlower;
    case 'faster':
      return s.helpKeyFaster;
    case 'help':
      return s.helpLabel;
  }
}

/** The key as it is written on a key cap: letters in capitals, Space as a word. */
function keyCap(key: string, s: Strings): string {
  return key === ' ' ? s.keySpace : key.toUpperCase();
}

export function describeHelp({ strings: s, features, route, basemaps, touchFirst, keyboard }: HelpDescription): HelpSection[] {
  const sections: HelpSection[] = [];

  const mouse: HelpGroup = {
    label: s.helpMouseLabel,
    rows: [{ text: s.helpMouseDrag }, { text: s.helpMouseWheel }, { text: s.helpMouseTurn }],
  };
  const touch: HelpGroup = {
    label: s.helpTouchLabel,
    rows: [{ text: s.helpTouchDrag }, { text: s.helpTouchPinch }, { text: s.helpTouchTurn }, { text: s.helpTouchTilt }],
  };
  sections.push({ id: 'map', heading: s.helpMapHeading, groups: touchFirst ? [touch, mouse] : [mouse, touch] });

  if (features.flyover) {
    const speeds = SPEEDS.map((speed) => formatSpeed(speed, s.decimalSeparator)).join(' · ');
    sections.push({
      id: 'flyover',
      heading: s.helpFlyoverHeading,
      groups: [
        {
          rows: [
            { term: `${s.play} / ${s.pause}`, text: s.helpFlyPlay },
            { term: s.stop, text: s.helpFlyStop },
            { term: s.speedLabel, text: `${s.helpFlySpeed} ${speeds}` },
            { term: s.follow, text: s.helpFlyFollow },
          ],
        },
      ],
    });
  }

  if (features.profile) {
    sections.push({
      id: 'profile',
      heading: s.helpProfileHeading,
      groups: [
        {
          rows: [
            { term: s.profileLabel, text: s.helpProfileTimeline },
            { term: `${s.profileShow} / ${s.profileHide}`, text: s.helpProfileToggle },
          ],
        },
      ],
    });
  }

  const view: HelpRow[] = [];
  if (features.layers !== false) view.push({ term: s.basemapLabel, text: `${s.helpViewLayers} ${basemaps.map((id) => basemapLabel(s, id)).join(', ')}.` });
  view.push({ term: `${s.mode2d} / ${s.mode3d}`, text: s.helpViewMode });
  if (features.fit) view.push({ term: s.fitRoute, text: s.helpViewFit });
  view.push({ term: s.compassLabel, text: features.flyover ? `${s.helpViewNorth} ${s.helpViewNorthFlyover}` : s.helpViewNorth });
  if (features.fullscreen) view.push({ term: `${s.fullscreenEnter} / ${s.fullscreenLeave}`, text: s.helpViewFullscreen });
  sections.push({ id: 'view', heading: s.helpViewHeading, groups: [{ rows: view }] });

  if (route) {
    const legend: HelpRow[] = [{ swatch: 'route', text: s.helpLegendRoute }];
    if (features.flyover) legend.push({ swatch: 'walked', text: s.helpLegendWalked });
    legend.push({ swatch: 'start', text: s.helpLegendStart }, { swatch: 'end', text: s.helpLegendEnd });
    if (features.flyover) legend.push({ swatch: 'position', text: s.helpLegendPosition });
    sections.push({ id: 'legend', heading: s.helpLegendHeading, groups: [{ rows: legend }] });
  }

  if (keyboard) {
    const keys: HelpRow[] = availableShortcuts(features).map((id) => ({ keys: SHORTCUT_KEYS[id].map((key) => keyCap(key, s)), text: shortcutText(id, s) }));
    keys.push({ keys: [s.keyEscape], text: s.helpKeyEscapeAction });
    // The map's own keys, when the map has focus (MapLibre's KeyboardHandler).
    keys.push({ keys: [s.keyArrows], text: s.helpKeyMapMove }, { keys: ['+', '-'], text: s.helpKeyMapZoom });
    sections.push({ id: 'keyboard', heading: s.helpKeyboardHeading, intro: s.helpKeyboardIntro, groups: [{ rows: keys }] });
  }

  sections.push({ id: 'data', heading: s.helpDataHeading, groups: [] });
  return sections;
}

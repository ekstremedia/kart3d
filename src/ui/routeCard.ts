/**
 * The route card, top left over the map: the route's title and the totals the host supplied (`stats.distance_m`, `ascent_m`,
 * `descent_m`, `max_alt_m`), each with an icon, a value with its unit and a word for screen readers. A figure the host gave is
 * shown as given. For one it did not give, the viewer has its own: the distance is the length along the drawn route (the length
 * the profile's axis and the dock's readout use), and the ascent, the descent and the highest point are those of the elevation
 * profile once it is there, from whichever source (`profileHeightStats`, the rule of `computeStats`), each on its own. With no
 * profile (the terrain could not be had, or is on its way) they are left out. A missing, negative or non-finite figure is left out. The duration
 * (`stats.duration_s`), the times and the start (`startedAt`) are never read: nothing in the interface shows a time.
 *
 * The title is the host's text and goes in as text, never as markup. A long one is cut by the stylesheet; the full text stays
 * in the element (a screen reader reads it all) and in its `title` (a pointer shows it all). With neither a title nor a figure
 * there is no card.
 */

import type { ProfileData } from '../core/profile.js';
import type { RouteDocument } from '../core/route.js';
import { profileHeightStats } from '../core/stats.js';
import type { FlyoverState } from '../flyover/types.js';
import type { ProfileInfo } from '../terrain/profileLoader.js';
import { el } from './dom.js';
import { formatHeight, formatKm } from './format.js';
import { icon } from './icons.js';
import type { IconName } from './icons.js';
import type { Strings } from './strings.js';

/** The part of a route viewer the card reads. */
export interface CardHost {
  getRoute(): RouteDocument | null;
  /** Only the length is read: the distance to show when the host gave none. Null where there is no map. */
  getFlyover(): Pick<FlyoverState, 'length_m'> | null;
  /** Optional: a host without them (a test's stand-in) has no profile, so the card has only what the host supplied. The route viewer has both. */
  getProfile?(): ProfileInfo;
  on?(event: 'profile', listener: (info: ProfileInfo) => void): () => void;
}

export function hasRouteCard(viewer: object): viewer is CardHost {
  const v = viewer as Partial<CardHost>;
  return typeof v.getRoute === 'function' && typeof v.getFlyover === 'function';
}

export type FigureKind = 'distance' | 'ascent' | 'descent' | 'highest';

export interface CardFigure {
  kind: FigureKind;
  /** The word for the figure, from the strings: the accessible label and the tooltip. */
  label: string;
  /** The number with its unit, formatted the way the language does. */
  value: string;
}

export interface CardModel {
  title: string | null;
  figures: CardFigure[];
}

/** A figure the host can supply: a finite number that is not negative. */
const supplied = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * What the card says for `route`, or null for no card. `length_m` is the viewer's own length along the route (null or 0
 * where it has none), used for the distance only when the host gave no `stats.distance_m`. Reads the title and four numbers of
 * the route and nothing else. `profile` is the data of the viewer's elevation profile when it has one: the height figures the host
 * did not supply are taken from it, each on its own; a figure the host supplied is never replaced.
 */
export function describeCard(
  route: RouteDocument | null | undefined,
  length_m: number | null,
  strings: Strings,
  profile: ProfileData | null = null,
): CardModel | null {
  if (!route) return null;
  const title = typeof route.title === 'string' && route.title.trim() !== '' ? route.title.trim() : null;
  const stats = route.stats && typeof route.stats === 'object' ? route.stats : {};
  const km = (metres: number): string => `${formatKm(metres, strings.decimalSeparator)} ${strings.unitKm}`;
  const metres = (value: number): string => `${formatHeight(value)} ${strings.unitM}`;

  const figures: CardFigure[] = [];
  const own = typeof length_m === 'number' && Number.isFinite(length_m) && length_m > 0 ? length_m : null;
  const distance = supplied(stats.distance_m) ? stats.distance_m : own;
  if (distance !== null) figures.push({ kind: 'distance', label: strings.statDistance, value: km(distance) });
  // Only worked out when the host left at least one of the three out.
  const fromProfile = supplied(stats.ascent_m) && supplied(stats.descent_m) && supplied(stats.max_alt_m) ? null : profile ? profileHeightStats(profile) : null;
  const ascent = supplied(stats.ascent_m) ? stats.ascent_m : fromProfile?.ascent_m;
  const descent = supplied(stats.descent_m) ? stats.descent_m : fromProfile?.descent_m;
  const highest = supplied(stats.max_alt_m) ? stats.max_alt_m : fromProfile?.max_alt_m;
  if (supplied(ascent)) figures.push({ kind: 'ascent', label: strings.statAscent, value: metres(ascent) });
  if (supplied(descent)) figures.push({ kind: 'descent', label: strings.statDescent, value: metres(descent) });
  if (supplied(highest)) figures.push({ kind: 'highest', label: strings.statHighest, value: metres(highest) });
  return title === null && figures.length === 0 ? null : { title, figures };
}

const ICON_OF: Record<FigureKind, IconName> = { distance: 'distance', ascent: 'ascent', descent: 'descent', highest: 'peak' };

export interface RouteCard {
  /** The card, for the top left slot. Hidden and empty while there is nothing to show. */
  element: HTMLElement;
  dispose(): void;
}

export interface RouteCardOptions {
  viewer: CardHost;
  strings: Strings;
  /** Calls the listener when the viewer's route changed (`MountOptions.onRouteChange`). Returns the unsubscribe function. */
  onRouteChange(listener: () => void): () => void;
}

export function createRouteCard({ viewer, strings, onRouteChange }: RouteCardOptions): RouteCard {
  const card = el('div', 'kart3d-card');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', strings.routeCardLabel);
  let shown = '';
  // The profile as the last `profile` event said it, not asked for again on each render: a render is often the event's own listener.
  let profile: ProfileInfo | null = viewer.getProfile?.() ?? null;

  const render = (): void => {
    // The route may not exist yet (the interface is made while the viewer is still being constructed).
    const model = describeCard(viewer.getRoute(), viewer.getFlyover()?.length_m ?? null, strings, profile?.status === 'ready' ? profile.data : null);
    const key = JSON.stringify(model);
    if (key === shown) return;
    shown = key;
    card.hidden = model === null;
    if (!model) {
      card.replaceChildren();
      return;
    }
    const parts: HTMLElement[] = [];
    if (model.title !== null) {
      const title = el('div', 'kart3d-card-title', model.title);
      title.title = model.title;
      parts.push(title);
    }
    if (model.figures.length > 0) {
      const list = el('ul', 'kart3d-card-stats');
      list.setAttribute('role', 'list'); // the stylesheet takes the bullets away, and some screen readers then stop calling it a list
      for (const figure of model.figures) {
        const item = el('li', `kart3d-card-stat kart3d-card-${figure.kind}`);
        item.title = figure.label;
        item.append(icon(ICON_OF[figure.kind]), el('span', 'kart3d-card-label', figure.label), el('span', 'kart3d-card-value', figure.value));
        list.append(item);
      }
      parts.push(list);
    }
    card.replaceChildren(...parts);
  };

  render();
  const off = onRouteChange(render);
  // The profile arrives (or changes) after the route: the terrain answers late, and a new route starts a new one.
  const offProfile = viewer.on?.('profile', (next) => {
    profile = next;
    render();
  });
  return {
    element: card,
    dispose() {
      off();
      offProfile?.();
      card.remove();
    },
  };
}

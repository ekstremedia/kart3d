/** The credits line at the very bottom of the map: «© Kartverket» and the terrain credit. Drawn with controls or without; `mountUi` leaves the element out of the page when the host passed `credits: false`. */

import type { MapViewer } from '../map/viewer.js';
import { buildCredits } from '../map/sources.js';
import { el } from './dom.js';
import type { Strings } from './strings.js';

export interface Credits {
  element: HTMLElement;
  /** Draws the credits of a basemap; nothing is rebuilt while the basemap stays the same. */
  update(basemap: string): void;
}

/**
 * One element per credit of a basemap, with its links that open safely. The only place the host-configured credit strings
 * (our own configured HTML, with a link) become DOM: the credits line and the help's map data both use it.
 */
export function creditElements(viewer: Pick<MapViewer, 'getSources'>, strings: Strings, basemap: string): HTMLElement[] {
  return buildCredits(viewer.getSources(), basemap, strings.terrainCreditLabel).map((html) => {
    const span = el('span', 'kart3d-credit');
    span.innerHTML = html; // our own configured credit strings, with a link
    for (const a of span.querySelectorAll('a')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    return span;
  });
}

export function createCredits(viewer: Pick<MapViewer, 'getSources'>, strings: Strings): Credits {
  const element = el('div', 'kart3d-credits');
  let shownFor = '';
  return {
    element,
    update(basemap) {
      if (shownFor === basemap) return;
      shownFor = basemap;
      element.replaceChildren();
      creditElements(viewer, strings, basemap).forEach((span, i) => {
        if (i > 0) element.append(document.createTextNode(' | '));
        element.append(span);
      });
    },
  };
}

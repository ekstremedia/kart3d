/**
 * How much of the map the interface covers, measured from the page: what `fit` leaves the route clear of. The rail covers a
 * strip down the side it is on, and the dock with the credits under it a band across the bottom. The route card, in the top
 * corner at the inline start, covers a band across the top; but where that band and the dock together would leave too little
 * height (a short, wide box, such as a phone on its side) and the width can spare it, the card covers a strip down its own side
 * instead, so the route gets the height. An element with no size (the card slot with no card in it, a hidden dock) covers nothing.
 */

import { leavesRoom } from '../map/fitPadding.js';
import type { Insets } from '../map/viewer.js';

export interface CoveringParts {
  /** The route card's slot, at the top. */
  top: HTMLElement | null;
  /** The rail: covers the side it is nearer to. */
  rail: HTMLElement | null;
  /** The bottom stack: the dock and the credits. */
  bottom: HTMLElement | null;
}

const hasSize = (rect: DOMRect): boolean => rect.width > 0 && rect.height > 0;

export function measureCoverage(overlay: HTMLElement, parts: CoveringParts): Insets {
  const area = overlay.getBoundingClientRect();
  const insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const bottom = parts.bottom?.getBoundingClientRect();
  if (bottom && hasSize(bottom)) insets.bottom = Math.max(0, area.bottom - bottom.top);
  const rail = parts.rail?.getBoundingClientRect();
  if (rail && hasSize(rail)) {
    if (rail.left + rail.width / 2 >= area.left + area.width / 2) insets.right = Math.max(0, area.right - rail.left);
    else insets.left = Math.max(0, rail.right - area.left);
  }
  const card = parts.top?.getBoundingClientRect();
  if (card && hasSize(card)) {
    const band = Math.max(0, card.bottom - area.top);
    const atEnd = card.left + card.width / 2 >= area.left + area.width / 2;
    const strip = atEnd ? Math.max(insets.right, area.right - card.left) : Math.max(insets.left, card.right - area.left);
    const [left, right] = atEnd ? [insets.left, strip] : [strip, insets.right];
    if (leavesRoom(band, insets.bottom, area.height) || !leavesRoom(left, right, area.width)) insets.top = band;
    else if (atEnd) insets.right = strip;
    else insets.left = strip;
  }
  return insets;
}

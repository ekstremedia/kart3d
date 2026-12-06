/**
 * The slim scrub bar: a track with a thumb, drawn in DOM, that stands in for the elevation profile where there is no graph to
 * point at (the visitor hid it, its heights are on their way, or they could not be had). It is only the picture of the playhead:
 * the pointer and keyboard handling is the profile's, on the same slider element, so there is one slider whatever is shown.
 * The element is 44 px high, for a finger; the track in it is thin.
 */

import { el } from './dom.js';

/** Space (px) each side of the track, so the thumb at either end stays inside the element. Also where a press means the start and the end. */
export const SCRUB_PAD_PX = 14;

export interface ScrubBar {
  element: HTMLElement;
  /** Moves the thumb and the walked part of the track; `fraction` is 0 at the start and 1 at the end of the route. Touches no layout. */
  update(fraction: number): void;
  /** Shows the host's cursor (`setCursor`) as a tick at `fraction` of the track in `color`, or hides it with null. A picture only: no event, no focus. */
  cursor(fraction: number | null, color: string): void;
}

export function createScrubBar(): ScrubBar {
  const element = el('div', 'kart3d-scrub');
  const track = el('div', 'kart3d-scrub-track');
  const walked = el('div', 'kart3d-scrub-walked');
  const thumb = el('div', 'kart3d-scrub-thumb');
  const tick = el('div', 'kart3d-scrub-cursor');
  tick.hidden = true;
  tick.setAttribute('aria-hidden', 'true');
  track.append(walked, tick, thumb);
  element.append(track);
  let shown = Number.NaN;
  let tickAt = Number.NaN;
  let tickColor = '';
  return {
    element,
    update(fraction) {
      const percent = Math.round(Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0)) * 1000) / 10;
      if (percent === shown) return;
      shown = percent;
      walked.style.width = `${percent}%`;
      thumb.style.left = `${percent}%`;
    },
    cursor(fraction, color) {
      if (fraction === null || !Number.isFinite(fraction)) {
        tick.hidden = true;
        return;
      }
      tick.hidden = false;
      const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10;
      if (percent !== tickAt) {
        tickAt = percent;
        tick.style.left = `${percent}%`;
      }
      if (color !== tickColor) {
        tickColor = color;
        tick.style.background = color;
      }
    },
  };
}

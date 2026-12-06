/**
 * The small readout over the profile while someone scrubs it, or hovers it with a fine pointer: the distance and the height at
 * the place under the pointer. It floats above the profile's top edge, so a finger on the profile does not cover it. It takes
 * no pointer event and is hidden from screen readers (the slider's value text says the same).
 */

import { el } from './dom.js';

export interface ProfileReadout {
  element: HTMLElement;
  /**
   * Shows `text` centred over `x` (px from the profile's left edge): `x` goes into an internal variable, and the stylesheet keeps
   * the readout's centre away from either end, so it stays over the profile. Reads no layout.
   */
  show(x: number, text: string): void;
  hide(): void;
}

export function createReadout(): ProfileReadout {
  const element = el('div', 'kart3d-profile-readout');
  element.hidden = true;
  element.setAttribute('aria-hidden', 'true');
  return {
    element,
    show(x, text) {
      element.hidden = false;
      if (element.textContent !== text) element.textContent = text;
      element.style.setProperty('--k3d-readout-x', `${Math.round(x)}px`);
    },
    hide() {
      element.hidden = true;
    },
  };
}

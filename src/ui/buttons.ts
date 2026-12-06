/** The interface's buttons: icon buttons with a name for screen readers and a tooltip for a pointer. Called only when a viewer is mounted. */

import { el } from './dom.js';
import { icon } from './icons.js';
import type { IconName } from './icons.js';

/**
 * A button with an icon and a name. `label` is the accessible name and the tooltip. A name already says it all for an icon, so
 * the icon is hidden from screen readers; `text` adds a visible word next to it (then the name should contain that word).
 */
export function iconButton(className: string, label: string, name: IconName | null, text?: string): HTMLButtonElement {
  const button = el('button', `kart3d-button ${className}`);
  button.type = 'button';
  setLabel(button, label);
  if (name) button.append(icon(name));
  if (text !== undefined) button.append(el('span', 'kart3d-button-text', text));
  return button;
}

/** Sets the accessible name and the tooltip together. */
export function setLabel(button: HTMLElement, label: string): void {
  button.setAttribute('aria-label', label);
  button.title = label;
}

/** Swaps the icon of an icon button for another. */
export function setIcon(button: HTMLElement, name: IconName): void {
  button.querySelector('svg')?.replaceWith(icon(name));
}

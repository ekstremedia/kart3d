/**
 * What the interface says about the map when something is not as expected: a quiet status line over the map (terrain loading or
 * unavailable, tiles failing), or, when there is no WebGL, a panel that fills the map. Always drawn, with controls or without:
 * it says what is on screen.
 */

import { el } from './dom.js';
import type { UiMessage } from './viewModel.js';

export interface Status {
  /** The status line: `role="status"`, `data-kind` 'info' or 'error'. */
  line: HTMLElement;
  /** The no-WebGL panel: `role="alert"`, fills the map. */
  alert: HTMLElement;
  update(message: UiMessage | null): void;
}

export function createStatus(): Status {
  const line = el('div', 'kart3d-status');
  line.setAttribute('role', 'status');
  line.hidden = true;
  const alert = el('div', 'kart3d-alert');
  alert.setAttribute('role', 'alert');
  alert.hidden = true;
  return {
    line,
    alert,
    update(message) {
      line.hidden = !message || message.kind === 'alert';
      alert.hidden = message?.kind !== 'alert';
      if (message) {
        const target = message.kind === 'alert' ? alert : line;
        target.textContent = message.text;
        line.dataset.kind = message.kind;
      }
    },
  };
}

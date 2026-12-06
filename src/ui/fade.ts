/** The fade over a cut: the flyover jumps across a gap in the route, half way through this. */

import type { CutEvent } from '../flyover/types.js';
import { el } from './dom.js';

/** The part of a route viewer the fade uses. */
export interface CutHost {
  on(event: 'cut', listener: (cut: CutEvent) => void): () => void;
}

export function hasCuts(viewer: object): viewer is CutHost {
  return typeof (viewer as Partial<CutHost>).on === 'function' && 'play' in viewer;
}

/** Adds the fade to `parent`; the returned function removes it, and any fade under way. */
export function mountFade(viewer: CutHost, parent: HTMLElement): () => void {
  const fade = el('div', 'kart3d-fade');
  fade.setAttribute('aria-hidden', 'true');
  parent.append(fade);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const offCut = viewer.on('cut', (cut) => {
    fade.style.setProperty('--k3d-cut-ms', `${cut.duration_ms}ms`); // internal: a public --kart3d-* variable is never declared on our own elements
    fade.classList.remove('kart3d-fading');
    void fade.offsetWidth; // restart the animation if one is still running
    fade.classList.add('kart3d-fading');
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => fade.classList.remove('kart3d-fading'), cut.duration_ms);
  });
  return () => {
    offCut();
    if (timer !== null) clearTimeout(timer);
    fade.remove();
  };
}

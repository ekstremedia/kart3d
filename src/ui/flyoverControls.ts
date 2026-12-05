/**
 * The flyover's buttons in plain DOM: «Spill av» / «Pause» (one button), «Stopp», the speed, and
 * «Fortsett» after the user has moved the map. It draws what the viewer's state says and asks the
 * viewer to act; nothing here knows how the camera moves.
 */

import type { FlyoverSnapshot, FlyoverSpeed } from '../flyover/types.js';
import { SPEEDS } from '../flyover/types.js';
import type { RouteViewerState } from '../map/viewer.js';
import { el } from './dom.js';
import type { Strings } from './strings.js';

/** The part of a route viewer the controls use. */
export interface FlyoverHost {
  getState(): RouteViewerState;
  on(event: 'state', listener: (state: RouteViewerState) => void): () => void;
  play(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  setSpeed(speed: FlyoverSpeed): void;
}

export function hasFlyover(viewer: object): viewer is FlyoverHost {
  const v = viewer as Partial<FlyoverHost>;
  return typeof v.play === 'function' && typeof v.pause === 'function' && typeof v.stop === 'function' && typeof v.setSpeed === 'function';
}

export interface FlyoverControls {
  element: HTMLElement;
  /** Draws the state; `disabled` is true when there is no map or the graphics context is lost. */
  update(flyover: FlyoverSnapshot | undefined, disabled: boolean): void;
  dispose(): void;
}

export function createFlyoverControls(viewer: FlyoverHost, strings: Strings): FlyoverControls {
  const group = el('div', 'kart3d-flyover');
  group.setAttribute('role', 'group');

  const playButton = el('button', 'kart3d-button kart3d-play', strings.play);
  const stopButton = el('button', 'kart3d-button kart3d-stop', strings.stop);
  const resumeButton = el('button', 'kart3d-button kart3d-resume', strings.resume);
  const speedSelect = el('select', 'kart3d-speed');
  speedSelect.setAttribute('aria-label', strings.speedLabel);
  playButton.type = stopButton.type = resumeButton.type = 'button';
  resumeButton.hidden = true;
  for (const speed of SPEEDS) {
    const option = el('option', '', `${speed}×`);
    option.value = String(speed);
    speedSelect.append(option);
  }
  speedSelect.value = '1';
  group.append(playButton, stopButton, speedSelect, resumeButton);

  const onPlay = (): void => {
    if (viewer.getState().flyover?.playing) viewer.pause();
    else viewer.play();
  };
  const onStop = (): void => viewer.stop();
  const onResume = (): void => viewer.resume();
  const onSpeed = (): void => viewer.setSpeed(Number(speedSelect.value) as FlyoverSpeed);
  playButton.addEventListener('click', onPlay);
  stopButton.addEventListener('click', onStop);
  resumeButton.addEventListener('click', onResume);
  speedSelect.addEventListener('change', onSpeed);

  return {
    element: group,
    update(flyover, disabled) {
      const usable = !!flyover?.hasRoute && !disabled;
      playButton.textContent = flyover?.playing ? strings.pause : strings.play;
      playButton.setAttribute('aria-pressed', String(!!flyover?.playing));
      playButton.disabled = !usable;
      stopButton.disabled = !usable;
      speedSelect.disabled = !usable;
      resumeButton.hidden = !(flyover?.pausedByUser && usable);
      if (flyover) speedSelect.value = String(flyover.speed);
    },
    dispose() {
      playButton.removeEventListener('click', onPlay);
      stopButton.removeEventListener('click', onStop);
      resumeButton.removeEventListener('click', onResume);
      speedSelect.removeEventListener('change', onSpeed);
      group.remove();
    },
  };
}

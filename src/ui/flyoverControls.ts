/**
 * The flyover's controls in plain DOM, the row of the dock: «Spill av» / «Pause» (one button), «Stopp», the readout (metres
 * flown over the route's length, as km), and the speed (a button showing the speed, that opens the list of speeds). «Følg»
 * is a pill of its own, shown above the dock while the flyover plays and the user has moved the map away from it. It draws what the viewer's state says and asks the
 * viewer to act; nothing here knows how the camera moves.
 */

import type { FlyoverProgress, FlyoverSnapshot, FlyoverSpeed, FlyoverState } from '../flyover/types.js';
import { DEFAULT_SPEED, SPEEDS } from '../flyover/types.js';
import type { RouteViewerState } from '../map/viewer.js';
import { iconButton, setIcon, setLabel } from './buttons.js';
import { el } from './dom.js';
import { createPopover } from './popover.js';
import { formatKm, formatSpeed } from './format.js';
import type { Strings } from './strings.js';

/** The part of a route viewer the controls use. */
export interface FlyoverHost {
  getState(): RouteViewerState;
  getFlyover(): FlyoverState | null;
  on(event: 'state', listener: (state: RouteViewerState) => void): () => void;
  on(event: 'progress', listener: (progress: FlyoverProgress) => void): () => void;
  play(): void;
  pause(): void;
  follow(): void;
  stop(): void;
  setSpeed(speed: FlyoverSpeed): void;
}

export function hasFlyover(viewer: object): viewer is FlyoverHost {
  const v = viewer as Partial<FlyoverHost>;
  return typeof v.play === 'function' && typeof v.pause === 'function' && typeof v.stop === 'function' && typeof v.setSpeed === 'function' && typeof v.getFlyover === 'function';
}

export interface FlyoverControls {
  /** The row of buttons and the readout, for the dock. */
  element: HTMLElement;
  /** «Følg», for the place just above the dock. Hidden unless the flyover plays and the user has moved the map away from it. */
  follow: HTMLElement;
  /** The buttons the keyboard shortcuts press. */
  buttons: { play: HTMLButtonElement; stop: HTMLButtonElement; follow: HTMLButtonElement };
  /** What `,` and `.` do: the speed list's own choice, one step down or up the speeds (nothing at either end, nothing while the speed button is disabled). */
  speed: { enabled(): boolean; step(direction: -1 | 1): void };
  /** Draws the state; `disabled` is true when the flyover cannot run: no map, or the graphics context is lost. */
  update(flyover: FlyoverSnapshot | undefined, disabled: boolean): void;
  dispose(): void;
}

export interface FlyoverControlsOptions {
  viewer: FlyoverHost;
  strings: Strings;
  /** The overlay the speed list opens in. */
  overlay: HTMLElement;
}

export function createFlyoverControls({ viewer, strings, overlay }: FlyoverControlsOptions): FlyoverControls {
  const row = el('div', 'kart3d-flyover');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', strings.flyoverLabel);

  const playButton = iconButton('kart3d-play', strings.play, 'play');
  const stopButton = iconButton('kart3d-stop', strings.stop, 'stop');
  const readout = el('span', 'kart3d-readout');
  const speedButton = iconButton('kart3d-speed', '', 'chevron', formatSpeed(DEFAULT_SPEED, strings.decimalSeparator));
  const followButton = iconButton('kart3d-follow', strings.follow, 'follow', strings.follow);
  followButton.hidden = true;
  row.append(playButton, stopButton, readout, speedButton);

  // «0,5×» in Norwegian: the speed is a number like the others, with the language's decimal separator.
  const speedText = (speed: number): string => formatSpeed(speed, strings.decimalSeparator);
  const speeds = createPopover({
    anchor: speedButton,
    host: overlay,
    label: strings.speedLabel,
    items: SPEEDS.map((speed) => ({ value: String(speed), label: speedText(speed) })),
    placement: 'above',
    onChoose: (value) => viewer.setSpeed(Number(value) as FlyoverSpeed),
  });
  const speedButtonText = speedButton.querySelector('.kart3d-button-text') as HTMLElement;
  const showSpeed = (speed: number): void => {
    speedButtonText.textContent = speedText(speed);
    setLabel(speedButton, `${strings.speedLabel}: ${speedText(speed)}`);
    speeds.setValue(String(speed));
  };
  showSpeed(viewer.getFlyover()?.speed ?? DEFAULT_SPEED);

  // The readout: «1,2 / 5,0 km». The playhead changes about ten times a second, so only the text is touched.
  let length_m = viewer.getFlyover()?.length_m ?? 0;
  let hasRoute = false;
  const showReadout = (progress_m: number): void => {
    const text = hasRoute ? `${formatKm(progress_m, strings.decimalSeparator)} / ${formatKm(length_m, strings.decimalSeparator)} ${strings.unitKm}` : '';
    if (readout.textContent !== text) readout.textContent = text;
  };
  const offProgress = viewer.on('progress', (p) => showReadout(p.progress_m));

  const onPlay = (): void => {
    if (viewer.getState().flyover?.playing) viewer.pause();
    else viewer.play();
  };
  const onStop = (): void => viewer.stop();
  const onFollow = (): void => viewer.follow();
  playButton.addEventListener('click', onPlay);
  stopButton.addEventListener('click', onStop);
  followButton.addEventListener('click', onFollow);

  return {
    element: row,
    follow: followButton,
    buttons: { play: playButton, stop: stopButton, follow: followButton },
    speed: {
      enabled: () => !speedButton.disabled,
      step(direction) {
        const at = SPEEDS.indexOf((viewer.getFlyover()?.speed ?? DEFAULT_SPEED) as FlyoverSpeed);
        const next = SPEEDS[at + direction];
        if (at >= 0 && next !== undefined) viewer.setSpeed(next);
      },
    },
    update(flyover, disabled) {
      const usable = !!flyover?.hasRoute && !disabled;
      const playing = !!flyover?.playing;
      setLabel(playButton, playing ? strings.pause : strings.play);
      setIcon(playButton, playing ? 'pause' : 'play');
      playButton.setAttribute('aria-pressed', String(playing));
      playButton.disabled = !usable;
      stopButton.disabled = !usable;
      speedButton.disabled = !usable;
      if (!usable) speeds.close();
      followButton.hidden = !(flyover?.playing && !flyover.following && usable);
      if (flyover) showSpeed(flyover.speed);
      hasRoute = !!flyover?.hasRoute;
      length_m = flyover?.length_m ?? 0;
      showReadout(viewer.getFlyover()?.progress_m ?? 0);
    },
    dispose() {
      offProgress();
      speeds.dispose();
      playButton.removeEventListener('click', onPlay);
      stopButton.removeEventListener('click', onStop);
      followButton.removeEventListener('click', onFollow);
      row.remove();
      followButton.remove();
    },
  };
}

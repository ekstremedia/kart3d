/** What the interface shows for a given state. Plain data, so the rules are tested without a DOM. */

import type { ViewMode, ViewerState } from '../map/viewer.js';
import type { Strings } from './strings.js';

export interface UiMessage {
  /** 'alert' replaces the map (no WebGL); 'error' and 'info' are a status line over it. */
  kind: 'alert' | 'error' | 'info';
  text: string;
}

export interface UiModel {
  mode: ViewMode;
  message: UiMessage | null;
  /** True when there is no map to control: the rail (layers, 2D/3D, fit, compass, zoom) does nothing. */
  mapDisabled: boolean;
  /** True when the flyover cannot run: no map, or the graphics context is lost (it is paused and must not run until it is back). */
  flyoverDisabled: boolean;
}

export function describeUi(state: ViewerState, strings: Strings): UiModel {
  let message: UiMessage | null = null;
  if (state.error?.code === 'webgl_missing') message = { kind: 'alert', text: state.error.message };
  else if (state.error) message = { kind: 'error', text: state.error.message };
  else if (state.terrain === 'unavailable') message = { kind: 'info', text: strings.terrainUnavailable };
  else if (state.terrain === 'loading' && state.mode === '3d') message = { kind: 'info', text: strings.terrainLoading };
  const code = state.error?.code;
  return { mode: state.mode, message, mapDisabled: code === 'webgl_missing', flyoverDisabled: code === 'webgl_missing' || code === 'webgl_lost' };
}

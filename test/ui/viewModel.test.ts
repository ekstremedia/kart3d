import { describe, expect, it } from 'vitest';
import { describeUi } from '../../src/ui/viewModel.js';
import { nb } from '../../src/ui/strings.js';
import type { ViewerState } from '../../src/map/viewer.js';

const state = (over: Partial<ViewerState> = {}): ViewerState => ({ basemap: 'topo', mode: '3d', terrain: 'ok', ready: true, ...over });

describe('describeUi', () => {
  it('shows no message when all is well', () => {
    expect(describeUi(state(), nb).message).toBeNull();
  });

  it('webgl missing is an alert in the strings text, and the toolbar is off', () => {
    const ui = describeUi(state({ mode: '2d', terrain: 'unavailable', error: { code: 'webgl_missing', message: nb.webglMissing } }), nb);
    expect(ui.message).toEqual({ kind: 'alert', text: nb.webglMissing });
    expect(ui.toolbarDisabled).toBe(true);
  });

  it('a lost graphics context is an error status; the flyover is off until it is back, the rest of the toolbar stays', () => {
    const ui = describeUi(state({ error: { code: 'webgl_lost', message: nb.webglLost } }), nb);
    expect(ui.message).toEqual({ kind: 'error', text: nb.webglLost });
    expect(ui.flyoverDisabled).toBe(true);
    expect(ui.toolbarDisabled).toBe(false);
    expect(describeUi(state(), nb).flyoverDisabled).toBe(false);
    expect(describeUi(state({ error: { code: 'webgl_missing', message: 'x' } }), nb).flyoverDisabled).toBe(true);
    expect(describeUi(state({ error: { code: 'tiles_failed', message: 'x' } }), nb).flyoverDisabled).toBe(false);
  });

  it('failing tiles are a visible error status', () => {
    const ui = describeUi(state({ error: { code: 'tiles_failed', message: nb.tilesFailed } }), nb);
    expect(ui.message).toEqual({ kind: 'error', text: nb.tilesFailed });
    expect(ui.toolbarDisabled).toBe(false);
  });

  it('unavailable terrain is an info status, 2D is active, and 3D is still offered (as a retry)', () => {
    const ui = describeUi(state({ mode: '2d', terrain: 'unavailable' }), nb);
    expect(ui.message).toEqual({ kind: 'info', text: nb.terrainUnavailable });
    expect(ui.mode).toBe('2d');
    expect(ui.toolbarDisabled).toBe(false);
  });

  it('says terrain is loading while it is, and says nothing when terrain is off', () => {
    expect(describeUi(state({ terrain: 'loading' }), nb).message).toEqual({ kind: 'info', text: nb.terrainLoading });
    expect(describeUi(state({ terrain: 'loading', ready: false }), nb).message).toEqual({ kind: 'info', text: nb.terrainLoading });
    expect(describeUi(state({ terrain: 'off', mode: '2d' }), nb).message).toBeNull();
  });

  it('an error beats a terrain message', () => {
    const ui = describeUi(state({ terrain: 'unavailable', error: { code: 'tiles_failed', message: 'x' } }), nb);
    expect(ui.message?.kind).toBe('error');
  });
});

import { vi } from 'vitest';
import type { CameraControls, Insets, MountOptions } from '../../src/map/viewer.js';

/** A camera that records what the interface asks of it, and can say a new bearing to whoever listens. */
export function fakeCamera() {
  let bearing = 0;
  const listeners = new Set<(bearing: number) => void>();
  const camera = {
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetNorth: vi.fn(),
    bearing: () => bearing,
    onBearing: vi.fn((listener: (bearing: number) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  } satisfies CameraControls;
  return {
    camera,
    listenerCount: () => listeners.size,
    /** The map turned: tells every listener. */
    turnTo(next: number) {
      bearing = next;
      for (const listener of [...listeners]) listener(next);
    },
  };
}

/** What a viewer hands `mountUi` besides itself, with a fake camera and a place to see what the interface said it covers. */
export function uiOptions(controls: boolean, overrides: Partial<MountOptions> = {}) {
  const cam = fakeCamera();
  let read: (() => Insets) | null = null;
  const coverage = vi.fn((next: (() => Insets) | null) => {
    read = next;
  });
  const options: MountOptions = { controls, camera: cam.camera, coverage, onThemeRefresh: () => () => {}, onRouteChange: () => () => {}, ...overrides };
  return { options, cam, coverage, covered: () => read?.() ?? null, hasCoverage: () => read !== null };
}

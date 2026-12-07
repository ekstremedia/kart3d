import type { HostMarkerLayer, MarkerPose } from '../../src/map/hostMarker.js';
import type { MarkerLayerFactory, MarkerLayerHooks, MercatorFn } from '../../src/map/hostMarkerLayer.js';

/**
 * A stand-in for the real layer factory in `maplibre.ts`: the same object MapLibre is given (a `custom` layer in the `3d` rendering
 * mode, `render` with two arguments and the map's matrix in `defaultProjectionData.mainMatrix`), wired to the hooks. `made` keeps what
 * was asked for, newest last, so a test can see how often the layer was made and with which hooks.
 */
export function fakeMarkerLayerFactory(): { factory: MarkerLayerFactory; made: Array<{ id: string; hooks: MarkerLayerHooks; spec: Record<string, unknown> }> } {
  const made: Array<{ id: string; hooks: MarkerLayerHooks; spec: Record<string, unknown> }> = [];
  const factory: MarkerLayerFactory = (id, hooks) => {
    const spec = {
      id,
      type: 'custom',
      renderingMode: '3d',
      onAdd: (_map: unknown, gl: never) => hooks.add(gl),
      onRemove: (_map: unknown, gl: never) => hooks.remove(gl),
      render: (gl: never, args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) => hooks.render(gl, args.defaultProjectionData.mainMatrix),
    };
    made.push({ id, hooks, spec });
    return spec;
  };
  return { factory, made };
}

/** The mercator projection MapLibre's `MercatorCoordinate` is, written out (x east and y south over the world as 0 to 1, a metre is 1 / (circumference * cos latitude) of it). */
export const fakeMercator: MercatorFn = ([lng, lat], altitude_m) => {
  const phi = (lat * Math.PI) / 180;
  const scale = 1 / (2 * Math.PI * 6371008.8 * Math.cos(phi));
  return {
    x: (lng + 180) / 360,
    y: (1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2,
    z: altitude_m * scale,
    scale,
  };
};

/** What a `render` call was given, with the pose's matrix copied (the host must not keep a pose, and the test must not see it change). */
export interface RenderCall {
  gl: unknown;
  pose: MarkerPose;
  matrix: number[];
}

/** A host layer that records every call. `throwIn` makes one of its methods throw. */
export class RecordingLayer implements HostMarkerLayer {
  calls: string[] = [];
  added: Array<{ gl: unknown; repaint: () => void }> = [];
  removed: unknown[] = [];
  renders: RenderCall[] = [];
  throwIn: 'add' | 'remove' | 'render' | null = null;
  /** Called inside `render`, after the pose is read (a test reads `groundAt` there, where the pose is meant to be used). */
  onRender: ((pose: MarkerPose) => void) | null = null;

  add = (gl: WebGL2RenderingContext, host: { repaint(): void }): void => {
    this.calls.push('add');
    this.added.push({ gl, repaint: () => host.repaint() });
    if (this.throwIn === 'add') throw new Error('add failed');
  };
  remove = (gl: WebGL2RenderingContext): void => {
    this.calls.push('remove');
    this.removed.push(gl);
    if (this.throwIn === 'remove') throw new Error('remove failed');
  };
  render = (gl: WebGL2RenderingContext, pose: MarkerPose): void => {
    this.calls.push('render');
    this.renders.push({ gl, pose, matrix: [...pose.matrix] });
    this.onRender?.(pose);
    if (this.throwIn === 'render') throw new Error('render failed');
  };
}

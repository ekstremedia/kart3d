/**
 * A 2D canvas context that records what is drawn on it, for tests: every call with the state it was made in (the colours and
 * the alpha), and the path under construction as polylines. happy-dom has no canvas, so what a drawing does is read from here.
 */

export type Point = [number, number];

export interface Op {
  name: string;
  args: unknown[];
  fillStyle: string;
  strokeStyle: string;
  globalAlpha: number;
  /** The polylines of the current path when the call was made (each `moveTo` starts one; `rect` and `arc` add none). */
  path: Point[][];
}

export interface CanvasSpy {
  ctx: CanvasRenderingContext2D;
  ops: Op[];
  /** The calls to one method, in order. */
  calls(name: string): Op[];
}

/** `charWidth`: how wide `measureText` finds each character (px). happy-dom has no fonts, so a test says what a font would. */
export function canvasSpy(options: { charWidth?: number } = {}): CanvasSpy {
  const charWidth = options.charWidth ?? 6;
  const ops: Op[] = [];
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1 };
  const saved: Array<Record<string, unknown>> = [];
  let path: Point[][] = [];
  const method = (name: string) => (...args: unknown[]): void => {
    if (name === 'beginPath') path = [];
    if (name === 'moveTo') path.push([[args[0] as number, args[1] as number]]);
    if (name === 'lineTo') (path[path.length - 1] ?? (path[0] = [])).push([args[0] as number, args[1] as number]);
    if (name === 'save') saved.push({ ...state });
    if (name === 'restore') Object.assign(state, saved.pop());
    ops.push({
      name,
      args,
      fillStyle: String(state.fillStyle),
      strokeStyle: String(state.strokeStyle),
      globalAlpha: Number(state.globalAlpha),
      path: path.map((p) => [...p]),
    });
  };
  const ctx = new Proxy(
    {},
    {
      get: (_target, name: string) => {
        if (name === 'measureText') return (text: string) => ({ width: text.length * charWidth });
        return name in state ? state[name] : method(name);
      },
      set: (_target, name: string, value) => {
        state[name] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, ops, calls: (name) => ops.filter((op) => op.name === name) };
}

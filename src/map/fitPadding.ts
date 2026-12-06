/**
 * The padding `fit` asks MapLibre for when the built-in interface is on screen: the part of each side the interface covers,
 * plus a margin, so the route lies in the part of the map nobody covers. Pure numbers, no DOM.
 */

/** How much of one side the interface covers, in pixels from that edge of the map. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Space left between the route and what covers the map, or the edge, in pixels. */
export const FIT_MARGIN_PX = 24;
/** At most this share of the map's width, and of its height, is padding: MapLibre fits badly when the padding leaves no room. */
const MAX_PADDING_SHARE = 0.6;

const side = (inset: number): number => (Number.isFinite(inset) && inset > 0 ? inset : 0) + FIT_MARGIN_PX;

/** Scales a pair of opposite paddings down together until they leave `1 - MAX_PADDING_SHARE` of `length` free. */
function fitPair(a: number, b: number, length: number): [number, number] {
  const limit = Math.max(0, length) * MAX_PADDING_SHARE;
  const sum = a + b;
  return sum <= limit ? [a, b] : [(a * limit) / sum, (b * limit) / sum];
}

/** Whether two opposite insets, with the margins, leave the share of `length` that `paddingAround` keeps free: it would not have to scale them down. */
export function leavesRoom(insetA: number, insetB: number, length: number): boolean {
  return side(insetA) + side(insetB) <= Math.max(0, length) * MAX_PADDING_SHARE;
}

export function paddingAround(insets: Insets, width: number, height: number): Insets {
  const [left, right] = fitPair(side(insets.left), side(insets.right), width);
  const [top, bottom] = fitPair(side(insets.top), side(insets.bottom), height);
  return { top, right, bottom, left };
}

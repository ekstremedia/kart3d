import type { Coord } from '../../src/core/route.js';

const METRES_PER_DEG = 111195.0802;

/**
 * A made-up line that starts at `from` ([lon, lat]) and runs the given legs, each `[bearing in degrees (0 = north), metres]`, with a
 * point every `step` metres and a point exactly at every corner (so the legs should be multiples of `step`). Heights are 100 m.
 */
export function legs(from: [number, number], list: Array<[bearing: number, metres: number]>, step = 10): Coord[] {
  const out: Coord[] = [[from[0], from[1], 100]];
  let [lon, lat] = from;
  for (const [bearing, metres] of list) {
    const n = Math.max(1, Math.round(metres / step));
    for (let i = 0; i < n; i++) {
      lat += (step * Math.cos((bearing * Math.PI) / 180)) / METRES_PER_DEG;
      lon += (step * Math.sin((bearing * Math.PI) / 180)) / (METRES_PER_DEG * Math.cos((lat * Math.PI) / 180));
      out.push([lon, lat, 100]);
    }
  }
  return out;
}

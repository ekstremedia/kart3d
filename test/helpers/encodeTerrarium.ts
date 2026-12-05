/** The inverse of `decodeTerrarium`, for building fixture tiles: [R, G, B] to within 1/256 m. */
export function encodeTerrarium(height: number): [number, number, number] {
  const v = Math.round((height + 32768) * 256);
  const clamped = Math.min(256 * 256 * 256 - 1, Math.max(0, v));
  return [(clamped >> 16) & 255, (clamped >> 8) & 255, clamped & 255];
}

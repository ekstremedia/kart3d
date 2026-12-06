/**
 * The numbers the interface shows, in one place: kilometres and whole metres, nothing else. No time, no other unit. The decimal
 * separator comes from the strings (`Strings.decimalSeparator`: «,» in Norwegian, «.» in English); there is no thousands
 * separator, so a height reads «8848 m» in every language.
 */

/** Kilometres with one decimal under 10 km («5,0», «0,4») and whole from 10 km («12»): the card, the dock's readout, the slider and the profile's readout. */
export function formatKm(metres: number, decimalSeparator: string): string {
  const km = metres / 1000;
  const tenths = Math.round(km * 10);
  if (tenths >= 100) return String(Math.round(km)); // also where 9,96 km rounds up to 10: «10», not «10,0»
  return (tenths / 10).toFixed(1).replace('.', decimalSeparator);
}

/** The bare numbers on the profile's distance axis, whose unit is written once: `formatKm` without a trailing «,0» («2», «2,5», «12»). */
export function formatKmTick(metres: number, decimalSeparator: string): string {
  const tenths = Math.round(metres / 100);
  if (tenths >= 100 || tenths % 10 === 0) return String(Math.round(metres / 1000));
  return formatKm(metres, decimalSeparator);
}

/** A flyover speed as a multiple: «0,5×», «1×», «4×». */
export function formatSpeed(speed: number, decimalSeparator: string): string {
  return `${String(speed).replace('.', decimalSeparator)}×`;
}

/** Heights and climbs in whole metres. */
export function formatHeight(metres: number): string {
  return String(Math.round(metres));
}

import { describe, expect, it } from 'vitest';
import { SPEEDS } from '../../src/flyover/types.js';
import { formatHeight, formatKm, formatKmTick, formatSpeed } from '../../src/ui/format.js';
import { en, nb } from '../../src/ui/strings.js';

describe('formatKm: the kilometres of every readout (the card, the dock, the slider, the profile readout)', () => {
  it('always shows one decimal under 10 km, so a whole number reads «5,0» and not «5»', () => {
    expect(formatKm(0, '.')).toBe('0.0');
    expect(formatKm(5000, '.')).toBe('5.0');
    expect(formatKm(1500, '.')).toBe('1.5');
    expect(formatKm(120, '.')).toBe('0.1');
    expect(formatKm(9940, '.')).toBe('9.9');
  });

  it('shows whole kilometres from 10 km, with no thousands separator', () => {
    expect(formatKm(10_000, '.')).toBe('10');
    expect(formatKm(12_400, '.')).toBe('12');
    expect(formatKm(12_600, ',')).toBe('13');
    expect(formatKm(1_234_000, ',')).toBe('1234');
  });

  it('rounds up to 10 km, not to «10,0», where the tenth rounds over the line', () => {
    expect(formatKm(9960, ',')).toBe('10');
    expect(formatKm(9949, ',')).toBe('9,9');
  });

  it('uses the strings\' decimal separator', () => {
    expect(formatKm(5000, nb.decimalSeparator)).toBe('5,0');
    expect(formatKm(5000, en.decimalSeparator)).toBe('5.0');
    expect(formatKm(400, nb.decimalSeparator)).toBe('0,4');
    expect(formatKm(400, en.decimalSeparator)).toBe('0.4');
  });
});

describe('formatKmTick: the bare numbers on the profile\'s distance axis', () => {
  it('drops a trailing «,0» (the axis carries its unit once), and keeps the other decimals', () => {
    expect(formatKmTick(0, '.')).toBe('0');
    expect(formatKmTick(2000, ',')).toBe('2');
    expect(formatKmTick(1500, ',')).toBe('1,5');
    expect(formatKmTick(1500, '.')).toBe('1.5');
    expect(formatKmTick(12_400, ',')).toBe('12');
  });

  it('says 10 for 10 km, not «1»', () => {
    expect(formatKmTick(10_000, '')).toBe('10');
    expect(formatKmTick(9960, ',')).toBe('10');
  });
});

describe('formatHeight', () => {
  it('is whole metres', () => {
    expect(formatHeight(123.6)).toBe('124');
    expect(formatHeight(-4.2)).toBe('-4');
    expect(formatHeight(173)).toBe('173');
  });

  it('has no thousands separator', () => {
    expect(formatHeight(8848.4)).toBe('8848');
  });
});

describe('formatSpeed: the flyover\'s speeds as a multiple, in the host\'s own decimal separator', () => {
  it('writes the five speeds with a point or a comma, and a multiplication sign (no time unit)', () => {
    expect(SPEEDS.map((speed) => formatSpeed(speed, '.'))).toEqual(['0.5×', '1×', '2×', '4×', '8×']);
    expect(SPEEDS.map((speed) => formatSpeed(speed, ','))).toEqual(['0,5×', '1×', '2×', '4×', '8×']);
  });

  it('takes the separator from the strings: a host that writes its decimals another way gets that way', () => {
    expect(formatSpeed(0.5, nb.decimalSeparator)).toBe('0,5×');
    expect(formatSpeed(0.5, en.decimalSeparator)).toBe('0.5×');
    expect(formatSpeed(0.5, '·')).toBe('0·5×');
  });

  it('leaves a whole number alone (no separator to put in)', () => {
    expect(formatSpeed(2, ',')).toBe('2×');
  });
});

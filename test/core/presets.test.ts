import { describe, expect, it } from 'vitest';
import { PRESETS, presetFor, presetScale } from '../../src/core/presets.js';

describe('presets: data, one row per kind of trip', () => {
  it('foot and bike', () => {
    expect(PRESETS.foot).toEqual({
      name: 'foot',
      back_m: 350,
      above_m: 180,
      clearance_m: 30,
      headingWindow_m: 200,
      growth: null,
      zoom2d: 15,
    });
  });

  it('drive: its own row, farther and higher, and it grows with the speed over the ground', () => {
    expect(PRESETS.drive).toEqual({
      name: 'drive',
      back_m: 900,
      above_m: 450,
      clearance_m: 60,
      headingWindow_m: 1000,
      growth: { refSpeed_mps: 100, exponent: 0.5, maxFactor: 3 },
      zoom2d: 12.5,
    });
  });

  it('walk, run, bike, ski, other and no activity use the foot preset; drive and transit the drive preset', () => {
    for (const a of ['walk', 'run', 'bike', 'ski', 'other', undefined] as const) expect(presetFor(a).name).toBe('foot');
    for (const a of ['drive', 'transit'] as const) expect(presetFor(a).name).toBe('drive');
  });

  it('an activity we do not know is treated as foot, not a crash', () => {
    expect(presetFor('hover' as never).name).toBe('foot');
  });
});

describe('the drive preset grows with the speed over the ground', () => {
  it('is 1 at and below the reference speed, then grows with the square root, up to 3', () => {
    expect(presetScale(PRESETS.drive, 0)).toBe(1);
    expect(presetScale(PRESETS.drive, 100)).toBe(1);
    expect(presetScale(PRESETS.drive, 400)).toBe(2); // sqrt(4)
    expect(presetScale(PRESETS.drive, 900)).toBe(3); // sqrt(9)
    expect(presetScale(PRESETS.drive, 100_000)).toBe(3);
  });

  it('the foot preset never grows', () => {
    expect(presetScale(PRESETS.foot, 10_000)).toBe(1);
  });

  it('a bad speed is 1', () => {
    expect(presetScale(PRESETS.drive, Number.NaN)).toBe(1);
    expect(presetScale(PRESETS.drive, -5)).toBe(1);
  });
});

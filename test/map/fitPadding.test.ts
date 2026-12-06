import { describe, expect, it } from 'vitest';
import { FIT_MARGIN_PX, leavesRoom, paddingAround } from '../../src/map/fitPadding.js';

describe('leavesRoom', () => {
  it('is true while two opposite insets with their margins take at most 60 % of the length, and false past it', () => {
    expect(leavesRoom(90, 90, 400)).toBe(true); // 114 + 114 = 228 <= 240
    expect(leavesRoom(100, 100, 400)).toBe(false); // 124 + 124 = 248 > 240
  });

  it('treats a bad inset as nothing covered, and a container with no length as having no room', () => {
    expect(leavesRoom(Number.NaN, -5, 100)).toBe(true); // 24 + 24 <= 60
    expect(leavesRoom(0, 0, 0)).toBe(false);
  });
});

describe('paddingAround', () => {
  it('is the margin on a side nothing covers, and the covered part plus the margin on the others', () => {
    expect(paddingAround({ top: 0, right: 56, bottom: 190, left: 0 }, 1200, 800)).toEqual({
      top: FIT_MARGIN_PX,
      right: 56 + FIT_MARGIN_PX,
      bottom: 190 + FIT_MARGIN_PX,
      left: FIT_MARGIN_PX,
    });
  });

  it('shrinks both sides of a pair together, keeping their proportion, when they would leave under 40 % free', () => {
    const p = paddingAround({ top: 0, right: 0, bottom: 400, left: 0 }, 400, 300);
    expect(p.top + p.bottom).toBeCloseTo(180, 6);
    expect(p.bottom / p.top).toBeCloseTo((400 + FIT_MARGIN_PX) / FIT_MARGIN_PX, 6);
  });

  it('treats a missing, negative or non-finite inset as nothing covered', () => {
    const p = paddingAround({ top: Number.NaN, right: -10, bottom: Number.POSITIVE_INFINITY, left: undefined as unknown as number }, 1000, 800);
    expect(p).toEqual({ top: FIT_MARGIN_PX, right: FIT_MARGIN_PX, bottom: FIT_MARGIN_PX, left: FIT_MARGIN_PX });
  });

  it('is zero in a container with no size, never negative or NaN', () => {
    expect(paddingAround({ top: 10, right: 10, bottom: 10, left: 10 }, 0, 0)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

import { describe, expect, it } from 'vitest';
import { measureCoverage } from '../../src/ui/coverage.js';
import type { CoveringParts } from '../../src/ui/coverage.js';

/** An element that is where `box` says (left, top, right, bottom), without a layout engine. */
const at = (left: number, top: number, right: number, bottom: number): HTMLElement =>
  ({ getBoundingClientRect: () => ({ left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) }) }) as unknown as HTMLElement;

/** The overlay of a viewer `width` x `height` at the page's corner. */
const area = (width: number, height: number) => at(0, 0, width, height);

describe('measureCoverage', () => {
  it('measures the rail as a strip down its side, the bottom stack as a band, and a card as a band across the top', () => {
    const parts: CoveringParts = { top: at(8, 8, 300, 70), rail: at(328, 8, 382, 200), bottom: at(0, 600, 390, 844) };
    expect(measureCoverage(area(390, 844), parts)).toEqual({ top: 70, right: 62, bottom: 244, left: 0 });
  });

  it('counts an element with no size (an empty card slot, a hidden dock) as nothing', () => {
    const none = at(0, 0, 0, 0);
    expect(measureCoverage(area(390, 844), { top: none, rail: none, bottom: none })).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(measureCoverage(area(390, 844), { top: null, rail: null, bottom: null })).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  describe('where the card and the dock together would leave too little height (a short, wide box)', () => {
    // 844 x 390: a band of 70 px on top and 188 px at the bottom, with the fit's margins, leave less than 40 % of 390 px free.
    const short = (extra: Partial<CoveringParts> = {}): CoveringParts => ({ top: at(8, 8, 310, 70), rail: at(782, 8, 836, 200), bottom: at(0, 202, 844, 390), ...extra });

    it('covers the card as a strip down its own side instead of a band, so the route can use the height', () => {
      expect(measureCoverage(area(844, 390), short())).toEqual({ top: 0, right: 62, bottom: 188, left: 310 });
    });

    it('uses the right side for a card at the inline end (a right-to-left page)', () => {
      expect(measureCoverage(area(844, 390), short({ top: at(534, 8, 836, 70), rail: at(8, 8, 62, 200) }))).toEqual({ top: 0, right: 310, bottom: 188, left: 62 });
    });

    it('keeps the larger where the rail is on the same side as the card', () => {
      expect(measureCoverage(area(844, 390), short({ rail: at(8, 80, 62, 270) }))).toEqual({ top: 0, right: 0, bottom: 188, left: 310 });
    });

    it('stays a band when a strip would not fit across either: a box that is small both ways', () => {
      const small: CoveringParts = { top: at(8, 8, 240, 70), rail: at(246, 8, 300, 200), bottom: at(0, 200, 320, 320) };
      expect(measureCoverage(area(320, 320), small)).toEqual({ top: 70, right: 74, bottom: 120, left: 0 });
    });
  });

  it('stays a band while the height is enough, however wide the card is', () => {
    const parts: CoveringParts = { top: at(8, 8, 420, 70), rail: at(1380, 8, 1432, 200), bottom: at(0, 700, 1440, 900) };
    expect(measureCoverage(area(1440, 900), parts)).toEqual({ top: 70, right: 60, bottom: 200, left: 0 });
  });
});

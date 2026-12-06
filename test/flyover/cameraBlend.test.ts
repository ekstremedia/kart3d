import { describe, expect, it } from 'vitest';
import { blendCamera, cameraFromOptions, cameraToOptions, easeInOut, mixBearing, northUpBearing, unwrapHeading } from '../../src/flyover/cameraBlend.js';
import type { BlendCamera } from '../../src/flyover/cameraBlend.js';

const A: BlendCamera = { lon: 10, lat: 60, zoom: 10, bearing: 350, pitch: 0, elevation: 100 };
const B: BlendCamera = { lon: 12, lat: 62, zoom: 14, bearing: 10, pitch: 60, elevation: 300 };

describe('easeInOut', () => {
  it('runs 0 to 1, with no speed at either end, and is clamped', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(0.1)).toBeLessThan(0.1);
    expect(easeInOut(0.9)).toBeGreaterThan(0.9);
    expect(easeInOut(-3)).toBe(0);
    expect(easeInOut(7)).toBe(1);
  });
});

describe('mixBearing', () => {
  it('takes the short way round', () => {
    expect(mixBearing(350, 10, 0.5)).toBeCloseTo(360, 9);
    expect(mixBearing(10, 350, 0.5)).toBeCloseTo(0, 9);
    expect(mixBearing(0, 90, 0.5)).toBeCloseTo(45, 9);
    expect(Math.abs(mixBearing(90, 270, 0.5) - 90)).toBeCloseTo(90, 9); // exactly opposite: either way, but a quarter turn at the half
  });
});

describe('unwrapHeading', () => {
  it('starts in (-180, 180]: the side of north the turn goes by is chosen once, at the start', () => {
    expect(unwrapHeading(null, 350)).toBeCloseTo(-10, 9);
    expect(unwrapHeading(null, 10)).toBeCloseTo(10, 9);
    expect(unwrapHeading(null, 90)).toBeCloseTo(90, 9);
    expect(unwrapHeading(null, 270)).toBeCloseTo(-90, 9);
    expect(unwrapHeading(null, 180)).toBe(180);
    expect(unwrapHeading(null, 540)).toBe(180);
  });

  it('goes on continuously over due south (179, 180, 181) and over due north (359, 1)', () => {
    let u = unwrapHeading(null, 179);
    for (const heading of [180, 181, 182]) {
      const next = unwrapHeading(u, heading);
      expect(next - u).toBeCloseTo(1, 9);
      u = next;
    }
    expect(u).toBeCloseTo(182, 9); // not -178
    let v = unwrapHeading(null, 359);
    expect(v).toBeCloseTo(-1, 9);
    v = unwrapHeading(v, 1);
    expect(v).toBeCloseTo(1, 9);
    v = unwrapHeading(v, 359);
    expect(v).toBeCloseTo(-1, 9);
  });
});

describe('northUpBearing', () => {
  it('is the (unwrapped) heading at weight 0 and exactly 0 at weight 1', () => {
    expect(northUpBearing(123.4, 0)).toBe(123.4);
    expect(northUpBearing(123.4, 1)).toBe(0);
    expect(northUpBearing(-10, 1)).toBe(0);
    expect(northUpBearing(-10, -2)).toBe(-10);
    expect(northUpBearing(-10, 3)).toBe(0);
  });

  it('is eased and goes to north by the side the unwrapped heading is on: -10 through -5, 179 through 89.5, 181 never through 1', () => {
    expect(northUpBearing(-10, 0.5)).toBeCloseTo(-5, 9);
    expect(northUpBearing(90, 0.5)).toBeCloseTo(45, 9);
    expect(northUpBearing(90, 0.1)).toBeGreaterThan(80);
    expect(northUpBearing(90, 0.9)).toBeLessThan(10);
    expect(northUpBearing(179, 0.5)).toBeCloseTo(89.5, 9);
    expect(northUpBearing(181, 0.5)).toBeCloseTo(90.5, 9); // the same side as 179: no flip over due south
  });
});

describe('blendCamera', () => {
  it('is the first camera at 0 and the second at 1 (the bearing modulo 360)', () => {
    expect(blendCamera(A, B, 0)).toEqual(A);
    const end = blendCamera(A, B, 1);
    expect(end).toMatchObject({ lon: 12, lat: 62, zoom: 14, pitch: 60, elevation: 300 });
    expect(((end.bearing % 360) + 360) % 360).toBeCloseTo(10, 9);
  });

  it('mixes every part half way at 0.5', () => {
    expect(blendCamera(A, B, 0.5)).toMatchObject({ lon: 11, lat: 61, zoom: 12, pitch: 30, elevation: 200 });
  });

  it('leaves the elevation out when either camera does not know it', () => {
    expect(blendCamera({ ...A, elevation: undefined }, B, 0.5).elevation).toBeUndefined();
    expect(blendCamera(A, { ...B, elevation: undefined }, 0.5).elevation).toBeUndefined();
  });
});

describe('cameraFromOptions and cameraToOptions', () => {
  it('read a centre as [lon, lat] or as an object, and give it back as [lon, lat]', () => {
    expect(cameraFromOptions({ center: [10, 60], zoom: 5, bearing: 1, pitch: 2 })).toEqual({ lon: 10, lat: 60, zoom: 5, bearing: 1, pitch: 2 });
    expect(cameraFromOptions({ center: { lng: 10, lat: 60 }, zoom: 5, bearing: 1, pitch: 2, elevation: 7 })).toEqual({ lon: 10, lat: 60, zoom: 5, bearing: 1, pitch: 2, elevation: 7 });
    expect(cameraToOptions({ lon: 10, lat: 60, zoom: 5, bearing: 1, pitch: 2 })).toEqual({ center: [10, 60], zoom: 5, bearing: 1, pitch: 2 });
    expect(cameraToOptions({ lon: 10, lat: 60, zoom: 5, bearing: 1, pitch: 2, elevation: 7 }).elevation).toBe(7);
  });

  it('give null for a camera with a number missing or not finite (the blend is then skipped, never half done)', () => {
    expect(cameraFromOptions({ center: [10, 60], zoom: 5, bearing: 1 })).toBeNull();
    expect(cameraFromOptions({ center: [10, Number.NaN], zoom: 5, bearing: 1, pitch: 2 })).toBeNull();
    expect(cameraFromOptions({ zoom: 5, bearing: 1, pitch: 2 })).toBeNull();
    expect(cameraFromOptions({ center: 'north', zoom: 5, bearing: 1, pitch: 2 })).toBeNull();
    expect(cameraFromOptions({ center: [10, 60], zoom: 5, bearing: 1, pitch: 2, elevation: Number.NaN })?.elevation).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { composePose, knownGround, lngLatOf, modelMatrix, multiplyMatrices, offsetLngLat } from '../../src/core/markerPose.js';
import type { MercatorPoint } from '../../src/core/markerPose.js';
import { fakeMercator } from '../helpers/fakeMarkerLayer.js';

const IDENTITY = Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
/** A column-major matrix applied to a point (x, y, z, 1): [x, y, z, w]. */
const apply = (m: ArrayLike<number>, [x, y, z]: [number, number, number]): number[] => [0, 1, 2, 3].map((r) => (m[r] as number) * x + (m[4 + r] as number) * y + (m[8 + r] as number) * z + (m[12 + r] as number));
const near = (a: number[], b: number[], eps = 1e-9): boolean => a.every((v, i) => Math.abs(v - (b[i] as number)) <= eps);

const AT = fakeMercator([10, 60], 120);
/** The map's own matrix seen from straight above with north up, at a zoom, for a map `width` pixels wide: clip x = east, clip y = north. */
function topDown(at: MercatorPoint, zoom: number, width: number): Float64Array {
  const pixelsPerUnit = 512 * 2 ** zoom; // the world is 512 * 2^zoom pixels wide
  const s = pixelsPerUnit / (width / 2);
  // clip = s * (merc - centre) with y flipped (the map's y runs south, the screen's north is up)
  return Float64Array.of(s, 0, 0, 0, 0, -s, 0, 0, 0, 0, s, 0, -s * at.x, s * at.y, 0, 1);
}

describe('multiplyMatrices', () => {
  it('leaves a matrix alone when it is multiplied by the identity, either way', () => {
    const m = Float64Array.from({ length: 16 }, (_, i) => i * 1.5 - 7);
    expect([...multiplyMatrices(IDENTITY, m)]).toEqual([...m]);
    expect([...multiplyMatrices(m, IDENTITY)]).toEqual([...m]);
  });

  it('multiplies column-major: a * b applies b first', () => {
    const translate = Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1);
    const scale = Float64Array.of(2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1);
    expect(apply(multiplyMatrices(translate, scale), [1, 0, 0])).toEqual([7, 0, 0, 1]); // scaled, then moved
    expect(apply(multiplyMatrices(scale, translate), [1, 0, 0])).toEqual([12, 0, 0, 1]); // moved, then scaled
  });
});

describe('modelMatrix', () => {
  const k = AT.scale;
  it('puts the origin at the place, and a metre up is a metre of height', () => {
    for (const course of [0, 37, 90, 215]) {
      const m = modelMatrix(AT, course);
      expect(near(apply(m, [0, 0, 0]), [AT.x, AT.y, AT.z, 1])).toBe(true);
      expect(near(apply(m, [0, 0, 1]), [AT.x, AT.y, AT.z + k, 1], 1e-15)).toBe(true);
    }
  });

  it('forward runs along the course (clockwise from north), right is to the right of it; the map\'s y runs south', () => {
    // north: forward is up the map (y falls), right is east (x grows)
    expect(near(apply(modelMatrix(AT, 0), [0, 1, 0]), [AT.x, AT.y - k, AT.z, 1], 1e-15)).toBe(true);
    expect(near(apply(modelMatrix(AT, 0), [1, 0, 0]), [AT.x + k, AT.y, AT.z, 1], 1e-15)).toBe(true);
    // east: forward is east, right is south (y grows)
    expect(near(apply(modelMatrix(AT, 90), [0, 1, 0]), [AT.x + k, AT.y, AT.z, 1], 1e-15)).toBe(true);
    expect(near(apply(modelMatrix(AT, 90), [1, 0, 0]), [AT.x, AT.y + k, AT.z, 1], 1e-15)).toBe(true);
    // south: forward is down the map, right is west
    expect(near(apply(modelMatrix(AT, 180), [0, 1, 0]), [AT.x, AT.y + k, AT.z, 1], 1e-15)).toBe(true);
    expect(near(apply(modelMatrix(AT, 180), [1, 0, 0]), [AT.x - k, AT.y, AT.z, 1], 1e-15)).toBe(true);
  });

  it('is a turn and a scale only: lengths are kept, and 360 degrees is no turn', () => {
    const a = modelMatrix(AT, 0);
    const b = modelMatrix(AT, 360);
    for (let i = 0; i < 16; i++) expect(Math.abs((a[i] as number) - (b[i] as number))).toBeLessThan(1e-12);
    const p = apply(modelMatrix(AT, 123), [3, 4, 0]);
    expect(Math.hypot((p[0] as number) - AT.x, (p[1] as number) - AT.y)).toBeCloseTo(5 * k, 12);
  });
});

describe('composePose', () => {
  it('maps the origin to where the map projects the place, and a metre forward by the course to a metre on the screen', () => {
    const main = topDown(AT, 17, 1000);
    const { matrix } = composePose(main, AT, 90, 1000);
    expect(matrix).toBeInstanceOf(Float32Array);
    const origin = apply(matrix, [0, 0, 0]);
    expect(near([origin[0] as number, origin[1] as number, origin[3] as number], [0, 0, 1], 1e-4)).toBe(true); // the place is the centre of this view
    const east = apply(matrix, [0, 100, 0]); // 100 m forward, due east
    const pixelsPerMetre = (512 * 2 ** 17) * AT.scale;
    expect((east[0] as number) * 500).toBeCloseTo(100 * pixelsPerMetre, 1); // clip x * half the width = pixels
    expect(Math.abs(east[1] as number)).toBeLessThan(1e-4);
  });

  it('keeps a counter-clockwise face counter-clockwise on the screen (the two mirrors cancel)', () => {
    const main = topDown(AT, 15, 1000);
    for (const course of [0, 33, 90, 200, 300]) {
      const { matrix } = composePose(main, AT, course, 1000);
      const [a, b, c] = ([[0, 0, 0], [1, 0, 0], [0, 1, 0]] as Array<[number, number, number]>).map((p) => apply(matrix, p));
      // seen from above (+z), with x right and y forward, this triangle is counter-clockwise: screen y is up, so it must stay so
      const area = ((b as number[])[0] as number - (a as number[])[0]!) * ((c as number[])[1] as number - (a as number[])[1]!) - ((c as number[])[0] as number - (a as number[])[0]!) * ((b as number[])[1] as number - (a as number[])[1]!);
      expect(area).toBeGreaterThan(0);
    }
  });

  it('composes in doubles: a marker a metre from the centre at zoom 20 is where it should be, to a hundredth of a pixel', () => {
    const near1m = fakeMercator([10 + 1 / (111195 * Math.cos((60 * Math.PI) / 180)), 60], 0); // one metre east of the centre
    const centre = fakeMercator([10, 60], 0);
    const width = 1000;
    const main = topDown(centre, 20, width);
    const { matrix } = composePose(main, near1m, 0, width);
    const clip = apply(matrix, [0, 0, 0]);
    const expectedPx = (512 * 2 ** 20) * (near1m.x - centre.x);
    expect((clip[0] as number) * (width / 2)).toBeCloseTo(expectedPx, 2);
    expect(Math.abs(expectedPx)).toBeGreaterThan(5); // a real offset, not a lucky zero
    // for the record, what float32 arithmetic from the same inputs would have given: off by more than a pixel
    const f32 = Math.fround(Math.fround(main[0] as number) * Math.fround(near1m.x) + Math.fround(main[12] as number));
    expect(Math.abs(f32 * (width / 2) - expectedPx)).toBeGreaterThan(1);
  });

  it('reads the map\'s matrix as it is: a Float32Array, a Float64Array or a plain array', () => {
    const main = topDown(AT, 14, 800);
    const a = composePose(main, AT, 45, 800);
    const b = composePose(Float32Array.from(main), AT, 45, 800);
    const c = composePose([...main], AT, 45, 800);
    expect([...c.matrix]).toEqual([...a.matrix]);
    expect(b.metersPerPixel).toBeCloseTo(a.metersPerPixel, 4);
  });

  describe('metersPerPixel', () => {
    it('is the size of a pixel on the ground, from straight above', () => {
      for (const zoom of [10, 16, 19, 20]) {
        const width = 1000;
        const { metersPerPixel } = composePose(topDown(AT, zoom, width), AT, 0, width);
        expect(metersPerPixel).toBeCloseTo(1 / ((512 * 2 ** zoom) * AT.scale), 9);
      }
    });

    it('grows with the width it is measured against being narrower, not wider (pixels are CSS pixels of the map)', () => {
      const main = topDown(AT, 16, 1000);
      const wide = composePose(main, AT, 0, 1000).metersPerPixel;
      const narrow = composePose(main, AT, 0, 500).metersPerPixel;
      expect(narrow).toBeCloseTo(wide * 2, 9);
    });

    it('divides by the point\'s own w: a metre looks shorter further from the camera', () => {
      const base = topDown(AT, 16, 1000);
      const make = (w: number): Float64Array => {
        const m = Float64Array.from(base);
        m[15] = w; // clip w from the translation column: a point at depth w
        return m;
      };
      const near = composePose(make(1), AT, 0, 1000).metersPerPixel;
      const far = composePose(make(4), AT, 0, 1000).metersPerPixel;
      expect(far).toBeCloseTo(near * 4, 9);
    });

    it('is NaN for a point on or behind the camera, and for a matrix that is not one', () => {
      const behind = Float64Array.from(topDown(AT, 16, 1000));
      behind[15] = -2;
      expect(composePose(behind, AT, 0, 1000).metersPerPixel).toBeNaN();
      const broken = Float64Array.from(topDown(AT, 16, 1000));
      broken[0] = Number.NaN;
      expect(composePose(broken, AT, 0, 1000).metersPerPixel).toBeNaN();
    });
  });
});

describe('lngLatOf and offsetLngLat', () => {
  it('lngLatOf is the inverse of the projection', () => {
    for (const [lng, lat] of [[10, 60], [-122.4, 37.8], [172.6, -43.5], [0, 0]] as Array<[number, number]>) {
      const p = fakeMercator([lng, lat], 0);
      const back = lngLatOf(p.x, p.y);
      expect(back[0]).toBeCloseTo(lng, 9);
      expect(back[1]).toBeCloseTo(lat, 9);
    }
  });

  it('forward and right, from the course: due east is more longitude, due south less latitude, to a metre', () => {
    const metresPerDegree = 111195;
    const east = offsetLngLat(AT, 90, 100, 0); // forward is east
    expect(east[1]).toBeCloseTo(60, 7);
    expect((east[0] - 10) * metresPerDegree * Math.cos((60 * Math.PI) / 180)).toBeCloseTo(100, 0);
    const rightOfNorth = offsetLngLat(AT, 0, 0, 100); // to the right of north is east
    expect((rightOfNorth[0] - 10) * metresPerDegree * Math.cos((60 * Math.PI) / 180)).toBeCloseTo(100, 0);
    const north = offsetLngLat(AT, 0, 100, 0);
    expect((north[1] - 60) * metresPerDegree).toBeCloseTo(100, 0);
    const south = offsetLngLat(AT, 180, 100, 0);
    expect((60 - south[1]) * metresPerDegree).toBeCloseTo(100, 0);
    const rightOfEast = offsetLngLat(AT, 90, 0, 50); // to the right of east is south
    expect((60 - rightOfEast[1]) * metresPerDegree).toBeCloseTo(50, 0);
  });

  it('is the place itself for a zero offset', () => {
    const [lng, lat] = offsetLngLat(AT, 77, 0, 0);
    expect(lng).toBeCloseTo(10, 9);
    expect(lat).toBeCloseTo(60, 9);
  });
});

describe('knownGround', () => {
  it('believes a real height, a negative one included', () => {
    expect(knownGround(412.5, null)).toBe(412.5);
    expect(knownGround(-3, null)).toBe(-3);
  });

  it('does not believe a 0 unless the route itself is near sea level', () => {
    expect(knownGround(0, null)).toBeNull(); // a tile that has not loaded answers 0
    expect(knownGround(0, 300)).toBeNull();
    expect(knownGround(0, 6)).toBeNull();
    expect(knownGround(0, 5)).toBe(0);
    expect(knownGround(0, -4)).toBe(0);
    expect(knownGround(0, Number.NaN)).toBeNull();
  });

  it('keeps null (terrain off) and refuses what is not a number', () => {
    expect(knownGround(null, 0)).toBeNull();
    expect(knownGround(Number.NaN, 0)).toBeNull();
    expect(knownGround(Number.POSITIVE_INFINITY, 0)).toBeNull();
  });
});

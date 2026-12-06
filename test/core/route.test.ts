import { describe, expect, it } from 'vitest';
import { RouteError, routeBounds, validateRoute, type RouteDocument } from '../../src/core/route.js';

function doc(segments: RouteDocument['segments'], extra: Partial<RouteDocument> = {}): RouteDocument {
  return { version: 1, segments, ...extra };
}

const twoPoints: RouteDocument['segments'][number] = {
  coords: [
    [10, 59, null],
    [10.1, 59.1, null],
  ],
};

describe('validateRoute', () => {
  it('accepts a route without times and without heights', () => {
    const route = validateRoute(doc([twoPoints]));
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.times).toBeUndefined();
    expect(route.segments[0]?.coords[0]).toEqual([10, 59, null]);
  });

  it('drops empty and one-point segments but keeps the rest', () => {
    const route = validateRoute(
      doc([{ coords: [] }, { coords: [[1, 2, null]] }, twoPoints, { coords: [[3, 4, 5]] }]),
    );
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords).toEqual(twoPoints.coords);
  });

  it('throws no_segments when nothing valid remains', () => {
    expect(() => validateRoute(doc([]))).toThrowError(RouteError);
    try {
      validateRoute(doc([{ coords: [[1, 2, null]] }]));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RouteError);
      expect((error as RouteError).code).toBe('no_segments');
    }
  });

  it.each([
    ['longitude above 180', [180.0001, 0, null]],
    ['longitude below -180', [-181, 0, null]],
    ['latitude above 90', [0, 90.5, null]],
    ['latitude below -90', [0, -91, null]],
    ['NaN longitude', [Number.NaN, 0, null]],
    ['infinite latitude', [0, Number.POSITIVE_INFINITY, null]],
    ['NaN elevation', [0, 0, Number.NaN]],
    ['infinite elevation', [0, 0, Number.POSITIVE_INFINITY]],
  ] as const)('rejects %s with invalid_coordinate', (_name, bad) => {
    const segment = { coords: [[10, 59, null], [...bad]] as RouteDocument['segments'][number]['coords'] };
    try {
      validateRoute(doc([segment]));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RouteError);
      expect((error as RouteError).code).toBe('invalid_coordinate');
      // The message says where the bad point is, so a user can find it in the file.
      expect((error as RouteError).message).toMatch(/segment 0.*point 1/);
    }
  });

  it('accepts the extreme valid coordinates', () => {
    const route = validateRoute(
      doc([
        {
          coords: [
            [-180, -90, null],
            [180, 90, -400],
          ],
        },
      ]),
    );
    expect(route.segments).toHaveLength(1);
  });

  it('rejects times whose length differs from coords', () => {
    try {
      validateRoute(doc([{ ...twoPoints, times: [1000] }]));
      expect.unreachable();
    } catch (error) {
      expect((error as RouteError).code).toBe('times_mismatch');
    }
  });

  it('rejects non-finite times that are not null', () => {
    try {
      validateRoute(doc([{ ...twoPoints, times: [1000, Number.NaN] }]));
      expect.unreachable();
    } catch (error) {
      expect((error as RouteError).code).toBe('invalid_time');
    }
    expect(validateRoute(doc([{ ...twoPoints, times: [1000, null] }])).segments[0]?.times).toEqual([
      1000,
      null,
    ]);
  });

  it('rejects an unsupported version', () => {
    const bad = { version: 2, segments: [twoPoints] } as unknown as RouteDocument;
    try {
      validateRoute(bad);
      expect.unreachable();
    } catch (error) {
      expect((error as RouteError).code).toBe('unsupported_version');
    }
  });

  it('validates points (waypoints) too', () => {
    const bad = doc([twoPoints], { points: [{ lon: 10, lat: 99, kind: 'poi' }] });
    expect(() => validateRoute(bad)).toThrowError(RouteError);
    const good = doc([twoPoints], { points: [{ lon: 10, lat: 59, kind: 'poi', title: 'Top' }] });
    expect(validateRoute(good).points).toEqual([{ lon: 10, lat: 59, kind: 'poi', title: 'Top' }]);
  });

  it('keeps title, activity, stats and the other metadata', () => {
    const route = validateRoute(
      doc([twoPoints], {
        title: 'Tur',
        activity: 'walk',
        eleSource: 'gps',
        stats: { distance_m: 12 },
        startedAt: '2026-06-20T08:00:00.000Z',
      }),
    );
    expect(route).toMatchObject({
      title: 'Tur',
      activity: 'walk',
      eleSource: 'gps',
      stats: { distance_m: 12 },
      startedAt: '2026-06-20T08:00:00.000Z',
    });
  });

  describe('wrong shapes throw a RouteError, never a TypeError', () => {
    const bad = (value: unknown): RouteDocument => value as RouteDocument;
    const cases: Array<[string, unknown, string]> = [
      ['null instead of a document', null, 'invalid_structure'],
      ['a missing segments list', { version: 1 }, 'invalid_structure'],
      ['segments that is an object', { version: 1, segments: {} }, 'invalid_structure'],
      ['a null segment', { version: 1, segments: [null] }, 'invalid_structure'],
      ['coords that is null', { version: 1, segments: [{ coords: null }] }, 'invalid_structure'],
      ['coords that is a string', { version: 1, segments: [{ coords: 'ab' }] }, 'invalid_structure'],
      ['a coordinate that is null', { version: 1, segments: [{ coords: [null, [1, 2, null]] }] }, 'invalid_structure'],
      ['a coordinate that is a number', { version: 1, segments: [{ coords: [5, [1, 2, null]] }] }, 'invalid_structure'],
      ['times that is a string', { version: 1, segments: [{ coords: twoPoints.coords, times: 'ab' }] }, 'invalid_structure'],
      ['points that is not a list', { version: 1, segments: [twoPoints], points: 5 }, 'invalid_structure'],
      ['a null point', { version: 1, segments: [twoPoints], points: [null] }, 'invalid_structure'],
    ];
    it.each(cases)('%s', (_name, value, code) => {
      try {
        validateRoute(bad(value));
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(RouteError);
        expect((error as RouteError).code).toBe(code);
      }
    });

    it.each([
      ['a string longitude', ['1', 59, null]],
      ['a string latitude', [10, '59', null]],
      ['a null longitude', [null, 59, null]],
      ['a boolean latitude', [10, true, null]],
      ['an undefined longitude', [undefined, 59, null]],
    ])('%s is "not a number", not "out of range"', (_name, coord) => {
      const segment = { coords: [[10, 59, null], coord] };
      try {
        validateRoute(bad({ version: 1, segments: [segment] }));
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(RouteError);
        expect((error as RouteError).code).toBe('invalid_coordinate');
        expect((error as RouteError).message).toMatch(/not a number/);
        expect((error as RouteError).message).not.toMatch(/out of range/);
        expect((error as RouteError).message).toMatch(/segment 0, point 1/);
      }
    });

    it('a string height is not a number', () => {
      const segment = { coords: [[10, 59, '5'], [10, 59.1, null]] };
      expect(() => validateRoute(bad({ version: 1, segments: [segment] }))).toThrowError(/not a number/);
    });

    it('a string time is not a number', () => {
      expect(() => validateRoute(bad({ version: 1, segments: [{ ...twoPoints, times: ['1', 2] }] }))).toThrowError(/not a number/);
    });

    it('a point with a string longitude is "not a number" too', () => {
      expect(() =>
        validateRoute(bad({ version: 1, segments: [twoPoints], points: [{ lon: '1', lat: 2, kind: 'poi' }] })),
      ).toThrowError(/not a number/);
    });
  });

  it('does not mutate its input', () => {
    const input = doc([{ coords: [[1, 2, null]] }, twoPoints]);
    const before = JSON.stringify(input);
    const out = validateRoute(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(input.segments).toHaveLength(2);
    expect(out).not.toBe(input);
  });
});

describe('routeBounds', () => {
  it('returns [minLon, minLat, maxLon, maxLat] over all segments', () => {
    const route = doc([
      {
        coords: [
          [10, 59, null],
          [11, 58, 100],
        ],
      },
      {
        coords: [
          [9.5, 60, null],
          [10.2, 59.5, null],
        ],
      },
    ]);
    expect(routeBounds(route)).toEqual([9.5, 58, 11, 60]);
  });

  it('keeps longitude first: lon is the first number of each coordinate', () => {
    // Norway: lon about 10, lat about 59. Mixing the order would give lat 10 and lon 59.
    const [minLon, minLat, maxLon, maxLat] = routeBounds(doc([twoPoints]));
    expect(minLon).toBeCloseTo(10);
    expect(minLat).toBeCloseTo(59);
    expect(maxLon).toBeCloseTo(10.1);
    expect(maxLat).toBeCloseTo(59.1);
  });

  it('throws for a document with no coordinates', () => {
    expect(() => routeBounds(doc([]))).toThrowError(RouteError);
  });
});

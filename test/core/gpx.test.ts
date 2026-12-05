import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GpxError, MAX_GPX_SIZE, parseGpx } from '../../src/core/gpx.js';
import { routeLength } from '../../src/core/geometry.js';
import { RouteError, routeBounds } from '../../src/core/route.js';

function gpx(body: string, attrs = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"${attrs}>${body}</gpx>`;
}

function trk(...segments: string[]): string {
  return `<trk>${segments.map((s) => `<trkseg>${s}</trkseg>`).join('')}</trk>`;
}

function expectGpxError(text: string, code: GpxError['code']): GpxError {
  try {
    parseGpx(text);
  } catch (error) {
    expect(error).toBeInstanceOf(GpxError);
    expect((error as GpxError).code).toBe(code);
    return error as GpxError;
  }
  throw new Error('expected parseGpx to throw');
}

const TWO = `<trkpt lat="59.0" lon="10.0"></trkpt><trkpt lat="59.1" lon="10.1"></trkpt>`;

describe('parseGpx: a valid file', () => {
  it('turns lat/lon attributes into [lon, lat, ele]: longitude first', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="59.5" lon="10.25"><ele>123.4</ele><time>2026-06-20T08:00:00Z</time></trkpt>` +
            `<trkpt lat="59.6" lon="10.35"><ele>130</ele><time>2026-06-20T08:00:10Z</time></trkpt>`,
        ),
      ),
    );
    expect(route.version).toBe(1);
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords).toEqual([
      [10.25, 59.5, 123.4],
      [10.35, 59.6, 130],
    ]);
    expect(route.segments[0]?.times).toEqual([Date.UTC(2026, 5, 20, 8, 0, 0), Date.UTC(2026, 5, 20, 8, 0, 10)]);
    expect(routeBounds(route)).toEqual([10.25, 59.5, 10.35, 59.6]);
  });

  it('reads lat and lon in either order and with single or double quotes', () => {
    const route = parseGpx(
      gpx(trk(`<trkpt lon='10.5' lat='59.5'/><trkpt   lat = "59.6"   lon = "10.6" />`)),
    );
    expect(route.segments[0]?.coords).toEqual([
      [10.5, 59.5, null],
      [10.6, 59.6, null],
    ]);
  });

  it('takes the title from the metadata name, or else the first track name', () => {
    expect(parseGpx(gpx(`<metadata><name>Meta</name></metadata><trk><name>Track</name><trkseg>${TWO}</trkseg></trk>`)).title).toBe('Meta');
    expect(parseGpx(gpx(`<trk><name>Track</name><trkseg>${TWO}</trkseg></trk>`)).title).toBe('Track');
    expect(parseGpx(gpx(trk(TWO))).title).toBeUndefined();
  });

  it('sets startedAt to the first timestamp, as ISO 8601', () => {
    const route = parseGpx(
      gpx(trk(`<trkpt lat="59" lon="10"><time>2026-06-20T08:00:00Z</time></trkpt><trkpt lat="59.1" lon="10"><time>2026-06-20T08:05:00Z</time></trkpt>`)),
    );
    expect(route.startedAt).toBe('2026-06-20T08:00:00.000Z');
  });

  it('handles CRLF line endings and a byte order mark', () => {
    const text = '﻿' + gpx(trk(TWO)).replace(/\n/g, '\r\n');
    expect(parseGpx(text).segments[0]?.coords).toHaveLength(2);
  });
});

describe('parseGpx: several tracks and segments', () => {
  it('makes every trkseg of every trk its own segment, in file order', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="1" lon="1"/><trkpt lat="1" lon="2"/>`,
          `<trkpt lat="2" lon="1"/><trkpt lat="2" lon="2"/><trkpt lat="2" lon="3"/>`,
        ) + trk(`<trkpt lat="3" lon="1"/><trkpt lat="3" lon="2"/>`),
      ),
    );
    expect(route.segments.map((s) => s.coords.length)).toEqual([2, 3, 2]);
    expect(route.segments.map((s) => s.coords[0]?.[1])).toEqual([1, 2, 3]);
  });

  it('a gap never joins two segments: the length counts no line across it', () => {
    const route = parseGpx(
      gpx(trk(`<trkpt lat="0" lon="0"/><trkpt lat="0" lon="1"/>`, `<trkpt lat="0" lon="50"/><trkpt lat="0" lon="51"/>`)),
    );
    expect(routeLength(route)).toBeCloseTo(2 * 111195.0802, 1);
  });

  it('drops empty segments and one-point segments, and keeps the others', () => {
    const route = parseGpx(
      gpx(trk('', `<trkpt lat="5" lon="5"/>`, TWO)),
    );
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords[0]).toEqual([10, 59, null]);
  });

  it('a file whose only segment has one point is a RouteError (no_segments)', () => {
    try {
      parseGpx(gpx(trk(`<trkpt lat="5" lon="5"/>`)));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RouteError);
      expect((error as RouteError).code).toBe('no_segments');
    }
  });
});

describe('parseGpx: nested elements never close or open the wrong thing', () => {
  it('a <trkseg> nested in some other element inside a trkseg does not close the outer segment', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="1" lon="1"/><trkpt lat="1" lon="2"/><foo><trkseg/></foo><trkpt lat="1" lon="3"/><trkpt lat="1" lon="4"/>`,
        ),
      ),
    );
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords).toHaveLength(4);
  });

  it('a <trkpt> nested in another element inside a trkpt does not push the outer point early, or lose its ele and time', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="59" lon="10"><foo><trkpt lat="1" lon="1"/></foo><ele>12</ele><time>2026-06-20T08:00:00Z</time></trkpt>` +
            `<trkpt lat="59.1" lon="10"/>`,
        ),
      ),
    );
    expect(route.segments[0]?.coords).toEqual([
      [10, 59, 12],
      [10, 59.1, null],
    ]);
    expect(route.segments[0]?.times?.[0]).toBe(Date.UTC(2026, 5, 20, 8, 0, 0));
  });

  it('a <wpt> nested in another element of the gpx does not end the real waypoint early', () => {
    const route = parseGpx(
      gpx(`<wpt lat="59.9" lon="10.7"><foo><wpt lat="1" lon="1"/></foo><name>Real</name></wpt>` + trk(TWO)),
    );
    expect(route.points).toEqual([{ lon: 10.7, lat: 59.9, kind: 'poi', title: 'Real' }]);
  });

  it('a <trkseg> nested in a trkseg is ignored, and so is its content', () => {
    const route = parseGpx(
      gpx(`<trk><trkseg><trkpt lat="1" lon="1"/><trkseg><trkpt lat="9" lon="9"/></trkseg><trkpt lat="1" lon="2"/></trkseg></trk>`),
    );
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords).toEqual([
      [1, 1, null],
      [2, 1, null],
    ]);
  });
});

describe('parseGpx: missing heights and times', () => {
  it('gives null for a missing or unreadable <ele>, and leaves `times` out when there are none', () => {
    const route = parseGpx(
      gpx(trk(`<trkpt lat="59" lon="10"><ele>12</ele></trkpt><trkpt lat="59.1" lon="10"/><trkpt lat="59.2" lon="10"><ele>abc</ele></trkpt><trkpt lat="59.3" lon="10"><ele></ele></trkpt>`)),
    );
    expect(route.segments[0]?.coords.map((c) => c[2])).toEqual([12, null, null, null]);
    expect(route.segments[0]?.times).toBeUndefined();
    expect(route.startedAt).toBeUndefined();
  });

  it('gives null for missing or invalid <time>; times has the same length as coords', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="59" lon="10"><time>2026-06-20T08:00:00Z</time></trkpt>` +
            `<trkpt lat="59.1" lon="10"/>` +
            `<trkpt lat="59.2" lon="10"><time>not a time</time></trkpt>` +
            `<trkpt lat="59.3" lon="10"><time>5</time></trkpt>` +
            `<trkpt lat="59.4" lon="10"><time>2026-06-20T08:00:30+02:00</time></trkpt>`,
        ),
      ),
    );
    const times = route.segments[0]?.times;
    expect(times).toHaveLength(5);
    expect(times?.[0]).toBe(Date.UTC(2026, 5, 20, 8, 0, 0));
    expect(times?.[1]).toBeNull();
    expect(times?.[2]).toBeNull();
    expect(times?.[3]).toBeNull();
    // An offset is honoured: 08:00:30 at +02:00 is 06:00:30 UTC.
    expect(times?.[4]).toBe(Date.UTC(2026, 5, 20, 6, 0, 30));
  });

  it.each([
    ['2026-06-20T08:00:30Z', Date.UTC(2026, 5, 20, 8, 0, 30)],
    ['2026-06-20T08:00:30z', Date.UTC(2026, 5, 20, 8, 0, 30)],
    ['2026-06-20T08:00:30', Date.UTC(2026, 5, 20, 8, 0, 30)],
    ['2026-06-20T08:00:30+05', Date.UTC(2026, 5, 20, 3, 0, 30)],
    ['2026-06-20T08:00:30-0530', Date.UTC(2026, 5, 20, 13, 30, 30)],
    ['2026-06-20T08:00:30+05:30', Date.UTC(2026, 5, 20, 2, 30, 30)],
    ['2026-06-20T08:00:30.123Z', Date.UTC(2026, 5, 20, 8, 0, 30, 123)],
    ['2026-06-20T08:00:30.123456789Z', Date.UTC(2026, 5, 20, 8, 0, 30, 123)],
    ['2026-06-20T08:00:30.5+02:00', Date.UTC(2026, 5, 20, 6, 0, 30, 500)],
    ['2026-06-20T08:00Z', Date.UTC(2026, 5, 20, 8, 0, 0)],
    ['  2026-06-20T08:00:30Z\n', Date.UTC(2026, 5, 20, 8, 0, 30)],
  ])('reads the time %j as a fixed instant, whatever the machine zone', (text, expected) => {
    const route = parseGpx(gpx(trk(`<trkpt lat="59" lon="10"><time>${text}</time></trkpt><trkpt lat="59.1" lon="10"/>`)));
    expect(route.segments[0]?.times?.[0]).toBe(expected);
  });

  it.each([
    '2026-13-20T08:00:00Z',
    '2026-06-32T08:00:00Z',
    '2026-06-20T25:00:00Z',
    '2026-06-20T08:61:00Z',
    '2026-06-20T08:00:00+25:00',
    '2026-06-20T08:00:00+05:99',
    '2026-06-20 08:00:00Z',
    '2026-06-20T08:00:00 Z',
    '2026-06-20T08:00:00Zjunk',
    '2026-06-20',
    '1700000000',
    'Sat, 20 Jun 2026 08:00:00 GMT',
    '',
  ])('reads the time %j as null', (text) => {
    const route = parseGpx(gpx(trk(`<trkpt lat="59" lon="10"><time>${text}</time></trkpt><trkpt lat="59.1" lon="10"/>`)));
    expect(route.segments[0]?.times).toBeUndefined();
  });

  it('reads a time without a zone as UTC, so the result does not depend on the machine', () => {
    const route = parseGpx(
      gpx(trk(`<trkpt lat="59" lon="10"><time>2026-06-20T08:00:00</time></trkpt><trkpt lat="59.1" lon="10"/>`)),
    );
    expect(route.segments[0]?.times?.[0]).toBe(Date.UTC(2026, 5, 20, 8, 0, 0));
  });
});

describe('parseGpx: numbers are strict decimals', () => {
  const ele = (text: string): number | null | undefined => {
    const route = parseGpx(gpx(trk(`<trkpt lat="59" lon="10"><ele>${text}</ele></trkpt><trkpt lat="59.1" lon="10"/>`)));
    return route.segments[0]?.coords[0]?.[2];
  };

  it.each([
    ['12', 12],
    ['-3.5', -3.5],
    ['+7', 7],
    ['.5', 0.5],
    ['5.', 5],
    ['1e2', 100],
    ['1.5E-1', 0.15],
    ['  42.25 \n', 42.25],
  ])('<ele>%s</ele> is %d', (text, expected) => {
    expect(ele(text)).toBe(expected);
  });

  it.each(['0x3B', '0b11', '', '   ', 'Infinity', '-Infinity', 'NaN', '1,5', '1_000', '--1', '1e', 'e5', '1 2', '12m', '.', '+'])(
    '<ele>%j</ele> is null',
    (text) => {
      expect(ele(text)).toBeNull();
    },
  );

  it.each(['0x3B', '', '   ', 'Infinity', 'NaN', '1,5', '5 9'])('lat=%j is an invalid_coordinate', (text) => {
    expectGpxError(gpx(trk(`<trkpt lat="${text}" lon="10"/><trkpt lat="59" lon="10"/>`)), 'invalid_coordinate');
    expectGpxError(gpx(trk(`<trkpt lat="59" lon="${text}"/><trkpt lat="59" lon="10"/>`)), 'invalid_coordinate');
  });
});

describe('parseGpx: waypoints', () => {
  it('turns <wpt> into points of kind poi, with the name as title', () => {
    const route = parseGpx(
      gpx(
        `<wpt lat="59.9" lon="10.7"><name>Cabin</name><desc>ignored</desc></wpt><wpt lat="60" lon="11"/>` + trk(TWO),
      ),
    );
    expect(route.points).toEqual([
      { lon: 10.7, lat: 59.9, kind: 'poi', title: 'Cabin' },
      { lon: 11, lat: 60, kind: 'poi' },
    ]);
  });

  it('a file with only waypoints is a GpxError no_track, and the message says so', () => {
    const error = expectGpxError(gpx(`<wpt lat="59.9" lon="10.7"><name>Cabin</name></wpt>`), 'no_track');
    expect(error.message).toMatch(/waypoint/i);
    expect(error.message).toMatch(/track/i);
  });

  it('a file with nothing in it is a GpxError no_track', () => {
    expectGpxError(gpx(''), 'no_track');
    expectGpxError(gpx('<trk><name>Empty</name></trk>'), 'no_track');
    expectGpxError(gpx('<trk><trkseg></trkseg></trk>'), 'no_track');
  });

  it('a <wpt> nested inside a <trkpt> is not a waypoint of the route, and does not disturb the track', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="59" lon="10"><ele>5</ele><wpt lat="1" lon="1"><name>Nested</name></wpt><time>2026-06-20T08:00:00Z</time></trkpt>` +
            `<trkpt lat="59.1" lon="10"/>`,
        ),
      ),
    );
    expect(route.points).toBeUndefined();
    expect(route.title).toBeUndefined();
    expect(route.segments[0]?.coords).toEqual([
      [10, 59, 5],
      [10, 59.1, null],
    ]);
    expect(route.segments[0]?.times?.[0]).toBe(Date.UTC(2026, 5, 20, 8, 0, 0));
  });

  it('a file with <rte> route points but no track says they were found and are not shown', () => {
    const error = expectGpxError(gpx(`<rte><rtept lat="1" lon="1"/><rtept lat="1" lon="2"/><rtept lat="1" lon="3"/></rte>`), 'no_track');
    expect(error.message).toMatch(/3 route points/);
    expect(error.message).toMatch(/not shown/);
    expect(error.message).toMatch(/<rte>/);
    const both = expectGpxError(gpx(`<wpt lat="1" lon="1"/><rte><rtept lat="1" lon="1"/></rte>`), 'no_track');
    expect(both.message).toMatch(/1 route point\b/);
    expect(both.message).toMatch(/1 waypoint\b/);
  });
});

describe('parseGpx: invalid input', () => {
  it.each([
    ['empty text', ''],
    ['plain text', 'this is not xml'],
    ['a truncated file', gpx(trk(TWO)).slice(0, -30)],
    ['a mismatched tag', gpx(`<trk><trkseg>${TWO}</trk></trkseg>`)],
    ['an unquoted attribute', gpx(trk(`<trkpt lat=59 lon=10/><trkpt lat=59.1 lon=10/>`))],
    ['JSON', '{"type":"FeatureCollection"}'],
  ])('rejects %s with invalid_xml', (_name, text) => {
    expectGpxError(text, 'invalid_xml');
  });

  it('says where in the file the XML is broken', () => {
    const text = '<gpx>\n<trk>\n<trkseg>\n</trk>\n</gpx>';
    expect(expectGpxError(text, 'invalid_xml').message).toMatch(/line 4/);
  });

  it('rejects well-formed XML that is not GPX with not_gpx', () => {
    expectGpxError('<kml><Document/></kml>', 'not_gpx');
    expectGpxError('<html><body>Hi</body></html>', 'not_gpx');
  });

  it('rejects a trackpoint without lat or lon, or with a number that is not one', () => {
    expect(expectGpxError(gpx(trk(`<trkpt lon="10"/><trkpt lat="59" lon="10"/>`)), 'invalid_coordinate').message).toMatch(/lat/);
    expectGpxError(gpx(trk(`<trkpt lat="59" lon="ten"/><trkpt lat="59" lon="10"/>`)), 'invalid_coordinate');
    expectGpxError(gpx(trk(`<trkpt lat="" lon="10"/><trkpt lat="59" lon="10"/>`)), 'invalid_coordinate');
    expectGpxError(gpx(`<wpt lat="x" lon="10"/>` + trk(TWO)), 'invalid_coordinate');
  });

  it('rejects coordinates out of range with a RouteError that names the point', () => {
    try {
      parseGpx(gpx(trk(`<trkpt lat="59" lon="10"/><trkpt lat="95" lon="10"/>`)));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RouteError);
      expect((error as RouteError).code).toBe('invalid_coordinate');
      expect((error as RouteError).message).toMatch(/segment 0, point 1/);
    }
    // Swapped lat and lon is the classic mistake: lat 150 is not a latitude.
    expect(() => parseGpx(gpx(trk(`<trkpt lat="150" lon="59"/><trkpt lat="150.1" lon="59"/>`)))).toThrowError(RouteError);
  });
});

describe('parseGpx: error messages stay short', () => {
  it('a 1 MB root element name or tag name does not end up in a message whole', () => {
    const huge = 'a'.repeat(1_000_000);
    for (const text of [`<${huge}/>`, `<gpx><${huge}></gpx>`, `<gpx ${huge}></gpx>`]) {
      try {
        parseGpx(text);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(GpxError);
        expect((error as GpxError).message.length).toBeLessThan(400);
      }
    }
  });
});

describe('parseGpx: size limit', () => {
  it('the limit is 20 MiB', () => {
    expect(MAX_GPX_SIZE).toBe(20 * 1024 * 1024);
  });

  it('rejects a file over the limit with too_large, before parsing it', () => {
    const big = ' '.repeat(MAX_GPX_SIZE + 1);
    const error = expectGpxError(big, 'too_large');
    expect(error.message).toMatch(/20 MiB/);
    expect(error.message).toMatch(/\d+(\.\d+)? MiB/);
  });

  it('accepts a file exactly at the limit', () => {
    const body = gpx(trk(TWO));
    const padded = body + ' '.repeat(MAX_GPX_SIZE - body.length);
    expect(padded.length).toBe(MAX_GPX_SIZE);
    expect(parseGpx(padded).segments).toHaveLength(1);
  });
});

describe('parseGpx: entities and DOCTYPE are never expanded', () => {
  it('rejects a file that declares an entity', () => {
    const text = `<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY name "Expanded">]>` + gpx(`<trk><name>&name;</name><trkseg>${TWO}</trkseg></trk>`);
    expectGpxError(text, 'unsupported_doctype');
  });

  it('rejects a billion-laughs file quickly, without expanding it', () => {
    const lols = [
      '<!ENTITY lol "lol">',
      '<!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">',
      '<!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">',
    ].join('');
    const text = `<!DOCTYPE gpx [${lols}]>` + gpx(`<trk><name>&lol3;</name><trkseg>${TWO}</trkseg></trk>`);
    const start = performance.now();
    expectGpxError(text, 'unsupported_doctype');
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('rejects an external entity (XXE)', () => {
    const text = `<!DOCTYPE gpx [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>` + gpx(`<trk><name>&xxe;</name><trkseg>${TWO}</trkseg></trk>`);
    expectGpxError(text, 'unsupported_doctype');
  });

  it('ignores a harmless DOCTYPE', () => {
    const text = `<!DOCTYPE gpx>` + gpx(trk(TWO));
    expect(parseGpx(text).segments).toHaveLength(1);
  });

  it('decodes the predefined entities, and leaves an undeclared one as literal text', () => {
    const route = parseGpx(gpx(`<trk><name>Tur &amp; Co &#229; &xxe;</name><trkseg>${TWO}</trkseg></trk>`));
    expect(route.title).toBe('Tur & Co å &xxe;');
  });
});

describe('parseGpx: namespaces, extensions, CDATA, comments', () => {
  it('ignores extensions, including a height or time hidden inside them', () => {
    const route = parseGpx(
      gpx(
        trk(
          `<trkpt lat="59" lon="10"><ele>10</ele><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr><ele>9999</ele><time>1999-01-01T00:00:00Z</time></gpxtpx:TrackPointExtension></extensions></trkpt>` +
            `<trkpt lat="59.1" lon="10"><extensions><gpxtpx:hr>150</gpxtpx:hr></extensions><ele>20</ele></trkpt>`,
        ),
        ' xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"',
      ),
    );
    expect(route.segments[0]?.coords.map((c) => c[2])).toEqual([10, 20]);
    expect(route.segments[0]?.times).toBeUndefined();
  });

  it('reads GPX elements that carry a namespace prefix', () => {
    const text = `<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:trkseg><g:trkpt lat="59" lon="10"><g:ele>5</g:ele></g:trkpt><g:trkpt lat="59.1" lon="10"/></g:trkseg></g:trk></g:gpx>`;
    expect(parseGpx(text).segments[0]?.coords[0]).toEqual([10, 59, 5]);
  });

  it('reads CDATA in names, and skips comments, including one that hides a trkpt', () => {
    const route = parseGpx(
      gpx(
        `<!-- a comment --><trk><name><![CDATA[Tur <1> & ²]]></name><trkseg>` +
          `<!-- <trkpt lat="1" lon="1"/> -->` +
          `<trkpt lat="59" lon="10"><ele><!-- c -->12<!-- d --></ele></trkpt>` +
          `<trkpt lat="59.1" lon="10"/></trkseg></trk>`,
      ),
    );
    expect(route.title).toBe('Tur <1> & ²');
    expect(route.segments[0]?.coords).toEqual([
      [10, 59, 12],
      [10, 59.1, null],
    ]);
  });

  it('ignores <rte> routes and unknown elements', () => {
    const route = parseGpx(
      gpx(`<rte><rtept lat="1" lon="1"/><rtept lat="1" lon="2"/></rte><foo><trkpt lat="3" lon="3"/></foo>` + trk(TWO)),
    );
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords[0]).toEqual([10, 59, null]);
  });
});

describe('parseGpx: the synthetic fixtures', () => {
  const read = (name: string): string => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

  it.each([
    ['synthetic-walk-5km.gpx', 716, 'Synthetic walk 5 km', 5],
    ['synthetic-bike-20km.gpx', 1335, 'Synthetic bike 20 km', 20],
    ['synthetic-drive-60km.gpx', 2401, 'Synthetic drive 60 km', 60],
  ])('%s has %i points and about the stated length', (file, count, title, km) => {
    const route = parseGpx(read(file));
    expect(route.title).toBe(title);
    expect(route.segments).toHaveLength(1);
    expect(route.segments[0]?.coords).toHaveLength(count);
    expect(route.segments[0]?.times).toHaveLength(count);
    expect(route.segments[0]?.times?.every((t) => typeof t === 'number')).toBe(true);
    expect(route.segments[0]?.coords.every((c) => c[2] === null)).toBe(true);
    // Norway: longitude about 10, latitude about 59. A swapped order would put lon above 50.
    const [minLon, minLat, maxLon, maxLat] = routeBounds(route);
    expect(minLon).toBeGreaterThan(5);
    expect(maxLon).toBeLessThan(12);
    expect(minLat).toBeGreaterThan(58);
    expect(maxLat).toBeLessThan(61);
    expect(routeLength(route) / 1000).toBeGreaterThan(km * 0.9);
    expect(routeLength(route) / 1000).toBeLessThan(km * 1.1);
    expect(route.startedAt).toBe('2026-06-20T08:00:00.000Z');
  });
});

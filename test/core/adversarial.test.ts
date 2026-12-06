import { describe, expect, it } from 'vitest';
import { GpxError, parseGpx } from '../../src/core/gpx.js';
import { XmlError, parseXml } from '../../src/core/xml.js';

// Hostile or broken input must finish fast and either parse or fail with a typed error. These
// inputs are a few MB, so the suite stays quick. The bounds are generous (a slow CI machine is
// fine); they only catch a quadratic loop or a hang.
const BOUND_MS = 3_000;

const TWO = '<trkpt lat="59" lon="10"/><trkpt lat="59.1" lon="10.1"/>';
const gpx = (body: string, rootAttrs = ''): string =>
  `<?xml version="1.0"?><gpx version="1.1"${rootAttrs}><trk><trkseg>${TWO}</trkseg></trk>${body}</gpx>`;

/** Runs `fn`, requires it to finish within the bound, and returns its result or the error it threw. */
function timed<T>(fn: () => T): { result?: T; error?: unknown; ms: number } {
  const start = performance.now();
  try {
    const result = fn();
    return { result, ms: performance.now() - start };
  } catch (error) {
    return { error, ms: performance.now() - start };
  }
}

function expectTypedError(error: unknown): void {
  expect(error instanceof GpxError || error instanceof XmlError).toBe(true);
}

describe('adversarial input: nesting', () => {
  it('300,000 nested elements, never closed: a typed error, no stack overflow', () => {
    const text = '<gpx>' + '<x>'.repeat(300_000);
    const { error, ms } = timed(() => parseGpx(text));
    expectTypedError(error);
    expect((error as GpxError).code).toBe('invalid_xml');
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('300,000 nested elements, all closed, inside the file: parses and the track survives', () => {
    const text = gpx('<x>'.repeat(300_000) + '</x>'.repeat(300_000));
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.segments[0]?.coords).toHaveLength(2);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('300,000 nested elements inside <extensions> of a track point: skipped, the track survives', () => {
    const deep = '<x>'.repeat(300_000) + '</x>'.repeat(300_000);
    const text = `<gpx><trk><trkseg><trkpt lat="59" lon="10"><extensions>${deep}</extensions></trkpt><trkpt lat="59.1" lon="10"/></trkseg></trk></gpx>`;
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.segments[0]?.coords).toHaveLength(2);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('a mismatched close deep in the nesting is found at once', () => {
    const text = '<gpx>' + '<x>'.repeat(200_000) + '</y>';
    const { error, ms } = timed(() => parseGpx(text));
    expectTypedError(error);
    expect(ms).toBeLessThan(BOUND_MS);
  });
});

describe('adversarial input: big pieces', () => {
  it('a 5 MB attribute value on the root parses, and the attribute is ignored', () => {
    const text = gpx('', ` big="${'x'.repeat(5_000_000)}"`);
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.segments).toHaveLength(1);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('a 5 MB attribute value that is never closed fails with a typed error', () => {
    const text = `<gpx big="${'x'.repeat(5_000_000)}>`;
    const { error, ms } = timed(() => parseGpx(text));
    expectTypedError(error);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('100,000 attributes on one element', () => {
    let attrs = '';
    for (let i = 0; i < 100_000; i++) attrs += ` a${i}="1"`;
    const { result, error, ms } = timed(() => parseGpx(gpx('', attrs)));
    expect(error).toBeUndefined();
    expect(result?.segments).toHaveLength(1);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('a name made of 1,000,000 "&amp;" (5 MB of entities) decodes in linear time', () => {
    const text = `<gpx><metadata><name>${'&amp;'.repeat(1_000_000)}</name></metadata><trk><trkseg>${TWO}</trkseg></trk></gpx>`;
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.title).toBe('&'.repeat(1_000_000));
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('a million "&" with no semicolon is just text', () => {
    const text = `<gpx><metadata><name>${'&'.repeat(1_000_000)}</name></metadata><trk><trkseg>${TWO}</trkseg></trk></gpx>`;
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.title).toHaveLength(1_000_000);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('a 5 MB text node, a 5 MB comment and a 5 MB CDATA section', () => {
    const big = 'z'.repeat(5_000_000);
    const text = `<gpx><!--${big}--><metadata><desc><![CDATA[${big}]]></desc></metadata><junk>${big}</junk><trk><trkseg>${TWO}</trkseg></trk></gpx>`;
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.segments).toHaveLength(1);
    expect(ms).toBeLessThan(BOUND_MS);
  });
});

describe('adversarial input: DOCTYPE', () => {
  it('a 2 MB internal subset with no entities is skipped', () => {
    const subset = '<!ELEMENT a (b)>'.repeat(130_000);
    const text = `<!DOCTYPE gpx [${subset}]>` + gpx('');
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.segments).toHaveLength(1);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('the same subset with one entity declaration at the very end is rejected', () => {
    const subset = '<!ELEMENT a (b)>'.repeat(130_000) + '<!ENTITY x "y">';
    const { error, ms } = timed(() => parseGpx(`<!DOCTYPE gpx [${subset}]>` + gpx('')));
    expect((error as GpxError).code).toBe('unsupported_doctype');
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('a 2 MB DOCTYPE that never ends is a typed error', () => {
    const { error, ms } = timed(() => parseGpx(`<!DOCTYPE gpx [${'<!ELEMENT a (b)>'.repeat(130_000)}`));
    expectTypedError(error);
    expect((error as GpxError).code).toBe('invalid_xml');
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('thousands of DOCTYPE declarations and comments in a row', () => {
    const text = '<!-- c -->'.repeat(100_000) + '<!DOCTYPE gpx>' + gpx('');
    const { result, error, ms } = timed(() => parseGpx(text));
    expect(error).toBeUndefined();
    expect(result?.segments).toHaveLength(1);
    expect(ms).toBeLessThan(BOUND_MS);
  });
});

describe('adversarial input: garbage', () => {
  it.each([
    ['a million "<"', '<'.repeat(1_000_000)],
    ['a million "</"', '</'.repeat(500_000)],
    ['a million unterminated comment openers', '<!--'.repeat(250_000)],
    ['a million "<a" with no ">"', '<a'.repeat(500_000)],
    ['a million "]]>" and "<![CDATA["', '<![CDATA['.repeat(100_000)],
    ['binary noise', String.fromCharCode(...Array.from({ length: 5_000 }, (_v, i) => i % 256)).repeat(100)],
  ])('%s fails closed, quickly', (_name, text) => {
    const { error, ms } = timed(() => parseGpx(text));
    expectTypedError(error);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('parseXml on a million sibling elements stays linear', () => {
    let count = 0;
    const text = '<r>' + '<i/>'.repeat(1_000_000) + '</r>';
    const { error, ms } = timed(() => parseXml(text, { open: () => void count++, close() {}, text() {} }));
    expect(error).toBeUndefined();
    expect(count).toBe(1_000_001);
    expect(ms).toBeLessThan(BOUND_MS);
  });
});

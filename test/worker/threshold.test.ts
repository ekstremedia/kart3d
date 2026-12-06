import { describe, expect, it } from 'vitest';
import { GPX_WORKER_THRESHOLD, parseGpxInWorker, shouldParseInWorker } from '../../src/worker/parseGpxInWorker.js';

describe('shouldParseInWorker', () => {
  it('the threshold is 2 MB', () => {
    expect(GPX_WORKER_THRESHOLD).toBe(2 * 1024 * 1024);
  });

  it('uses a worker only above the threshold', () => {
    expect(shouldParseInWorker(0, true)).toBe(false);
    expect(shouldParseInWorker(GPX_WORKER_THRESHOLD, true)).toBe(false);
    expect(shouldParseInWorker(GPX_WORKER_THRESHOLD + 1, true)).toBe(true);
    expect(shouldParseInWorker(20 * 1024 * 1024, true)).toBe(true);
  });

  it('never uses a worker when Worker does not exist', () => {
    expect(shouldParseInWorker(GPX_WORKER_THRESHOLD + 1, false)).toBe(false);
    expect(shouldParseInWorker(20 * 1024 * 1024, false)).toBe(false);
  });
});

describe('parseGpxInWorker without a Worker (plain Node)', () => {
  const gpx =
    '<gpx><trk><trkseg><trkpt lat="59" lon="10"/><trkpt lat="59.1" lon="10.1"/></trkseg></trk></gpx>';

  it('falls back to the main thread, even for a large file', async () => {
    expect(typeof Worker).toBe('undefined');
    const padded = gpx + ' '.repeat(GPX_WORKER_THRESHOLD);
    const route = await parseGpxInWorker(padded);
    expect(route.segments[0]?.coords).toHaveLength(2);
  });

  it('rejects with the same typed error as parseGpx', async () => {
    await expect(parseGpxInWorker('<nope')).rejects.toMatchObject({ name: 'GpxError', code: 'invalid_xml' });
  });
});

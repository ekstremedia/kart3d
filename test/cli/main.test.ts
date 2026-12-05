import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { run } from '../../src/cli/main.js';
import type { CliEnv } from '../../src/cli/main.js';
import type { NodeTileFetcher } from '../../src/cli/nodeTiles.js';
import type { TileId, TileImage } from '../../src/core/terrain.js';
import { syntheticTile } from '../helpers/syntheticTerrain.js';

const hill = (_lon: number, lat: number): number => 100 + ((lat - 59.28) / 0.018) * 120;

let dir: string;
const GPX = `<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Hill</name><trkseg>
${Array.from({ length: 21 }, (_, i) => `<trkpt lat="${(59.28 + i * 0.0009).toFixed(6)}" lon="10.15"><time>2026-06-20T08:00:0${i % 10}Z</time></trkpt>`).join('\n')}
</trkseg></trk></gpx>`;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'kart3d-cli-'));
  writeFileSync(join(dir, 'hill.gpx'), GPX);
  writeFileSync(join(dir, 'bad.gpx'), '<gpx><trk>');
  writeFileSync(join(dir, 'huge.gpx'), Buffer.alloc(21 * 1024 * 1024, 0x20));
  mkdirSync(join(dir, 'sub'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function harness(fetchTile: NodeTileFetcher['fetchTile'] = async (tile: TileId): Promise<TileImage | null> => syntheticTile(tile, hill)) {
  let out = '';
  let err = '';
  const makeFetcher = vi.fn(async (): Promise<NodeTileFetcher> => ({ fetchTile, stats: { requests: 1, bytes: 150_000, retries: 0 } }));
  const env: CliEnv = {
    stdout: { write: (s: string) => void (out += s) },
    stderr: { write: (s: string) => void (err += s) },
    version: '1.2.3',
    makeFetcher,
  };
  return { env, makeFetcher, out: () => out, err: () => err };
}
const go = async (args: string[], h = harness()) => ({ code: await run(args, h.env), h });

describe('kart3d prepare', () => {
  it('prints the route as JSON on stdout and a summary on stderr, and exits 0', async () => {
    const { code, h } = await go(['prepare', join(dir, 'hill.gpx')]);
    expect(code).toBe(0);
    const route = JSON.parse(h.out()) as { version: number; eleSource: string; segments: unknown[]; stats: { ascent_m: number; distance_m: number } };
    expect(route.version).toBe(1);
    expect(route.eleSource).toBe('terrain');
    expect(route.stats.ascent_m).toBeGreaterThan(50);
    expect(route.stats.distance_m).toBeGreaterThan(1900);
    // Pretty-printed, one document, a final newline.
    expect(h.out()).toMatch(/^\{\n {2}"version": 1,/);
    expect(h.out().endsWith('}\n')).toBe(true);
    // A point is one line, so a long route is a long file and not five times longer.
    expect(h.out()).toMatch(/\n {8}\[10\.15, 59\.28, \d+(\.\d)?\],?\n/);
    expect(h.err()).toMatch(/length\s+2\.0\d km/);
    expect(h.err()).toMatch(/ascent\s+\d+ m/);
    expect(h.err()).toMatch(/highest\s+\d+ m/);
    expect(h.err()).toMatch(/\d+ tiles? at zoom 12/);
    expect(h.err()).toMatch(/Mapterhorn/);
  });

  it('prints nothing but the route on stdout, and nothing at all on stderr with --quiet', async () => {
    const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), '--quiet']);
    expect(code).toBe(0);
    expect(h.err()).toBe('');
    expect(() => JSON.parse(h.out())).not.toThrow();
  });

  it('trims both ends: --trim-start 200 --trim-end 150', async () => {
    const full = JSON.parse((await go(['prepare', join(dir, 'hill.gpx'), '-q'])).h.out()) as { stats: { distance_m: number } };
    const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), '--trim-start', '200', '--trim-end=150', '-q']);
    expect(code).toBe(0);
    const trimmed = JSON.parse(h.out()) as { stats: { distance_m: number } };
    expect(trimmed.stats.distance_m).toBeCloseTo(full.stats.distance_m - 350, 0);
  });

  it('writes to --out and then prints no route on stdout', async () => {
    const target = join(dir, 'route.json');
    const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), '--out', target, '-q']);
    expect(code).toBe(0);
    expect(h.out()).toBe('');
    expect((JSON.parse(readFileSync(target, 'utf8')) as { eleSource: string }).eleSource).toBe('terrain');
  });

  it('passes --spacing, --threshold, --zoom and --terrain-url on', async () => {
    const urls: string[] = [];
    const h = harness(async (tile, url) => {
      urls.push(url);
      return syntheticTile(tile, hill);
    });
    const { code } = await go(['prepare', join(dir, 'hill.gpx'), '-q', '--spacing', '10', '--threshold', '0', '--zoom', '11', '--terrain-url', 'http://127.0.0.1:9/{z}/{x}/{y}.webp'], h);
    expect(code).toBe(0);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url).toMatch(/^http:\/\/127\.0\.0\.1:9\/11\/\d+\/\d+\.webp$/);
    const loose = JSON.parse(h.out()) as { stats: { ascent_m: number } };
    const strict = JSON.parse((await go(['prepare', join(dir, 'hill.gpx'), '-q'])).h.out()) as { stats: { ascent_m: number } };
    // Threshold 0 counts every step of the (coarse) z11 tile: never less than the 3 m rule.
    expect(loose.stats.ascent_m).toBeGreaterThanOrEqual(strict.stats.ascent_m - 5);
  });

  it('identifies itself with a User-Agent that has the version and nothing personal', async () => {
    const h = harness();
    await go(['prepare', join(dir, 'hill.gpx'), '-q'], h);
    expect(h.makeFetcher).toHaveBeenCalledWith({ userAgent: 'kart3d-cli/1.2.3' });
  });
});

describe('kart3d: usage and the exit codes', () => {
  it('--help prints the usage on stdout and exits 0', async () => {
    const { code, h } = await go(['--help']);
    expect(code).toBe(0);
    expect(h.out()).toMatch(/Usage:\s+kart3d prepare/);
    expect(h.out()).toContain('--trim-start');
    expect(h.out()).toMatch(/Exit codes/);
    expect(h.out()).toContain('--timeout');
    expect(h.out()).toMatch(/unexpected\s+internal error/);
    expect(h.out()).toMatch(/only name one you trust/);
    expect(h.err()).toBe('');
    expect((await go(['prepare', '--help'])).h.out()).toContain('--terrain-url');
  });

  it('--version prints the version and exits 0', async () => {
    const { code, h } = await go(['--version']);
    expect([code, h.out()]).toEqual([0, '1.2.3\n']);
  });

  it('no command, or one it does not know, is a usage error: exit 1, usage on stderr, nothing on stdout', async () => {
    for (const args of [[], ['frobnicate']]) {
      const { code, h } = await go(args);
      expect(code, args.join(' ')).toBe(1);
      expect(h.out()).toBe('');
      expect(h.err()).toMatch(/Usage:/);
    }
    expect((await go(['frobnicate'])).h.err()).toMatch(/unknown command "frobnicate"/);
  });

  it('a missing file, a second file, an unknown option or a bad number is exit 1 with one line', async () => {
    const cases: Array<[string[], RegExp]> = [
      [['prepare'], /needs a GPX file/],
      [['prepare', join(dir, 'a.gpx'), join(dir, 'b.gpx')], /one GPX file/],
      [['prepare', join(dir, 'nope.gpx')], /cannot read .*nope\.gpx/],
      [['prepare', dir], /not a file/],
      [['prepare', join(dir, 'hill.gpx'), '--frob'], /--frob/],
      [['prepare', join(dir, 'hill.gpx'), '--trim-start', 'far'], /--trim-start must be a number/],
      [['prepare', join(dir, 'hill.gpx'), '--trim-start', '-5'], /--trim-start/],
      [['prepare', join(dir, 'hill.gpx'), '--terrain-url', 'tiles.example'], /--terrain-url/],
      [['prepare', join(dir, 'hill.gpx'), '--zoom', '99'], /zoom/],
      [['prepare', join(dir, 'hill.gpx'), '--trim-start', '5000'], /leaves nothing/],
    ];
    for (const [args, message] of cases) {
      const { code, h } = await go(args);
      expect(code, args.join(' ')).toBe(1);
      expect(h.out()).toBe('');
      expect(h.err()).toMatch(message);
      expect(h.err()).not.toMatch(/\n\s+at /);
      expect(h.err().trim().split('\n').filter((l) => l.startsWith('kart3d:')).length).toBe(1);
    }
  });

  it('a negative number after a space gets the friendly message, with or without an equals sign', async () => {
    for (const args of [['--trim-start', '-5'], ['--trim-start=-5'], ['--trim-end', '-1'], ['--spacing', '-3']]) {
      const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), ...args]);
      expect(code, args.join(' ')).toBe(1);
      const name = (args[0] as string).split('=')[0];
      expect(h.err(), args.join(' ')).toMatch(new RegExp(`^kart3d: ${name} must be a number.*got "-\\d"\\.\\n$`));
    }
  });

  it('reads numbers strictly: plain decimals only', async () => {
    for (const bad of ['0x10', '0b11', '0o7', ' 5', '5 ', '1e3', 'NaN', 'Infinity', '', '1,5', '1_000', '--5']) {
      const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), `--trim-start=${bad}`]);
      expect(code, JSON.stringify(bad)).toBe(1);
      expect(h.err(), JSON.stringify(bad)).toMatch(/^kart3d: --trim-start must be a number/);
      expect(h.makeFetcher).not.toHaveBeenCalled();
    }
    for (const good of ['0', '12', '12.5', '.5', '007']) {
      const { code } = await go(['prepare', join(dir, 'hill.gpx'), `--trim-start=${good}`, '-q']);
      expect(code, good).toBe(0);
    }
    for (const bad of ['0', '0.0']) {
      const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), `--spacing=${bad}`]);
      expect([code, h.err()], bad).toEqual([1, expect.stringMatching(/--spacing must be a number above 0/)]);
    }
    const { code, h } = await go(['prepare', join(dir, 'hill.gpx'), '--zoom=11.5']);
    expect([code, h.err()]).toEqual([1, expect.stringMatching(/zoom/)]);
  });

  it('--out that is the input file, by any path (a symlink, ./, an absolute path), is refused and the input stays as it was', async () => {
    const original = readFileSync(join(dir, 'hill.gpx'), 'utf8');
    symlinkSync(join(dir, 'hill.gpx'), join(dir, 'link.json'));
    for (const target of [join(dir, 'hill.gpx'), join(dir, 'link.json'), `${dir}/sub/../hill.gpx`]) {
      const h = harness();
      const { code } = await go(['prepare', join(dir, 'hill.gpx'), '--out', target], h);
      expect(code, target).toBe(1);
      expect(h.err(), target).toMatch(/^kart3d: --out .* is the input file/);
      expect(h.makeFetcher).not.toHaveBeenCalled();
      expect(readFileSync(join(dir, 'hill.gpx'), 'utf8')).toBe(original);
    }
    // Another file, even one that exists, is overwritten.
    writeFileSync(join(dir, 'other.json'), 'old');
    const { code } = await go(['prepare', join(dir, 'hill.gpx'), '--out', join(dir, 'other.json'), '-q']);
    expect(code).toBe(0);
    expect(readFileSync(join(dir, 'other.json'), 'utf8')).toMatch(/"eleSource": "terrain"/);
  });

  it('stops after --timeout seconds with exit 2 and no route, and says so', async () => {
    const h = harness(
      (_tile, _url, signal) =>
        new Promise<never>((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const { code } = await go(['prepare', join(dir, 'hill.gpx'), '--timeout', '0.05'], h);
    expect(code).toBe(2);
    expect(h.out()).toBe('');
    expect(h.err()).toBe('kart3d: the run took longer than 0.05 s (--timeout) and was stopped; no route is printed.\n');
    expect((await go(['prepare', join(dir, 'hill.gpx'), '--timeout', '0'])).h.err()).toMatch(/--timeout must be a number above 0/);
  });

  it('an invalid GPX is exit 1, naming the file', async () => {
    const { code, h } = await go(['prepare', join(dir, 'bad.gpx')]);
    expect(code).toBe(1);
    expect(h.err()).toMatch(/bad\.gpx/);
    expect(h.err()).toMatch(/not valid|invalid|well-formed/i);
    expect(h.out()).toBe('');
  });

  it('a file over 20 MiB is exit 1 and is never read', async () => {
    const { code, h } = await go(['prepare', join(dir, 'huge.gpx')]);
    expect(code).toBe(1);
    expect(h.err()).toMatch(/21\.0 MiB.*20 MiB/);
    expect(h.makeFetcher).not.toHaveBeenCalled();
  });

  it('terrain that cannot be had is exit 2, and prints no route', async () => {
    const h = harness(async () => {
      throw new Error('offline');
    });
    const { code } = await go(['prepare', join(dir, 'hill.gpx')], h);
    expect(code).toBe(2);
    expect(h.out()).toBe('');
    expect(h.err()).toMatch(/terrain tiles could not be fetched/);
  });

  it('a decoder that is not installed is exit 1 with the install line', async () => {
    const h = harness();
    h.env.makeFetcher = async () => {
      throw new Error('The WebP decoder is not installed. Install it with: npm i @jsquash/webp');
    };
    const { code } = await go(['prepare', join(dir, 'hill.gpx')], h);
    expect(code).toBe(1);
    expect(h.err()).toMatch(/npm i @jsquash\/webp/);
  });

  it('an unexpected error is exit 1 with one line, not a stack', async () => {
    const h = harness();
    h.env.makeFetcher = async () => {
      throw new Error('boom');
    };
    const { code } = await go(['prepare', join(dir, 'hill.gpx')], h);
    expect(code).toBe(1);
    expect(h.err()).toBe('kart3d: boom\n');
  });

  it('KART3D_DEBUG adds the stack when it is in the environment the command is given, and only then', async () => {
    const boom = async (): Promise<NodeTileFetcher> => {
      throw new Error('boom');
    };
    const quiet = harness();
    quiet.env.makeFetcher = boom;
    quiet.env.vars = {};
    process.env.KART3D_DEBUG = '1'; // the real process environment is not what the command reads
    try {
      await go(['prepare', join(dir, 'hill.gpx')], quiet);
    } finally {
      delete process.env.KART3D_DEBUG;
    }
    expect(quiet.err()).toBe('kart3d: boom\n');

    const debug = harness();
    debug.env.makeFetcher = boom;
    debug.env.vars = { KART3D_DEBUG: '1' };
    await go(['prepare', join(dir, 'hill.gpx')], debug);
    expect(debug.err()).toMatch(/^kart3d: boom\n.*Error: boom\n\s+at /s);
  });

  it('names the file size limit from MAX_GPX_SIZE', async () => {
    const { code, h } = await go(['prepare', join(dir, 'huge.gpx')]);
    expect(code).toBe(1);
    expect(h.err()).toMatch(/limit is 20 MiB/);
  });
});

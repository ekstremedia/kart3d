import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import encode, { init as initEncoder } from '@jsquash/webp/encode.js';
import type { RouteDocument } from '../../src/core/route.js';
import { M_PER_DEG_LAT, syntheticTile, tileToLonLat } from '../helpers/syntheticTerrain.js';

// The built command (dist/cli/kart3d.js, built once by test/globalSetup.ts) in a real process, against a
// small HTTP server that serves terrain tiles as WebP: synthetic ones of a known hill, and one real fixture.
const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = join(root, 'dist/cli/kart3d.js');
const fixtures = join(root, 'test/fixtures');

const LAT0 = 59.28;
const hill = (_lon: number, lat: number): number => 100 + ((lat - LAT0) / 0.018) * 120;

let dir: string;
let server: Server;
let base: string;
let mode: 'hill' | 'fixture' | 'missing' = 'hill';
const requests: Array<{ url: string; userAgent: string | undefined }> = [];
const cache = new Map<string, Buffer>();

async function webp(z: number, x: number, y: number): Promise<Buffer> {
  const key = `${z}/${x}/${y}`;
  let bytes = cache.get(key);
  if (!bytes) {
    const tile = syntheticTile({ z, x, y }, hill);
    const out = await encode({ data: tile.data as Uint8ClampedArray<ArrayBuffer>, width: tile.width, height: tile.height, colorSpace: 'srgb' }, { lossless: 1, exact: 1 });
    bytes = Buffer.from(out);
    cache.set(key, bytes);
  }
  return bytes;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kart3d-e2e-'));
  const require = createRequire(import.meta.url);
  await initEncoder(await WebAssembly.compile(readFileSync(require.resolve('@jsquash/webp/codec/enc/webp_enc.wasm'))));
  server = createServer((req: IncomingMessage, res) => {
    requests.push({ url: req.url ?? '', userAgent: req.headers['user-agent'] });
    const match = /^\/(\d+)\/(\d+)\/(\d+)\.webp$/.exec(req.url ?? '');
    const respond = async (): Promise<void> => {
      if (!match || mode === 'missing') return void res.writeHead(404).end();
      const [z, x, y] = [Number(match[1]), Number(match[2]), Number(match[3])] as [number, number, number];
      if (mode === 'fixture') {
        if (`${z}_${x}_${y}` !== '12_2163_1205') return void res.writeHead(404).end();
        return void res.writeHead(200, { 'content-type': 'image/webp' }).end(readFileSync(join(fixtures, 'terrain/12_2163_1205.webp')));
      }
      res.writeHead(200, { 'content-type': 'image/webp' }).end(await webp(z, x, y));
    };
    respond().catch(() => res.writeHead(500).end());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

function kart3d(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: dir });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d));
    child.stderr.on('data', (d: Buffer) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function gpxFile(name: string, lon: number, lat0: number, lat1: number, points = 21): string {
  const trkpts = Array.from({ length: points }, (_, i) => `<trkpt lat="${(lat0 + ((lat1 - lat0) * i) / (points - 1)).toFixed(6)}" lon="${lon.toFixed(6)}"><time>2026-06-20T08:00:00Z</time></trkpt>`);
  const file = join(dir, name);
  writeFileSync(file, `<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>${trkpts.join('')}</trkseg></trk></gpx>`);
  return file;
}

describe('the built kart3d command', () => {
  it('prepares a route with a known 120 m climb: valid JSON on stdout, the numbers on stderr, exit 0', async () => {
    mode = 'hill';
    requests.length = 0;
    const file = gpxFile('hill.gpx', 10.15, LAT0, LAT0 + 0.018);
    const r = await kart3d(['prepare', file, '--terrain-url', `${base}/{z}/{x}/{y}.webp`]);
    expect(r.code, r.stderr).toBe(0);
    const route = JSON.parse(r.stdout) as RouteDocument;
    expect(route.version).toBe(1);
    expect(route.eleSource).toBe('terrain');
    expect(route.title).toBe('hill.gpx');
    expect(route.stats?.distance_m).toBeCloseTo(0.018 * M_PER_DEG_LAT, 0);
    expect(route.stats?.ascent_m).toBeGreaterThan(116.5);
    expect(route.stats?.ascent_m).toBeLessThan(123.5);
    expect(route.stats?.max_alt_m).toBeCloseTo(220, 0);
    expect(route.segments[0]?.times).toBeUndefined();
    expect(r.stderr).toMatch(/ascent\s+1(16|17|18|19|20|21|22|23) m/);
    // It said who it is, and fetched each tile once.
    expect(requests.length).toBeGreaterThan(0);
    expect(new Set(requests.map((q) => q.url)).size).toBe(requests.length);
    for (const q of requests) expect(q.userAgent).toMatch(/^kart3d-cli\/\d+\.\d+\.\d+/);
  }, 30_000);

  it('trims, writes with --out, and prints nothing on stdout then', async () => {
    mode = 'hill';
    const file = gpxFile('hill2.gpx', 10.15, LAT0, LAT0 + 0.018);
    const out = join(dir, 'route.json');
    const r = await kart3d(['prepare', file, '--trim-start', '200', '--trim-end', '150', '--out', out, '--quiet', '--terrain-url', `${base}/{z}/{x}/{y}.webp`]);
    expect([r.code, r.stdout, r.stderr]).toEqual([0, '', '']);
    const route = JSON.parse(readFileSync(out, 'utf8')) as RouteDocument;
    expect(route.stats?.distance_m).toBeCloseTo(0.018 * M_PER_DEG_LAT - 350, 0);
  }, 30_000);

  it('reads a real Mapterhorn tile (the Andebu fixture) and gives plausible heights on every point', async () => {
    mode = 'fixture';
    const c = tileToLonLat(2163.5, 1205.5, 12);
    const file = gpxFile('andebu.gpx', c.lon, c.lat, c.lat + 0.005, 11);
    const r = await kart3d(['prepare', file, '--terrain-url', `${base}/{z}/{x}/{y}.webp`, '-q']);
    expect(r.code, r.stderr).toBe(0);
    const route = JSON.parse(r.stdout) as RouteDocument;
    const heights = route.segments[0]?.coords.map((p) => p[2]) as number[];
    expect(heights).toHaveLength(11);
    for (const h of heights) {
      expect(h).toBeGreaterThan(0);
      expect(h).toBeLessThanOrEqual(224);
    }
    expect(route.stats?.max_alt_m).toBe(Math.max(...heights, route.stats?.max_alt_m ?? 0));
  }, 30_000);

  it('ends quietly with 141 when the reader of stdout has gone away (kart3d prepare ... | head)', async () => {
    mode = 'hill';
    const file = gpxFile('pipe.gpx', 10.15, LAT0, LAT0 + 0.018, 400);
    const result = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
      const child = spawn(process.execPath, [cli, 'prepare', file, '--terrain-url', `${base}/{z}/{x}/{y}.webp`], { cwd: dir });
      let stderr = '';
      child.stderr.on('data', (d: Buffer) => (stderr += d));
      child.stdout.destroy();
      child.on('close', (code) => resolve({ code, stderr }));
    });
    expect(result.code).toBe(141);
    expect(result.stderr).not.toMatch(/\n\s+at |EPIPE|Error/);
  }, 30_000);

  it('exits 2 and prints no route when the terrain is not there', async () => {
    mode = 'missing';
    const file = gpxFile('lost.gpx', 10.15, LAT0, LAT0 + 0.004);
    const r = await kart3d(['prepare', file, '--terrain-url', `${base}/{z}/{x}/{y}.webp`]);
    expect(r.code).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^kart3d: \d+ of \d+ terrain tiles could not be fetched/);
    expect(r.stderr).not.toMatch(/\n\s+at /);
  }, 30_000);

  it('exits 2 when nothing answers at all (a closed port)', async () => {
    const file = gpxFile('closed.gpx', 10.15, LAT0, LAT0 + 0.004);
    const r = await kart3d(['prepare', file, '--terrain-url', 'http://127.0.0.1:9/{z}/{x}/{y}.webp']);
    expect(r.code).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/Last error: Could not fetch/);
  }, 30_000);

  it('exits 1 for a file that is not there and for a GPX that is not valid', async () => {
    const missing = await kart3d(['prepare', join(dir, 'nope.gpx')]);
    expect([missing.code, missing.stdout]).toEqual([1, '']);
    expect(missing.stderr).toMatch(/^kart3d: cannot read .*nope\.gpx: no such file\.\n$/);
    writeFileSync(join(dir, 'bad.gpx'), '<gpx><trk>');
    const bad = await kart3d(['prepare', join(dir, 'bad.gpx')]);
    expect([bad.code, bad.stdout]).toEqual([1, '']);
    expect(bad.stderr).toMatch(/bad\.gpx is not valid/);
  }, 30_000);
});

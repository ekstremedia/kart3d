// One run of `kart3d prepare` against the REAL terrain host (tiles.mapterhorn.com), not part of the tests.
//
//   npm run build
//   node scripts/prepare-real.mjs [file.gpx]       (default: test/fixtures/synthetic-walk-5km.gpx)
//
// Part 1 runs the built command as a user would and prints its numbers and timing.
// Part 2 shows how the ascent depends on the spacing and the threshold (docs/architecture.md says why 20 m
// and 3 m): the same tiles are fetched once per zoom and every combination is computed from them.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare } from '../dist/cli/prepare.js';
import { createNodeTileFetcher } from '../dist/cli/nodeTiles.js';
import { loadWebpDecoder } from '../dist/cli/webp.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2] ?? join(root, 'test/fixtures/synthetic-walk-5km.gpx');

console.log(`machine  ${os.cpus()[0]?.model}, ${os.platform()} ${os.arch()}, node ${process.version}`);
console.log(`file     ${file}\n`);

const t0 = performance.now();
const run = spawnSync(process.execPath, [join(root, 'dist/cli/kart3d.js'), 'prepare', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const seconds = (performance.now() - t0) / 1000;
console.log(`part 1: kart3d prepare (exit ${run.status}, ${seconds.toFixed(2)} s wall, ${run.stdout.length} bytes of JSON)`);
console.log(run.stderr);
if (run.status !== 0) process.exit(run.status ?? 1);

const text = readFileSync(file, 'utf8');
const decode = await loadWebpDecoder();
const fetcher = createNodeTileFetcher({ userAgent: 'kart3d-cli/real-run', decode });
const cache = new Map();
const fetchTile = (tile, url, signal) => {
  if (!cache.has(url)) cache.set(url, fetcher.fetchTile(tile, url, signal));
  return cache.get(url);
};

console.log('part 2: ascent (m) by zoom, spacing and threshold');
const spacings = [5, 10, 20, 40];
const thresholds = [0, 1, 2, 3, 5];
for (const zoom of [12, 14]) {
  console.log(`\n zoom ${zoom}        threshold: ${thresholds.map((t) => String(t).padStart(6)).join('')}`);
  for (const spacing of spacings) {
    const row = [];
    for (const threshold of thresholds) {
      const { route } = await prepare(text, { zoom, spacingM: spacing, thresholdM: threshold }, { fetchTile });
      row.push(String(Math.round(route.stats.ascent_m)).padStart(6));
    }
    console.log(` spacing ${String(spacing).padStart(2)} m              ${row.join('')}`);
  }
}
console.log(`\ntiles fetched for part 2: ${fetcher.stats.requests}, ${(fetcher.stats.bytes / 1024).toFixed(0)} KiB`);

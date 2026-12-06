// Writes test/fixtures/terrain/expected.json: what Chrome itself decodes from the fixture tiles.
//
//   npm --prefix demo run fixtures:terrain      (needs Chromium; set CHROME to its path, or install Playwright's own)
//
// For each .webp in test/fixtures/terrain/ the tile is decoded in headless Chrome the way the
// browser build does it (createImageBitmap with colorSpaceConversion and premultiplyAlpha off,
// a canvas, getImageData), and the file records the SHA-256 of all 512 x 512 x 4 bytes plus a
// handful of pixels (their RGBA, the longitude and latitude of their centre, and the height by
// the Terrarium formula written out here, not taken from the package). test/cli/webp.test.ts
// then checks that the decoder the command line uses gives the same bytes and heights.
// The tiles are lossless WebP (VP8L), so every correct decoder must give the same bytes.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../test/fixtures/terrain');
// Unset (or empty): no executablePath, so Playwright uses its own browser (npx playwright install chromium).
const CHROME = process.env.CHROME || undefined;
const files = readdirSync(dir).filter((f) => f.endsWith('.webp')).sort();

const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('content-type', 'text/html');
    return res.end('<!doctype html><title>decode</title>');
  }
  try {
    res.setHeader('access-control-allow-origin', '*');
    res.end(readFileSync(join(dir, req.url.slice(1))));
  } catch {
    res.statusCode = 404;
    res.end();
  }
}).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const version = browser.version();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);

const tiles = {};
for (const file of files) {
  const base64 = await page.evaluate(async (name) => {
    const blob = await (await fetch(`/${name}`)).blob();
    const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height, { colorSpace: 'srgb' }).data;
    let binary = '';
    for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return btoa(binary);
  }, file);
  const rgba = Buffer.from(base64, 'base64');
  const size = Math.sqrt(rgba.length / 4);
  const [z, x, y] = file.replace('.webp', '').split('_').map(Number);
  const heightOf = (i) => rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768;
  let top = 0;
  for (let i = 1; i < size * size; i++) if (heightOf(i) > heightOf(top)) top = i;
  const spots = [[0, 0], [size - 1, size - 1], [size >> 1, size >> 1], [100, 400], [400, 100], [top % size, Math.floor(top / size)]];
  const samples = spots.map(([px, py]) => {
    const n = 2 ** z;
    const fx = x + (px + 0.5) / size;
    const fy = y + (py + 0.5) / size;
    const lon = (fx / n) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * fy) / n))) * 180) / Math.PI;
    const i = py * size + px;
    return { px, py, lon: Number(lon.toFixed(10)), lat: Number(lat.toFixed(10)), rgba: [...rgba.subarray(i * 4, i * 4 + 4)], height: heightOf(i) };
  });
  tiles[file] = { z, x, y, size, sha256: createHash('sha256').update(rgba).digest('hex'), samples };
  console.log(file, size, tiles[file].sha256.slice(0, 16), 'top', heightOf(top).toFixed(1), 'm');
}
await browser.close();
server.close();

const out = {
  note: 'Decoded by headless Chrome (createImageBitmap, colorSpaceConversion none, premultiplyAlpha none, canvas getImageData). Written by demo/scripts/terrainFixtures.mjs.',
  chrome: version,
  date: new Date().toISOString().slice(0, 10),
  tiles,
};
writeFileSync(join(dir, 'expected.json'), `${JSON.stringify(out, null, 2)}\n`);

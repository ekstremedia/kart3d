# Terrain fixtures

Four real elevation tiles from Mapterhorn, kept to check that the WebP decoder of the command line (`src/cli/webp.ts`) returns the same bytes as the browser.

| File | Where | Highest pixel |
|---|---|---|
| `12_2163_1205.webp` | z12, Andebu (59.28 N, 10.15 E) | 224 m |
| `13_4326_2411.webp` | z13, Andebu | 191 m |
| `12_2146_1192.webp` | z12, Gaustatoppen, Telemark (59.85 N, 8.65 E) | 1880.5 m |
| `12_2137_1182.webp` | z12, Hardangervidda area (60.3 N, 7.9 E) | 1324.5 m |

- **Source:** `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`, downloaded 2026-12-05. 512 px, Terrarium encoding (`height = R * 256 + G + B / 256 - 32768`), **lossless** WebP (`VP8L`), so any correct decoder gives the same pixels.
- **Licence and credit:** the data is Kartverket's «Terrengmodellar (DTM)», 1 m, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), served by Mapterhorn. Credit: «Terrain: Mapterhorn, © Kartverket». See `docs/data-sources.md`.
- **`expected.json`** is written by `npm --prefix demo run fixtures:terrain` (`demo/scripts/terrainFixtures.mjs`): headless Chrome decodes each tile the way the browser build does (`createImageBitmap` with `colorSpaceConversion: 'none'` and `premultiplyAlpha: 'none'`, a canvas, `getImageData`). It holds the SHA-256 of all 512 x 512 x 4 bytes and six pixels per tile with their RGBA, the longitude and latitude of the pixel centre, and the height by the Terrarium formula. The Chrome version and the date are in the file.
- **Test:** `test/cli/webp.test.ts` decodes the tiles under Node and compares the bytes, the pixels and the heights the sampler reads at those longitudes and latitudes.

# Performance

**Nothing has been measured on a real phone.** Every figure here comes from one desktop computer and is an upper bound for a phone. The phone runs are part of the [device checklist](manual-test.md).

## How it was measured

- **When:** 4 and 5 December 2026.
- **Machine:** Apple M2 Max (38-core GPU), macOS, 60 Hz display, on an ordinary connection that was not characterised.
- **Browser:** headless Google Chrome 158 on the real GPU (Metal), with `maplibre-gl` 6.21.0 and a production build. A new context for each run, so the cache was cold.
- **Limits:** most runs were made once. A 60 Hz display caps intervals at 16.7 ms, and `requestAnimationFrame` intervals say nothing about GPU time.
- **Routes:** the synthetic GPX files in `test/fixtures/`, over real terrain.
- **Speeds** are named as they are today. The 5 km walk takes 40 s at 2× and 10 s at 8×.

"Test page" below is a throwaway page, not kart3d, that is not in the repository. Its figures cannot be reproduced from a clone.

## Tile traffic

Test page, 1440 x 900 at device pixel ratio 2, `topo` basemap, foot preset (drive preset for the drive).

| Run | Kartverket tiles | Mapterhorn tiles |
|---|---|---|
| walk 5 km, 2×, whole | 759 (30.9 MiB) | 97 (8.8 MiB) |
| walk 5 km, 8×, whole | 599 (24.2 MiB) | 81 (7.3 MiB) |
| bike 20 km, 8×, whole | 671 (26.4 MiB) | 289 (26.9 MiB) |
| drive 60 km, 8×, whole | 3291 (130 MiB) | 455 (47.4 MiB) |
| drive 60 km, 2×, first 60 s (24 km) | 1994 (82.6 MiB) | 222 (24.1 MiB) |

- **Volume is the finding:** about 40 MiB for one 5 km flyover. A phone canvas has fewer pixels and so should ask for fewer tiles, but this is real data on a mobile connection.
- **The map is never fully sharp in flight.** MapLibre had tiles still loading in most frames (69 to 93 % of them in three runs of the 5 km walk at 2×, over 99 % in the faster and longer runs). By eye it is sharp near the camera and blurry in the middle distance, without holes.
- Average tile size: `topo` 42 KiB, `toporaster` 27 KiB, Mapterhorn about 93 KiB.

## Frame time on desktop

`npm --prefix demo run frametime` plays the built demo at 1280 x 800, device pixel ratio 1.

| Case | Playing time | Frames | Average | 95th | Longest | Over 33.4 ms |
|---|---:|---:|---:|---:|---:|---:|
| at rest, 5 s | | 300 | 16.7 ms | 16.7 ms | 16.8 ms | 0.0 % |
| walk 5 km, 2× | 40 s | 2471 | 16.7 ms | 16.7 ms | 16.8 ms | 0.0 % |
| walk 5 km, 8× | 10 s | 662 | 16.7 ms | 16.7 ms | 16.8 ms | 0.0 % |
| bike 20 km, 2× | 150 s | 9065 | 16.7 ms | 16.7 ms | 16.8 ms | 0.0 % |
| bike 20 km, 8× | 38 s | 2318 | 16.7 ms | 16.8 ms | 16.8 ms | 0.0 % |

This shows that the JavaScript of each frame fitted in time. It does not show the GPU, tile decoding on other threads, or a phone. The test page, in its own runs, had rare single hitches of 180 to 950 ms whose cause was never found.

**Time to first usable map** (test page, cold cache, no route, flat view with terrain on): 655, 619 and 603 ms in three runs, with 30 basemap tiles (2.2 MiB) and 10 terrain tiles (0.9 MiB). With a route and the whole-route view: 1.2 to 1.9 s.

## Progress line

Test page, 5 km walk at 4×, CPU throttled 8 times, two runs each. The throttle slows the main thread only and is not a phone.

| How the flown part is drawn | Average frame | Frames over 33 ms |
|---|---|---|
| not drawn | 23.1 and 23.0 ms | 8.6 % and 7.4 % |
| its own source, updated 4 times a second | 30.4 and 29.2 ms | 21.1 % and 18.3 % |
| `line-gradient`, updated every frame | 41.4 and 41.1 ms | 54.2 % and 53.0 % |

kart3d updates its own source.

## Readability

Judged by one person from desktop stills of the test page: Kartverket's labels, which are part of the map image, read acceptably up to about 63 degrees of pitch (the foot preset) and become unreadable in the distance at 70 to 75. The smoothness of the camera has not been judged from continuous footage.

## Terrain tiles for a route

The elevation profile and `kart3d prepare` read zoom 12. A tile there is about 5 km wide at 59° N.

| Route | z12 | z13 |
|---|---|---|
| 5 km walk | 1 tile, 100 KiB | 3 tiles, 204 KiB |
| 20 km bike ride | 6 tiles, 414 KiB | 10 tiles, 560 KiB |
| 60 km drive | 17 tiles, 1.1 MiB | 31 tiles, 2.6 MiB |

Counted with a script of the test page. The count depends on where a route falls against tile edges: 5 km can take up to 4 tiles at z12.

## GPX import and kart3d prepare

`parseGpx` in Node 26, median of three, with time and heart rate on every point (`npx vitest run test/core/gpx-performance.test.ts --disableConsoleIntercept`):

| Points | Text size | Import time |
|---:|---:|---:|
| 2,000 | 0.40 MiB | 4 ms |
| 20,000 | 3.97 MiB | 33 ms |
| 100,000 | 19.84 MiB | 150 ms |

`kart3d prepare` against the real terrain host, from process start to exit: 0.20 to 0.23 s for the 5 km walk (1 tile) and 0.30 to 0.33 s for the 60 km drive (17 tiles). A slow or failing host was not tried for real.

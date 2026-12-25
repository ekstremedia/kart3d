# Contributing

How the code is laid out and why is in [architecture.md](docs/architecture.md). Report a security problem as [SECURITY.md](SECURITY.md) says, not in a public issue.

## Setup and checks

```sh
git clone https://github.com/ekstremedia/kart3d && cd kart3d
npm ci
npm ci --prefix demo           # the demo app has its own dependencies
npm run build                  # the library, into dist/
npm test                       # Vitest; builds dist/ first if it is missing or older than src/
npm run typecheck
npm run demo:build             # the demo app
npm --prefix demo run verify   # checks in headless Chrome, needs network (see "Browser checks")
```

## Browser checks

`npm --prefix demo run verify` runs the built demo in headless Chrome and checks what only a real map, a real GPU and real input can show. Build first (`npm run build`, then `npm --prefix demo run build`). `CHROME` names the browser; unset, Playwright's own is used (`npx playwright install chromium`).

The checks are split into numbered runs, one file each in `demo/scripts/verify/`; the documentation cites them by number. To run a part of them, name the runs by number or name:

```sh
npm --prefix demo run verify -- --list          # the numbers and names
npm --prefix demo run verify -- 14              # one run
npm --prefix demo run verify -- shell 16        # several
VERIFY_ONLY=2,5 npm --prefix demo run verify    # the same, from the environment
npm --prefix demo run verify -- --jobs 1        # one at a time
```

Without names, every run runs: do that before a pull request. Three runs go side by side (one under `DEMO_STRICT`), each with its own browser and server; a run whose timing needs the machine to itself has a line `// Alone: <why>` in its file and goes after the others. The other settings (`OUT`, `BASE`, `DEMO_STRICT`, the viewport) are listed at the top of `demo/scripts/verify.mjs`.

## The demo

`demo/` is a Vite app that uses the library as a host would. It reads `dist/`, so build the library first. To work on the library with the demo open, keep a dev server running and rebuild as you go; the page reloads itself and shows the new build:

```sh
npm run build                                           # once
npm --prefix demo run dev -- --port 4323 --strictPort   # http://localhost:4323/kart3d/
npm run build                                           # after each change to src/
```

Vite 8 refuses a second dev server for the same project; `--bypass-lock` starts one anyway, on its own port.

«Åpne rute» in the demo's bar opens a file picker, the example route and the trip type, and a GPX file can also be dropped anywhere on the page. The file is read in the browser and not uploaded. The theme switch (Auto, Lys, Mørk) is remembered.

The page's address takes these options:

| Option | What it does |
|---|---|
| `?theme=light`, `dark` or `auto` | Forces a theme for this visit; it is not remembered. |
| `?controls=0` | Turns the built-in controls off (headless mode). |
| `?hud=1` | Shows frame times, see the [phone checklist](docs/manual-test.md). |
| `?marker=arrow` | An arrow element of the page's own [as the marker](docs/api.md#a-marker-of-your-own). `&markerTurn=0` leaves the turning to the page. |
| `?marker=layer` | A shaded [3D arrow](docs/api.md#a-3d-marker-of-your-own), drawn by the page in the map's own WebGL pass. `&antialias=1` smooths its edges. |
| `&markerStart=1` | With either marker, shows it at the start of the route before play. |
| `?cursor=1` | A slider under the map that moves the viewer's [cursor](docs/api.md#a-cursor-you-move). |
| `?hostMap=1` | A [map viewer the page draws its own layers on](docs/api.md#the-map-for-a-host-that-draws-its-own-layers), instead of a route. |

`DEMO_STRICT=1` makes the preview server (`vite preview`) send a strict Content Security Policy and a no-referrer meta tag, for the checks behind [hosting.md](docs/hosting.md). It is off by default.

## Trying a local build

To use a clone in another project before a release, install it from a tarball:

```sh
npm pack                          # in the clone: builds dist/ and writes kart3d-<version>.tgz
cd /path/to/your/project
npm i /path/to/kart3d/kart3d-<version>.tgz maplibre-gl
npx kart3d prepare walk.gpx       # the command works from the installed package
```

For a server that only runs the command, leave `maplibre-gl` out: name only the tarball and add `--omit=peer` (or `--legacy-peer-deps`).

## Test data

Never commit a real activity track. Git ignores `*.gpx` everywhere except `test/fixtures/`, which holds synthetic files only, and `demo/src/besseggen.gpx`, the route the demo opens on: a trail from Kartverket's open map data ([source](docs/data-sources.md)), not anybody's recording. The browser checks answer its address with the synthetic 5 km walk, so their figures do not depend on it. The terrain tiles in `test/fixtures/terrain/` are Mapterhorn tiles of Kartverket data ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

## Licences

kart3d is MIT, see [LICENSE](LICENSE). Its dependencies: `maplibre-gl` (BSD-3-Clause, a peer dependency), `@jsquash/webp` (Apache-2.0, used by the command) and `vue` (MIT, optional).

# kart3d

A toolkit for 3D maps on the web, on top of [MapLibre GL JS](https://maplibre.org/). It shows a route on real terrain with Kartverket's Norwegian maps draped over it, and flies a camera along the route. MapLibre does all the drawing; kart3d decides what to show, keeps an honest state, and adds a small interface that you can restyle or replace.

- **Routes on real terrain.** Kartverket's topographic maps (Kart, Turkart, Gråtone) over Mapterhorn's elevation model, with a 2D/3D switch, credits and a state that never lies about what is on screen.
- **A flyover.** One camera path along the route: speeds, pause and resume, gaps in the route as cuts, an elevation profile that doubles as the timeline.
- **A GPX parser** that runs in a worker for big files.
- **A Vue 3 component**, and **a command**, `kart3d prepare`, that gives a route honest heights from the terrain on a server.
- **A demo app** (`demo/`) that you can drop a GPX file on; see Development below.

It is one npm package with separate entry points, so you load only what you use:

| Entry | What it is |
|---|---|
| `kart3d` | The map: Kartverket basemaps, terrain, credits, 2D/3D, basemap switch. No route. |
| `kart3d/route` | Routes: `createRouteViewer` (map, route, flyover, elevation profile), the GPX parser and the route model. |
| `kart3d/vue` | `<Kart3dViewer>`, a thin Vue 3 component around `kart3d/route`. |
| `kart3d/style.css` | The interface styling. |
| `kart3d` (command) | `kart3d prepare route.gpx`: a clean route with terrain heights, length and ascent, for a server. |

The full reference is [`docs/api.md`](docs/api.md); what changed between versions is in [`CHANGELOG.md`](CHANGELOG.md).

## Install

```sh
npm i kart3d maplibre-gl
npx kart3d prepare walk.gpx      # the command, from the installed package
```

`maplibre-gl` (`^6.21`) is a peer dependency: kart3d does not bundle it. `vue` (`^3.3`) is an **optional** peer dependency, needed only if you import `kart3d/vue`. Node 22.12 or later for the command and the build. The package depends on one other package, `@jsquash/webp` (a WebAssembly image decoder, under 1 MB, no native binary), which only the command loads.

**A server that only runs the command** does not need `maplibre-gl`, but npm installs peer dependencies by default, so a plain `npm i kart3d` pulls it in (about 45 MB of `node_modules` against 1.6 MB). Leave it out with `npm i kart3d --omit=peer`; the command then runs as before, and the map entries are not usable in that folder.

## Quick start

3D pages run in the browser only. Load the engine with a dynamic `import()` from code that is never rendered on the server.

```ts
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';

const { createRouteViewer, parseGpx } = await import('kart3d/route');

// The element needs a size, for example `height: 100vh`.
const viewer = createRouteViewer(document.getElementById('map')!, {
  route: parseGpx(gpxText), // or a RouteDocument you made yourself
});

viewer.on('state', (s) => console.log(s.mode, s.terrain)); // '3d' 'ok'
viewer.play();                  // fly the camera along the route
viewer.setRoute(otherRoute);    // replaces the route; nothing leaks
viewer.setMode('2d');           // flat; '3d' for terrain
viewer.setBasemap('toporaster'); // 'topo' (default) | 'toporaster' | 'topograatone'
viewer.fitRoute();              // the whole route in view
viewer.destroy();               // listeners, layers, the map: all removed
```

The viewer opens still, in 3D, on the whole route. The flyover starts only when asked (`play()`, the «Spill av» button, or `autoplay: true`, which never starts for a visitor who has asked for reduced motion).

**With Vite, tell MapLibre where its worker is** (dev and build). MapLibre 6 finds its worker by a URL it computes at run time, which Vite neither pre-bundles nor emits: without help the map stays empty with `Worker failed to load`. Set the worker URL once, before the first viewer, in the same lazy code that loads the engine so MapLibre stays out of your main bundle:

```ts
const maplibregl = await import('maplibre-gl');
const { default: workerUrl } = await import('maplibre-gl/dist/maplibre-gl-worker.mjs?url');
maplibregl.setWorkerUrl(workerUrl);
```

(In the dev server, `optimizeDeps: { exclude: ['maplibre-gl'] }` in `vite.config` also makes it work, but only there.) Other bundlers need the same: serve `maplibre-gl-worker.mjs` and pass its URL to `setWorkerUrl`. In a Vue app, run it once in the browser before the first viewer exists: in `main.ts` of a client-only app (Inertia), or in a client-only plugin (Nuxt: `plugins/maplibre.client.ts`). Statically importing `maplibre-gl` there works too, at the price of MapLibre being in your main bundle. Why the library cannot do it for you is in [`docs/architecture.md`](docs/architecture.md).

The base map without a route is `createMapViewer` from `kart3d`; it takes the same options.

## Quick start: Vue 3

```vue
<script setup lang="ts">
import { shallowRef } from 'vue';
import { Kart3dViewer } from 'kart3d/vue';
import type { RouteDocument } from 'kart3d/route';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';

const route = shallowRef<RouteDocument | null>(null); // from your API, or from parseGpx
</script>

<template>
  <Kart3dViewer :route="route" :height="480" @state="(s) => console.log(s.mode)" @error="(e) => console.warn(e)" />
</template>
```

- **The container needs a height.** Give the component `:height` (a number is pixels, a string is any CSS length) or size it in your own CSS (`class="map"`). The width is 100 percent.
- **Use `shallowRef` for the route.** A `ref` makes the whole route (thousands of points) reactive for nothing.
- **The props are one way.** `route`, `basemap` and `mode` update the viewer when they change; the others are read once, when the viewer is made (give the component a new `:key` to make a new one). The viewer can change its own mode and basemap with its toolbar, and the props do not follow. To force a state, call the exposed `viewer`: `const map = ref<Kart3dViewerInstance>(); map.value?.viewer?.play()` (null until `ready`).
- **Server rendering is safe.** The component renders a plain `<div>` on the server and loads the engine in `onMounted`, so nothing touches `window` or MapLibre during a server render. A server render with `vue/server-renderer` is in the tests, and the component was run in a Vite app in a browser. **Not tried:** a real Nuxt app or an Inertia app with SSR; test it in yours.
- All props, events and the exposed viewer are in [`docs/api.md`](docs/api.md#the-vue-component).

## The route format

`RouteDocument` is plain JSON: positions are `[lon, lat, ele]` (longitude first), `ele` may be `null`.

```json
{
  "version": 1,
  "title": "Evening walk",
  "eleSource": "terrain",
  "segments": [
    { "coords": [[10.15, 59.28, 100.2], [10.1501, 59.2801, 100.9]] }
  ],
  "stats": { "distance_m": 5005, "ascent_m": 173.1, "descent_m": 260.6, "max_alt_m": 161.1 }
}
```

`segments` is a list: a gap between two segments is a gap, never a straight line, and the flyover cuts across it. `activity` (`'walk'`, `'bike'`, `'drive'` ...) chooses the flyover's camera; a GPX file does not say what kind of trip it was, so set it yourself. The viewer draws and flies `segments` only: `stats`, `times`, `points`, `startedAt`, `title` and `eleSource` are validated and carried for your own page, and are not shown. `parseGpx(text)` makes a route from GPX (it ignores extensions and refuses files over 20 MiB; check `file.size` before `file.text()`, and use `parseGpxInWorker` for big files). A route is validated when it is set, and a bad one throws a `RouteError` that names the point. Every field and error code is in [`docs/api.md`](docs/api.md#routes-and-gpx).

## kart3d prepare: honest heights on a server

Heights from a recorder are noisy, and a phone's ascent is rarely the hill's. `kart3d prepare` reads a GPX file, keeps only positions, and reads the height of the terrain under each point, the same terrain the viewer drapes the line on.

```sh
npx kart3d prepare walk.gpx --trim-start 200 --trim-end 150 > route.json
```

```
walk.gpx
  length   4.66 km
  ascent   165 m   descent 260 m
  highest  157 m
  terrain  1 tile at zoom 12, 0.1 MiB fetched
Heights: Mapterhorn, © Kartverket (CC BY 4.0). Credit them where the route is shown.
```

The summary goes to stderr; **only the route goes to stdout** (or to `--out file`). The route is a `RouteDocument` with `eleSource: "terrain"` and `stats`. **Dropped:** times, the start time, waypoints, and every extension (heart rate, cadence, device). `--trim-start <m>` and `--trim-end <m>` cut metres off the two ends, which is how you hide where a track begins and ends. Exit codes: `0` done, `1` your input, `2` the terrain could not be fetched or the run timed out (nothing is printed). The options, defaults and exit codes are in [`docs/api.md`](docs/api.md#the-command-kart3d-prepare).

**`--terrain-url` fetches whatever host you name**, with no credentials: name only a host you trust. The command picks the zoom itself so that a route needs at most 100 tiles, fetches each tile once and at most six at a time, and refuses oversized tiles; [`docs/architecture.md`](docs/architecture.md) has the details.

**How the ascent is computed.** The route is resampled every 20 m, the terrain height is read at each sample, and ascent and descent are the sums of height changes of 3 m or more, measured from the last height that counted. Adding up every small change would count the roughness of a track's heights as climbing; the spacing and the threshold keep it out, and a real slow climb still counts in full. On a 5 km test walk the number moves by about 7 percent either way when the spacing and zoom change. The reasoning and a table are in [`docs/architecture.md`](docs/architecture.md#how-the-ascent-is-computed-and-why-20-m-and-3-m).

## Flyover, controls, and your own interface

`play()`, `pause()`, `resume()`, `stop()`, `seek(metres)` and `setSpeed(0.5 | 1 | 2 | 4)` drive the flyover. It is one camera path, so the walked line, the marker and the elevation profile follow the same clock. `viewer.on('progress', ...)` gives `progress_m`, `fraction`, position and heading, `'cut'` fires when a gap in the route is crossed, `'profile'` when the elevation profile is ready (`getProfile()` for the data).

**Headless mode:** pass `controls: false` for no toolbar, no play buttons and no profile, and draw your own from `viewer.getState()`, `getFlyover()`, `getProfile()` and the events. Credits and the status messages («terrain unavailable») stay: they are not part of `controls`.

```ts
const viewer = createRouteViewer(el, { route, controls: false });
const off = viewer.on('state', (s) => {
  const f = s.flyover;                 // discrete: re-render only when it changes
  playButton.textContent = f?.playing ? 'Pause' : 'Play';
  resumeButton.hidden = !f?.pausedByUser;
});
viewer.on('progress', (p) => { timeLabel.textContent = `${(p.progress_m / 1000).toFixed(1)} km`; }); // about 10 Hz
playButton.onclick = () => (viewer.getState().flyover?.playing ? viewer.pause() : viewer.play());
resumeButton.onclick = () => viewer.resume();
speedSelect.onchange = () => viewer.setSpeed(Number(speedSelect.value) as 0.5 | 1 | 2 | 4);
const offProfile = viewer.on('profile', ({ status, data }) => drawMyProfile(status, data)); // asking for it starts the terrain fetch
// ... later: offProfile(); off(); viewer.destroy();
```

**Strings.** The interface is Norwegian by default (`nb`); `en` ships too. Pass `strings: { ...en }` or a few keys: `strings: { play: 'Spill', basemap_topo: 'Kart' }`. A label for a basemap you add is `basemap_<id>`.

**Theming.** Set CSS variables on the map element or any ancestor: `--kart3d-accent`, `--kart3d-bg`, `--kart3d-fg`, `--kart3d-radius`, `--kart3d-font` and the rest (the full list with defaults is in [`docs/api.md`](docs/api.md#theming)). `--kart3d-fade` is the colour of the fade over a cut where the flyover jumps a gap in the route (default black).

## Data sources and credits

| What | From | Terms |
|---|---|---|
| Basemaps (Kart, Turkart, Gråtone) | Kartverket's cache | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit **«© Kartverket»**, linked to https://www.kartverket.no/. Detailed levels are Geovekst data: may be shown as served; **copying needs separate permission, so no archive and no offline copy.** |
| Terrain | Mapterhorn (https://tiles.mapterhorn.com), built on Kartverket's 1 m terrain model | Source data [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit **«Terreng: Mapterhorn, © Kartverket»** (English: «Terrain: ...»). **No SLA and no stated limit.** |

The viewer draws both credits on every view, also in 2D, and does not let you turn them off. If you show a route without the viewer (a thumbnail, a print), credit them yourself. Owners, links, licences, limits and the date checked are in [`docs/data-sources.md`](docs/data-sources.md).

**Changing the sources.** Every address is configuration: pass `sources` to the viewer (or `--terrain-url` to the command) to use other tiles. Always declare the real `maxzoom`, and remember that credits are HTML and must come from your own configuration, never from user input. Whoever swaps a source answers for its terms and credit. An example is in [`docs/api.md`](docs/api.md#sources).

## Status and limits

kart3d is an early 0.x release. The API may change before 1.0, so pin the version you use. It is built for Norway: the basemaps are Kartverket's, and other countries need your own `sources`.

- **The terrain host has no SLA.** If it goes away, the viewer drops to 2D with a plain message and stays usable; `kart3d prepare` exits 2. A host that needs more certainty can serve its own tiles with `sources`.
- **Basemap labels smear at steep pitch.** Kartverket's labels are baked into the image. They read well up to about 63 degrees of pitch and smear above about 70.
- **A flyover is heavy on the network.** Measured on a desktop: about 40 MiB for a 5 km flyover and about 107 MiB for a 60 km drive at 1×. Phones have fewer pixels but the same connection. See [`docs/performance.md`](docs/performance.md).
- **Device behaviour is not measured.** Everything measured so far is desktop Chrome on one machine. Frame rate on a phone's GPU, touch gestures on the map during a flyover, and the profile scrub with a finger are checked by a person on a device, and that has **not been done yet**. The steps are in [`docs/manual-test.md`](docs/manual-test.md).
- No offline use and no route planning or snapping to roads. The viewer is browser only; the engine needs WebGL.

**Not yet:**

- An own terrain file for a bounded area (the command's tile fetcher is the seam where it would plug in).
- Video export of the flyover.
- Pins and photos on the route, a live position, area layers, drawing.

## Development

```sh
git clone https://github.com/ekstremedia/kart3d && cd kart3d
npm install
npm --prefix demo install      # the demo app has its own dependencies (needed for demo:build and demo:dev)
npm run build          # library into dist/
npm test               # Vitest; builds dist/ first if it is missing or older than src/
npm run typecheck
npm run demo:build     # the demo app (also: npm run demo:dev)
npm --prefix demo run verify   # checks in headless Chrome, needs network (see the script header)
```

Layout, decisions and hosting notes are in [`docs/architecture.md`](docs/architecture.md). GPX files are ignored by git everywhere except `test/fixtures/`, which holds synthetic files only: never commit a real activity track. The demo is a Vite app in `demo/`; drop a GPX file on it, and it is read in the browser and not uploaded.

### Trying a local build

To use a clone in another project before a release, install it from a tarball (Node 22.12 or later):

```sh
npm pack                          # in the clone: builds dist/ and writes kart3d-<version>.tgz here
cd /path/to/your/project
npm i /path/to/kart3d/kart3d-<version>.tgz maplibre-gl
npx kart3d prepare walk.gpx       # the command works from the installed package
```

For a server that only runs the command, add `--omit=peer` (or `--legacy-peer-deps`) to leave `maplibre-gl` out.

## Security

How to report a problem, and two things to know about trusted configuration, are in [`SECURITY.md`](SECURITY.md).

## Licences

kart3d is MIT, see [`LICENSE`](LICENSE). The map and terrain data have their own licences and credits (above and in `docs/data-sources.md`). Dependencies: `maplibre-gl` (BSD-3-Clause, your peer dependency), `@jsquash/webp` (Apache-2.0, used by the command), `vue` (MIT, optional). The test fixtures `test/fixtures/terrain/*.webp` are Mapterhorn tiles of Kartverket data ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

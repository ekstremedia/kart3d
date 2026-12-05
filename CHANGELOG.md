# Changelog

All notable changes to kart3d are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows [Semantic Versioning](https://semver.org/) once it reaches 1.0: while it is 0.x, the API may change between minor versions.

## 0.1.0 - unreleased

The first release.

### Added

- **The map** (`kart3d`): Kartverket's topographic maps (`topo` Kart, `toporaster` Turkart, `topograatone` Gråtone) over Mapterhorn's elevation model, with a 2D/3D switch, a basemap switch, zoom and compass, credits drawn on every view, and a state that tells the truth about terrain, tiles and WebGL (`createMapViewer`, `getState()`, the `state` event). Sources are configuration (`sources`).
- **The route viewer** (`kart3d/route`): `createRouteViewer` draws a route on the terrain and fits it; `setRoute` replaces it without leaking. The route model (`RouteDocument`, `validateRoute`, `routeBounds`, `routeLength`), the GPX parser (`parseGpx`, `GpxError`, `MAX_GPX_SIZE`) and `parseGpxInWorker`, which parses large files in a Web Worker.
- **The flyover**: one camera path along the route with `play`, `pause`, `resume`, `stop`, `seek` and four speeds; camera presets for foot trips and drives; gaps in the route as cuts with a fade; pause when the user moves the map or the tab is hidden; the `progress`, `cut` and `profile` events.
- **The elevation profile**: a canvas under the map that is also the timeline of the flyover (click, drag and keyboard), from the route's own heights or from the terrain tiles.
- **A Vue 3 wrapper** (`kart3d/vue`): `<Kart3dViewer>` with typed props and events, safe for server rendering.
- **`kart3d prepare`**: a command that turns a GPX file into a clean route with terrain heights, length and ascent, for a server. Trims the ends, never writes over its input, bounds what it fetches.
- **The interface**: toolbar, flyover buttons and profile, themed with `--kart3d-*` CSS variables; Norwegian (`nb`) and English (`en`) strings.
- **A demo app** (`demo/`) and a browser check script (`npm --prefix demo run verify`).
- Documentation: the README, [`docs/api.md`](docs/api.md), [`docs/architecture.md`](docs/architecture.md), [`docs/data-sources.md`](docs/data-sources.md), [`docs/performance.md`](docs/performance.md) and [`docs/manual-test.md`](docs/manual-test.md).

### Known limits

- Behaviour on phones is not measured: frame rate, touch gestures during a flyover and the profile scrub with a finger have not been checked on a device.
- Built for Norway. The basemaps are Kartverket's; other countries need your own `sources`, and the terrain credit names only Mapterhorn and Kartverket.
- The hosted terrain (Mapterhorn) has no SLA. When it is unreachable the viewer drops to 2D and `kart3d prepare` exits with code 2.
- Kartverket's labels are part of the map image and smear at steep pitch.
- Not in this release: an own terrain file for a bounded area, video export, pins on the route, a live position, area layers and drawing.

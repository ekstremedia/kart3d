# Changelog

All notable changes to kart3d are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows [Semantic Versioning](https://semver.org/) once it reaches 1.0: while it is 0.x, the API may change between minor versions.

<!-- When publishing, replace "unreleased" with the release date (YYYY-MM-DD). -->
## 0.1.0 - unreleased

The first release. It needs `maplibre-gl` `^6.21`, and Node 22.12 or later for the build and the command; `vue` `^3.3` is optional.

### Added

- **The map** (`kart3d`): `createMapViewer` shows Kartverket's three topographic maps over Mapterhorn's terrain, with 2D/3D, a basemap switch, credits, a state that reports terrain, tile and WebGL failures, and your own tile sources if you want them.
- **The route viewer** (`kart3d/route`): `createRouteViewer` draws a route on the terrain, with a route card for its title and totals, a GPX parser (in a worker for large files) and the route model.
- **The flyover:** a camera that follows the route at 0.5× to 8×, with presets for foot trips and drives, fades over gaps, free look with «Følg» to return, a follow distance set by zooming, and north up in 2D.
- **The elevation profile,** which is also the timeline, from the route's own heights or from the terrain.
- **Your own marks:** an element or a 3D layer as the position marker, a cursor that you move from your own graph, and access to the MapLibre map for your own layers.
- **The interface,** made for a phone first: controls, full screen, help and keyboard shortcuts, light and dark themes, `--kart3d-*` CSS variables, and Norwegian and English strings. `controls: false` removes it, and `credits: false` lets you show the credits yourself.
- **A Vue 3 component** (`kart3d/vue`), safe to import and render on a server.
- **`kart3d prepare`:** turns a GPX file into a clean route document with terrain heights, length and ascent, and can trim both ends.
- **Documentation:** the [API reference](docs/api.md), [hosting](docs/hosting.md) under a strict Content Security Policy, [architecture](docs/architecture.md), [data sources](docs/data-sources.md), [performance](docs/performance.md) and a [device checklist](docs/manual-test.md).

### Known limits

- Nothing has been measured or checked on a real phone.
- Made for Norway: elsewhere you need your own `sources` and their credits.
- The hosted terrain (Mapterhorn) has no SLA. When it is unreachable the viewer drops to 2D and `kart3d prepare` exits with code 2.
- Kartverket's labels are part of the map image and smear at steep pitch.

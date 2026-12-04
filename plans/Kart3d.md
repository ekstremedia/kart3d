# kart3d: a toolkit for 3D maps on the web, on top of MapLibre

## Plan metadata

- **Repo:** `ekstremedia/kart3d`, public, MIT. **npm:** `kart3d`, first published when the viewer works (end of phase 2).
- **Planning date:** 2026-12-04, Claude Fable 5.2, from the maintainer's brief, two outside brainstorms and reviews, and a question round with the maintainer the same day. The data sources were checked live that day.
- **Goal:** a browser toolkit that shows things on real 3D terrain with Norwegian maps: first a route with a flyover along it, later pins, a live position, area layers and drawing a route. MapLibre GL JS does the rendering; kart3d is the layer above it.
- **First consumers:** the maintainer's own sites, nesthus.no (Laravel, Inertia, Vue 3) and Vestfold.info (Laravel API, Nuxt 4). Their integration is planned in their own repositories and is not part of this file.

### User-visible success criteria (the route viewer, phases 0 to 4)

1. A full-screen map with Kartverket's topographic map draped over real terrain. Pan, zoom, rotate and tilt work with mouse and touch.
2. A 2D/3D toggle: the same map, flat with the terrain off, or tilted with it on.
3. A route is drawn on the terrain. «Vis hele ruta» fits it in view.
4. «Spill av» flies the camera along the route. Pause, resume, stop and speed (0.5×, 1×, 2×, 4×) work. Touching the map pauses the flyover; «Fortsett» picks it up where it was.
5. The elevation profile under the map is the timeline: a marker follows the flyover, and dragging on the profile moves the camera to that place.
6. In the demo, dropping a GPX file on the page shows it, without uploading it anywhere.
7. «© Kartverket» and the terrain credit are visible on every view.
8. `kart3d prepare route.gpx` on a server prints the cleaned route with terrain heights and its length, ascent and highest point.

### Non-goals

- **No renderer of our own.** MapLibre draws the tiles, the terrain and the camera. No Rust and no WASM: a frame costs an interpolation along a few thousand points, and the GPU work is MapLibre's.
- No game engine, no photorealism, no individual 3D trees.
- No route planning and no snapping to paths or roads.
- No offline maps and no archive of Kartverket's tiles (their terms do not allow copying the detailed levels).
- No video export in the planned phases. The playback clock is built so frame-by-frame export stays possible.
- Not a replacement for a 2D map library. A site that has working Leaflet maps keeps them.
- No user system. Who may see a route is the host's business.
- No API for a use that has no page waiting for it.

## What exists today (verified 2026-12-04)

### Map and terrain sources

| Source | What was checked | Result |
|---|---|---|
| Kartverket cache, `https://cache.kartverket.no/v1/wmts/1.0.0/{layer}/default/webmercator/{z}/{y}/{x}.png` | capabilities document, live tile requests near Andebu, response headers | Layers `topo` (Fargekart), `toporaster` (Turkart), `topograatone`, `sjokartraster`. PNG, 256 px. Zoom 0 to 18 answers 200, zoom 19 answers 400. **The order is `{z}/{y}/{x}`.** `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=345600`. |
| Kartverket terms, `kartverket.no/api-og-data/vilkar-for-bruk` (page dated 23.11.26) | read | CC BY 4.0, credit «© Kartverket» with a link where possible. No request limit stated. Data from the Geovekst cooperation at the detailed zoom levels may be shown as served, but copying it needs separate permission. |
| Kartverket elevation, `kartverket.no/api-og-data/terrengdata` | read | **No elevation tile service.** Only WMS, WCS, WFS and GeoTIFF or LAZ downloads through hoydedata.no. Nothing MapLibre can use directly. |
| Kartverket vector tiles | the pages above, the repository `kartverket/kartverket.vectortiles`, live requests | **Not available.** The pilot service `landtopo` is offline: the repository is archived (last push 2026-07-29), its TileJSON and `.mvt` tiles answer 404, and `vectortiles.kartverket.no` does not answer. |
| Mapterhorn, `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp` | site, FAQ, TileJSON, `attribution.json`, live tile requests near Andebu | Terrarium encoding, webp, 512 px, `Access-Control-Allow-Origin: *`. Its Norway source is Kartverket's «Terrengmodellar (DTM)», **1 m, CC BY 4.0**. Near Andebu zoom 10 to 16 answer 200, **zoom 17 answers 404**. The TileJSON carries no `maxzoom`. No rate limit, **no SLA**. Commercial use and caching allowed under the source licences. PMTiles archives can be downloaded and cut to a bounding box with `pmtiles extract`. |
| AWS Terrain Tiles (Tilezen) | registry page and source list | Works as a fallback, but Norway is the older 10 m model. Not chosen. |

### Engine

- `maplibre-gl` 6.21.0, BSD-3-Clause (`npm view`, 2026-12-04). `pmtiles` 4.5.0, BSD-3-Clause.
- From the current docs: a `raster-dem` source with `encoding: 'terrarium'`, `terrain: { source, exaggeration }`, a `hillshade` layer, `sky`, `maxPitch` up to 85 and above, `centerClampedToGround`, and `map.jumpTo(map.calculateCameraOptionsFromTo(from, fromAltitude, to, toAltitude))` for placing the camera each frame. MapLibre's own terrain examples use Mapterhorn.
- `map.queryTerrainElevation(lngLat)` (read in `src/ui/map.ts` on `main`): metres above sea level, **multiplied by the terrain exaggeration**, `null` when terrain is off. It reads the terrain tiles of the camera's current tile zoom, so it only knows places the map has loaded.
- `DOMParser` does not exist in a Web Worker, so a GPX parser that runs in one cannot use it.
- The names `kart3d` on npm and `ekstremedia/kart3d` on GitHub were free.

### Not verified

- How Kartverket's raster map looks draped at a steep pitch, tile pop-in during a flyover, and frame rate on a phone. Phase 0 exists to answer these.
- What MapLibre does at map zoom 17 and above when the terrain source stops at zoom 16.
- The size of a Mapterhorn extract for one county.
- Which WebP decoder for Node returns Mapterhorn's tiles bit-exact.
- The service terms of an OpenStreetMap vector style and of an aerial imagery layer, should phase 0 call for either.

## Decisions

1. **MapLibre GL JS, not CesiumJS.** The product is a map with terrain and a camera on rails. Cesium becomes interesting only for photogrammetry, point clouds or free flight under tree height. Never both.
2. **Terrain from Mapterhorn's hosted tiles, behind configuration.** It is the only verified ready-made source with Kartverket's 1 m model. The source is declared in our own config with `maxzoom: 16`, not through the TileJSON address. A bounded area can be served from our own file instead (phase 4b); a site whose routes can be anywhere in Norway stays on the hosted service and shows a plain «terrain unavailable» state when it is down.
3. **Basemap from Kartverket's cache, shown as served.** Layer switch: Kart (`topo`), Turkart (`toporaster`), Gråtone (`topograatone`). No tile is stored by us.
4. **Sources are configuration with Norwegian defaults.** Every address is in one file. No promise about other countries until someone tests one.
5. **One package, separate entry points:** `kart3d` (map, sources, terrain, credits, camera), `kart3d/route` (routes and flyover), `kart3d/vue` (a thin Vue 3 wrapper) and a Node command. The base grows only by what the next real page needs.
6. **Built-in controls, themed with CSS variables.** A headless mode (`controls: false`) with the state exposed stays as an escape hatch for a host that wants to draw its own.
7. **A route reaches the viewer as a `RouteDocument`** (below). GPX is one way in, not the internal format. A route is valid without times and without heights, so a route drawn by hand later fits the same format.
8. **The viewer opens still, on the whole route.** `autoplay` is an option the host sets, off by default, and never on for a visitor who asks for reduced motion.
9. **3D pages load the engine with a dynamic import and are never rendered on the server.**
10. **UI strings come from the host.** The package ships `nb` and `en` defaults.
11. **Code, docs and commits in English, the interface in Norwegian by default.**
12. **The drawn route and the camera use the terrain model's height**, not the GPS height: the line is draped on that surface. The viewer computes only horizontal distance itself; other totals are whatever the host supplies.
13. **One profile, one height source.** A phone's GPS height and the terrain model can differ by tens of metres (different vertical references), so the two are never mixed in one graph. The profile uses the route's own heights when every point has one; otherwise it samples the terrain.
14. **Terrain heights for the profile are read from the terrain tiles directly, not through the map.** The map only knows the area it has loaded, and a long route reaches far outside the view.
15. **Terrain exaggeration is 1 and not a setting** in the first version.
16. **One camera rig, three presets by kind of trip:** on foot and by bike (close and low), a drive (higher and faster, rising with speed, since a long drive played in two minutes outruns tile loading at low altitude), and public transport (the drive preset; stretches without positions are cuts). Named camera modes come after the one rig feels right.
17. **Honest ascent comes from the terrain, computed once.** `kart3d prepare` reads a GPX, keeps positions and heights only, samples the terrain and prints the route with its length, ascent and highest point. It is the same parser and sampler the browser uses, so there is one implementation.
18. **One pull request per phase.** Every pull request runs type checks, tests and a build in GitHub Actions. The demo is published on GitHub Pages from phase 2.

## Architecture

```
src/
  core/                 pure TypeScript, no DOM, no MapLibre
    route.ts            RouteDocument, validation, bounds
    gpx.ts              GPX text -> RouteDocument, with a pure XML parser (no DOMParser)
    geometry.ts         distance, cumulative length, resample, simplify
    stats.ts            length, ascent, descent, highest point
    cameraPath.ts       route -> smoothed camera rig samples
    clock.ts            play, pause, seek, speed; time-based
  terrain/
    sampler.ts          heights along a route, read from terrain tiles directly
    provider.ts         where terrain tiles come from: own archive first, hosted second
  map/
    sources.ts          basemaps and terrain, all addresses in one place
    createMap.ts        map, terrain, hillshade, sky, attribution, the 2D/3D toggle
    routeLayers.ts      full line, progress line, start/end, position marker
  flyover/
    FlyoverController.ts
    presets.ts          the three camera presets
  ui/
    controls.ts         built-in controls (plain DOM, CSS variables)
    profile.ts          elevation profile as the scrub bar (canvas)
    strings.ts          nb, en
  vue/
    Kart3dViewer.vue    wrapper: props in, events out
  cli/
    prepare.ts          `kart3d prepare`: GPX in, RouteDocument and totals out (Node)
  index.ts
demo/                   Vite app: drag-and-drop GPX; the development harness and the public demo
test/fixtures/          small synthetic GPX files and terrain tiles with known heights
docs/
  architecture.md  data-sources.md  performance.md  manual-test.md
```

### The route contract

```ts
interface RouteDocument {
  version: 1;
  title?: string;
  activity?: 'walk' | 'run' | 'bike' | 'ski' | 'drive' | 'transit' | 'other';
  /** A gap never joins two segments: no straight line is drawn or flown across one. */
  segments: Array<{
    coords: Array<[lon: number, lat: number, ele: number | null]>;
    /** Epoch milliseconds, same length as coords. A host that hides the clock leaves this out. */
    times?: Array<number | null>;
  }>;
  /** Where the `ele` values come from. `terrain` means they already match the drawn surface. */
  eleSource?: 'gps' | 'barometer' | 'terrain' | 'unknown';
  /** Supplied by the host. The viewer shows them and computes only distance itself. */
  stats?: { distance_m?: number; ascent_m?: number; descent_m?: number; max_alt_m?: number; duration_s?: number };
  points?: Array<{ lon: number; lat: number; kind: 'start' | 'end' | 'poi' | 'photo'; title?: string; image?: { thumb: string; full: string } }>;
  /** ISO 8601. Used for the sun direction when present. */
  startedAt?: string;
}
```

Coordinates are `[lon, lat]` everywhere inside the package. GPX's separate `lat` and `lon` attributes are converted once, in `gpx.ts`.

### The flyover

- **Progress is metres along the route**, never a vertex index, and advances by elapsed time, so playback is the same at 30 and 120 frames a second. One `requestAnimationFrame` loop exists per viewer; play, pause and seek change the clock, they never start a second loop.
- **Default length:** the whole route takes `clamp(length_km × 8 s, 30 s, 150 s)` at 1×. Speed multiplies that.
- **The rig is computed once per route,** not per frame: the route is resampled to even spacing, and the heading is a moving average over a look-ahead window, so a zigzag path does not swing the camera.
- **Each frame:** the target is the route position; the camera sits behind it along the smoothed heading, raised above the terrain at the route position. The frame is applied with `calculateCameraOptionsFromTo` and `jumpTo`. Never a chain of `flyTo` calls.
- **Starting values for the foot and bike preset, tuned in phase 0 and then written into `docs/architecture.md`:** camera 350 m behind, 180 m above the route's terrain height, 30 m minimum clearance, heading window 200 m. The drive preset has its own row of the same four values, and its height and distance grow with the playback speed over the ground.
- **The heading is a circular mean:** 359° and 1° average to 0°, never to 180°.
- **Clearance and line of sight.** The camera is lifted when the terrain under the camera itself is higher. That is not enough: a ridge between the camera and the route hides the route, so the terrain is also sampled at a few points on the line from the camera to the target, and the camera is raised until the line is clear.
- **The camera's height is low-pass filtered,** so a more detailed terrain tile arriving mid-flight moves it smoothly.
- **Missing terrain** (a tile not loaded, `null` height): use the route point's own `ele`, then the last known height. Never throw.
- **A gap between segments** is a cut: the camera fades and jumps to the next segment's start. It never flies the straight line, the heading window never reaches across a gap, and the profile has a break there.
- **Manual navigation** (a `movestart` with an `originalEvent`) pauses. «Fortsett» eases back to the rig and resumes from the same metre.
- **Stop** returns to progress 0 and to the «whole route» view.
- **A hidden tab:** the frame's time step is clamped and the flyover pauses on `visibilitychange`.
- **Destroy** cancels the loop, removes listeners and calls `map.remove()`.

### What a host does

```ts
import { createRouteViewer } from 'kart3d/route';

const viewer = createRouteViewer(element, { route, strings, basemap: 'topo', autoplay: false });
viewer.on('state', (s) => { /* playing, progress_m, position, altitude */ });
viewer.destroy();
```

or `<Kart3dViewer :route="route" :strings="strings" />` from `kart3d/vue`. The host supplies the route, the strings and a container with a height; the package brings the map, the credits and the controls.

On a server:

```
kart3d prepare walk.gpx --trim-start 200 --trim-end 150 > route.json
```

## Phases

### Phase 0: spike (throwaway code, real answers)

A bare Vite and TypeScript page: `topo` and Mapterhorn terrain around Andebu, one GPX file dropped in, a draped line, a rough chase camera.

It must answer, in `docs/performance.md` with the device and browser named:

1. Does the raster map read well at pitch 60 to 75, or do the baked-in labels smear too much? Compare `topo`, `toporaster` and an aerial layer. If the labels are the problem, also try an OpenStreetMap vector style (its service terms have to be read first; Kartverket has no vector tiles to try).
2. How visible is tile pop-in at flyover speed, on a walk and on a long drive?
3. Frame time on a desktop and on the maintainer's phone (model, browser and connection named), and time to the first usable map.
4. What happens at map zoom 17 and above with a terrain `maxzoom` of 16.
5. How to draw progress cheaply: one `line-gradient` paint update per frame (needs `lineMetrics`, one layer per segment), or a «walked» GeoJSON source updated a few times a second.
6. The size of a terrain extract for one county: `pmtiles extract --dry-run` with its bounding box. This decides phase 4b.
7. How many terrain tiles, and how many bytes, the profile sampler fetches for a 5 km and a 20 km route at zoom 12 and 13.

**Go or no-go, on the phone:** the flyover holds 30 frames a second or better, and the map is readable at the flyover's pitch. These are thresholds for the decision, not a promise to users. If either fails, stop and decide before phase 1 (aerial photos as the flyover layer, a lower quality preset, or Cesium).

**Done when** all seven are written down with numbers.

A private GPX is used only locally. It is never committed (`.gitignore` covers `*.gpx` outside `test/fixtures/`).

### Phase 1: core

- `RouteDocument`, validation (coordinate ranges, at least two points in a segment, empty segments dropped), bounds.
- `gpx.ts`: several `<trk>` and `<trkseg>`, missing `<ele>` and `<time>`, a file with only waypoints, invalid XML, a size limit of 20 MB with a clear error. **The parser is pure JavaScript** (a small streaming XML parser, chosen here for size and with entity expansion off), because `DOMParser` is missing in a worker and `core/` has no DOM. Parsing runs in a worker when the file is over 2 MB.
- `geometry.ts`: haversine distance, cumulative length, even resampling, Douglas-Peucker simplification to a vertex budget for drawing. The original document is kept; the simplified one is only for the layers.
- `clock.ts`: pure, driven by timestamps passed in.
- CI: type checks, tests and a build on every pull request.

**Tests (Vitest, plain Node, no DOM emulation):** valid, invalid and empty GPX; several segments; missing heights and times; coordinate order; distance against known values; resampling; clock play, pause, seek and speed; a clamped time step after a long pause between frames. Generated files of 2,000, 20,000 and 100,000 points parse within the limit, with the import time written into `docs/performance.md`.

**Done when** the tests pass and `core/` imports nothing from the DOM or MapLibre.

### Phase 2: viewer, demo and first release

- `sources.ts` and `createMap.ts`: basemap switch, the 2D/3D toggle, hillshade from the same model, sky, the credits.
- `routeLayers.ts`: full line with a casing, progress line, start and end, a position marker.
- «Vis hele ruta», loading and error states: tiles failing, terrain unavailable, WebGL missing (a plain message, never a flat tilted map presented as 3D).
- The demo app with drag-and-drop and one real, published route chosen by the maintainer, deployed to GitHub Pages.
- The library build (ES modules, types, CSS), `maplibre-gl` as a peer dependency, and the first release on npm.

**Done when** success criteria 1, 2, 3, 6 and 7 hold in the public demo, a second GPX dropped on a loaded one replaces it without leaking layers or listeners, and a scratch Vite app installs `kart3d` from npm and shows a route.

### Phase 3: flyover

- `cameraPath.ts`, `presets.ts` and `FlyoverController.ts` as designed above.
- Controls: play and pause, stop, speed, basemap, 2D/3D, «Vis hele ruta».
- `terrain/sampler.ts`: the tiles a route crosses at one zoom, fetched once and decoded from Terrarium (decode with colour conversion off, or the heights come out wrong). No sample is taken across a gap.
- `profile.ts`: the elevation profile (decision 13), the marker, drag to seek.

**Tests:** the controller against a fake map and a fake clock: progress over time, pause keeps progress, stop resets, seek, a manual move pauses, a new route while playing, a gap is a cut, the heading across north, the heading window stopping at a gap, a ridge on the line of sight raises the camera, a `null` terrain height does not throw, a hidden tab pauses, destroy cancels the loop, each preset's values. The sampler against fixture tiles with known heights.

**Done when** criteria 4 and 5 hold, and `docs/manual-test.md` has been walked through once with the results written in: phone (iOS Safari and Android Chrome) and desktop, a tile host blocked, repeated imports, opening and closing the viewer ten times, a long route, a long drive, manual navigation during playback, the tab sent to the background during playback, and a lost WebGL context.

### Phase 4: the Vue wrapper, the Node command and the docs

- `kart3d/vue` as its own entry, so the base needs no Vue.
- `kart3d prepare`: the GPX parser and the sampler under Node, with a WebP decoder that returns the tiles bit-exact (checked against the fixture tiles). It drops times and every extension, trims the start and the end on request, and prints the `RouteDocument` with `eleSource: 'terrain'` and its totals. Ascent is summed over the resampled terrain heights with a threshold, and the spacing and the threshold are written into `docs/architecture.md`, because small bumps in a 1 m model otherwise add up to false ascent.
- `README.md`: start, build, data sources, how to change the sources, known limits, licences, what is implemented.
- `docs/data-sources.md`: owner, link, purpose, licence, credit, limits and the date checked, one row per source.

**Done when** criterion 8 holds on a route with a known climb, and the README's install steps work from a clean folder.

### Phase 4b: our own terrain file for a bounded area

The hosted terrain has no SLA, and every viewer's terrain requests go to a third party. For a bounded area the fix is one file.

- `terrain/provider.ts`: a MapLibre protocol that answers a terrain tile from a PMTiles archive on the host's own server when the archive covers that tile, and from the hosted service otherwise. The viewer, the profile sampler and `kart3d prepare` all go through it.
- `pmtiles extract` of the area to one file, served as a static file with range requests. No controller and no tile server.
- **Only if phase 0 question 6 gives a size a small server can hold.** If not, the hosted service stays and this phase is a written decision with the number in it.

**Done when** the demo, with the hosted service blocked in the browser, still shows terrain inside the area, and outside it falls back when the service is unblocked.

### After the route viewer

Each gets its own plan when a real page is waiting for it, in this order:

1. **Pins on terrain:** places as markers with a card, clustering, selection.
2. **A live position** on terrain.
3. **Area layers:** lines and polygons from GeoJSON, switched on and off.
4. **Drawing a route:** click points on the map, joined into a `RouteDocument`, no snapping.

Extras for the route viewer, independent of each other:

- **Photo stops:** the flyover slows at a photo and shows it as a card.
- **Sun from the trip's own time:** the hillshade light direction follows `startedAt`.
- **Intro and outro:** an orbit in from above, and a pull-back to the whole route with the totals.
- **Shareable position:** progress and camera in the address.
- **Kilometre marks and direction arrows** on the line; the line coloured by steepness or height.
- **Camera modes:** overview, low «drone», top-down.
- **Playback at the speed actually travelled,** for a host that sends times.
- **Embed mode** for an `<iframe>`.
- **Video export in the browser:** frame by frame, slow by design. Ask Kartverket before shipping it: a video holds copies of the map image, and their terms require permission to copy the detailed levels.
- **3D forest** from NIBIO's SR16: research only, licence first.

## Risks

| Risk | What limits it |
|---|---|
| Mapterhorn is free, with no SLA and no stated limit | The source is configuration. Phase 4b serves a bounded area from the host's own server; elsewhere the viewer shows «terrain unavailable» and stays usable in 2D. |
| Kartverket's labels are baked into the image and smear at a steep pitch | Phase 0 measures it. Fallback: an aerial layer for the flyover, the map for standing still. |
| Phones: memory and frame rate with terrain | A quality preset (pixel ratio cap, lower pitch). Measured in phase 0, never promised unmeasured. |
| The camera cuts through a ridge, sinks under terrain, or a ridge hides the route | Minimum clearance at the camera's own position and a line-of-sight check to the target each frame; `null` heights handled. |
| A long drive outruns tile loading | The drive preset flies higher the faster it moves. Measured in phase 0. |
| GPS height and terrain height disagree | The viewer draws and flies on the terrain model; one profile never mixes the two. |
| A private track ends up in a public repo | `.gitignore`; only synthetic fixtures and one route the maintainer chose to publish are committed. |
| The toolkit grows APIs nobody uses | One entry point per real use, added when its first page exists. |

## Waiting on the maintainer

1. The phone model that is the go/no-go device in phase 0.
2. One real walk to publish as the demo route, starting and ending away from home.
3. An npm account, before the first release in phase 2.

## Decided after phase 0, from its numbers

- Whether an aerial layer or a vector style is needed for the flyover, and under which terms.
- Whether phase 4b happens, and for which area.
- The fallback if the phone threshold fails.

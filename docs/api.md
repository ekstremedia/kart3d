# kart3d API reference

The reference for everything kart3d exports, the Vue component, the route format and the `kart3d prepare` command. For what kart3d is and how to start, read the [README](../README.md); for why it is built the way it is, read [Architecture and design notes](architecture.md).

Everything here is a browser API except the route model, the GPX parser and the command, which run in Node and in a worker too. The map viewers need WebGL and a browser: load them with a dynamic `import()` from code that never runs on the server.

- [Entry points](#entry-points)
- [createMapViewer and createRouteViewer](#createmapviewer-and-createrouteviewer)
- [Options](#options)
- [Methods](#methods)
- [Events](#events)
- [State](#state)
- [Errors](#errors)
- [The Vue component](#the-vue-component)
- [Routes and GPX](#routes-and-gpx)
- [Sources](#sources)
- [Strings](#strings)
- [Theming](#theming)
- [The command: kart3d prepare](#the-command-kart3d-prepare)

## Entry points

| Import | Exports |
|---|---|
| `kart3d` | `createMapViewer`, `BASEMAPS`, `DEFAULT_SOURCES`, `TERRAIN`, `nb`, `en`; types `MapViewer`, `MapViewerOptions`, `ViewerState`, `ViewerError`, `ViewMode`, `TerrainStatus`, `FitOptions`, `BasemapId`, `BasemapSource`, `TerrainSource`, `SourcesConfig`, `Strings` |
| `kart3d/route` | `createRouteViewer`, `parseGpx`, `parseGpxInWorker`, `MAX_GPX_SIZE`, `GpxError`, `RouteError`, `validateRoute`, `routeBounds`, `routeLength`, `nb`, `en`; types `RouteViewer`, `RouteViewerOptions`, `SetRouteOptions`, `MapViewerOptions`, `ViewerState`, `RouteViewerState`, `ViewerError`, `ViewMode`, `TerrainStatus`, `FitOptions`, `FlyoverState`, `FlyoverSnapshot`, `FlyoverProgress`, `FlyoverSpeed`, `CutEvent`, `PresetName`, `ProfileInfo`, `ProfileStatus`, `ProfileData`, `HeightSourceKind`, `BasemapId`, `BasemapSource`, `TerrainSource`, `SourcesConfig`, `Strings`, `RouteDocument`, `RouteSegment`, `RouteStats`, `RoutePoint`, `RoutePointKind`, `Coord`, `Bounds`, `Activity`, `EleSource`, `GpxErrorCode`, `RouteErrorCode` |
| `kart3d/vue` | `Kart3dViewer`; types `Kart3dViewerProps`, `Kart3dViewerInstance` |
| `kart3d/style.css` | The interface styling (the only file with a side effect) |
| `kart3d` (command) | `kart3d prepare`, see [the command](#the-command-kart3d-prepare) |

The viewer classes (`MapViewer`, `RouteViewer`) are exported as types only: how a viewer is built is not part of the API. Importing any entry in plain Node, with no `window`, is safe and changes nothing in the global scope.

## createMapViewer and createRouteViewer

```ts
import { createMapViewer } from 'kart3d';
import { createRouteViewer } from 'kart3d/route';

createMapViewer(element: HTMLElement, options?: MapViewerOptions): MapViewer;
createRouteViewer(element: HTMLElement, options?: RouteViewerOptions): RouteViewer;
```

`createMapViewer` makes Kartverket's maps on real terrain with a basemap switch, 2D/3D, credits and an honest state. `createRouteViewer` is the same map plus one route drawn on the terrain, the flyover along it and the elevation profile. A route viewer has every method and event of a map viewer.

The element needs a size (for example `height: 100vh`); MapLibre does not size it. Both throw before anything is made (no map, no interface) for bad input: an unknown `basemap` (a `RangeError`), an invalid `route` (a `RouteError`) or a bad `drawBudget`. In a browser without WebGL no map is made: the viewer still exists, its state says so (`error.code: 'webgl_missing'`), a plain message replaces the map, credits are still drawn and every method is a no-op.

## Options

`MapViewerOptions` (both factories):

| Option | Type | Default | What it does |
|---|---|---|---|
| `basemap` | `string` | `'topo'` | The basemap on show: `'topo'` (Kart), `'toporaster'` (Turkart), `'topograatone'` (Gråtone), or an id in your `sources`. |
| `mode` | `'3d' \| '2d'` | `'3d'` | `'3d'`: terrain on, tilted 60 degrees. `'2d'`: flat, terrain off. |
| `strings` | `Partial<Strings>` | Norwegian (`nb`) | The words of the interface. Missing keys fall back to Norwegian. See [Strings](#strings). |
| `controls` | `boolean` | `true` | The built-in interface: toolbar (basemap, 2D/3D, flyover buttons, fit), zoom and compass, the elevation profile. Credits and status messages are always shown. `false` is headless mode: draw your own from the state and events. |
| `sources` | `SourcesConfig` | `DEFAULT_SOURCES` | Other tile sources than the Norwegian defaults. See [Sources](#sources). |
| `center` | `[lon, lat]` | `[10.75, 59.91]` (Oslo) | The first view, before any route fits. |
| `zoom` | `number` | `9` | The zoom of the first view. |
| `bearing` | `number` | `0` | The compass bearing of the first view in degrees, 0 = north up. |

`RouteViewerOptions` (`createRouteViewer` only) adds:

| Option | Type | Default | What it does |
|---|---|---|---|
| `route` | `RouteDocument \| null` | none | A route to open on. The viewer opens still, in 3D, fitted on the whole route. |
| `drawBudget` | `number` | `20000` | The most vertices drawn over the whole route. A longer route is drawn simplified; `getRoute()` and the flyover keep the whole one. |
| `autoplay` | `boolean` | `false` | Start the flyover as soon as the route is drawn. Never starts for a visitor who has asked for reduced motion (`prefers-reduced-motion`). |

## Methods

`MapViewer` (also on a route viewer):

| Method | What it does |
|---|---|
| `getState(): ViewerState` | A copy of the current state. |
| `on(event, listener): () => void` | Subscribes; returns the unsubscribe function. See [Events](#events). |
| `off(event, listener): void` | Removes a listener (the function `on` returned does the same). |
| `setBasemap(id): void` | Shows another basemap. Throws a `RangeError` for an id that is not in the sources. A no-op for the one on show. |
| `setMode('2d' \| '3d'): void` | Switches 2D/3D. Asking for `'3d'` after the terrain failed tries it again. A no-op for the mode on show. |
| `fit(bounds, options?): void` | Fits the camera on `[minLon, minLat, maxLon, maxLat]`, keeping the mode's tilt and turning north up. `options.animate` (default `true`), `options.padding` (pixels, default `60`, at most a quarter of the map's shorter side). |
| `getSources(): SourcesConfig` | The sources this viewer was made with. Do not change it. |
| `getStrings(): Strings` | The words the interface shows: the defaults with your `strings` on top. |
| `destroy(): void` | Removes the interface, every listener, the route layers and the map. Safe to call twice; every method does nothing after it. |

`RouteViewer` adds:

| Method | What it does |
|---|---|
| `setRoute(route \| null, options?): void` | Shows a route, replacing the one before, or clears it with `null`. Throws a `RouteError` for an invalid document and leaves the old route as it was. `options.fit` (default `true`) fits the camera on the new route. The new route starts at progress 0, not playing. Cheap to call again and again: layers are added once, only their data changes. |
| `getRoute(): RouteDocument \| null` | The route as you gave it, not the simplified drawing. |
| `getBounds(): Bounds \| null` | `[minLon, minLat, maxLon, maxLat]` of the current route, or `null`. |
| `fitRoute(): void` | The whole route in view («Vis hele ruta»). A flyover under way pauses as the user's pause. |
| `play(): void` | Flies the camera along the route from the playhead (from the start at the end). Does nothing without a route, and while the graphics context is lost. |
| `pause(): void` | Pauses where it is. |
| `resume(): void` | After the user moved the map: eases back to the camera's path, then plays on from the same metre. The same as `play()`. |
| `stop(): void` | Back to the start and to the whole-route view; the walked line and the marker are cleared. |
| `seek(metres): void` | Moves the playhead to a distance along the route (clamped) and the camera with it. Playing carries on from there. |
| `setSpeed(0.5 \| 1 \| 2 \| 4): void` | The playback speed (default 1). Throws a `RangeError` for any other number. Kept when the route changes. |
| `getFlyover(): FlyoverState \| null` | The flyover as it is now, with the live playhead; `null` without a map. |
| `getProfile(): ProfileInfo` | The elevation profile. Asking for it is what starts fetching the terrain tiles it needs (when the route has no heights of its own). |

How long the whole route takes at 1x: `FLYOVER_SECONDS_PER_KM` (8) seconds per kilometre, at least `FLYOVER_MIN_DURATION_S` (30) and at most `FLYOVER_MAX_DURATION_S` (150), so 5 km is 40 s and 20 km is 150 s. Speeds scale that. A frame's step is capped at 100 ms, so a stalled tab never turns into a leap.

## Events

`viewer.on(event, listener)` returns an unsubscribe function. Listeners are called with a copy.

| Event | On | Payload | When |
|---|---|---|---|
| `'state'` | both | `ViewerState` (a route viewer: `RouteViewerState`) | Something discrete changed: basemap, mode, terrain, ready, an error, and on a route viewer the flyover's discrete state (playing, paused by the user, ended, speed, a new route, a failure). Only on a change. |
| `'progress'` | route | `FlyoverProgress` | About 10 times a second while the flyover plays, and on seek, stop and a new route. |
| `'cut'` | route | `CutEvent` | The flyover crosses a gap between two segments. |
| `'profile'` | route | `ProfileInfo` | The elevation profile changed (loading, ready, unavailable, none). Subscribing is what makes the viewer fetch the terrain tiles for it. |

`FlyoverProgress`:

| Field | Type | Meaning |
|---|---|---|
| `progress_m` | `number` | Metres along the route. |
| `fraction` | `number` | 0 to 1. |
| `position` | `[lon, lat] \| null` | The playhead, or `null` before the first frame and after stop. |
| `altitude` | `number \| null` | The camera's height in metres above sea level; `null` in a flat map. |
| `heading` | `number \| null` | Degrees, 0 = north. Only in this event, not in `getFlyover()`. |

`CutEvent`: `{ at_m, duration_ms, from, to }`. `at_m` is the metre along the route where the gap is, `duration_ms` the whole fade out and in (500, the jump is half way), `from` and `to` are `[lon, lat]` of where the camera was looking and where it will look. The built-in interface draws the fade; with `controls: false` you can draw your own.

## State

`ViewerState` (`getState()` and the `state` event):

| Field | Type | Meaning |
|---|---|---|
| `basemap` | `string` | The basemap on show. |
| `mode` | `'2d' \| '3d'` | The mode on show. |
| `terrain` | `'off' \| 'loading' \| 'ok' \| 'unavailable'` | `'off'`: 2D, terrain not asked for. `'loading'`: 3D, tiles pending. `'ok'`: a terrain tile has loaded. `'unavailable'`: the elevation model failed (also in 2D, until 3D is asked for again). |
| `ready` | `boolean` | The map has loaded its style and first view. |
| `error` | `ViewerError \| undefined` | Absent when nothing is wrong. See [Errors](#errors). |

`RouteViewerState` adds `flyover?: FlyoverSnapshot`, present on a viewer with a map. The playhead is not in the state: use `getFlyover()` or the `progress` event.

`FlyoverSnapshot` (the discrete facts):

| Field | Type | Meaning |
|---|---|---|
| `hasRoute` | `boolean` | The viewer has a route with some length to fly. |
| `playing` | `boolean` | Playing, including the ease at the start and a cut. |
| `pausedByUser` | `boolean` | Paused because the user moved the map: show «Fortsett». |
| `ended` | `boolean` | The playhead reached the end. |
| `failed` | `boolean` | Five frames in a row failed and the flyover paused itself (one `console.warn`). `play()` tries again. |
| `speed` | `0.5 \| 1 \| 2 \| 4` | The playback speed. |
| `length_m` | `number` | Horizontal length of the route in metres (gaps have none). |
| `duration_s` | `number` | How long the whole route takes at 1x. |
| `preset` | `'foot' \| 'drive'` | The camera preset, chosen from the route's `activity`. |

`FlyoverState` (`getFlyover()`) is a snapshot plus the live playhead: `progress_m`, `position` (`[lon, lat] \| null`) and `altitude` (`number \| null`).

`ProfileInfo`: `{ status: 'none' | 'loading' | 'ready' | 'unavailable', data: ProfileData | null }`. `none`: no route. `loading`: terrain tiles are on their way. `ready`: `data` is there. `unavailable`: the heights could not be had (a small note replaces the profile; flying does not depend on it). `ProfileData`: `{ length_m, source: 'route' | 'terrain', distances_m, heights_m, min_m, max_m }`, with `null` in `heights_m` as a break in the line (a gap between segments, or no height). One profile has one height source: the route's own `ele` if every point has one, the terrain otherwise, never a mix.

## Errors

`ViewerError` is `{ code, message }`, with `message` from the viewer's strings:

| `code` | Meaning |
|---|---|
| `'webgl_missing'` | The browser gave no WebGL: no map is made, `mode` is `'2d'` and `terrain` is `'unavailable'`. |
| `'webgl_lost'` | The browser took the graphics context away (a GPU reset, too many contexts). The flyover is paused and disabled; MapLibre restores the map when it can, and the error goes. |
| `'tiles_failed'` | Basemap tiles failed three times in a row. Goes when a tile loads or the basemap is switched. |

The terrain failing is not an error code: three tile failures in a row (or some failures and no settled tile for 15 s) set `terrain: 'unavailable'`, and a viewer in 3D drops to 2D in the same state change (never `3d` with `unavailable`). A terrain host that answers 404 for every tile never counts as a failure: MapLibre does not report 404 tiles, so the state stays `'loading'`.

## The Vue component

```ts
import { Kart3dViewer } from 'kart3d/vue';
import type { Kart3dViewerInstance, Kart3dViewerProps } from 'kart3d/vue';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';
```

`vue` ^3.3 is an optional peer dependency, needed for this entry only. The component renders a plain `<div class="kart3d-viewer">` on the server and loads the engine (`kart3d/route`) with a dynamic import in `onMounted`, so it is safe to import and render in Nuxt or Inertia SSR. It needs a height: give it `height` or size it in your own CSS. The width is 100 percent.

Props (`Kart3dViewerProps`):

| Prop | Type | Default | Followed after mount |
|---|---|---|---|
| `route` | `RouteDocument \| null` | `null` | Yes: calls `setRoute`. |
| `basemap` | `string` | `'topo'` | Yes: calls `setBasemap`. |
| `mode` | `'2d' \| '3d'` | `'3d'` | Yes: calls `setMode`. |
| `strings` | `Partial<Strings>` | Norwegian | No: read once. |
| `controls` | `boolean` | `true` | No. |
| `autoplay` | `boolean` | `false` | No. |
| `sources` | `SourcesConfig` | the defaults | No. |
| `drawBudget` | `number` | `20000` | No. |
| `height` | `number \| string` | none | Yes (it is the container's style): a number is pixels, a string any CSS length. |

The props that are read once take effect when the viewer is made; give the component a new `:key` to make a new viewer. The props are one way: the viewer can change its own mode and basemap (its toolbar has the buttons), and the props do not follow. Setting a prop to the value it already has does nothing, even if the viewer has moved away from it; to force a state, call the exposed `viewer`.

Events:

| Event | Payload | When |
|---|---|---|
| `state` | `RouteViewerState` | As the viewer's `state` event. |
| `progress` | `FlyoverProgress` | As the viewer's. |
| `cut` | `CutEvent` | As the viewer's. |
| `profile` | `ProfileInfo` | As the viewer's. The profile is subscribed at mount: when `controls` is true, or when an `@profile` listener exists then. A listener added later does not turn it on. |
| `ready` | `RouteViewer` | The viewer exists. |
| `error` | `Error \| ViewerError` | The engine could not load, the viewer could not be made, a route was refused, or the viewer's state carries an error (each distinct code once). |

Exposed: `viewer`, the `RouteViewer` (`null` until `ready`), for `play()`, `pause()`, `seek()` and the rest. Type a template ref with `Kart3dViewerInstance`:

```ts
const map = ref<Kart3dViewerInstance>();
map.value?.viewer?.play();
```

Keep the route in a `shallowRef`: a `ref` makes the whole route (thousands of points) reactive for nothing. The component hands the viewer the plain object either way.

## Routes and GPX

### RouteDocument

Plain JSON. Positions are `[lon, lat, ele]` (longitude first); `ele` is metres above sea level or `null`.

```json
{
  "version": 1,
  "title": "Evening walk",
  "activity": "walk",
  "eleSource": "terrain",
  "segments": [
    { "coords": [[10.15, 59.28, 100.2], [10.1501, 59.2801, 100.9]] }
  ],
  "stats": { "distance_m": 5005, "ascent_m": 173.1, "descent_m": 260.6, "max_alt_m": 161.1 }
}
```

| Field | Type | Meaning |
|---|---|---|
| `version` | `1` | Required. |
| `segments` | `RouteSegment[]` | Required. Each `{ coords: [lon, lat, ele][], times?: (number \| null)[] }`. A gap between two segments is a gap: no line is drawn and no camera flies across it (the flyover cuts). `times` are epoch milliseconds, the same length as `coords`. |
| `title` | `string` | Optional. |
| `activity` | `'walk' \| 'run' \| 'bike' \| 'ski' \| 'drive' \| 'transit' \| 'other'` | Optional. Chooses the flyover's camera: `drive` and `transit` fly higher and further back and grow with speed; everything else, and a missing one, flies like a foot trip. A GPX file does not say what kind of trip it was: set it yourself. |
| `eleSource` | `'gps' \| 'barometer' \| 'terrain' \| 'unknown'` | Optional. Where the heights came from. Informational. |
| `stats` | `{ distance_m?, ascent_m?, descent_m?, max_alt_m?, duration_s? }` | Optional. As the producer measured them; `kart3d prepare` fills them in. |
| `points` | `{ lon, lat, kind: 'start' \| 'end' \| 'poi' \| 'photo', title?, image? }[]` | Optional. `parseGpx` puts waypoints here as `poi`. |
| `startedAt` | ISO 8601 string | Optional. `parseGpx` takes it from the first time in the file. |

**What the viewer uses:** `segments` (the line, the flyover, the elevation profile) and `activity` (the camera preset). `title`, `stats`, `eleSource`, `points`, `startedAt` and the segments' `times` are validated and carried for your own page; the viewer does not draw or show them. (It draws the start and end of the line as circles, whatever `points` holds.) A route is validated when it is set; a bad one throws a `RouteError` that names the point.

### Functions

| Function | What it does |
|---|---|
| `parseGpx(text): RouteDocument` | GPX text to a validated route. Every `<trkseg>` of every `<trk>` becomes a segment in file order; `<wpt>` become `points`; the title is `<metadata><name>` or else the first `<trk><name>`; `<extensions>` and `<rte>` are skipped. Throws `GpxError` or `RouteError`. |
| `parseGpxInWorker(text): Promise<RouteDocument>` | The same, in a module Web Worker when the text is over 2 MiB and the environment has `Worker`, on the main thread otherwise. Falls back to the main thread if the worker cannot start or fails to load. Rejects with the same errors as `parseGpx`. |
| `MAX_GPX_SIZE` | 20 MiB (`20 * 1024 * 1024`), a limit on the text's length. **Check `file.size` against it before `file.text()`**: the parser only sees text already in memory. |
| `validateRoute(route): RouteDocument` | Checks a document and returns a cleaned copy (segments with fewer than two points are dropped). Throws `RouteError`. |
| `routeBounds(route): Bounds` | `[minLon, minLat, maxLon, maxLat]` over every segment coordinate. Plain min/max: a route across the antimeridian gets a world-wide box. Throws `no_segments` when there is none. |
| `routeLength(route): number` | Horizontal length in metres (haversine); a gap counts for nothing. |

### Error codes

Both are `Error` subclasses with a stable `code` and a human `message`.

`GpxError` (`parseGpx`, `parseGpxInWorker`):

| `code` | When |
|---|---|
| `too_large` | The text is over `MAX_GPX_SIZE`. Checked before parsing. |
| `invalid_xml` | Not well-formed XML (the message has a line number). |
| `unsupported_doctype` | The file declares an XML entity. Entity expansion is off and the file is refused. |
| `not_gpx` | Well-formed XML whose root element is not `gpx`. |
| `invalid_coordinate` | A `<trkpt>` or `<wpt>` with a missing or non-numeric `lat` or `lon`. |
| `no_track` | No track points. A file with only waypoints or an `<rte>` ends here, with a message that says so. |

`RouteError` (`validateRoute`, `setRoute`, `createRouteViewer`, and `parseGpx` after reading):

| `code` | When |
|---|---|
| `unsupported_version` | `version` is not `1`. |
| `invalid_structure` | The shape is wrong: `segments` not a list, a segment without a `coords` list, a coordinate not a list, `times` or `points` not a list. |
| `invalid_coordinate` | A longitude or latitude that is not a finite number in range, or a height that is not a finite number or `null`. |
| `times_mismatch` | A segment's `times` is not as long as its `coords`. |
| `invalid_time` | A time that is not a finite number or `null`. |
| `no_segments` | No segment with at least two valid points is left. |

## Sources

Every address kart3d fetches from is configuration. `DEFAULT_SOURCES` (frozen, like `BASEMAPS`, `TERRAIN`, `nb` and `en`) is Kartverket's three maps and Mapterhorn's terrain; build your own object rather than changing it. Owners, licences and limits are in [data-sources.md](data-sources.md).

```ts
import { TERRAIN } from 'kart3d';

createRouteViewer(el, {
  sources: {
    basemaps: { mine: { tiles: 'https://tiles.example/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 17, attribution: '© Example' } },
    terrain: { ...TERRAIN, tiles: 'https://dem.example/{z}/{x}/{y}.webp', attribution: '<a href="https://example.org">Example</a>' },
  },
  basemap: 'mine',
  strings: { basemap_mine: 'Mitt kart' },
});
```

`SourcesConfig`: `{ basemaps: Record<id, BasemapSource>, terrain: TerrainSource }`. The basemap ids are what `basemap` and `setBasemap` take, and their order is the switch's.

| `BasemapSource` field | Meaning |
|---|---|
| `tiles` | A tile URL template. Kartverket's cache wants `{z}/{y}/{x}`, in that order. |
| `tileSize` | 256 for the defaults. |
| `maxzoom` | **Always the real one.** MapLibre asks for map zoom + 1 on 256 px tiles; leaving it out makes it ask for a zoom the server may answer with an error (Kartverket answers 400 for z19). |
| `attribution` | HTML (a link is fine) shown in the credits. |

| `TerrainSource` field | Meaning |
|---|---|
| `tiles` | A tile URL template, `{z}/{x}/{y}`. |
| `tileSize` | 512 for Mapterhorn. |
| `maxzoom` | 16 for Mapterhorn: above it MapLibre overzooms instead of asking for tiles that do not exist. |
| `encoding` | `'terrarium'` or `'mapbox'`. |
| `attribution` | HTML for the credit, without a label: the viewer puts «Terreng:» (or «Terrain:», from the strings) in front. |

Terrain is always shown at true height (exaggeration 1): that is not a setting. **The credits are HTML and are rendered as HTML**, so they must come from your own configuration and never from user input. Whoever swaps a source answers for its terms and credit. The viewer draws the credits on every view, also in 2D, and does not let you turn them off.

## Strings

The interface is Norwegian by default (`nb`); `en` ships too. Pass `strings: { ...en }`, or only the keys you want to change. The shipped `nb` and `en` are frozen; the viewer works on its own copy. The keys are the same in both (tested).

| Key | Used for | `en` |
|---|---|---|
| `fitRoute` | The fit button | Show whole route |
| `mode2d`, `mode3d` | The 2D/3D buttons | 2D, 3D |
| `modeLabel` | The 2D/3D switch, for screen readers | View |
| `basemapLabel` | The basemap switch, for screen readers | Map layer |
| `basemap_<id>` | The label of the basemap with that id: `basemap_topo`, `basemap_toporaster`, `basemap_topograatone`, and `basemap_mine` for a basemap you add. A basemap without a key is labelled with its id. | Map, Hiking map, Greyscale |
| `terrainUnavailable` | Status line when the elevation model failed | Terrain is unavailable right now. The map is shown flat in 2D. |
| `terrainLoading` | Status line while terrain loads | Loading terrain … |
| `tilesFailed` | `ViewerError` `tiles_failed` | Map tiles could not be loaded. Check your connection and try again. |
| `webglMissing` | `ViewerError` `webgl_missing`, shown instead of a map | Your browser does not support WebGL, which is needed to show the map in 3D. … |
| `webglLost` | `ViewerError` `webgl_lost` | The map lost its graphics context. It often comes back by itself; if not, reload the page. |
| `terrainCreditLabel` | In front of the terrain credit | Terrain |
| `play`, `pause`, `stop`, `resume` | The flyover buttons (`play` and `pause` are one button) | Play, Pause, Stop, Continue |
| `speedLabel` | The speed select, for screen readers | Speed |
| `profileLabel`, `profileLoading`, `profileUnavailable` | The elevation profile: its name for screen readers and its two notes | Elevation profile, Loading elevation profile …, The elevation profile is not available. |
| `unitKm`, `unitM` | The profile's axis units | km, m |

The Norwegian words are in `src/ui/strings.ts`.

## Theming

Set CSS variables on the map element or on any ancestor, for example `.my-map { --kart3d-accent: #0b6e4f; --kart3d-radius: 0; }`. The defaults are fallbacks at each use (`var(--kart3d-accent, #1d4ed8)`), never declared on the element itself, so a value set on an ancestor, on the element or later in the cascade all work.

| Variable | Default | What it styles |
|---|---|---|
| `--kart3d-font` | `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | The interface's font |
| `--kart3d-font-size` | `14px` | The interface's font size |
| `--kart3d-bg` | `rgba(255, 255, 255, 0.94)` | Panels and buttons |
| `--kart3d-fg` | `#1b1f23` | Text, and the profile's line |
| `--kart3d-muted` | `#4b5563` | Secondary text, the profile's labels |
| `--kart3d-border` | `rgba(0, 0, 0, 0.18)` | Borders, the profile's grid |
| `--kart3d-accent` | `#1d4ed8` | The pressed button, the profile's marker |
| `--kart3d-accent-fg` | `#ffffff` | Text on the accent |
| `--kart3d-radius` | `6px` | Rounded corners |
| `--kart3d-gap` | `8px` | Space between and around controls |
| `--kart3d-shadow` | `0 1px 4px rgba(0, 0, 0, 0.25)` | Shadow of panels |
| `--kart3d-info-bg` | `#fff8dc` | Background of an info message |
| `--kart3d-error-bg` | `#fde8e8` | Background of an error message |
| `--kart3d-z` | `5` | The interface's `z-index` over the map |
| `--kart3d-fade` | `#000000` | The colour of the fade over a cut |

## The command: kart3d prepare

```sh
kart3d prepare <file.gpx> [options] > route.json
kart3d --help | --version
```

Reads a GPX file, keeps only the positions, reads the height of the terrain under each point (the terrain the viewer drapes the line on), and prints a `RouteDocument` with `eleSource: "terrain"` and `stats` (`distance_m`, `ascent_m`, `descent_m`, `max_alt_m`). **Dropped:** times, the start time, waypoints and every extension (heart rate, cadence, device). The title stays. A gap between segments stays a gap.

**Only the route goes to stdout** (or to `--out`); the summary and every message go to stderr.

| Option | Default | What it does |
|---|---|---|
| `--trim-start <m>` | 0 | Cut this many metres off the start of the route (hide where it begins). |
| `--trim-end <m>` | 0 | Cut this many metres off the end. A trim that leaves less than 1 m is an error. |
| `-o, --out <file>` | stdout | Write the route to a file. Never over the GPX it reads, also through a link. |
| `--spacing <m>` | 20 | Metres between the height samples the ascent is summed over. |
| `--threshold <m>` | 3 | The smallest height change that counts as climbing. |
| `--zoom <n>` | 12 | The terrain tile zoom. Without it the command lowers the zoom for a long route until it needs at most 100 tiles; given explicitly it is used as it is (and refused if that needs more than 100). |
| `--terrain-url <url>` | Mapterhorn | A tile address with `{z}/{x}/{y}` for your own WebP Terrarium source. **The command fetches whatever host you name**, with no credentials: name only one you trust. |
| `--timeout <seconds>` | 300 | Stop the whole run (all tiles and retries) after this long. |
| `-q, --quiet` | off | No summary on stderr. |
| `-h, --help`, `-v, --version` | | |

Numbers are plain decimals (`200`, `0.5`): no sign, exponent or `0x`.

| Exit code | Meaning |
|---|---|
| `0` | Done. |
| `1` | Your input: usage, a file that cannot be read or is over 20 MiB, an invalid GPX, a trim that leaves less than 1 m, a route that needs more than 100 tiles. Also any unexpected internal error (one line on stderr; `KART3D_DEBUG=1` adds the stack). |
| `2` | The terrain could not be fetched (the host is down, a 404, a decode failure, after two retries), or the run passed `--timeout`. Nothing is printed: a half-measured ascent would be a wrong one. |
| `141` | The reader of stdout went away (`... | head`). No message. |

Errors are one line on stderr. The command is polite to the terrain host and bounds what it accepts (a tile over 8 MiB or an image over 1024 x 1024 is refused); the details and the reasoning behind the ascent numbers (spacing 20 m, threshold 3 m) are in [architecture.md](architecture.md). The tiles cost: [performance.md](performance.md#7-terrain-tiles-for-a-route).

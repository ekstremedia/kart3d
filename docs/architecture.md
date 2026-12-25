# Architecture and design notes

kart3d is a browser toolkit on top of MapLibre GL JS. MapLibre does the rendering; kart3d decides what to show, keeps an honest state and draws a small interface.

This page is for people who work on kart3d: the decisions and the reasons for them. How to use it is in the [README](../README.md) and the [API reference](api.md), hosting in [hosting.md](hosting.md), measurements in [performance.md](performance.md) and data sources in [data-sources.md](data-sources.md).

## Package and entry points

One npm package, ES modules only, with separate entries: `kart3d` (the map), `kart3d/route` (routes, flyover, profile, GPX), `kart3d/vue` (the component), `kart3d/style.css` and the `kart3d` command (Node only).

- **The public surface is small on purpose.** `test/build/importSideEffects.test.ts` asserts the exact runtime exports of the three entries, so adding or removing one is a decision. Geometry helpers, the clock and the camera maths stay internal.
- **The viewer classes are exported as types only.** How a viewer is built (its dependencies, the fake-map seam) is not API.
- **The shared defaults are frozen** (`BASEMAPS`, `TERRAIN`, `DEFAULT_SOURCES`, `nb`, `en`). Viewers copy what they change.
- **`maplibre-gl` is a peer dependency and is never bundled.** `vue` is an optional one: the base and route entries import nothing from it (tested).
- **The only runtime dependency is `@jsquash/webp`,** used by the command alone.
- **Importing has no side effects,** also in plain Node with no `window` (tested). `sideEffects` lists the CSS only.

## Modules and seams

| Folder | What is there |
|---|---|
| `src/core/` | Pure TypeScript: route model, GPX parser, geometry, clock, camera path, presets, terrain tile maths. No DOM, no MapLibre (a purity test and `tsconfig.core.json` enforce it). |
| `src/map/` | The map viewer, style, sources, route layers and host markers. Only `maplibre.ts` calls MapLibre at run time. |
| `src/route/`, `src/flyover/`, `src/terrain/` | The route viewer, the flyover loop, the elevation sampler and profile loader. |
| `src/ui/` | The interface in plain DOM, the strings and `kart3d.css`. |
| `src/vue/`, `src/worker/`, `src/cli/` | The component, GPX parsing in a worker, the command. |

**Everything outside is injected** through `ViewerDeps`: the map, the WebGL probe, the interface, markers, the frame loop, timers, visibility, the system theme and the terrain tile fetch. Production passes the real ones (`map/maplibre.ts`); tests pass a `FakeMap` (`test/helpers/fakeMap.ts`) that records every call and keeps a real registry of sources, layers and listeners. That is how "no leak" is asserted in plain Node.

`map/mapLike.ts` is the narrow interface the viewer uses. A method added to it is first tried on the real map, and the fake is written from what was seen, failure values included.

## The viewer

**It opens still:** 3D, on the whole route, with no animation. The flyover starts only when asked, and `autoplay` never starts for a visitor who has asked for reduced motion.

**The state tells the truth.**

- Events fire only on a change, with a copy. Public string unions are snake_case.
- **Terrain failure:** three terrain or hillshade tiles failing in a row (or some failures and nothing settled for 15 s) sets `terrain: 'unavailable'` and drops to 2D in one state change. A tilted map without terrain is never shown as 3D. Asking for 3D again retries.
- **A failure is never invented.** With no failed tile event the state stays `'loading'`.
- **`mode` and `basemap` are the choice, at once,** like `theme`, also before the first `style.load` and from a lost context to the restored one, where MapLibre throws on the style change. The camera is asked to move at once (while the context is lost the move finishes when it is back) and the style gets the choice at `style.load`, before it is drawn. The interface draws from the state, so its buttons answer while the map is blank.
- **404 tiles are ignored,** as neither success nor failure. MapLibre raises no `error` for them, only a `data` event with `tile.state === 'errored'`. So a terrain host that answers 404 for everything stays `'loading'` with a flat map. With the DEM declared `maxzoom: 16` there are no expected 404s.
- **Basemap tiles** failing three in a row set `tiles_failed` until a tile loads or the basemap is switched.
- **No WebGL** (the probe fails, or the `Map` constructor throws): no map, a plain message, credits still drawn, every method a no-op.

**The map.**

- 3D is exaggeration 1, always; it is a constant, not a setting. 2D removes the terrain and caps `maxPitch` at 0 once the ease ends, so the map stays flat.
- The three basemaps are sources and layers from the start; switching flips `visibility`, and hidden layers load nothing.
- Basemap sources declare `maxzoom: 18`: MapLibre asks for map zoom + 1 on 256 px tiles, and z19 answers 400.
- The hillshade has its own `raster-dem` source over the same URL, so the browser cache serves the second request.
- `fit` clamps the padding to a quarter of the container's shorter side: MapLibre only warns when padding does not fit, then fits badly.

**Routes.**

- `setRoute` validates first, so an invalid document leaves the old route in place. Bad input to a factory throws before any map or interface exists.
- The line is a simplified copy (`drawBudget`, 20 000 vertices); `getRoute()` returns what was passed.
- A gap between segments is never joined.
- Sources and layers are added once, and after that only their data changes, so replacing a route cannot leak. A route set while the style is not loaded (at the start, or after a lost context) is held and drawn when it is.

**Credits are drawn by kart3d** (`ui/credits.ts`), not by MapLibre's attribution control, from the same `SourcesConfig` as the tiles. They show on every view, in 2D too, and with `controls: false`; the control would drop the terrain credit where no terrain is loaded. Only `credits: false` removes the line, for a host that credits the sources itself.

**`attribution` strings are HTML** and rendered as such, so they come from host configuration only, never from user input. Every other string is text.

## Theming

- `auto` follows `prefers-color-scheme` through `ViewerDeps.systemTheme`, so the viewer still runs in plain Node.
- **A host's variable wins.** The public `--kart3d-*` variables are only read, as `var(--kart3d-accent, var(--k3d-accent))`, never declared on the viewer's own elements. The internal `--k3d-*` sets hold every colour, once per theme; a test fails if a colour is written elsewhere.
- **The canvas and the route layers cannot use `var()`,** so they have their own fallbacks (`THEME_FALLBACKS` in `ui/profileDraw.ts`, `MAP_COLOR_DEFAULTS` in `map/mapTheme.ts`). A test compares the shared ones with `kart3d.css`.
- **A theme change never rebuilds the map's style** and asks for no tile: `setPaintProperty` and `setSky` only.
- **Never call `setSky` without a live style.** While the context is lost it makes a new empty style and fires `style.load` for it. The theme is applied only while the style is live, and again on every `style.load`. A test fails on a call while lost.
- The sky is passed as a copy, because MapLibre keeps the object.
- **`keepInDark`** is decided in one place, `rasterPaintFor`, so the first style, a theme change and a basemap switch agree.
- **Colours go through the browser before MapLibre** (drawn on a 1 x 1 canvas and read back): MapLibre's parser does not read `color-mix()` or `var()`.

## Lost graphics context

The viewer shows a message, pauses the flyover and disables play, follow and seek; no call throws. MapLibre restores the style when the context returns.

**In 3D the terrain is taken off and set again** on every style made again. MapLibre (6.21.0; the same code in 6.23.1) keeps the old terrain through the loss, and its dead render textures end up in the new renderer: the map comes back as raw elevation tiles, with no basemap and no lines. Removing the terrain frees them, and it must happen at `style.load`, before the first draw; until the elevation tiles are back the map is flat with the centre at height 0, and then the camera is where it was. The state, the style and the paint values are all right meanwhile, so the browser check compares pixels.

MapLibre does **not** restore a custom layer. It runs the same recovery when its worker pool restarts, but with the context alive, so a layer's `remove` can get a live context or a lost one. The placer treats both alike: `remove`, then a fresh `add` at the next style load.

The WebGL probe releases its own context at once, so opening and closing viewers does not use up the browser's limit.

## The interface

Plain DOM: a rail (map layers, 2D/3D, fit, compass, zoom, full screen, help), a dock (profile or scrub bar, flyover buttons) and a route card. MapLibre's `NavigationControl` is not used. `controls: false` draws none of it; status messages are still shown.

**Layout** follows the viewer's own box (container queries), not the window, so a viewer needs a height of its own.

- In a box under 500 px high (590 px with a mouse, whose zoom buttons make the rail longer) the rail wraps into columns of four, and under 320 px of three, so it stays clear of the dock.
- The credits and the dock are one bottom stack, so long credits push the dock instead of covering it.
- `fit` leaves the route clear of the interface by measuring it (`ui/coverage.ts`). In a short, wide box the card is counted as a side strip rather than a top band.

**Route card.** `describeCard` reads the title and four `stats` and nothing else, so `duration_s`, `times` and `startedAt` cannot reach the page. The title is set as text.

**Help.**

- It is not a `<dialog>` with `showModal()`: the top layer is the whole window, so it would leave a small embed's box and could not sit above the credits line.
- The rest of the viewer is `inert` while it is open (with a `focusin` guard for browsers without `inert`); the credits line stays live.
- A press on the dim part closes it on `click`, not `pointerdown`, or the browser would undo the focus given back to «?».
- It takes wheel and touch input so the host's page does not scroll. Opening it changes nothing in the viewer.

**Keys** (`ui/shortcuts.ts`).

- The listener is on the viewer's element, never on the page.
- A shortcut clicks the button that does the same thing, so both run the same code.
- They avoid MapLibre's own keys, with one case that is handled: on Nordic layouts `?` is Shift and the `+` key, which MapLibre zooms on. `?` has a capture-phase listener that stops the event only when it opens the help.

**Full screen** (`ui/fullscreen.ts`).

- The viewer's own element goes full screen, so nothing moves in the DOM and theme variables still apply.
- The button's state is read from `fullscreenchange`, never set on the press, so an exit by the browser is seen.
- Without the API, or when a request is refused, a CSS fallback fills the window and locks the page's scrolling. A counter per document restores the page when the last viewer leaves.
- The key is `E`, because `F` is "show the whole route". The button is never disabled: a viewer in the fallback must be leavable.

**Strings.** Norwegian is the default. `basemap_<id>` keys are named after the basemap id because the ids are the host's data.

## The flyover

**One clock, one loop.** Progress is metres along the route in one `Clock`. The profile, the marker, the walked line and the camera all read it, so they cannot drift apart.

- The route takes `clamp(km × 16 s, 60 s, 300 s)` at 1×.
- A frame's time step is capped at 100 ms, so a stall never becomes a leap.
- A frame MapLibre refuses is skipped. Five failures in a row pause the flyover.

**The camera rig is computed once per route** (`buildRig`): points every 10 m (at most about 20 000), each with a heading that is the circular mean over 200 m (1000 m for a drive) and never looks across a gap.

**Course is not heading.** The camera's heading is smoothed, and can be tens of degrees off the line at the ends and in bends. What stands on the line uses `course`: the chord from 25 m behind to 25 m ahead on the same segment, with no filter and no memory, so pause and seek give the same value.

**Presets are data** (`core/presets.ts`, asserted by tests).

| Preset | Back | Above | Clearance | Heading window | Grows with speed | 2D zoom |
|---|---:|---:|---:|---:|---|---:|
| foot (walk, run, bike, ski, other, unknown) | 350 m | 180 m | 30 m | 200 m | no | 15 |
| drive (drive, transit) | 900 m | 450 m | 60 m | 1000 m | yes | 12.5 |

The drive camera pulls back above 100 m/s over the ground, by `min(3, sqrt(v / 100))`: at hundreds of metres a second a low camera asks for more tiles than the network gives.

**Never under the ground.** The camera is lifted until it sees the target over the terrain, and that wish is low-pass filtered. Only the floor (ground under the camera plus clearance) is applied after filtering, so no filter can put it in a hill. Filters are time-based, and height rises faster than it falls.

**A terrain height of 0 is not trusted.** For a tile that has not loaded, `queryTerrainElevation` answers a coarse parent height or `0`, not `null`. A `0` is believed only where the route's or the profile's height there is within 5 m of sea level (`SEA_LEVEL_M`); otherwise the route's height, the profile's or the last known one is used.

**Gaps are cuts.** A gap has no length. The map fades out, the camera jumps and the map fades in. The camera never flies across a gap.

**The walked line is rebuilt about 4 times a second,** not drawn as a `line-gradient` updated every frame, which costs far more in rendering ([performance.md](performance.md#progress-line)).

### Touching the map lets go of the camera

A move the user makes does not pause the flyover: the playhead and marker go on and the camera is left alone until the user asks for it back, with no timer.

- MapLibre raises `movestart` for the flyover's own `jumpTo` too. Only a user's move has an `originalEvent`.
- A single wheel notch has none either, so `wheel` is also heard on the canvas container.
- The compass and `fitRoute()` count as the user's moves.
- A cut while detached makes no fade and no `cut` event: the camera does not jump.
- A profile drag on a detached, playing flyover does not pause it, since the `play()` at the lift would bring the camera back.

**«Følg» blends, it does not ease.** The playhead is not held, so an `easeTo` to where the rig is now would end behind it and jump. The user's camera is read on the first blend frame (an ease may still be running at the press) and mixed into each frame's rig camera over about 800 ms (`flyover/cameraBlend.ts`). `play()` does ease, with the playhead held, when the camera is not on the rig.

### A zoom while the camera follows

It changes the follow distance (`zoomOffset`) and does not let go.

- `movestart` comes before MapLibre knows what kind of move it is, so it is only pending: a drag, rotate or tilt detaches, a zoom does not.
- While the gesture lasts the flyover calls no `jumpTo` (it would stop the gesture's ease). At `zoomend` the camera blends back to the rig at the new distance.
- In 3D a level is a factor of two on `back_m` and `above_m`, not on `clearance_m`; in 2D it is added to `zoom2d`.
- The rail's zoom buttons never reach the map while following (`MapViewer.interceptZoom`).

### North up in 2D

The 2D camera turns with the route, or keeps north up (`setNorthUp`). The turn is a weight that moves with time, apart from the playhead. The heading is unwrapped to one continuous number while turning: picking the short way every frame would flip the map when the heading crosses due south. In 3D the compass stays a plain user move.

## Markers, cursor and the host's own layers

**A host's element marker uses MapLibre's `Marker`,** not a layer: a host can draw anything in an element, and `Marker` already lies flat on a tilted map, places at subpixel positions and dims behind terrain.

- **Frame order matters.** `frame()` requests the next frame first, so its callback runs before the map's draw. Requested at the end, the map draws the previous camera and the marker leads the line.
- **`drawNow` calls `map.redraw()`** after a frame that moved the camera, while an element marker is set. Without it, a settled scene can draw a frame late.
- **One `Marker` per element** (a `WeakMap`), because MapLibre puts two listeners on the element for good.
- The element is the host's: `release()` restores its classes and styles.

**A 3D marker is a custom map layer** drawn in the map's own pass, so the terrain hides it as it hides the map; a second canvas could not share the depth buffer. kart3d ships no model, light, size rule or lean: it gives the host a pose.

- The matrix is composed in doubles and made `Float32` at the end, or a marker at high zoom shakes. Mercator only.
- The pose is made at every draw, from that draw's matrix, so it never lags the camera.
- In 3D `render` is not called while the terrain under the marker is unknown.
- A throw from the host's `add` or `render` drops the layer (in a microtask: it cannot be removed during the map's draw) and the round marker returns.
- `antialias` is a WebGL context attribute, so it is fixed at creation.

**The cursor is a passive layer of its own** (`core/cursor.ts`). `seek` moves the camera, so a host's graph needs a marker that nothing else knows about. It is found on the same rig as the flyover, so a distance gives the same place as the position marker. A coordinate further than 200 m from the route clears it rather than leaving a stale one.

## The elevation profile

**It is the timeline,** one `role="slider"` with two faces: a canvas graph, or a slim scrub bar while the graph is hidden, loading or unavailable. There is always exactly one slider, so seeking never depends on the heights.

- The canvas height is reserved while loading, so the opening fit stays right.
- The canvas never parses a colour string (a host's may be `oklch()`), so the fade is drawn in bands with `globalAlpha`.
- **One height source,** never a mix, which would show steps: the route's `ele` if every point has one and they are not all equal, else the terrain. One fixed value on three or more points is not a measurement.
- **Terrain tiles are fetched only on demand:** the built-in profile, `getProfile()` or a `profile` listener.
- **The sampler reads z12** (about 10 m a pixel at 59° N) and steps down until a route needs at most 30 tiles. z13 would roughly double the tiles for detail the graph cannot show ([figures](performance.md#terrain-tiles-for-a-route)).
- Tiles are decoded with `colorSpaceConversion: 'none'` and `premultiplyAlpha: 'none'`, so colour management cannot change a height.

`ViewerState` in the base entry has no flyover. `RouteViewerState` adds it, and `MapViewer` imports the type only, so `kart3d` loads no flyover code.

## Hosting

The element needs a size, and the viewer runs only in a browser. What a strict Content Security Policy needs is in [hosting.md](hosting.md).

- **The engine is loaded with a dynamic `import()`,** which keeps it off the server.
- **MapLibre's worker is the host's job.** MapLibre 6 computes the worker's address at run time, so Vite neither pre-bundles nor emits it, in dev and in build. A library cannot use a `?url` import for it. The host calls `setWorkerUrl` ([how](hosting.md#maplibres-worker)); the demo does in `demo/src/main.ts`.
- `maplibre-gl` 6 has no default export.
- **GPX over 2 MiB** is parsed in a module worker created with `new URL(..., import.meta.url)`, which Vite bundles. If it cannot start, the main thread does the same work.

## The Vue component

- **A `defineComponent` in a `.ts` file, not a `.vue` file:** an SFC would need Vue's compiler in the library build, for one `<div>` and a few watchers.
- **SSR-safe by construction:** the engine is imported inside `onMounted`.
- **Props are one way.** Only `route`, `basemap`, `mode`, `theme`, `marker` and `cursor` are followed; the rest are read once. `theme` is applied after the render ([why](hosting.md#following-a-sites-theme-switch)).
- **The route is unwrapped with `toRaw`,** so `getRoute()` returns the plain object.
- Props are read when the engine arrives, not at mount, and an unmounted component makes nothing.

`defineKart3dViewer(loadEngine)` is the test seam and is not exported.

## kart3d prepare

**One implementation.** The command uses the browser's parser, geometry, ascent rule and sampler. Only fetching and decoding a tile is Node's own, through the same injected `fetchTile`, which is where a local terrain file would plug in. It imports no DOM, MapLibre or viewer (tested).

**Output** is a clean `RouteDocument` with `eleSource: 'terrain'`. Times, waypoints, device data and the file's own `<ele>` are dropped: the terrain is the source of the heights, and the rest is personal.

**Failure is all or nothing.** If a tile cannot be had after two retries, it prints no route and exits 2, because a half-measured ascent is a wrong one.

**Bounded and polite,** since the terrain host states no limit and no SLA: a plain `User-Agent`, each tile once, six at a time, limited retries with a random spread, at most 100 tiles, size caps on body and image, and a deadline for the whole run. `--terrain-url` is **not** restricted; that is the caller's choice and is documented.

### How the ascent is computed

Terrain heights are sampled every **20 m**, and only changes of **3 m** or more count, measured from the last height that counted.

- Adding every small change counts roughness as climbing: a track a few metres off its path, over a road cut or a ditch, steps up and down. The two causes were not measured separately.
- 20 m is about two pixels of a z12 tile: closer samples only interpolate, and longer steps cut hairpins and short climbs off.
- A real slow climb still counts in full. The price is undercounting by up to one threshold where a climb ends.
- The numbers are a choice. On the synthetic 5 km walk (2026-12-05, z12 and z14, spacings 5 to 40 m) the ascent was 173 to 201 m with the 3 m threshold, and 208 to 261 m with none, growing as the spacing fell. `scripts/prepare-real.mjs` prints the table.

### The WebP decoder

`@jsquash/webp` (libwebp as WebAssembly), not `sharp`.

- A native decoder would add about 18 MB and a fragile install to every host that wants only the map. The WASM one is under 1 MB and needs no binary.
- It is a plain dependency imported only by the command; an optional one would be installed anyway.
- Mapterhorn's tiles are lossless WebP, and decoding is bit-exact against Chrome on four real tiles (`test/cli/webp.test.ts`).
- **It is pinned to an exact version,** because the output depends on that exactness and it has a single maintainer. After an update, run `npm test`.

## Tests and checks

- `npm test` (Vitest). The global setup builds `dist/` only when it is missing or stale, and swaps it in whole, so a running demo never sees it half empty.
- `npm run typecheck` checks everything, and `src/core` again without the DOM library.
- `npm --prefix demo run verify` runs the built demo in headless Chrome: what only a real map, a real GPU and real input can show. It needs the network, and screenshots never go in the repository. `demo/scripts/verify.mjs` is the runner; each numbered run is a file in `demo/scripts/verify/`, started in a process of its own, and what they share is in `demo/scripts/verify/lib/` ([how to run one](../CONTRIBUTING.md#browser-checks)).

## Demo

`demo/` uses the library as a host would: through `exports` to `dist/`, with `resolve.dedupe` so that `setWorkerUrl` reaches the same MapLibre. The app bar sits above the viewer, not on it, so the library needs no button API.

- A plugin in `demo/vite.config.ts` reloads when `dist/` is swapped. Vite's watcher reports a replaced folder as a folder only, and would serve the old modules.
- The demo remembers the theme in `localStorage`; the library stores nothing.
- It opens on Besseggen (`demo/src/besseggen.gpx`), a trail from Kartverket's open data ([data-sources.md](data-sources.md)). The file has no heights, so they come from the terrain tiles. The browser checks answer its address with the synthetic walk from `test/fixtures/`.
- Real tracks stay out of the repository (`.gitignore`); that trail is the one exception, being public map data.

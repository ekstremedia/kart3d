# kart3d

A toolkit for 3D maps on the web, on top of [MapLibre GL JS](https://maplibre.org/). It shows a route on real terrain with Kartverket's Norwegian maps draped over it, and flies a camera along the route. MapLibre does all the drawing; kart3d decides what to show, keeps an honest state, and adds a small interface that you can restyle or replace.

- **Routes on real terrain.** Kartverket's topographic maps (Kart, Turkart, Gråtone) over Mapterhorn's elevation model, with a 2D/3D switch, credits and a state that never lies about what is on screen.
- **A flyover.** One camera path along the route: speeds, pause and play, look around while it flies and a «Følg» button to bring the camera back, gaps in the route as cuts, an elevation profile that doubles as the timeline.
- **A GPX parser** that runs in a worker for big files.
- **A Vue 3 component**, and **a command**, `kart3d prepare`, that gives a route honest heights from the terrain on a server.
- **A demo app** (`demo/`) that opens on the map, and a GPX file can be opened or dropped on; see Development below.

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
- **The props are one way.** `route`, `basemap`, `mode` and `theme` update the viewer when they change (`theme` is how your own theme switch reaches it); the others are read once, when the viewer is made (give the component a new `:key` to make a new one). The viewer can change its own mode and basemap with its rail, and the props do not follow. To force a state, call the exposed `viewer`: `const map = ref<Kart3dViewerInstance>(); map.value?.viewer?.play()` (null until `ready`).
- **Server rendering is safe.** The component renders a plain `<div>` on the server and loads the engine in `onMounted`, so nothing touches `window` or MapLibre during a server render. A server render with `vue/server-renderer` is in the tests, and the component was run in a Vite app in a browser. **Not tried:** a real Nuxt app or an Inertia app with SSR; test it in yours.
- All props, events and the exposed viewer are in [`docs/api.md`](docs/api.md#the-vue-component).
- **A site with a strict Content Security Policy, its own theme switch, its own words and a rule against showing times** should read [`docs/hosting.md`](docs/hosting.md): the smallest policy that runs, what a tile request sends as Referer, and how to theme and translate the viewer.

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

`segments` is a list: a gap between two segments is a gap, never a straight line, and the flyover cuts across it. `activity` (`'walk'`, `'bike'`, `'drive'` ...) chooses the flyover's camera; a GPX file does not say what kind of trip it was, so set it yourself. The viewer draws and flies `segments`, and shows `title` and the `stats` you supply (`distance_m`, `ascent_m`, `descent_m`, `max_alt_m`) in a small card (an ascent, descent or highest point you leave out is taken from the elevation profile once the viewer has one; a figure you give is shown as given); `duration_s`, `times`, `startedAt`, `points` and `eleSource` are validated and carried for your own page, and are never shown. `parseGpx(text)` makes a route from GPX (it ignores extensions and refuses files over 20 MiB; check `file.size` before `file.text()`, and use `parseGpxInWorker` for big files). A route is validated when it is set, and a bad one throws a `RouteError` that names the point. Every field and error code is in [`docs/api.md`](docs/api.md#routes-and-gpx).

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

`play()`, `pause()`, `stop()`, `seek(metres)`, `follow()` and `setSpeed(0.5 | 1 | 2 | 4 | 8)` drive the flyover. It is one camera path, so the walked line, the marker and the elevation profile follow the same clock. A move the visitor makes on the map during the flyover (a drag, a rotate or tilt, «Vis hele ruta», the compass in 3D) does not stop it: the camera is let go (`following` is `false` in the state), the flyover plays on, and `follow()` (the «Følg» button, key `C`) brings the camera back to it. A zoom (the wheel, a pinch, a double click or tap, the keys, the zoom buttons) while the camera follows does not let go: it changes how far behind the marker the camera rides (`setFollowZoom(offset)`, `getState().flyover.zoomOffset`, with a reset button in the rail), and lasts until it is reset. In 2D the map turns with the route; `setNorthUp(true)` (the compass, while a 2D flyover plays) keeps north up while the camera still follows the marker, and `setNorthUp(false)` turns the map with the route again. `viewer.on('progress', ...)` gives `progress_m`, `fraction`, position, the camera's `heading` and the line's `course`, `'cut'` fires when a gap in the route is crossed, `'profile'` when the elevation profile is ready (`getProfile()` for the data).

**For a page that has its own interface around the viewer** (each is in [docs/api.md](docs/api.md)):

- `setMarker({ element })` puts an element of yours (an arrow, a picture) at the playhead in place of the round marker, lying on the ground and turned to the direction of the line under it (the `course` of the `frame` event, also parked at the start and the end); `setMarker(null)` gives the round one back. `setMarker({ layer })` instead gives a 3D thing of yours (you draw it with WebGL in `render`, from a pose with a model matrix, the size of a pixel, the ground around it and the course) at the playhead, standing on the terrain and hidden by ridges; kart3d ships no model. See [A 3D marker of your own](docs/api.md#a-3d-marker-of-your-own); the `antialias` option smooths its edges.
- `setCursor({ distance })` or `setCursor([lon, lat])` shows a second, differently coloured marker on the route and a tick on the elevation profile for a place your own graph points at, and never moves the camera or the playhead; `setCursor(null)` removes it. A `[lon, lat]` snaps to the nearest place on the route (a route that passes near itself: send a distance), and one further than 200 m away clears the cursor.
- **A host with its own live data** (a moving position, a trail, its own pins and 3D model) makes a map viewer and draws on its MapLibre map itself: `getMap()` hands the map out (an escape hatch, whose stability is MapLibre's), `onStyleLoad` is called whenever the style is there, and again after a restored graphics context, which is where your layers go on, `poseAt(matrix, { position, course })` makes the pose a 3D model of yours needs from your own custom layer's `render`, `hostCamera: true` leaves the camera to you, and `onContextChange` tells a lost context and its restore. See [The map for a host that draws its own layers](docs/api.md#the-map-for-a-host-that-draws-its-own-layers).
- `setTheme('auto' | 'light' | 'dark')` and your `--kart3d-*` variables set the look. In dark every basemap is dimmed; a basemap you add that is already dark says `keepInDark: true` in its source and is left alone.
- Full screen is the rail's button or the `E` key (`fullscreen: false` leaves it out); [docs/hosting.md](docs/hosting.md) says what the page around the viewer must allow.

**The built-in controls** are made for a phone first and follow the size of the viewer's own box, not the window:

- **A rail** at the top, on the right: map layers (a list, where there is more than one basemap), one 2D/3D toggle, «Vis hele ruta» (route viewers only), a compass, with a mouse (a fine pointer or hover) zoom in and out, full screen, and «?» last. The compass needle shows the bearing all the time, also during a flyover; a press turns north up and keeps the tilt. While a 2D flyover plays and the camera follows the marker, a press instead keeps north up (the button is pressed) and the camera goes on following the marker; another press lets the map turn with the route again. After a zoom made while the flyover follows, a reset button comes last in the rail (on a touch screen too) and puts the camera distance back. **Full screen** (the button before «?», or the `E` key) makes the viewer's own box, with its whole interface, fill the screen; a second press, Escape or the browser's own control leaves it, and the button follows what the browser really did. Where the browser has no element full screen (iPhone Safari, Safari before 16.4, an iframe without `allowfullscreen`) the same button fills the window with CSS instead, and the page behind it does not scroll. What a host must allow is in [Hosting](docs/hosting.md#full-screen); `fullscreen: false` leaves the button out. In a short box (under about 500 px high, or 590 where the mouse's zoom buttons make the rail longer) the rail wraps into a second column before it could reach the controls below.
- **Help** («?», or the `?` key): a modal sheet inside the viewer's own box (a bottom sheet in a narrow box, a centred panel in a wide one, scrollable, resting above the credits line, which stays on screen). It explains the gestures (the group that fits the device first: touch where a finger is the main input, otherwise the mouse), the flyover, the elevation profile, the view buttons, a legend of the route line, the part already flown, start, end and the position dot (each next to a swatch in the colour drawn on the map in the current theme, your `--kart3d-route` and `--kart3d-walked` included), the keyboard (left out on a device with no keyboard to speak of: no mouse, trackpad or hover, such as a phone) and the map data as links. What it says is read when it opens: a profile with no data, or a route viewer with no route yet, is left out, and the map data follow the basemap. Focus moves in and stays in, and the rest of the viewer (the rail, the dock, the map) is inert while it is open, but the credits line stays live; Escape, the close button and a press outside close it and focus goes back to «?». A wheel or a finger on the dim part does not scroll your page. Opening it never changes the flyover. Every word is a `Strings` key (`help…`, `key…`).
- **A route card** at the top left (route viewers only): the route's title and the totals you supplied in `route.stats` (an ascent, descent or highest point you did not give comes from the elevation profile once there is one), each with an icon: distance, ascent, descent and highest point, in whole metres or kilometres with the language's decimal separator («5,0 km», «173 m»). Without `stats.distance_m` the distance is the length along the drawn route. A missing or negative figure is left out, a long title is cut with an ellipsis (whole in its tooltip), and the duration, times and start are never shown. A route with no title and no figure has no card.
- **A dock** at the bottom (route viewers only): the elevation profile, and under it play/pause, stop, how far along you are («0,4 km / 5,0 km»: metres along the route over its length, never a time), the speed (a list of 0.5×, 1×, 2×, 4×, 8×) and a button that shows or hides the profile. The profile is a filled graph with the part behind the playhead tinted, a dot on the curve at the playhead's height, and the lowest and highest heights labelled; press or drag on it to seek, and a small readout gives the distance and height under your finger or (with a mouse) pointer. It starts shown, except in a viewer lower than 420 px, and `profile: false` starts it hidden. Hidden, while its heights load or when they cannot be had, a slim scrub bar stands in with the same keys and drag, so seeking never goes away. Zoom, compass and «Vis hele ruta» pressed during playback let go of the camera and the flyover plays on under your view, and a «Følg» button above the dock brings the camera back to it.
- **A status line** for «terrain unavailable» and the like, and the credits at the very bottom.

**Keyboard shortcuts** work only while focus is inside the viewer (on the map or on a control in it): never from the page, never with Ctrl, Meta or Alt held, never during an input-method composition, never while a text field, a list or the help has the key. Each one presses the button that does the same thing, so it works only where that button is there and enabled. None of them is a key MapLibre's own keyboard handler uses (the arrow keys, `+`, `-`, `=`, and Shift with the arrows, which still move, zoom, turn and (in 3D) tilt the map, while the map itself has focus). One case is shared: on a Nordic layout (nb, sv, da) `?` is Shift and the `+` key, which MapLibre zooms on, so there the `?` press that opens the help is kept from the map (it does not also zoom).

| Key | What it does |
|---|---|
| Space | Play and pause, only while the map itself has focus (on a button, Space presses that button) |
| K | Play and pause |
| S | Stop, back to the start |
| C | «Følg»: bring the camera back to the flyover (while the button shows) |
| F | Show the whole route |
| 3 | Switch between 2D and 3D |
| H | Show or hide the elevation profile |
| L | Open the map layers list (where there is more than one basemap) |
| E | Full screen on or off (F is «show the whole route») |
| `,` and `.` | Slower and faster, one step along 0.5×, 1×, 2×, 4×, 8× |
| `?` | Open the help |
| Esc | Close the open list or the help, otherwise leave the CSS full screen |

Play, stop and the speed keys need a route viewer with a route; F is a route viewer's; H needs the profile's button to be there; E needs the full-screen button (the `fullscreen` option is not off). A plain map viewer has only 3, L, E and `?`.

On a touch screen every target is at least 44 × 44 px, and there are no zoom buttons: pinching zooms. The lists close on a choice, on Escape (the focus goes back to the button) and on a press outside; the arrow keys move in them. The surfaces are translucent with a blur, and solid for a visitor who asks for reduced transparency (or in a browser without `backdrop-filter`). Motion is off under reduced motion. The overlay never blocks a map gesture outside its buttons. «Vis hele ruta» and the opening view put the route in the part of the map the controls do not cover.

**Headless mode:** pass `controls: false` for none of this (no rail, no dock, no route card, no zoom or compass), and draw your own from `viewer.getState()`, `getFlyover()`, `getProfile()` and the events. Credits and the status messages («terrain unavailable») stay: they are not part of `controls`.

```ts
const viewer = createRouteViewer(el, { route, controls: false });
const off = viewer.on('state', (s) => {
  const f = s.flyover;                 // discrete: re-render only when it changes
  playButton.textContent = f?.playing ? 'Pause' : 'Play';
  followButton.hidden = !(f?.playing && !f.following);
});
viewer.on('progress', (p) => { timeLabel.textContent = `${(p.progress_m / 1000).toFixed(1)} km`; }); // about 10 Hz
playButton.onclick = () => (viewer.getState().flyover?.playing ? viewer.pause() : viewer.play());
followButton.onclick = () => viewer.follow();
speedSelect.onchange = () => viewer.setSpeed(Number(speedSelect.value) as 0.5 | 1 | 2 | 4 | 8);
const offProfile = viewer.on('profile', ({ status, data }) => drawMyProfile(status, data)); // asking for it starts the terrain fetch
// ... later: offProfile(); off(); viewer.destroy();
```

**Strings.** The interface is Norwegian by default (`nb`); `en` ships too. Pass `strings: { ...en }` or a few keys: `strings: { play: 'Spill', basemap_topo: 'Kart' }`. A label for a basemap you add is `basemap_<id>`.

**Theming.** `theme: 'auto' | 'light' | 'dark'` (default `'auto'`, which follows the visitor's system setting) and `viewer.setTheme(theme)` switch the interface and the map between a light and a dark look; your page owns the switch, the library draws none. Set CSS variables on the map element or any ancestor to use your own colours (`oklch()` and `color-mix()` work): `--kart3d-accent`, `--kart3d-bg`, `--kart3d-fg`, `--kart3d-route`, `--kart3d-radius`, `--kart3d-font` and the rest win in both themes (the full list with light and dark defaults is in [`docs/api.md`](docs/api.md#theming)). `--kart3d-fade` is the colour of the fade over a cut where the flyover jumps a gap in the route.

## Data sources and credits

| What | From | Terms |
|---|---|---|
| Basemaps (Kart, Turkart, Gråtone) | Kartverket's cache | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit **«© Kartverket»**, linked to https://www.kartverket.no/. Detailed levels are Geovekst data: may be shown as served; **copying needs separate permission, so no archive and no offline copy.** |
| Terrain | Mapterhorn (https://tiles.mapterhorn.com), built on Kartverket's 1 m terrain model | Source data [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit **«Terreng: Mapterhorn, © Kartverket»** (English: «Terrain: ...»). **No SLA and no stated limit.** |

The viewer draws both credits on every view, also in 2D. A host that shows them itself (MapLibre's `AttributionControl` on `getMap()`, say) passes `credits: false` to leave kart3d's own line out; the help's map data still list them. If you show a route without the viewer (a thumbnail, a print), credit them yourself. Owners, links, licences, limits and the date checked are in [`docs/data-sources.md`](docs/data-sources.md).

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

Layout, decisions and hosting notes are in [`docs/architecture.md`](docs/architecture.md). GPX files are ignored by git everywhere except `test/fixtures/`, which holds synthetic files only: never commit a real activity track.

The demo is a Vite app in `demo/` that opens on the map. «Åpne rute» in its bar opens a dialog with a file picker, the example route and the trip type; you can also drop a GPX file anywhere on the page. The file is read in the browser and not uploaded. Its bar has a theme switch (Auto, Lys, Mørk, remembered by the demo; `?theme=dark` or `?theme=light` forces one for a visit), and `?controls=0` and `?hud=1` (frame times, see `docs/performance.md`) work as before. `?marker=arrow` puts an arrow element of the page's own on the route in place of the round marker (`&markerStart=1` shows it at the start, `&markerTurn=0` leaves the turning to the page), see [A marker of your own](docs/api.md#a-marker-of-your-own). `?marker=layer` puts a plain shaded 3D arrow, drawn by the page in the map's own WebGL pass, there instead (`&antialias=1` smooths its edges), see [A 3D marker of your own](docs/api.md#a-3d-marker-of-your-own). `DEMO_STRICT=1` makes the demo's preview server (`vite preview`) send a strict Content-Security-Policy and a no-referrer meta, for the checks in `docs/hosting.md`; it is off by default.

To work on the library with the demo open, keep a dev server running and rebuild the library as you go; the page reloads itself and shows the new build, with no restart and no `--force`:

```sh
npm run build                                           # once, the demo reads dist/
npm --prefix demo run dev -- --port 4323 --strictPort   # http://localhost:4323/kart3d/
npm run build                                           # after each change to src/
```

(Vite 8 refuses a second dev server for the same project; `--bypass-lock` starts one anyway on its own port.)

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

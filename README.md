# kart3d

Routes on real 3D terrain with Kartverket's Norwegian maps, on top of [MapLibre GL JS](https://maplibre.org/): a flyover along the route and an elevation profile, for plain JavaScript or Vue 3.

<p>
  <img src="https://raw.githubusercontent.com/ekstremedia/kart3d/main/docs/images/besseggen-desktop.jpg" alt="The Besseggen trail on 3D terrain in the light theme, with the route card, the map controls and the elevation profile" width="68%">
  <img src="https://raw.githubusercontent.com/ekstremedia/kart3d/main/docs/images/besseggen-phone-dark.jpg" alt="The same trail on a phone in the dark theme" width="19%">
</p>

**[Try the live demo](https://ekstremedia.github.io/kart3d/).** You can open or drop a GPX file there; it is read in your browser and not uploaded.

## Install

```sh
npm i kart3d maplibre-gl
```

- `kart3d` is the map without a route (`createMapViewer`), `kart3d/route` adds routes, the flyover, the profile and a GPX parser, `kart3d/vue` is the component, and `kart3d/style.css` styles the interface.
- `maplibre-gl` (`^6.21`) is a peer dependency. `vue` (`^3.3`) is an optional one, for `kart3d/vue` only.
- Node 22.12 or later, for your build and the command. A server that only runs the command can leave MapLibre out with `npm i kart3d --omit=peer`.

## Quick start

The viewer runs in the browser only. These examples use Vite, where MapLibre has to be told where its worker is, or the map stays empty ([other setups](https://github.com/ekstremedia/kart3d/blob/main/docs/hosting.md#maplibres-worker)).

```js
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';

// Loaded lazily, so that MapLibre stays out of your main bundle.
const maplibregl = await import('maplibre-gl');
const { default: workerUrl } = await import('maplibre-gl/dist/maplibre-gl-worker.mjs?url');
maplibregl.setWorkerUrl(workerUrl);
const { createRouteViewer, parseGpx, en } = await import('kart3d/route');

const gpx = await (await fetch('/walk.gpx')).text();
// The element needs a size, for example `height: 100vh`.
const viewer = createRouteViewer(document.getElementById('map'), {
  route: parseGpx(gpx),
  strings: en, // without this the interface is Norwegian
});
```

The viewer opens still, in 3D, on the whole route. `viewer.play()` flies the camera along it, `setRoute`, `setMode` and `setBasemap` change what it shows, and `destroy()` removes everything.

## Vue 3

```vue
<script setup>
import { onMounted, shallowRef } from 'vue';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Kart3dViewer } from 'kart3d/vue';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';

maplibregl.setWorkerUrl(workerUrl);

// shallowRef: a ref would make every point of the route reactive for nothing.
const route = shallowRef(null);
onMounted(() => fetch('/route.json').then((r) => r.json()).then((json) => (route.value = json)));
</script>

<template>
  <Kart3dViewer :route="route" :height="480" />
</template>
```

`route.json` is a route document, such as the command below writes. The component needs a height. It is written to be safe to render on a server, but that is not tried in a real Nuxt or Inertia app; keep the MapLibre lines in [code that only runs in the browser](https://github.com/ekstremedia/kart3d/blob/main/docs/hosting.md#maplibres-worker).

## Prepare a route on a server

```sh
npx kart3d prepare walk.gpx --trim-start 200 --trim-end 150 > route.json
```

It reads the terrain height under each point and writes the route with its length, ascent, descent and highest point. Times, waypoints and device data (heart rate, cadence) are dropped, and the two trims hide where the track begins and ends.

## Documentation

- [API reference](https://github.com/ekstremedia/kart3d/blob/main/docs/api.md): options, methods and events, the Vue component, the built-in controls and keys, theming, languages, the route format and the command.
- [Hosting](https://github.com/ekstremedia/kart3d/blob/main/docs/hosting.md): Content Security Policy, privacy, your own theme switch and translations, full screen, MapLibre's worker.
- [Architecture and design notes](https://github.com/ekstremedia/kart3d/blob/main/docs/architecture.md), [changelog](https://github.com/ekstremedia/kart3d/blob/main/CHANGELOG.md), [contributing](https://github.com/ekstremedia/kart3d/blob/main/CONTRIBUTING.md) and [security](https://github.com/ekstremedia/kart3d/blob/main/SECURITY.md).

## Map data and credits

The viewer draws both credits on every view:

- **Basemaps:** [© Kartverket](https://www.kartverket.no/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The detailed levels may be shown as served; copying them needs separate permission, so no archive and no offline copy.
- **Terrain:** [Mapterhorn](https://mapterhorn.com/attribution), © Kartverket, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

If you turn the line off (`credits: false`) or show a route without the viewer (a thumbnail, a print), credit both yourself. Other tiles go in the `sources` option. Terms and limits are in [data sources](https://github.com/ekstremedia/kart3d/blob/main/docs/data-sources.md).

## Known limits

- An early 0.x release: the API may change before 1.0, so pin the version you use.
- Made for Norway: the basemaps are Kartverket's. Elsewhere you need your own `sources` and their credits.
- The terrain host has no SLA. If it goes away, the viewer drops to 2D with a message and `kart3d prepare` exits with code 2.
- Kartverket's labels are part of the map image and smear at steep pitch, above about 70 degrees.
- A flyover is heavy on the network: about 40 MiB for 5 km, and over 100 MiB for the first minute of a 60 km drive ([measured](https://github.com/ekstremedia/kart3d/blob/main/docs/performance.md) on a desktop, at what is now 2× speed).
- Not yet measured on a real phone: frame rate, touch gestures during a flyover and scrubbing with a finger ([checklist](https://github.com/ekstremedia/kart3d/blob/main/docs/manual-test.md)).
- It needs a browser with WebGL. There is no offline use and no route planning.
- Not yet: an own terrain file for a bounded area, video export, pins and photos on the route, a live position, area layers, drawing.

## Licence

MIT, see [LICENSE](https://github.com/ekstremedia/kart3d/blob/main/LICENSE). The map and terrain data have their own licences, listed above.

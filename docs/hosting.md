# Hosting kart3d on a site with a strict policy

What a site needs to run the viewer under a strict Content Security Policy, to keep a visitor's address away from the tile hosts, to follow its own theme switch and its own colour tokens, to speak its own languages, and to be sure no time of day or duration appears.

The numbers here come from the browser checks (`demo/scripts/verify.mjs`, one file per run in `demo/scripts/verify/`) on the built demo in headless Chrome 159 on macOS (runs 18 and 19, and the same checks run with `DEMO_STRICT=1`; see [How this was measured](#how-this-was-measured), which also says exactly what those runs cover). A statement that is read from MapLibre's code, or was tried once by hand and is not a check, says so where it is made («read in the code», «tried once by hand»), and what was not measured at all is listed at the end.

## Load it in the browser, never on the server

The Vue component renders a plain `<div>` on the server and starts nothing; the engine (`kart3d/route` and `maplibre-gl`) is loaded by a dynamic `import()` in the browser. Importing any entry on a server is safe too (`test/build/importSideEffects.test.ts` imports every module of the built package in plain Node with no `window`). What a host adds is keeping MapLibre out of its main bundle, and out of every page that has no map:

```vue
<!-- TripMap.vue: everything that needs the browser is here -->
<script setup lang="ts">
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'; // Vite: the URL of a file of your own origin
import { Kart3dViewer } from 'kart3d/vue';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';

maplibregl.setWorkerUrl(workerUrl); // before the first viewer; see "MapLibre's worker" below
</script>

<template><Kart3dViewer /></template> <!-- the props you give <TripMap> fall through to it -->
```

```vue
<!-- the page: nothing of the map is loaded until the browser mounts it (both snippets are sketches) -->
<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref } from 'vue';
import type { Strings } from 'kart3d';
import type { RouteDocument } from 'kart3d/route';

defineProps<{ route: RouteDocument; theme: 'light' | 'dark' | 'auto'; strings: Strings }>();
const TripMap = defineAsyncComponent(() => import('./TripMap.vue'));
const mounted = ref(false);
onMounted(() => (mounted.value = true));
</script>

<template><TripMap v-if="mounted" :route="route" :theme="theme" :strings="strings" :height="480" /></template>
```

The worker file must come from your own origin: that is what the policy below allows (and why `setWorkerUrl` is called with the `?url` of a file your build emits).

### MapLibre's worker

**With Vite, tell MapLibre where its worker is**, in the dev server and in a build. MapLibre 6 finds its worker by a URL it computes at run time, which Vite neither pre-bundles nor emits: without help the map stays empty with `Worker failed to load`. Set the URL once, before the first viewer, in the same lazy code that loads the engine, so that MapLibre stays out of your main bundle:

```ts
const maplibregl = await import('maplibre-gl');
const { default: workerUrl } = await import('maplibre-gl/dist/maplibre-gl-worker.mjs?url');
maplibregl.setWorkerUrl(workerUrl);
```

- In the dev server only, `optimizeDeps: { exclude: ['maplibre-gl'] }` in `vite.config` also works.
- Other bundlers need the same: serve `maplibre-gl-worker.mjs` and pass its URL to `setWorkerUrl`.
- In a Vue app, run it once in the browser before the first viewer exists: in `main.ts` of a client-only app (Inertia), or in a client-only plugin (Nuxt: `plugins/maplibre.client.ts`). A static `import` of `maplibre-gl` works there too, at the price of MapLibre being in your main bundle.

Why the library cannot do this for you is in [architecture.md](architecture.md#hosting).

## The smallest Content Security Policy

The smallest policy under which the built demo runs, with no `securitypolicyviolation` event reported to the page or to a worker and no console message about a policy, in every browser context of a full `DEMO_STRICT=1` run of `verify.mjs` (the demo as a visitor sees it, the flyover and the profile, the shell at six sizes, the help, the theme switch, a file of 30 000 points parsed in a worker, and the rest; each context says so when it closes, see [How this was measured](#how-this-was-measured)):

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self' https://cache.kartverket.no https://tiles.mapterhorn.com
```

What each part is for. **kart3d itself needs three things:**

| Directive | What kart3d needs | Measured |
|---|---|---|
| `script-src 'self'` | The engine, MapLibre's worker file and the GPX worker (`parseGpxInWorker`, for files over 2 MiB) are files of your origin. No `'unsafe-eval'`, no `'unsafe-inline'`, no `'wasm-unsafe-eval'` and no nonce for kart3d: the browser entries contain no `eval`, no `new Function`, no WebAssembly and no inline script. | Zero violations; both workers started. |
| `style-src 'self'` | The two stylesheets (`kart3d/style.css` and `maplibre-gl.css`) are files of your origin, and under `default-src 'none'` they need this. Vite's **dev** server injects its styles as `<style>` elements, which `style-src 'self'` refuses: it holds for a production build only. | Zero violations in the built demo (the exception for a server-rendered page is below). |
| `connect-src https://cache.kartverket.no https://tiles.mapterhorn.com` | Every tile, the basemap's and the elevation model's, is fetched with `fetch` by the page. A source you configure yourself (`sources`) needs its own host here. | With only `cache.kartverket.no` in it, every elevation tile was refused (one violation each) and the terrain never came up. |

**Add `worker-src 'self'` yourself.** The smallest policy above has none, and both workers started without it, because under CSP level 3 `worker-src` falls back to `script-src`. An older engine (an old WebKit, anything that implements CSP level 2) falls back through `child-src` to `default-src`, which is `'none'` here, and would block both workers: one explicit directive removes the question, and costs nothing in Chrome. (Not run in an older engine, see the end.)

**Left out, and nothing broke:**

- `img-src`: kart3d loads no image. The tiles are fetched and decoded in code (`createImageBitmap`), so `img-src blob:` and `data:` are not needed. The demo's own `data:` entry is its `<link rel="icon" href="data:,">`.
- `font-src`: kart3d loads no font. `--kart3d-font` is a font-family; it uses whatever your page has loaded, and the style has no glyphs and no sprite (`test/map/style.test.ts`).
- `worker-src blob:`: not needed while MapLibre's worker file is on your own origin, as above: MapLibre then starts it directly as a module worker, and a blob worker is made only for a worker URL on another origin (read in the code of maplibre-gl 6.21, functions `Hl`, `Nl` and `Vl`; not run).

  **So a host must call `setWorkerUrl` with a URL of its own origin** (the Vite `?url` import in the snippet above does that).

  A CDN is possible but costs two more entries: the blob worker is `import "<cdn url>"`, so it needs `worker-src blob:` **and** `script-src <the CDN origin>` (and a classic `.cjs` worker file is fetched first, so `connect-src <the CDN origin>`; also read, not run).

  **Without `setWorkerUrl`** MapLibre looks for `maplibre-gl-worker.mjs` next to its own module (`import.meta.url`); a bundler that has put MapLibre into a chunk of its own has not put that file beside it, and the map reports `Worker failed to load` (read, not run). Either call `setWorkerUrl` with a same-origin URL, or serve the file beside the module.
- `'self'` in `connect-src`: it is there for the demo's example route. A host that fetches its own route data needs it for that, not for kart3d.

**`style-src 'self'` alone, without `'unsafe-inline'`: it works in a page that is built in the browser.** kart3d injects no `<style>` element and sets no `style` attribute from text: everything it styles is set through the CSSOM (`element.style.x = …`, `setProperty`), which a policy allows. The demo ran every run under `style-src 'self'` with no violation.

**The exception is server rendering:** the component's container is rendered by the server as `<div class="kart3d-viewer" style="width:100%;height:…">`, and a `style` attribute that is part of the document the browser parses is refused under `style-src 'self'` (run 18 serves such a div on a page of its own under the policy: Chrome reports one `style-src-attr` violation for it, and none for styles set from script).

A site that server-renders the component needs `'unsafe-inline'` in `style-src` (the first thing a site with a policy of its own usually has), or `style-src-attr 'unsafe-inline'` next to `style-src 'self'`, or its own CSS for the container's size, which still leaves the `width:100%`. This was not run through a real server render and hydration.

A policy from this page that is bigger than the smallest one, for example a site's with `worker-src 'self' blob:`, `img-src 'self' data: blob:` and `font-src 'self'`, is fine: the extra entries are unused. The `connect-src` hosts are added per page that has a map.

### Nothing else leaves the page

In run 18 every request of the page, including the workers', went to the page's own origin or to the two tile hosts: no font, no sprite, no glyphs, no image, no analytics. The credits are links that the visitor opens in a new tab (`rel="noopener noreferrer"`); nothing is fetched for them.

## The visitor's address and the tile hosts

**What a host sets: `<meta name="referrer" content="no-referrer">` in the page**, or a `Referrer-Policy: no-referrer` response header on it (run 18 serves the page both ways, and with the header and no meta in the page no request at all carried a `Referer` either: 103 requests read, 96 of them tile requests, none with one). With it, no request of the page carries a `Referer`, not a tile request and not a request to your own origin. Measured in run 18 with the page opened as `…/?token=SECRET123`:

- **The page's tile requests:** 481 tile requests in one run (313 to `cache.kartverket.no`, 168 to `tiles.mapterhorn.com`: a flyover, a change of basemap, 2D and 3D, and a file of 30 000 points), 0 with a `Referer`, and every one of them was counted (the `Referer` of each was read). The page's own thread made every one of them: 481 `fetch` calls counted in the page against 481 requests seen by the browser, workers' included. **None is made by MapLibre's worker** in MapLibre 6.21: it decodes elevation tiles, it does not fetch them.
- **The profile sampler's own tiles** (the elevation profile of a route without heights of its own, run 19): 4 terrain tiles fetched with `fetchTileImage` (no credentials) for the 2000-vertex route, among 160 tile requests of that run, none with a `Referer`. The sampler needs no `referrerPolicy` of its own: it follows the page's, like every other request of the page.
- **The token** was in no `Referer` and in no other request, with the meta (489 requests read, to the page's origin and to the tile hosts).

**Without the meta tag** (a site that forgot it), the browser's default policy, `strict-origin-when-cross-origin`, decides, and it is not the same for every request:

- **Tile requests** (to another origin) carry the page's origin and nothing more: `Referer: https://your-site.example/`, no path, no query, no token (all 96 tile requests of the run with the meta taken out of the page).
- **Requests to your own origin carry the whole address, token included:** the lazy script chunks, the stylesheet, the worker files, the route data a host fetches from itself. In run 18, without the meta, 6 of them carried `?token=SECRET123` (script chunks and the stylesheet among them), and no request to another host did. A token in the address of a page that is served without a no-referrer policy therefore ends up in your own server's logs, whatever kart3d does.
- **MapLibre asks for the page's address itself.** In 6.21 every request MapLibre makes is built with `referrer: <the page's address>` (and the page's address is passed on to its workers), so what the request finally carries is cut down by the page's referrer policy and by nothing else. A host that serves tiles or data from its own origin sends the whole address to itself in every one of them unless the policy says `no-referrer` (or `same-origin`, which sends it to you and to nobody else).
- **A looser policy of the page's own is followed, not overridden:** with `<meta name="referrer" content="unsafe-url">` all 96 tile requests of run 18 carried the whole address, token included. kart3d does not override the page's policy, because a tile service of your own may want a `Referer`.

**A worker has a policy of its own.** A fetch made inside MapLibre's worker did **not** follow the page's meta: it carried `Referer: https://your-site.example/` (the origin) with the meta set, and with `Referrer-Policy: no-referrer` as a header on the page too (run 18, on the page served with the header: the same fetch carried `http://localhost:4175/`, the origin). The policy of a dedicated worker comes from the response of the worker's own script.

kart3d makes no tile request from the worker, so this does not touch it today. If you add something that fetches in a worker (a source of vector tiles, a plug-in), serve the worker's script with `Referrer-Policy: no-referrer`: run 18 shows a fetch made in MapLibre's worker carrying no `Referer` once its script is served that way. The check that none of kart3d's tile requests is made by the worker (run 18) will fail if a future MapLibre moves the fetching there.

## Theming from a site's own colours

Set kart3d's variables on the viewer's element or on any ancestor, from your own tokens. A value you set wins in both themes, and any CSS colour works, `oklch()`, `color-mix()` and a `var()` to your token included (the browser reads them; for the route line on the map it converts them to `rgb()` first, because MapLibre's colour parser is not the browser's). A mapping:

```css
.trip-map {
  /* the left side is kart3d's; the right side is yours (names and values here are made up) */
  --kart3d-bg: color-mix(in oklab, var(--surface) 85%, transparent); /* the controls: your surface colour, a little see-through */
  --kart3d-fg: var(--text);
  --kart3d-muted: var(--text-muted);
  --kart3d-border: var(--border);
  --kart3d-accent: var(--brand);          /* e.g. oklch(0.55 0.13 250) in light, oklch(0.8 0.1 250) in dark */
  --kart3d-accent-fg: var(--surface);
  --kart3d-route: var(--route-line);      /* the whole line on the map: a colour of its own ... */
  --kart3d-walked: var(--brand);          /* ... and the part already flown in the accent, so the two differ */
  --kart3d-font: 'Your Font', system-ui, sans-serif;
  --kart3d-radius: 6px;
  --kart3d-blur: 4px;
}
```

Set `--kart3d-route` and `--kart3d-walked` as a pair. The walked part takes `--kart3d-walked` and, when that is not set, `--kart3d-accent` (`src/ui/colors.ts`): with the whole line mapped to the accent and no walked colour, the part already flown would be the same colour as the rest of the line and the progress could not be seen.

Your tokens change with your theme, so the variables follow without a line of script. What kart3d does not know from them is whether the page is light or dark, and that decides the map: a night sky, a dark background and a dimmed basemap. You pass that (next section).

In run 19 a page with a dark colour, an `oklch()` accent, a `color-mix()` surface and its own font family put them all on the viewer: the buttons and the walked line took the accent, the rail took the surface, the card took the font. Every variable, with its light and dark default, is in [api.md](api.md#theming).

## Following a site's theme switch

The library draws no theme switch and never reads your page's theme: you pass it. Dark by default whatever the system says is `theme="dark"`; `'auto'` follows the visitor's system setting instead.

```vue
<Kart3dViewer :theme="theme" ... />   <!-- theme: 'light' | 'dark' | 'auto', your own state -->
```

A change of the prop calls `setTheme`: the interface, the profile's canvas and the map follow in one step, and nothing is rebuilt.

What run 19 asserts, exactly, for twenty flips in a row while the flyover plays: the map's listeners, layers and sources are the same numbers before and after; it is still playing; the flips themselves make no `fetch`; no basemap tile that was already loaded is asked for again, and not more than eight elevation tiles are (up to seven have been, with no flip at all, at that point of the flight: the camera arriving at a finer level); and the tile requests of the 1.5 s around the flips are within eight of those of the 1.5 s before them (in the full strict run: 0 re-asked basemap tiles, 0 re-asked elevation tiles, 8 tile requests around the flips against 55 in the 1.5 s before). A single flip is not measured separately.

**The prop is applied after the render.** `setTheme` reads your CSS variables at once, so Vue's watcher for `theme` runs `flush: 'post'`: with `<div :data-theme="t"><Kart3dViewer :theme="t" /></div>` the attribute of the `div` is patched in the same render, and the viewer then reads the new values (`test/vue/Kart3dViewer.test.ts` has this: an ancestor's attribute that selects a stylesheet rule changes in the same render, and the viewer sees the new token; with a watcher that ran before the render it saw the old one).

Variables you set from your own script, outside Vue's render, must be set before you change the prop.

**A change of palette without a change of theme** (a site with an attribute that changes colour values but not the mode) changes your variables and not the prop, so Vue sees nothing. Tell the viewer to read the variables again by calling `setTheme` with the value already on show, on the exposed viewer, once your attribute is set (a sketch of a component; `test/vue/hostingSnippet.test.ts` runs its logic and `tsc` checks its types):

```vue
<script setup lang="ts">
import { ref, watch } from 'vue';
import { Kart3dViewer, type Kart3dViewerInstance } from 'kart3d/vue';

const props = defineProps<{ theme: 'light' | 'dark' | 'auto'; palette: string }>();
const map = ref<Kart3dViewerInstance | null>(null);
// `flush: 'post'`: after the render that put the new palette attribute on the page.
watch(() => props.palette, () => map.value?.viewer?.setTheme(props.theme), { flush: 'post' });
</script>

<template>
  <div :data-colours="palette"><Kart3dViewer ref="map" :theme="theme" /></div>
</template>
```

(The component exposes only `viewer`, and no other method; `viewer` is `null` until the engine has loaded.)

## Full screen

The rail's full-screen button makes the viewer's own element fill the screen with the browser's Fullscreen API, and needs nothing from your code. What the page must **allow**:

- **No `Permissions-Policy: fullscreen=()`** on the page. The feature's default is `self`, so a header that does not mention `fullscreen` is fine. Content Security Policy has no say in it.
- **An iframe needs `allowfullscreen`** (or `allow="fullscreen"`), on every frame between the viewer and the top page. Without it `document.fullscreenEnabled` is false inside the frame.

What **happens where it is not allowed**: when `document.fullscreenEnabled` is not true, when the element has no `requestFullscreen` (iPhone Safari; also Safari before 16.4, some iPads included, which has only the `webkit`-prefixed API, and that is not used), and when the browser refuses the request, the same button fills the **window** with CSS instead, as MapLibre's own full-screen control does. In an iframe that has no `allowfullscreen` that means the frame's own box, not the window: the viewer fills the iframe.

The fallback puts the class `kart3d-fullscreen-fallback` on the viewer's element (`position: fixed`, `!important` over the height, aspect ratio or transform your page or the Vue component's `height` prop gave it, above everything in its stacking context), sets `overflow: hidden` on **both the `<html>` and the `<body>` element** so that a page that scrolls on either does not scroll behind it (a page that scrolls inside some other element of its own is not held), and listens for Escape on the document.

Leaving puts the class, the elements' own inline `overflow` and the window's scroll position back as they were, and so does `destroy()` or unmounting the component. Escape is used up by the viewer that leaves, so with two viewers in the CSS full screen at once one Escape leaves one of them.

Two things to know:

- An ancestor that makes itself the containing block of fixed boxes makes the viewer fill that ancestor and not the window. That is an ancestor with a `transform`, `translate`, `rotate`, `scale`, `perspective` or `filter`, a `backdrop-filter`, a `will-change` that names `transform`, `perspective` or `filter`, a `contain` of `layout`, `paint`, `strict` or `content`, a `container-type` of `size` or `inline-size` (what Tailwind's `@container` sets) or a `content-visibility` of `auto` or `hidden`. Put the viewer outside such an ancestor, or turn the button off.
- The box can only rise above what is in its own stacking context.

In the browser's own full screen the element stays where it is in the DOM, so the theme and your `--kart3d-*` variables (on the element or an ancestor) apply to it unchanged; there is nothing to forward, and the browser's own size rules (`!important`) win over a `height` you gave the box. `fullscreen: false` (the Vue prop `:fullscreen="false"`) leaves the button out, for a page that has its own.

## A marker and a cursor of your own

Neither needs anything from the page's headers. The cursor ([api.md](api.md#a-cursor-you-move)) is a map layer and a tick on the profile; the tick on the scrub bar is placed with the element's style property (CSSOM), which a `style-src 'self'` policy allows, so the smallest policy above is enough.

The marker ([api.md](api.md#a-marker-of-your-own)) is **your** element: its markup and CSS are yours, and a policy that forbids inline styles applies to the element's own styling, not to kart3d's placing of it (a `transform` and an `opacity` set through the style property).

A full `DEMO_STRICT=1` run of `verify` serves runs 20 to 22 (full screen, the marker, the cursor) and run 24 (the 3D layer marker) under the policy too, and they passed there. In run 24 the policy has little to check: the layer marker's GLSL shaders are compiled by the graphics driver and are not subject to a Content Security Policy, and the layer is drawn in the canvas with no inline style.

Two things to know about where they stand: your marker element sits above the map's canvas, and the cursor is drawn in the canvas, so your marker hides the cursor where they meet.

A 3D marker ([api.md](api.md#a-3d-marker-of-your-own), `marker: { layer }`) needs nothing from the headers either: it is drawn in the map's own canvas, and the shaders you compile in `add` are not subject to a Content Security Policy.

Two things to know. It is part of the canvas, so the cursor, drawn after it in the same canvas, stays on top of it (the reverse of an element). And `antialias: true` (the Vue prop `antialias`) smooths its edges by making the map's WebGL context with antialiasing; it is read once, when the viewer is made, and costs fill rate, most on a phone, so leave it off unless the edges matter.

When the browser takes the graphics context away, MapLibre itself logs a warning that a custom layer is not restored in the console; kart3d adds the layer again, with a new `add`, when the context is back, so the warning is not a fault in your page.

## A map you draw your own layers on

A page that makes a map viewer and draws its own sources, layers and 3D model on `getMap()` ([api.md](api.md#the-map-for-a-host-that-draws-its-own-layers)) needs nothing more from its headers than the demo does: the layers are drawn in the map's own canvas, and the shaders of a custom layer are compiled by the graphics driver and are not subject to a Content Security Policy. What a page of this kind does need to know:

- **Load it in the browser only**, as everything here: `import('kart3d')` from code that never runs on the server, and give [MapLibre its worker URL](#maplibres-worker) first. `getMap()`'s type comes from your own `maplibre-gl` (`import type { Map } from 'maplibre-gl'`), so the one MapLibre your page loads is the one kart3d's types describe; the peer range is `^6.21.0`, and every figure in this file was measured on 6.21.
- **Put your layers on in `onStyleLoad`, guarded.** After a lost graphics context MapLibre logs a warning that a custom layer is not restored and brings back its sources and ordinary layers only; `onStyleLoad` is called again with the new style, which is where the custom layer goes back.
- **Wording the lost-context message.** `getState().error.code` is `'webgl_lost'` for as long as the context is lost; the message the viewer draws over the box is `strings.webglLost`, so a page that translates every word (the section below) has it in its own languages already. `onContextChange` says lost and restored, for a page that wants its own limit on how long it waits.
- **Weak phones.** `antialias` is read once and is the first thing to turn off; MapLibre's own `map.setPixelRatio()` is the second. A GeoJSON source's `setData` makes MapLibre cut the whole source into tiles again, so call it when the data changed, not at every frame (a moving model belongs in a custom layer, which `poseAt` is for). Run 25 of `verify` (the demo's `?hostMap=1`) passed under the strict policy in a full `DEMO_STRICT=1` run.

## Translating every word

`strings` takes a `Partial<Strings>`, and a key you leave out falls back to Norwegian, silently. To have the compiler name the key you forgot, build a **whole** `Strings` object, with no spread of `nb` or `en` in front of it (a sketch: it lists a few of the 88 keys, so as written it does not compile, which is the point; `test/ui/strings.test.ts` checks that the compiler does say so):

```ts
import { computed } from 'vue';
import type { Strings } from 'kart3d';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const strings = computed((): Strings => ({
  play: t('map.play'),
  pause: t('map.pause'),
  fitRoute: t('map.fitRoute'),
  decimalSeparator: t('map.decimalSeparator'), // «,» or «.»
  // … every key of Strings
}));
```

Leave `play` out and `tsc` (or `vue-tsc`) says `Property 'play' is missing in type … but required in type 'Strings'` (`test/ui/strings.test.ts` has that as a `@ts-expect-error`). The same goes for a key a later version of kart3d adds: your build names it.

Every word the interface shows is a key, including the accessible names, the help, the shortcuts' names, the route card's labels and the units (`unitKm`, `unitM`); the keys of a basemap you add through `sources` are `basemap_<id>`. `strings` is read once, so give the component a new `:key` (your locale) to change language while the page is open. The terrain credit's label is text, not HTML: it is escaped, so a translation may hold `<` and `&`.

## No time of day, no duration

**What the viewer shows** are distances and heights, and the host's own totals: the route card shows `stats.distance_m`, `ascent_m`, `descent_m` and `max_alt_m` when you supply them and are finite, and the dock shows metres along the route. It never shows a date, a clock time or a duration, and no control is labelled in seconds or minutes.

`route.stats.duration_s`, the segments' `times` and `startedAt` are validated and carried but **never written to the page**: in run 19 and in `test/route/hostShaped.test.ts` no text and no attribute of the viewer, before, during or after a full flyover, matches a date, a time of day, an epoch or a unit of time, also for a route that carries all of them (`test/ui/routeCard.test.ts`).

**What a host must leave out for it to hold beyond the viewer's DOM.** `getRoute()` returns the document as it was given, so what you pass in is in the page's memory and in the response your server sent. If a time must never reach the visitor's browser, do not send it: build the `RouteDocument` on the server **without** `times`, `startedAt` and `stats.duration_s`, and do not strip them in the browser. `kart3d prepare` drops them for you.

And one number that is not a trip's: `getState().flyover.duration_s` is how long the flyover animation takes at 1x, whatever speed is set (a camera, not the trip), it is not shown by the viewer, and a handler of your own that prints it would show a duration.

## How this was measured

**The strict mode of the demo.** `DEMO_STRICT=1` makes the demo's preview server (`demo/vite.config.ts`, off by default, used only by the checks) send the policy above as a `Content-Security-Policy` header on every response (the page, the script chunks, the stylesheet, MapLibre's worker, the GPX worker and the example route, and a HEAD request; run 18 checks each kind) and serve the page, also at the base without its last slash, with `<meta name="referrer" content="no-referrer">` in it; any other value is taken as the policy to try.

It serves `demo/dist`, and run 18 first checks that this folder is newer than the demo's sources and the library's `dist` (`npm run build`, then `npm --prefix demo run build`), so a stale build cannot pass.

**What a full `DEMO_STRICT=1 npm --prefix demo run verify` covers, exactly.** Every run, 0 to 25, is under the policy. Runs 0 to 17 and 20 to 25 are served by a preview server of their own that sends it because the variable is set; runs 18 and 19 open their pages on a strict server, which they do whatever the variable says. Under the variable the runs go one at a time by default. Each browser context opened under a policy (78 in the full run) checks, as the run closes it, that no `securitypolicyviolation` was reported to the page or to a worker, and that the headers of every request that was not cancelled could be read; that is one check per context, counted among the others.

Playwright cannot poll in a page that forbids `eval` (neither a string nor a function), so under a policy the checks poll what they wait for from their own process. The result of that full run is **897 checks passed, 0 failed, 1 warning** (a warning is one tile request that the tile host itself failed, within the bound the checks allow; they print it).

**Where it does not see:** a violation inside a worker is seen through a listener that the checks put into the worker as soon as Playwright reports it (run 18 shows it working: a fetch made in MapLibre's worker to a host outside `connect-src` is reported as a worker violation), so one in the very first moments of a worker, before the listener is in, is not seen as a violation; what such a violation blocks is a request, and a blocked request is a failure of the run. The check is of a policy that is enforced, not of one in report-only mode.

**How the smallest policy was found, by hand, not by a check.** Starting from `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://cache.kartverket.no https://tiles.mapterhorn.com; worker-src 'self' blob:; font-src 'self'` and taking out one thing at a time (`DEMO_STRICT='<the policy>'` repeats a step), each time with a flyover, a change of basemap, mode and theme, the help, and a file of 30 000 points parsed in a worker.

`font-src`, `worker-src` (all of it, `blob:` alone), `img-src` `'self'`, `blob:`, `style-src 'unsafe-inline'` and `default-src 'self'` (for `'none'`) could go; `data:` in `img-src` (the demo's icon, which Chrome reported; run 18 goes red without it), `connect-src 'self'` (the demo's example route) and the two tile hosts (mapterhorn alone was taken out: no elevation tile came, one violation each) could not. `script-src 'self'` and `style-src 'self'` were not taken out in a run: under `default-src 'none'` the scripts and the stylesheets would be refused.

**Not measured:**

- a browser other than Chrome 159 (a worker's referrer policy, `style-src` and the fallback of `worker-src` behave per the specifications there, but were not run);
- an older engine that implements only CSP level 2, where a policy without `worker-src` would block the workers (hence the advice to add it);
- a real phone;
- a real server render and hydration under `style-src 'self'` (only a parsed `style` attribute on a page of its own, in run 18);
- a nonce on `script-src` (kart3d adds no script element, so a nonce changes nothing for it);
- a worker file on another origin, and a viewer without `setWorkerUrl` (both read in MapLibre's code, see above, not run);
- a single theme flip (twenty in a row were);
- the `worker-src 'self'` that this page advises (equal to the fallback under CSP level 3, not run on its own).

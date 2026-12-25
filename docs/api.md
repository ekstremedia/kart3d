# kart3d API reference

The reference for everything kart3d exports, the Vue component, the route format and the `kart3d prepare` command. For what kart3d is and how to start, read the [README](../README.md); for why it is built the way it is, read [Architecture and design notes](architecture.md).

Everything here is a browser API except the route model, the GPX parser and the command, which run in Node and in a worker too. The map viewers need WebGL and a browser: load them with a dynamic `import()` from code that never runs on the server.

- [Entry points](#entry-points)
- [createMapViewer and createRouteViewer](#createmapviewer-and-createrouteviewer)
- [Options](#options)
- [Methods](#methods)
- [A marker of your own](#a-marker-of-your-own)
- [A 3D marker of your own](#a-3d-marker-of-your-own)
- [The map for a host that draws its own layers](#the-map-for-a-host-that-draws-its-own-layers)
- [A cursor you move](#a-cursor-you-move)
- [Events](#events)
- [State](#state)
- [Errors](#errors)
- [The Vue component](#the-vue-component)
- [Routes and GPX](#routes-and-gpx)
- [Sources](#sources)
- [Strings](#strings)
- [The built-in controls](#the-built-in-controls)
- [Help and keyboard](#help-and-keyboard)
- [Theming](#theming)
- [The command: kart3d prepare](#the-command-kart3d-prepare)

## Entry points

| Import | Exports |
|---|---|
| `kart3d` | `createMapViewer`, `BASEMAPS`, `DEFAULT_SOURCES`, `TERRAIN`, `nb`, `en`; types `MapViewer`, `MapViewerOptions`, `ViewerState`, `ViewerError`, `ViewMode`, `TerrainStatus`, `FitOptions`, `StyleLoadEvent`, `ContextEvent`, `PoseTarget`, `MarkerPose`, `FlyoverFrame`, `BasemapId`, `BasemapSource`, `TerrainSource`, `SourcesConfig`, `Strings` |
| `kart3d/route` | `createRouteViewer`, `parseGpx`, `parseGpxInWorker`, `MAX_GPX_SIZE`, `GpxError`, `RouteError`, `validateRoute`, `routeBounds`, `routeLength`, `nb`, `en`; types `RouteViewer`, `RouteViewerOptions`, `SetRouteOptions`, `MapViewerOptions`, `ViewerState`, `RouteViewerState`, `ViewerError`, `ViewMode`, `TerrainStatus`, `FitOptions`, `StyleLoadEvent`, `ContextEvent`, `PoseTarget`, `FlyoverState`, `FlyoverSnapshot`, `FlyoverProgress`, `FlyoverFrame`, `HostMarker`, `HostMarkerLayer`, `MarkerPose`, `CursorTarget`, `RouteCursor`, `FlyoverSpeed`, `CutEvent`, `PresetName`, `ProfileInfo`, `ProfileStatus`, `ProfileData`, `HeightSourceKind`, `BasemapId`, `BasemapSource`, `TerrainSource`, `SourcesConfig`, `Strings`, `RouteDocument`, `RouteSegment`, `RouteStats`, `RoutePoint`, `RoutePointKind`, `Coord`, `Bounds`, `Activity`, `EleSource`, `GpxErrorCode`, `RouteErrorCode` |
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

The element needs a size (for example `height: 100vh`); MapLibre does not size it.

The stylesheet makes the element a size container (`container-type: size`, named `kart3d`), which is how the interface follows the size of the element and not of the window. Two consequences: the element is then a stacking context (so `--kart3d-z` orders the interface only inside the viewer), and a rule of yours that sets `container-type: inline-size` on the same element (a utility class loaded later, say) turns the height queries off: the rail then stays one column however short the element is.

Both factories throw before anything is made (no map, no interface) for bad input: an unknown `basemap` (a `RangeError`), an invalid `route` (a `RouteError`) or a bad `drawBudget`. In a browser without WebGL no map is made: the viewer still exists, its state says so (`error.code: 'webgl_missing'`), a plain message replaces the map, credits are still drawn and every method is a no-op.

## Options

`MapViewerOptions` (both factories):

| Option | Type | Default | What it does |
|---|---|---|---|
| `basemap` | `string` | `'topo'` | The basemap on show: `'topo'` (Kart), `'toporaster'` (Turkart), `'topograatone'` (Gråtone), or an id in your `sources`. |
| `mode` | `'3d' \| '2d'` | `'3d'` | `'3d'`: terrain on, tilted 60 degrees. `'2d'`: flat, terrain off. |
| `theme` | `'auto' \| 'light' \| 'dark'` | `'auto'` | The look of the interface and the map. `'auto'` follows the visitor's system setting (`prefers-color-scheme`), live. Anything else counts as `'auto'`. Change it later with `setTheme`. See [Theming](#theming). |
| `strings` | `Partial<Strings>` | Norwegian (`nb`) | The words of the interface. Missing keys fall back to Norwegian. See [Strings](#strings). |
| `controls` | `boolean` | `true` | The built-in interface: a rail (map layers where there is more than one basemap, 2D/3D, «Vis hele ruta» on a route viewer, compass, zoom with a mouse, full screen) and, on a route viewer, a dock (the elevation profile or the slim scrub bar, play/pause, stop, speed, the profile's button) with «Følg» above it while the flyover plays with the camera detached. Status messages are always shown, and so are the credits unless `credits` is `false`. `false` is headless mode: none of this is drawn or listened to, and there is no zoom or compass; draw your own from the state and events. |
| `fullscreen` | `boolean` | `true` | The full-screen button in the rail (and the `E` key), which makes the viewer's own element, the map with its whole interface, fill the screen. `false` leaves the button and the key out. It needs `controls`: a headless viewer has no button, and a host that draws its own calls `requestFullscreen()` on the viewer's element. See [Full screen](#full-screen). |
| `credits` | `boolean` | `true` | Whether the interface draws its own credits line (`.kart3d-credits`). `false`: the host shows the credits of `sources` itself, e.g. MapLibre's `AttributionControl` on `getMap()`. The help's map data still list them. Read once. |
| `sources` | `SourcesConfig` | `DEFAULT_SOURCES` | Other tile sources than the Norwegian defaults. See [Sources](#sources). |
| `center` | `[lon, lat]` | `[10.75, 59.91]` (Oslo) | The first view, before any route fits. |
| `zoom` | `number` | `9` | The zoom of the first view. |
| `bearing` | `number` | `0` | The compass bearing of the first view in degrees, 0 = north up. |
| `antialias` | `boolean` | `false` | Makes the map's WebGL context with `antialias`, which smooths the edges of what a [3D marker of your own](#a-3d-marker-of-your-own) draws (the map's own layers are not smoothed by it). Read once, when the viewer is made, and fixed for its life: a WebGL context cannot change it. Off is MapLibre's own default and costs nothing; on costs fill rate, most on a phone. A value that is not `true` counts as `false`. |
| `hostCamera` | `boolean` | `false` | For a host that drives the camera itself: after the map is made the viewer never moves it, never changes its pitch limit and installs no `transformCameraUpdate`. A map viewer only: `createRouteViewer` has no such option, and ignores it from plain JavaScript (the flyover is its camera). See [The map for a host that draws its own layers](#the-map-for-a-host-that-draws-its-own-layers). A value that is not `true` counts as `false`. |

`RouteViewerOptions` (`createRouteViewer` only) adds, and has every option above except `hostCamera`:

| Option | Type | Default | What it does |
|---|---|---|---|
| `route` | `RouteDocument \| null` | none | A route to open on. The viewer opens still, in 3D, fitted on the whole route. |
| `drawBudget` | `number` | `20000` | The most vertices drawn over the whole route. A longer route is drawn simplified; `getRoute()` and the flyover keep the whole one. |
| `autoplay` | `boolean` | `false` | Start the flyover as soon as the route is drawn. Never starts for a visitor who has asked for reduced motion (`prefers-reduced-motion`). |
| `marker` | `HostMarker \| null` | `null` | An element of your own (see [A marker of your own](#a-marker-of-your-own)) or a 3D layer of your own (see [A 3D marker of your own](#a-3d-marker-of-your-own)) in place of the round position marker. A value that is not `null` or an object with exactly one of a DOM `element` and a `layer`, or a `turn` or `showAtStart` that is given and is not a boolean, throws a `TypeError` before anything is made. Change it later with `setMarker`. |
| `onFrame` | `(frame: FlyoverFrame \| null) => void` | none | A listener for the `frame` event from the very first frame, which `on('frame')` after creation cannot hear for a route given in the options (that frame is drawn while the viewer is made). |
| `profile` | `boolean` | shown, except in a viewer under 420 px high | Whether the elevation profile starts shown. Unset: shown, but hidden when the viewer's box is lower than 420 px at the moment it is made. `true` shows it there too, `false` starts it hidden. The visitor changes it with the button in the dock (kept in memory only, not stored). Hidden, loading or unavailable, a slim scrub bar stands in, so there is always one slider for the playhead. Not drawn at all with `controls: false`. |
| `profileToggle` | `boolean` | `true` | Whether the dock has the button (and the `H` key) that shows and hides the elevation profile. `false` leaves them out, so the visitor cannot change what `profile` started with: `profile: false` with `profileToggle: false` is a viewer with no profile graph at all, only the slim scrub bar (for a host that draws its own graph next to the viewer). Not drawn with `controls: false`. |
| `routeCard` | `boolean` | `true` | Whether the [route card](#the-route-card) (the title and the figures, top left) is drawn. `false` leaves it out and the rail, the dock and the status line stay (a host that shows the title and the totals in its own page). Not drawn with `controls: false`. |

## Methods

`MapViewer` (also on a route viewer):

| Method | What it does |
|---|---|
| `getState(): ViewerState` | A copy of the current state. |
| `on(event, listener): () => void` | Subscribes; returns the unsubscribe function. See [Events](#events). |
| `off(event, listener): void` | Removes a listener (the function `on` returned does the same). |
| `setBasemap(id): void` | Shows another basemap. Throws a `RangeError` for an id that is not in the sources. A no-op for the one chosen. Can be called at any time: before the map's style has loaded, and while the graphics context is lost, `getState()` has the choice at once and the map shows it when the style has loaded. |
| `setMode('2d' \| '3d'): void` | Switches 2D/3D. Asking for `'3d'` after the terrain failed tries it again. A no-op for the mode chosen. Can be called at any time, like `setBasemap`. |
| `setTheme('auto' \| 'light' \| 'dark'): void` | Sets the theme: the interface, the elevation profile and the map follow, `getState().theme` says what is on screen, and the `state` event fires once if that changed. The map's style is not rebuilt and no tile is asked for again. Called again with the value already set, it reads your `--kart3d-*` variables again (for a page whose palette has changed). `'auto'` follows the system setting until you set another; `destroy()` stops listening. Works without WebGL too. |
| `fit(bounds, options?): void` | Fits the camera on `[minLon, minLat, maxLon, maxLat]`, keeping the mode's tilt and turning north up. `options.animate` (default `true`), `options.padding` (pixels around the bounds). The default, with the built-in controls: on each side the part of the map the rail, the dock and the credits cover there, plus 24 px, so the route lies in the uncovered part (each pair of opposite sides takes at most 60 % of the map). With `controls: false`: `60`. A number you give is at most a quarter of the map's shorter side. Does nothing with `hostCamera`. |
| `getSources(): SourcesConfig` | The sources this viewer was made with. Do not change it. |
| `getStrings(): Strings` | The words the interface shows: the defaults with your `strings` on top. |
| `getMap(): Map \| null` | The viewer's MapLibre map, from its first style load on; `null` before that, with no WebGL and after `destroy()`. An escape hatch whose stability is MapLibre's, not kart3d's. See [The map for a host that draws its own layers](#the-map-for-a-host-that-draws-its-own-layers). |
| `onStyleLoad(listener): () => void` | Calls `listener({ map, reloaded })` whenever the map has a style that takes layers: at once if it has one now, and again after every style made later (a restored graphics context, a restart of MapLibre's workers). Where a host puts its own layers on. Returns the unsubscribe function. |
| `onContextChange(listener): () => void` | Calls `listener({ status, map })` with `status` `'lost'` or `'restored'` when the browser takes the graphics context away and gives it back. Returns the unsubscribe function. |
| `poseAt(matrix, target): MarkerPose \| null` | A [`MarkerPose`](#a-3d-marker-of-your-own) for a place and course of the host's own on the terrain as it is now, for a host's own custom layer to draw a model with. Call it from the layer's `render`, with the matrix MapLibre gives it. |
| `destroy(): void` | Removes the interface, every listener, the route layers and the map. Safe to call twice; every method does nothing after it. |

`RouteViewer` adds:

| Method | What it does |
|---|---|
| `setRoute(route \| null, options?): void` | Shows a route, replacing the one before, or clears it with `null`. Throws a `RouteError` for an invalid document and leaves the old route as it was. `options.fit` (default `true`) fits the camera on the new route. The new route starts at progress 0, not playing, with no [cursor](#a-cursor-you-move). Cheap to call again and again: layers are added once, only their data changes. |
| `getRoute(): RouteDocument \| null` | The route as you gave it, not the simplified drawing. |
| `getBounds(): Bounds \| null` | `[minLon, minLat, maxLon, maxLat]` of the current route, or `null`. |
| `fitRoute(): void` | The whole route in view («Vis hele ruta»). A flyover under way goes on and the camera is detached, like for any move of the user's (see [Free look](#free-look-and-follow)). |
| `play(): void` | Flies the camera along the route from the playhead (from the start at the end). Always returns to the rig: if the camera is not on it (moved while paused, or detached before the pause) it eases back first, in about `EASE_MS` (800 ms), with the playhead held, then plays on and follows. Does nothing without a route, and while the graphics context is lost. |
| `pause(): void` | Pauses where it is. |
| `follow(): void` | «Følg»: while the flyover plays and the camera is detached, brings the camera back to the rig in about `EASE_MS` and rides on, **without** holding or skipping the playhead. Does nothing while following, while nothing plays, and while the graphics context is lost. Reachable from the Vue component through its exposed `viewer`. |
| `setNorthUp(northUp: boolean): void` | North up in a 2D flyover (`true`), or the map turning with the route (`false`, the default): see [North up in 2D](#north-up-in-2d). The built-in compass calls it while a 2D flyover plays with the camera following. `getState().flyover.northUp` says which is on. Does nothing without a map. |
| `setFollowZoom(offset: number): void` | How far the flyover's camera rides from the marker, in zoom levels from the preset's own distance: 0 (the default), positive is closer, negative further out, within `-3` and `3` (`FOLLOW_ZOOM_MIN`, `FOLLOW_ZOOM_MAX`; a value outside is clamped, one within 0.02 of 0 is 0). What a zoom the user makes does while the camera follows, and what the rail's reset button sets back to 0: see [Zoom while the camera follows](#zoom-while-the-camera-follows). `getState().flyover.zoomOffset` says what it is. Throws a `TypeError` for a value that is not a finite number. Does nothing without a map. |
| `setMarker(marker: HostMarker \| null): void` | Sets the element or the 3D layer of your own that stands at the playhead, replacing the one before (an element is taken off the map and given back as it was; a layer is removed from the map and its `remove` is called), or clears it with `null` (the round marker is drawn again). Throws a `TypeError` for a value that is not `null` or an object with exactly one of a DOM `element` and a `layer`, and for a `turn` or `showAtStart` that is given and is not a boolean (the marker in place stays). See [A marker of your own](#a-marker-of-your-own) and [A 3D marker of your own](#a-3d-marker-of-your-own). |
| `setCursor(target: CursorTarget \| null): void` | A cursor you move: a second marker on the route and a tick on the elevation profile, at a distance along the route or at the nearest place to a `[lon, lat]`, and `null` to remove them. It never moves the camera or the playhead and never changes `playing`. See [A cursor you move](#a-cursor-you-move). Throws a `TypeError` for anything but `null`, `{ distance: number }` or `[number, number]`. |
| `getCursor(): RouteCursor \| null` | The cursor as drawn (`distance` along the route and `position`, after snapping or clamping), or `null`. A copy. |
| `stop(): void` | Back to the start and to the whole-route view; the walked line and the marker are cleared (a host marker with `showAtStart` stands at the first point instead). Leaves the flyover following. Also clears the [cursor](#a-cursor-you-move). |
| `seek(metres): void` | Moves the playhead to a distance along the route (clamped), and the marker and the walked line with it, and the camera: except while the flyover plays and the camera is detached, when the camera is left alone. Playing carries on from there. |
| `setSpeed(0.5 \| 1 \| 2 \| 4 \| 8): void` | The playback speed (default 1). Throws a `RangeError` for any other number. Kept when the route changes. |
| `getFlyover(): FlyoverState \| null` | The flyover as it is now, with the live playhead; `null` without a map. |
| `getProfile(): ProfileInfo` | The elevation profile. Asking for it is what starts fetching the terrain tiles it needs (when the route has no heights of its own). |

### Free look and follow

A move the user starts while the flyover is active (easing, playing, or in a cut) **does not pause it**: a drag, a rotate or tilt gesture, «Vis hele ruta» (`fitRoute()`) and the compass (except during a following 2D flyover: see [North up in 2D](#north-up-in-2d)), and a zoom too (a wheel notch, a pinch, a double click or tap, the keys, the zoom buttons) unless the camera follows, when a zoom is [the follow distance](#zoom-while-the-camera-follows). A zoom where the camera does not follow (standing at the start on the whole route, after `stop()`, at the end, with the camera already detached) is a plain map zoom and detaches the camera.

The camera is *detached*: the playhead goes on at the same rate, the marker and the walked line are drawn, `progress` and the elevation profile's dot keep coming, the flyover ends when the playhead reaches the end, and from that move on the flyover does not touch the camera. `FlyoverState.following` says which it is (`true` while the camera rides the rig; a change emits `state`), and the interface shows «Følg» (key `C`) while the flyover plays and `following` is `false`.

`follow()` (or the button) brings the camera back: the user's camera is blended into the rig's own camera frame by frame over about `EASE_MS`, and at the end the camera is the rig's exactly, so there is no stop and no jump (an `easeTo` to where the rig is now would end behind it, because the playhead is not held).

A move during the return detaches again. Nothing brings the camera back by itself after a time. `play()` always returns to the rig (above), also after a move made while paused, stopped or at the end; `stop()`, `setRoute()` and a `play()` after the end leave the flyover following. «Følg» and `play()` come back at the follow distance the viewer has chosen, not the preset's.

### Zoom while the camera follows

What a zoom does depends on what the camera is doing. While the camera *follows*, which is while the flyover plays (the ease at its start and a cut included) and while it is paused part way with the camera still on the rig, a zoom the user makes (the wheel, a pinch, a double click or tap, the keyboard's `+` and `-`, the rail's zoom buttons) does not detach the camera. It changes the *follow distance*, and the flyover goes on following:

- **3D:** the camera's distance behind and above the marker (the preset's `back_m` and `above_m`) is multiplied by 2^-n for a zoom of n levels, so one level in halves it, as it does for the map. `clearance_m` (the least height over the ground under the camera) holds, and so does the drive preset's growth with the speed over the ground: it is on top of the chosen distance, so a close camera still pulls back at 8x.
- **2D:** the same n levels are added to the preset's `zoom2d`.
- **Limits:** between `-3` and `3` levels (`FOLLOW_ZOOM_MIN`, `FOLLOW_ZOOM_MAX`) in both directions; a gesture that goes past them is clamped when it ends.
- **How it looks:** while a wheel, a pinch or a key zoom lasts the map's own zoom is what the user sees (the flyover leaves the camera to it, about the pointer or the pinch), and when it ends the camera is blended back onto the rig at the new distance over about `EASE_MS`, as «Følg» does. While paused the camera eases to the new distance. A zoom button changes the distance by a level at once (the camera moves there over about a third of a second while the flyover plays) and does not zoom the map.
- **The state:** `FlyoverState.zoomOffset` and `FlyoverSnapshot.zoomOffset` (0 for the preset's own distance, positive closer). A `state` event comes when a gesture has ended, not for each wheel notch, and for each `setFollowZoom` call and button press. `setFollowZoom(offset)` sets it; `setFollowZoom(0)` is the reset.
- **The rail** shows a reset button (`Strings.zoomReset`, last in the rail, also on a touch screen) while `zoomOffset` is not 0; it calls `setFollowZoom(0)`. With `controls: false` there is none: the host draws its own from the state, and the gestures and the method work the same.
- **It lasts:** through pause, seek, stop, `setRoute()` and 2D to 3D to 2D, for the viewer's life, until it is set back to 0, as `northUp` does. kart3d stores nothing: a host that wants it kept across page loads keeps the number itself and calls `setFollowZoom` again. A zoom while the camera follows never changes it when the camera is detached: a zoom there is a plain map zoom and leaves the number alone.
- **What still detaches:** a drag, a rotate, a tilt (a two-finger turn that passes MapLibre's own threshold included: a pinch that turns the map is a rotate), «Vis hele ruta» and the compass. If a zoom goes on into one of them, the distance it had reached is kept and the camera is the user's.

While detached, a cut (a gap between segments) carries the marker across the gap without holding the playhead, does not move the camera and does not make a `cut` event, so no fade is drawn (the fade hides a camera that jumps; a camera that stays put has nothing to hide).

A cut already under way when the user moves finishes as it was. A hidden tab, a lost graphics context and five failed frames still pause the flyover. The elevation profile's drag, which holds the playhead for the drag and plays on at the lift, leaves a flyover alone when its camera is detached, because that `play()` would bring the camera back.

### North up in 2D

In 2D the flyover's camera is the marker's position, pitch 0, the preset's zoom and, by default, the route's heading as the bearing, so the map turns with the route and the compass needle swings.

`setNorthUp(true)` keeps the camera following the marker with the bearing at 0 instead: the map turns to north over about `EASE_MS` (a smoothstep, no snap; the side of north the turn goes by is chosen once, when it starts, so a route heading that crosses due south or due north in the middle of the turn cannot flip the map; the playhead never stops), and `setNorthUp(false)` turns it back to the route's heading over the same time (reversing half way turns back from where the map is).

The built-in compass does it: while a 2D flyover plays with the camera following, a press switches north up on or off instead of the plain «turn north up» move, is pressed (`aria-pressed`) while north up is on, and is named `compassTurnLabel` («Snu kartet med ruta» / "Turn the map with the route") while a press will turn back, `compassLabel` («Nord opp» / "North up") otherwise.

In every other state a compass press is the plain move, which asks the map as the user's own: a flyover that is not playing (idle, paused or ended), a detached camera, and a 3D flyover (where the press detaches the camera first, as above), so there it turns the free camera north up and keeps the tilt, and does not change the choice.

The choice (`FlyoverState.northUp`, a change emits `state`) is the viewer's and lasts for its life: pause, play, stop, `seek`, `setRoute` and a switch 2D to 3D to 2D keep it.

Made while no flyover frame is drawing the camera it is taken at once. Paused, idle or ended, a camera that was on the rig is then not on it any more in 2D, so the next `play()` eases to the new bearing instead of snapping, and a pause in the middle of a turn finishes the turn the same way. Made during the ease to the rig at the start of `play()`, that ease is begun again towards the new camera (the playhead is still held, so it shows at once). Made while detached, it is taken without touching the camera, and `follow()`'s blend lands on the rig with the new bearing (not `play()`). A seek while paused draws the choice, not a half turn.

In 3D it has no effect on the camera. The `heading` in `progress` and in the `frame` event is the flyover camera's heading and the `course` is the line's direction, whatever the map's bearing. A host can set it at run time with `setNorthUp`; there is no option for the first value (it starts off), to keep the surface small.

How long the whole route takes at 1x: `FLYOVER_SECONDS_PER_KM` (16) seconds per kilometre, at least `FLYOVER_MIN_DURATION_S` (60) and at most `FLYOVER_MAX_DURATION_S` (300), so 500 m is 60 s, 5 km is 80 s and 60 km is 300 s. Speeds scale that: 5 km takes 160 s at 0.5x, 40 s at 2x and 10 s at 8x. A frame's step is capped at 100 ms, so a stalled tab never turns into a leap.

## A marker of your own

The round marker at the playhead can be replaced by a DOM element you made: an arrow, a pin, a picture. kart3d only places it. You decide the look.

```ts
interface HostMarker {
  element?: HTMLElement;  // made by you; not in the page. Exactly one of `element` and `layer` (see the next section)
  layer?: HostMarkerLayer;
  turn?: boolean;         // element only. Default true: kart3d turns it to the route's course (the direction of the line under it)
  showAtStart?: boolean;  // both kinds. Default false: show it at the start of the route while nothing plays
}
```

`marker` is read when the viewer is made (`RouteViewerOptions.marker`), `setMarker(marker | null)` sets or clears it later, and the Vue component has a `marker` prop. While one is set the round marker (the layer `kart3d-route-position-marker`) is not drawn; cleared, it is back. An example, an arrow that points where the route goes:

```ts
const arrow = document.createElement('div');
arrow.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 2 20 21 12 16.5 4 21z" fill="#e8590c" stroke="#fff" stroke-width="2"/></svg>';

const viewer = createRouteViewer(el, {
  route,
  marker: { element: arrow, showAtStart: true },
  onFrame: (frame) => {
    if (frame) console.log(frame.progress_m, frame.speed_mps, frame.playing); // null: the marker is hidden
  },
});

viewer.setMarker(null); // the round marker again; `arrow` is yours and is left as it was
```

What kart3d does with the element:

- **Where.** On the ground at the playhead (on the terrain in 3D), lying flat on the map (tilted with it, not standing up facing the camera), centred on the point, moved by fractions of a pixel so it does not stutter, and dimmed by the map when the terrain hides it (MapLibre's `maplibregl-marker-covered`, an opacity of 0.2).

  It is placed in the same animation frame as the map is drawn with the same camera (kart3d draws the map at once in every frame that moved the camera, once, while a host marker is set), so it does not lag the route line on steep terrain or at 8x. It works while the camera is let go (free look) and in 2D with north up.
- **Turned.** By default it is rotated clockwise by the route's **course**, relative to the map: the direction the line runs at the playhead, the chord from 25 m behind it to 25 m ahead of it along the same segment (see [the course](#the-course-and-the-heading)). It lies along the line wherever it stands: at the start and at the end of the route, paused, after a seek in either direction, with the camera let go, in 2D with north up (where it points where the route goes on a map that stays north).

  The map's bearing follows the camera's own smoother `heading`, not the course, so with the camera following, the element points up the screen on a straight stretch and turns against the screen in a bend. `turn: false` leaves the turning to you: the element is still flat on the map and north up, the `frame` event carries `course`, and rotating something inside the element by `course` degrees is the same turn.
- **Before and after.** Hidden before the first frame and after `stop()`, like the round marker (the host is told with a `null` frame). With `showAtStart: true` it stands at the first point of the route, turned to the direction of the first stretch of line, before the first play, after `stop()` and after `setRoute()`, and the frame says `playing: false`. At the end of a flyover it stays at the end, turned to the direction of the last stretch of line, with or without it. This does not change the round marker, which behaves as before.
- **The element is yours.** kart3d never changes its content, its classes or its inline style beyond placing it: MapLibre's own marker classes (`maplibregl-marker`, ...) and its `transform` and `opacity` are added while it is on the map and taken off again when it is cleared or the viewer is destroyed, and the element is not destroyed (you can give it again).

  kart3d moves the element into the map's canvas container, so do not put it in the page yourself, and do not give it a CSS `transition` on `transform` or `opacity` (the marker would lag). MapLibre keeps `mousedown` and `dragstart` on the element from starting a map drag (it adds listeners that call `preventDefault`, which stay on the element), so a press on the marker does not pan the map.
- **Told.** The `frame` event (and the `onFrame` option) gives a [`FlyoverFrame`](#events) for every frame drawn, at the frame rate (the `progress` event is 10 a second), and `null` when the marker is hidden. The metres, the fraction, the position, the course, the heading, the speed over the ground (`speed_mps`, the base pace times the speed set) and whether it plays are there to drive an arrow's size, a trail or a readout. A listener that throws is logged with `console.error` and neither stops the flyover nor the listeners after it.
- **One MapLibre marker per element.** MapLibre's `Marker` puts a `mousedown` and a `dragstart` listener on its element that are never taken off, so kart3d makes one for each element and uses it again when the same element is given again (`setMarker(null)` then `setMarker({ element })`, or a changed `turn`): the listeners do not pile up. A marker that cannot be made (the marker class throwing) is logged with `console.warn`, the element is left as it was and the round marker stays; it never stops the viewer from being made.
- **Known limit.** While the flyover eases the camera to its first view at the start of `play()` (about `EASE_MS`, 800 ms) no frame is drawn, so the marker stays where it was until the first frame: hidden, at the first point with `showAtStart`, or, for a play from the end of a finished flyover, at the end of the route, from where it then jumps to the start.
- **Without a map** (no WebGL) or when the map has lost its context nothing is drawn and nothing throws.

## A 3D marker of your own

An element is flat on the map and cannot stand in the terrain. A host that wants a real 3D thing at the playhead (a car, a figure, a flag) gives `marker` a `layer`: kart3d puts one custom layer on the map and calls it at every draw of the map, in the map's own WebGL pass. The thing then stands on the terrain, is hidden behind ridges by the map's own depth buffer, and is always in step with the camera. kart3d ships **no model, no light, no rule for how big it is on the screen and no rule for how it tilts**: those are yours, and the pose has what they need.

```ts
interface HostMarkerLayer {
  add?(gl: WebGL2RenderingContext, host: { repaint(): void }): void; // make your shaders and buffers
  remove?(gl: WebGL2RenderingContext): void;                          // free them; it must not throw
  render(gl: WebGL2RenderingContext, pose: MarkerPose): void;         // draw
}

interface MarkerPose {
  matrix: Float32Array;     // model metres to clip space, for gl.uniformMatrix4fv
  metersPerPixel: number;   // metres per CSS pixel at the marker, in this draw
  groundAt(forward_m: number, right_m: number): number | null;
  position: [number, number]; // [lon, lat] of the origin
  course: number;           // the line's direction, degrees clockwise from north
  cameraBearing: number;    // the map's bearing in this draw
  cameraPitch: number;      // the map's pitch in this draw
  mode: '2d' | '3d';
  frame: FlyoverFrame;      // the frame it was made from: progress, speed, whether it plays
}
```

A marker has exactly one of `element` and `layer`: both, or neither, is a `TypeError`, and so is a `layer` without a `render` function or an `add` or `remove` that is given and is not a function. `showAtStart` works as for an element; `turn` is the element's and is ignored (the pose has the `course`, and the model's forward axis already lies along it). The round marker is not drawn while one is set.

```ts
// A flat triangle that is always 40 px long, lying just above the ground and pointing along the course.
const triangle: HostMarkerLayer = {
  add(gl) {
    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vs, `#version 300 es
      uniform mat4 u_matrix; uniform float u_metres; uniform float u_lift;
      in vec2 a_xy;
      void main() { gl_Position = u_matrix * vec4(a_xy * u_metres, u_lift, 1.0); }`);
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, `#version 300 es
      precision mediump float; out vec4 c;
      void main() { c = vec4(0.9, 0.2, 0.1, 1.0); }`);
    gl.compileShader(fs);
    program = gl.createProgram()!;
    gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
    buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 1, -0.5, -0.5, 0.5, -0.5]), gl.STATIC_DRAW); // x right, y forward
  },
  remove(gl) {
    if (gl.isContextLost()) return; // nothing to free, and asking only fills the console
    gl.deleteBuffer(buffer); gl.deleteProgram(program);
  },
  render(gl, pose) {
    gl.useProgram(program);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_matrix'), false, pose.matrix);
    gl.uniform1f(gl.getUniformLocation(program, 'u_metres'), 40 * pose.metersPerPixel); // 40 px, whatever the zoom
    // Two pixels above the origin: a shape at z = 0 lies in the terrain's own surface, and the terrain's mesh and the shape then fight over
    // the depth (z-fighting: the triangle flickers and is cut by the hill). A thing with a body stands clear of it the same way.
    gl.uniform1f(gl.getUniformLocation(program, 'u_lift'), 2 * pose.metersPerPixel);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const a = gl.getAttribLocation(program, 'a_xy');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  },
};
let program: WebGLProgram, buffer: WebGLBuffer;

const viewer = createRouteViewer(el, { route, marker: { layer: triangle, showAtStart: true } });
```

`demo/src/layerArrow.ts` is a longer one: an extruded, shaded arrow with a vertex array, face culling and a lean that follows the slope from `groundAt`. The demo shows it with `?marker=layer` (and `&antialias=1`).

**The pose.**

- **`matrix`.** The model's axes are x to the right of the course, y forward along it, z up, in metres (one unit is one metre), and the origin is on the ground at the playhead. The model is level: it does not tilt with the slope (use `groundAt` for that). The matrix is composed in doubles from the map's own matrix and a Float32 is made at the end, so a marker at zoom 20 does not shake. A face that is counter-clockwise from outside in your model is counter-clockwise on the screen: `gl.frontFace(gl.CCW)` with `gl.cullFace(gl.BACK)` is right, with no mirror to allow for.
- **`metersPerPixel`.** The size of a CSS pixel on the ground at the marker, in this draw's camera: `pixels * metersPerPixel` metres is a fixed size on the screen, and a fixed number of metres is life size. Which of the two you want is yours.
- **`groundAt(forward_m, right_m)`.** The terrain's height at a place in the marker's own frame, `forward_m` metres along the course and `right_m` to its right, **minus the height at the origin**: what to lift a wheel by or tilt the body by. It reads the map's terrain at that moment, so call it in `render` (do not keep it). `null` where the terrain there is not known (a tile that has not loaded, and always in 2D).
- **`mode`.** In `'3d'` the origin is on the terrain. In `'2d'` the origin is at height 0 and `groundAt` is always `null`; the map has no terrain there, so nothing hides the marker either.
- **Never under the ground.** In 3D, `render` is **not called** while the terrain under the playhead is not known (its tile has not loaded, or terrain is off), so the marker is never drawn into the hill. A height of 0 from the map counts as "not loaded", unless the reference height there (the route's or the elevation profile's height at the playhead, once known) is within a few metres of sea level (5 m). So at a coast where the route has no heights of its own, nothing is drawn until the profile has its heights; and a 0 with no reference at all is never believed.
- **A new object each draw.** `pose` and its `matrix` are made for that draw: do not keep them.

**When it is called.**

- `render` is called at **every** draw of the map while the marker is shown, with a pose rebuilt for that draw's camera and the last frame's place: while the flyover plays, while it is paused, and while the visitor moves the camera with the flyover idle. kart3d asks the map for a draw whenever the place changes. `host.repaint()` (given to `add`) asks for one more, for something that animates by itself. Nothing is drawn for a `null` frame (before the first frame and after `stop()`, unless `showAtStart` parks it at the first point).
- On entry to `render` depth testing is on (less or equal), depth writing is on, blending is on (premultiplied alpha) and culling is off. The map sets its own state again after every custom layer, so leave GL as you like. Bind your own program, buffers and vertex array each time.
- The element's tie, a `redraw` of the map in each frame that moved the camera, is for element markers only: a layer draws inside the map's own draw and has no need of it.
- There is one layer, `kart3d-host-marker`, between the route's circles and the cursor's marker, so the [cursor](#a-cursor-you-move) stays on top of it.

**Lost context, a new style, a throw.**

- **Lost WebGL context.** MapLibre does not bring custom layers back. kart3d calls `remove` with the context it has (a lost one: it must free nothing and must not throw), and puts the layer back, calling `add` again with the new context, when the map's style is ready again. A switch between 2D and 3D keeps the layer, and `add` is not called again.
- **A new style, and a restart of MapLibre's workers.** If the map's style is made again, the layer is added again the same way: `remove`, then `add`. MapLibre does this through the same path when its worker pool restarts (after a worker died, say) with the graphics context **alive**: your `remove` is then called with a live context, so free what you made for real (do not rely on `gl.isContextLost()` being true), and `add` follows with the same context.
- **The same layer again.** `setMarker({ layer, showAtStart: true })` (or the Vue prop, with a changed `showAtStart`) with the very same `layer` object as the one in place keeps it on the map: no `remove`, no `add`, so your shaders are not rebuilt. Only `showAtStart` is read again. Another `layer` object replaces it, and the same object after it was dropped for a throw starts fresh.
- **Throwing.** A throw from `add` or `render` is caught and warned once with `console.warn`; the layer marker is then dropped and the round marker returns (the viewer goes on). A throw from `remove` is caught and warned once. A `setMarker` with a working marker afterwards starts fresh.

**Mercator only.** The matrix is made for MapLibre's mercator projection, which is what kart3d uses: it never sets a globe projection. A host that sets one itself gets a marker in the wrong place.

**Not in this version.** A car or any other model, a 3D engine (kart3d imports none; a host may drive its own from the pose), draping onto the terrain's tiles (`renderToTerrainTile`) and the globe.

**`antialias`.** The map's context has no antialiasing by default (MapLibre's default), so the edges of a 3D marker are jagged. `antialias: true` in the options (the Vue prop `antialias`) makes the context with it. It is read once, when the viewer is made, and cannot change later. See [Options](#options).

## The map for a host that draws its own layers

A host that has its own live data (a moving position, a trail, its own pins, a 3D model) and wants it on kart3d's map, its terrain, its basemaps, its theme and its credits, makes a **map viewer** and draws on the MapLibre map itself. kart3d hands out the map, tells the host when to draw again, and makes the pose a 3D model needs; the data, the layers and the camera are the host's. None of this needs a route, and all of it is also on a route viewer, except `hostCamera`.

```ts
import { createMapViewer } from 'kart3d';

const viewer = createMapViewer(element, { controls: false, hostCamera: true, antialias: true, theme: 'dark' });

// Called now if the style is there, and again after every style made later: put your sources and layers on here, every time.
viewer.onStyleLoad(({ map }) => {
  if (!map.getSource('trail')) map.addSource('trail', { type: 'geojson', data: trail });
  if (!map.getLayer('trail-line')) map.addLayer({ id: 'trail-line', type: 'line', source: 'trail' });
  if (!map.getLayer('car')) {
    map.addLayer({
      id: 'car',
      type: 'custom',
      renderingMode: '3d',
      onAdd: (_map, gl) => myModel.make(gl),
      onRemove: (_map, gl) => myModel.free(gl),
      render: (gl, args) => {
        const pose = viewer.poseAt(args.defaultProjectionData.mainMatrix, { position: here.lonLat, course: here.course });
        if (pose) myModel.draw(gl, pose); // null: the terrain under it is not known yet, or it is not on the screen
      },
    });
  }
});
```

### `getMap(): Map | null`

The viewer's MapLibre map (`import type { Map } from 'maplibre-gl'`: the type is the one of the `maplibre-gl` your page has, kart3d's peer range is `^6.21.0`). It is `null` before the map's style has loaded for the first time, with no WebGL, and after `destroy()`; the same object every time otherwise.

**It is an escape hatch, and its stability is MapLibre's**: what a method of the map does, and whether it still exists in the next MapLibre, is for MapLibre's own documentation and changelog to say, not kart3d's.

kart3d owns and changes, on its own, the layers and sources whose ids start with `kart3d-`, the terrain, the sky, and the basemap layers' paint and visibility (switch those with `setBasemap`, `setMode` and `setTheme`); do not remove or restyle them. The one exception is a host that draws its own basemap under a style of its own, with a single basemap in `sources`: hiding that basemap's layer is supported, and kart3d does not show it again (see [A vector basemap of your own](#a-vector-basemap-of-your-own)).

Your own sources and layers are yours, under ids of your own. Do not call `remove()` on the map: `destroy()` does. kart3d never installs a `transformCameraUpdate` and never calls `setProjection` or `setPixelRatio`, and on a viewer with `hostCamera` never `setMaxPitch` either, so a host may use them: the pixel ratio, for one, is MapLibre's own (`map.setPixelRatio(1.5)` on a phone that is short of fill rate). A `transformCameraUpdate` is for a map viewer (made with `createMapViewer`, in particular one with `hostCamera`): on a route viewer the flyover moves the camera with `jumpTo`, and every one of those would pass through it, so a host that installs one there rewrites the flyover's camera.

Do not replace the style with `setStyle`: kart3d's layers and sources would go with it.

### `onStyleLoad(listener): () => void`

`listener({ map, reloaded })` is called as soon as the map has a style that takes layers and sources (at once, from inside `onStyleLoad`, if it has one now), and again after every style made later: MapLibre makes the style again when a lost graphics context is restored or its worker pool restarts, and it brings back the sources and ordinary layers that were on the map (seen on 6.21), but **not a custom layer** (it says so in the console: "cannot be restored after WebGL context loss. You will need to re-add it manually").

So put your sources and layers on in the listener and guard each with `getSource` or `getLayer`, and your custom layer is there each time, with a new `onAdd` and the new context. `reloaded` is `false` for the first style the map has had and `true` for the later ones. It is called after kart3d's own layers, the theme and (on a route viewer) the route are in place, and never with no WebGL or after `destroy()`. A listener that throws is logged with `console.error` and never stops the others. It returns the function that removes it; `destroy()` removes them all.

### `poseAt(matrix, target): MarkerPose | null`

The pose of [a 3D marker of your own](#a-3d-marker-of-your-own), for a place of your own and not the flyover's: model metres to clip space, the size of a pixel, the ground around the origin, the camera. Call it from your custom layer's `render`, once per draw, with `args.defaultProjectionData.mainMatrix`, the 16 numbers MapLibre gives a custom layer for the map's own (mercator) space to clip space. A pose is made for that draw: do not keep it. It reads the map and never changes it.

```ts
interface PoseTarget {
  position: [number, number];  // [lon, lat] of the model's origin
  course: number;              // the way it points, degrees clockwise from north
  reference?: number | null;   // the ground's height here, if you know it (see below)
  frame?: Partial<Omit<FlyoverFrame, 'position' | 'course'>>; // what your layer reads of pose.frame
}
```

- **In 3D** the origin stands on the terrain as it is now (read at the draw, not kept: it changes as finer tiles arrive), the model is level and at life size, and `groundAt(forward_m, right_m)` gives the ground around it, so a model can tilt to the slope. **In 2D** the origin is at height 0 and `groundAt` is `null`. `pose.mode` says which.
- **`null`** is returned where nothing should be drawn: in 3D while the terrain under the position is not known (a model is never drawn under the ground), when the position is behind the camera or the matrix is not one, when `position` is not two finite numbers or `course` is not a finite number, before the style has loaded, while the graphics context is lost, with no WebGL and after `destroy()`. A matrix that is not 16 numbers long is a `TypeError`.
- **`reference`.** The map answers 0 for a tile that has not loaded, so a reading of 0 is believed only where `reference` says the ground is within 5 m of sea level. A host with a position at the coast gives its GPS altitude, or the height of its route there; without it, a position at sea level gives `null` until the map answers with something else.
- **`frame`.** `pose.frame` is what a layer written for the flyover's marker reads (`progress_m`, `speed_mps`, `playing`). Fields you leave out are `progress_m` 0, `fraction` 0, `heading` the course, `speed_mps` 0 and `playing` false; `position` and `course` are always the two above. kart3d reads nothing else of it.

### `hostCamera`

With `hostCamera: true` the host moves the camera (for example with `map.setTransformCameraUpdate(...)`, or a `jumpTo` every frame), and kart3d leaves it alone after the map is made: it never calls `easeTo`, `jumpTo` or `fitBounds`, never changes the map's pitch limit and sets no `transformCameraUpdate`. Concretely, `fit()` does nothing, and `setMode` (and the automatic fall to 2D when the terrain does not come) switches the terrain, the hillshade and `getState().mode`, and leaves the tilt where the host has it.

The map is made once with `center`, `zoom`, `bearing`, a pitch of 60 in 3D (0 in 2D) and a pitch limit of 85 in both modes, so a host's tilt is never held down in 2D. What belongs to the visitor still works: MapLibre's gestures and, with `controls: true`, the rail's zoom and compass buttons move the camera as on any map, so a host that decides what each gesture does passes `controls: false` and draws its own buttons. A route viewer has no `hostCamera`: its flyover is a camera.

### `onContextChange(listener): () => void`

`listener({ status, map })` with `status` `'lost'` when the browser takes the map's graphics context away (the map is blank) and `'restored'` when it is given back, also when MapLibre restarts its workers (it then says lost and restored with a live context). A restored context is followed within milliseconds by a style load, which is where the layers go back (`onStyleLoad`). A context that never comes back is a `'lost'` with no `'restored'`: a host that wants to give up after a while keeps its own timer.

The same moments are in the state, as **data**: `getState().error` is `{ code: 'webgl_lost', message }` while the context is lost and gone after, and the `state` event says so. `code` is the stable part; `message` is the text of `strings.webglLost` (Norwegian by default, whatever words you pass in your `strings`), which the viewer also draws over the box. A host that words it itself passes its own `webglLost`.

`antialias` (the context's, read once), `controls: false`, `sources`, `theme` and `strings` are options of the map viewer as before and work with all of the above. See the demo's `?hostMap=1` (`demo/src/hostMap.ts`): a ring line, a 3D arrow circling on it and a chase camera, all the page's own.

### A vector basemap of your own

A host with its own MapLibre vector style (its own tiles, glyphs and sprite) shows it under kart3d's terrain, route, flyover and controls without any change to kart3d: kart3d's raster basemap is replaced by putting the host's layers under it. It was tried (MapLibre 6.22, a PMTiles basemap and terrain, 2D and 3D, a route and the controls) and works; this is how, and what to look out for.

```ts
import { createRouteViewer } from 'kart3d/route';

const viewer = createRouteViewer(element, {
  route,
  theme: 'light',        // the host's style is one look: kart3d's dark theme dims its own rasters only
  basemap: 'host',
  profile: false, profileToggle: false, routeCard: false, // the host draws these itself (all optional)
  sources: {
    // One placeholder basemap: kart3d wants a basemap, and a hidden layer asks for no tile (checked: no request for the placeholder's tiles was made in 2D or 3D). Its credit is the host map's.
    basemaps: { host: { tiles: 'https://host.example/never-fetched/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 14, attribution: '© Map data' } },
    // The elevation model, read by MapLibre: a scheme you registered with `addProtocol` works here too.
    terrain: { tiles: 'https://host.example/terrain/{z}/{x}/{y}.webp', tileSize: 512, maxzoom: 12, encoding: 'terrarium', attribution: 'Terrain data' },
  },
});

viewer.onStyleLoad(({ map }) => {
  map.setGlyphs(style.glyphs);
  map.setSprite(style.sprite);
  for (const [id, source] of Object.entries(style.sources)) if (!map.getSource(id)) map.addSource(id, source);
  for (const layer of style.layers) {
    // Under the placeholder: the route, the cursor and the marker stay above the host's map. Its background is kart3d's.
    if (layer.type !== 'background' && !map.getLayer(layer.id)) map.addLayer(layer, 'kart3d-basemap-host');
  }
  map.setLayoutProperty('kart3d-basemap-host', 'visibility', 'none');
});
```

- **Do not `setStyle`.** The new style has none of the `kart3d-` layers and sources: the route, the terrain, the hillshade and the sky are gone, and the viewer stays on "loading terrain" with nothing to load.
- **Put the host's layers under the placeholder basemap layer (`kart3d-basemap-<id>`).** Layers added without a place go above the route. The route, the cursor and the marker then draw over the host's labels, which is what a route on a map wants.
- **One look for the hillshade.** kart3d draws its own hillshade in 3D only. A host style that has a hillshade layer of its own draws both in 3D (twice the shading): hide the host's in 3D (`viewer.on('state', ...)` and `setLayoutProperty(id, 'visibility', ...)`) and let it show in 2D.
- **With one basemap the rail has no map layers button** (a list of one is no choice), and the help leaves its row and its key out.
- **What kart3d does not watch.** The tile errors of the host's own sources are not counted, so no «tiles failed» message is shown for them; the viewer's `tiles_failed` is about the placeholder only. The dark theme changes kart3d's background, sky and rasters, not the host's layers.
- **The elevation profile reads its terrain with `fetch`**, which cannot read a scheme registered with `addProtocol`. With a route that has heights of its own (the usual GPX) the profile is made from them and nothing is fetched; without (checked with the heights taken out of the route), the profile is `unavailable`.
- Give MapLibre its worker URL first, as for any host (see [hosting](hosting.md)).

## A cursor you move

A host that draws its own elevation or speed graph next to the viewer wants the place under its pointer shown on the route. `seek(metres)` is wrong for that: it moves the playhead and the camera with it, so the view would jump about while the pointer moves over the graph. `setCursor` is a passive marker: it changes with your pointer and leaves the camera, the playhead and the playback alone.

```ts
// A distance along the route, in metres: the host's graph knows its x axis in metres.
graph.addEventListener('pointermove', (e) => viewer.setCursor({ distance: graph.metresAt(e.offsetX) }));
graph.addEventListener('pointerleave', () => viewer.setCursor(null));

// Or a coordinate, when the graph's sample is a point: it is snapped to the nearest place on the route.
viewer.setCursor([10.4, 63.4]);

const where = viewer.getCursor(); // { distance: 1234.5, position: [10.4, 63.4] }, or null
viewer.on('cursor', (c) => console.log(c)); // the same, each time it moves or goes
```

```vue
<Kart3dViewer :route="route" :cursor="hover" />  <!-- hover: { distance: number } | [lon, lat] | null -->
```

- **The target** (`CursorTarget`) is `{ distance: number }`, the metres along the route as `seek` and `progress_m` count them (a gap in the route has no length), or `[lon, lat]`. A distance beyond the route is clamped to its start or end, as `seek` clamps. A coordinate is snapped to the nearest place on the route, along the line the flyover's own marker rides, so a cursor at a distance is exactly where the position marker is at that distance. `null` removes it. `distanceAt` is not a method: `getCursor().distance` after `setCursor([lon, lat])` is the snapped distance.

  **A route that passes near itself** (an out-and-back, a loop that closes) has two places for one coordinate: a `[lon, lat]` snaps to the nearer of them, with no memory of where the cursor was before, so it may jump between the passes where they are about as near. A host that knows the distance (it is drawing a graph over the route) should send `{ distance }`.
- **What is drawn.** A second marker on the map (the layer `kart3d-route-cursor-marker`, on top of the route and the position marker), smaller than the position marker and in another colour: violet (`#7c3aed`) in the light theme and a lighter violet (`#b79cff`) in the dark one, with a white ring: a colour of the map theme, not a `--kart3d-*` variable. And on the elevation profile a tick in the same colour: a line through the plot at that distance with an open ring where it crosses the curve, under the playhead's dot. Where the graph is not shown (hidden with its button, still loading, or unavailable) the same tick is drawn across the slim scrub bar. The tick is a picture: it takes no pointer and is not read out by the slider.
- **Never the camera.** Nothing is moved, eased or fitted, the playhead and `progress`, `frame` and `state` are not touched, and `playing` stays what it was. It is a map layer of its own: it works with a [marker of your own](#a-marker-of-your-own) set (the host marker stands at the playhead, the cursor wherever you point), in 2D and in 3D, while the flyover plays or is paused and while the camera is [detached](#free-look-and-follow). Your own marker is an element above the map's canvas and the cursor is drawn in the canvas, so where the two stand on the same place (the pointer is at the playhead) your element hides the cursor.
- **Far from the route.** A `[lon, lat]` further than 200 m (the constant `CURSOR_MAX_OFFSET_M`, not a setting) from the nearest place on the route is not a place on the route. Nothing is drawn for it and **a cursor that was there is cleared**: the pointer has gone where the route is not, and the old marker would claim a place the host is no longer pointing at. A `NaN` distance or coordinate is treated the same way. A distance is never "far": it is clamped.
- **When it goes.** `setRoute()` (with a route or with `null`) and `stop()` clear it, and a cursor set while there is no route is not drawn and not kept. Play, pause, `seek`, 2D and 3D, a detached camera and a theme change leave it where it is (a theme change recolours it). A cursor given before the style has loaded is drawn when the route is.
- **Told.** The `cursor` event (`RouteCursor | null`) is sent when the cursor moves or goes, not for the same place twice. A `setCursor` with the place already shown draws nothing, so it is cheap to call on every pointer move.
- **Wrong input.** Anything but `null`, `{ distance: number }` or a `[number, number]` throws a `TypeError` and leaves the cursor as it was. With the Vue component it arrives as the `error` event.
- **Cost.** A coordinate is looked up over the points the flyover's route is resampled to (every 10 m, wider on a very long route, at most about 20 000 points): well under a millisecond. The first cursor on a route builds that list once (the same resampling the flyover does for its first play, a one-time cost that grows with the route's length); later ones reuse it until the route changes. A `{ distance }` needs no search at all.

```ts
interface RouteCursor {
  distance: number;               // metres along the route, after clamping or snapping
  position: [lon: number, lat: number]; // on the route
}
type CursorTarget = { distance: number } | readonly [lon: number, lat: number];
```

## Events

`viewer.on(event, listener)` returns an unsubscribe function. Listeners are called with a copy.

| Event | On | Payload | When |
|---|---|---|---|
| `'state'` | both | `ViewerState` (a route viewer: `RouteViewerState`) | Something discrete changed: basemap, mode, theme, terrain, ready, an error, and on a route viewer the flyover's discrete state (playing, following, north up, the follow distance, ended, speed, a new route, a failure). Only on a change. |
| `'progress'` | route | `FlyoverProgress` | About 10 times a second while the flyover plays, and on seek, stop and a new route. |
| `'frame'` | route | `FlyoverFrame \| null` | For a [host marker](#a-marker-of-your-own): every frame the flyover draws, at the frame rate, with the marker's place; and `null` when the marker is hidden (before the first frame, after `stop()` without `showAtStart`). Sent whether or not a `marker` is set (with none, a `null` is what `stop()` and a new route send, and there is nothing to place). A listener that throws is logged and does not stop the flyover or the other listeners. |
| `'cursor'` | route | `RouteCursor \| null` | The [cursor](#a-cursor-you-move) moved or went (`setCursor`, and `setRoute` and `stop`, which clear it). Not sent for the same place twice, and not sent when there was none to clear. |
| `'cut'` | route | `CutEvent` | The flyover crosses a gap between two segments. |
| `'profile'` | route | `ProfileInfo` | The elevation profile changed (loading, ready, unavailable, none). Subscribing is what makes the viewer fetch the terrain tiles for it. |

`FlyoverProgress`:

| Field | Type | Meaning |
|---|---|---|
| `progress_m` | `number` | Metres along the route. |
| `fraction` | `number` | 0 to 1. |
| `position` | `[lon, lat] \| null` | The playhead, or `null` before the first frame and after stop. |
| `altitude` | `number \| null` | The camera's height in metres above sea level; `null` in a flat map. |
| `heading` | `number \| null` | Degrees, 0 = north: the flyover camera's heading, a smoothed look-ahead (a mean over 200 m, 1000 m on a drive or a transit trip, low-passed over about a third of a second). The map's bearing follows it while the camera follows. Not the direction of the line under the playhead: that is `course`. Only in this event, not in `getFlyover()`. |
| `course` | `number \| null` | Degrees, 0 = north: the direction the route runs at the playhead, see [the course](#the-course-and-the-heading). `null` where `position` is. Only in this event, not in `getFlyover()`. |

`FlyoverFrame` (the `frame` event):

| Field | Type | Meaning |
|---|---|---|
| `progress_m` | `number` | Metres along the route. |
| `fraction` | `number` | 0 to 1. |
| `position` | `[lon, lat]` | The playhead, where the marker stands. |
| `heading` | `number` | Degrees clockwise from north: the flyover camera's heading, a smoothed look-ahead (a mean over 200 m, 1000 m on a drive or a transit trip, low-passed over about a third of a second), whatever the map's bearing is. The map's bearing follows it while the camera follows. It is not the direction of the line under the playhead in a bend or at the ends of the route: that is `course`. |
| `course` | `number` | Degrees clockwise from north: the direction the route runs at the playhead, whatever the map's bearing is, see [the course](#the-course-and-the-heading). What kart3d turns a host marker to, and what to read for `turn: false`. |
| `speed_mps` | `number` | How fast the playhead moves along the route while it runs, in metres a second: the base pace (`FLYOVER_SECONDS_PER_KM`, within the minimum and maximum duration) times the speed set with `setSpeed`. It is the flyover's pace, not a measured speed, and it is also set in a frame drawn while paused: use `playing` to tell. |
| `playing` | `boolean` | `true` while the flyover plays (a cut included), `false` in a frame drawn while it does not: the start of the route (`showAtStart`), a seek while paused, a pause, the end. |

### The course and the heading

Two directions come with every frame, and they are not the same thing.

- **`heading`** belongs to the camera. It is the circular mean of the directions of the route over a window ahead of the playhead (200 m on foot, 1000 m for a drive or a transit trip), low-passed in time (about 0.35 s), so a zigzag or a hairpin does not swing the view. The map's bearing follows it while the camera follows, which is why the route runs up the screen. At the ends of the route and in a bend it can be tens of degrees off the line itself, 45 degrees at a right-angle corner.
- **`course`** belongs to the line. It is the direction of the chord from 25 m behind the playhead to 25 m ahead of it, along the same segment. It is a plain function of the place on the route, with no memory and no filter in time: the same metre gives the same course whether the flyover plays, is paused, was seeked forward or back, has its camera let go, is in 2D north up, or is parked at the start or the end.

  At the start of a segment it is the chord ahead, at its end the chord behind; it never reaches across a gap between segments; on a segment shorter than the arm it is the direction of the whole segment; where a chord has no length (a line that goes out and comes back on itself) it is the direction of the nearest step that has one, and a segment that is one place takes the nearest segment's end or start. In a bend it turns through the bend over the two arms (50 m), from the leg before to the leg after; a few metres from a right-angle corner it has already turned part of the way.

Use `course` for anything that stands on the line (a marker, an arrow, a vehicle), and `heading` only if you want to know where the camera looks. Nothing that reads `heading` has changed.

`CutEvent`: `{ at_m, duration_ms, from, to }`. `at_m` is the metre along the route where the gap is, `duration_ms` the whole fade out and in (500, the jump is half way), `from` and `to` are `[lon, lat]` of where the camera was looking and where it will look. The built-in interface draws the fade; with `controls: false` you can draw your own.

## State

`ViewerState` (`getState()` and the `state` event):

| Field | Type | Meaning |
|---|---|---|
| `basemap` | `string` | The chosen basemap. The map shows it when its style is loaded (see `setBasemap`). |
| `mode` | `'2d' \| '3d'` | The chosen mode, on the same terms. |
| `theme` | `'light' \| 'dark'` | The theme on show: the `theme` option, or for `'auto'` the system setting at this moment. Also set without WebGL. |
| `terrain` | `'off' \| 'loading' \| 'ok' \| 'unavailable'` | `'off'`: 2D, terrain not asked for. `'loading'`: 3D, tiles pending. `'ok'`: a terrain tile has loaded. `'unavailable'`: the elevation model failed (also in 2D, until 3D is asked for again). |
| `ready` | `boolean` | The map has loaded its style and first view. |
| `error` | `ViewerError \| undefined` | Absent when nothing is wrong. See [Errors](#errors). |

`RouteViewerState` adds `flyover?: FlyoverSnapshot`, present on a viewer with a map. The playhead is not in the state: use `getFlyover()` or the `progress` event.

`FlyoverSnapshot` (the discrete facts):

| Field | Type | Meaning |
|---|---|---|
| `hasRoute` | `boolean` | The viewer has a route with some length to fly. |
| `playing` | `boolean` | Playing, including the ease at the start and a cut. |
| `following` | `boolean` | The camera rides the rig. `true` from the start, `false` from the moment the user moves the map (a drag, a rotate, a tilt, «Vis hele ruta», the compass; not the compass of a following 2D flyover, which switches north up; and a zoom, unless the camera follows: then it is the follow distance) until `follow()` or the next `play()`. While `playing` and not `following`, show «Følg». See [Free look and follow](#free-look-and-follow). |
| `northUp` | `boolean` | North is up in a 2D flyover instead of the map turning with the route. `false` from the start; set with `setNorthUp` (the built-in compass during a following 2D flyover); it lasts through pause, stop, seek, `setRoute` and a change of mode, and has no effect in 3D. See [North up in 2D](#north-up-in-2d). |
| `zoomOffset` | `number` | The follow distance in zoom levels from the preset's own: `0` from the start, positive closer, negative further out, within `-3` and `3`. Changed by a zoom the user makes while the camera follows and by `setFollowZoom` (the rail's reset sets it to 0); it lasts through pause, stop, seek, `setRoute` and a change of mode. In `state` it changes when a gesture has ended. See [Zoom while the camera follows](#zoom-while-the-camera-follows). |
| `ended` | `boolean` | The playhead reached the end. |
| `failed` | `boolean` | Five frames in a row failed and the flyover paused itself (one `console.warn`). `play()` tries again. |
| `speed` | `0.5 \| 1 \| 2 \| 4 \| 8` | The playback speed. |
| `length_m` | `number` | Horizontal length of the route in metres (gaps have none). |
| `duration_s` | `number` | How long the whole route takes at 1x. |
| `preset` | `'foot' \| 'drive'` | The camera preset, chosen from the route's `activity`. |

`FlyoverState` (`getFlyover()`) is a snapshot plus the live playhead: `progress_m`, `position` (`[lon, lat] \| null`) and `altitude` (`number \| null`).

`ProfileInfo`: `{ status: 'none' | 'loading' | 'ready' | 'unavailable', data: ProfileData | null }`. `none`: no route. `loading`: terrain tiles are on their way. `ready`: `data` is there. `unavailable`: the heights could not be had (a small note replaces the profile; flying does not depend on it). `ProfileData`: `{ length_m, source: 'route' | 'terrain', distances_m, heights_m, min_m, max_m }`, with `null` in `heights_m` as a break in the line (a gap between segments, or no height).

One profile has one height source: the route's own `ele` if every point has one, the terrain otherwise, never a mix. **Heights that are all the same number count as no heights:** a route of three points or more whose every point carries the identical height (a device that reports one fixed altitude, a GPX with `<ele>0</ele>` everywhere) is treated like one with none, so the profile's `source` is `'terrain'` and the flyover's camera does not aim at the constant either. Two distinct values, however close, are real heights, and a route of fewer than three points is left alone.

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

A server render with `vue/server-renderer` is in the tests, and the component was run in a Vite app in a browser. **Not tried:** a real Nuxt app or an Inertia app with SSR; test it in yours. With Vite, MapLibre also needs [its worker URL](hosting.md#maplibres-worker).

Props (`Kart3dViewerProps`):

| Prop | Type | Default | Followed after mount |
|---|---|---|---|
| `route` | `RouteDocument \| null` | `null` | Yes: calls `setRoute`. |
| `basemap` | `string` | `'topo'` | Yes: calls `setBasemap`. |
| `mode` | `'2d' \| '3d'` | `'3d'` | Yes: calls `setMode`. |
| `theme` | `'auto' \| 'light' \| 'dark'` | `'auto'` | Yes: calls `setTheme`, after the render, so that an ancestor's attribute that changes in the same render (`:data-theme`) is already on the page when the viewer reads your CSS variables. To make the viewer read them again without a change of theme, call `setTheme` with the value on show on the exposed `viewer`: Vue sees no change in a prop that keeps its value ([Hosting](hosting.md#following-a-sites-theme-switch) has a sketch). |
| `profile` | `boolean` | shown, hidden in a box under 420 px | No: read once (the dock's button is the visitor's own). |
| `profileToggle` | `boolean` | `true` | No: read once. `false` leaves the dock's profile button out. |
| `routeCard` | `boolean` | `true` | No: read once. `false` leaves the route card out. |
| `strings` | `Partial<Strings>` | Norwegian | No: read once. |
| `controls` | `boolean` | `true` | No. |
| `fullscreen` | `boolean` | `true` | No: read once. `false` leaves the full-screen button out. |
| `credits` | `boolean` | `true` | No: read once. `false` leaves kart3d's own credits line out (the host shows them). |
| `marker` | `HostMarker \| null` | `null` | Yes: calls `setMarker`, with the object as it is (the element and the layer are not made reactive), when the prop gets a new value or when the `element`, `layer`, `turn` or `showAtStart` of a reactive marker changes. A plain object that is mutated cannot be seen: give a new one. See [A marker of your own](#a-marker-of-your-own) and [A 3D marker of your own](#a-3d-marker-of-your-own). |
| `antialias` | `boolean` | `false` | No: read once, a WebGL context's antialiasing is fixed for its life. See [Options](#options). |
| `cursor` | `CursorTarget \| null` | `null` | Yes: calls `setCursor` with a plain copy, when the value changes (a new `{ distance }` or `[lon, lat]` with the same numbers is no change; a change inside a reactive array or object is seen). A cursor given from the start is set once the viewer exists. The viewer clears its cursor on a new route and on `stop()`, and the prop is applied again only when it changes. An invalid value arrives as the `error` event. See [A cursor you move](#a-cursor-you-move). |
| `autoplay` | `boolean` | `false` | No. |
| `sources` | `SourcesConfig` | the defaults | No. |
| `drawBudget` | `number` | `20000` | No. |
| `height` | `number \| string` | none | Yes (it is the container's style): a number is pixels, a string any CSS length. |

A host with a strict policy, its own theme switch and its own words should read [Hosting](hosting.md). The props that are read once take effect when the viewer is made; give the component a new `:key` to make a new viewer. The props are one way: the viewer can change its own mode and basemap (its rail has the buttons), and the props do not follow. Setting a prop to the value it already has does nothing, even if the viewer has moved away from it; to force a state, call the exposed `viewer`.

Events:

| Event | Payload | When |
|---|---|---|
| `state` | `RouteViewerState` | As the viewer's `state` event. |
| `progress` | `FlyoverProgress` | As the viewer's. |
| `cut` | `CutEvent` | As the viewer's. |
| `frame` | `FlyoverFrame \| null` | As the viewer's, for a `marker`. The viewer is given a listener at mount only when an `@frame` listener exists then; one added later does not turn it on. |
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
| `title` | `string` | Optional. Shown in the [route card](#the-route-card). |
| `activity` | `'walk' \| 'run' \| 'bike' \| 'ski' \| 'drive' \| 'transit' \| 'other'` | Optional. Chooses the flyover's camera: `drive` and `transit` fly higher and further back and grow with speed; everything else, and a missing one, flies like a foot trip. A GPX file does not say what kind of trip it was: set it yourself. |
| `eleSource` | `'gps' \| 'barometer' \| 'terrain' \| 'unknown'` | Optional. Where the heights came from. Informational. |
| `stats` | `{ distance_m?, ascent_m?, descent_m?, max_alt_m?, duration_s? }` | Optional. As the producer measured them; `kart3d prepare` fills them in. The route card shows all but `duration_s`, which is never shown. **Leave out a figure you do not have** rather than sending 0: a figure you give is shown as given (a 0 too), and one you leave out (`ascent_m`, `descent_m`, `max_alt_m`) is taken from the elevation profile once the viewer has one, the way the distance falls back to the length of the drawn route. |
| `points` | `{ lon, lat, kind: 'start' \| 'end' \| 'poi' \| 'photo', title?, image? }[]` | Optional. `parseGpx` puts waypoints here as `poi`. |
| `startedAt` | ISO 8601 string | Optional. `parseGpx` takes it from the first time in the file. |

**What the viewer uses:** `segments` (the line, the flyover, the elevation profile) and `activity` (the camera preset).

`title` and four of the `stats` (`distance_m`, `ascent_m`, `descent_m`, `max_alt_m`) are shown in the [route card](#the-route-card). `duration_s`, `eleSource`, `points`, `startedAt` and the segments' `times` are validated and carried for your own page; the viewer does not draw or show them. (It draws the start and end of the line as circles, whatever `points` holds.) A route is validated when it is set; a bad one throws a `RouteError` that names the point.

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
| `keepInDark` | Optional, default `false`. A basemap that has a dark look of its own sets `true`: the dark theme then leaves it as it is (MapLibre's own raster paint) instead of dimming it, as it does every other basemap. It applies when the viewer is made in dark, when the theme changes and for a basemap that is not on show, so a switch of basemap shows each layer with its own paint. The light theme is the same either way. The three shipped basemaps do not set it. |

| `TerrainSource` field | Meaning |
|---|---|
| `tiles` | A tile URL template, `{z}/{x}/{y}`. |
| `tileSize` | 512 for Mapterhorn. |
| `maxzoom` | 16 for Mapterhorn: above it MapLibre overzooms instead of asking for tiles that do not exist. |
| `encoding` | `'terrarium'` or `'mapbox'`. |
| `attribution` | HTML for the credit, without a label: the viewer puts «Terreng:» (or «Terrain:», from the strings) in front. |

Terrain is always shown at true height (exaggeration 1): that is not a setting. **What is HTML and what is text:** the `attribution` strings above are HTML and are rendered as HTML (the one `innerHTML` in the interface), so they must come from your own configuration and never from user input.

Every other string you give the viewer, the credits' `terrainCreditLabel` included, is text: the label is escaped before it is put in front of the terrain credit, so a translation with `<` or `&` in it is shown as written. Whoever swaps a source answers for its terms and credit. The viewer draws the credits on every view, also in 2D, unless you pass `credits: false` and show them yourself (see Options).

## Strings

The interface is Norwegian by default (`nb`); `en` ships too. Pass `strings: { ...en }`, or only the keys you want to change. The shipped `nb` and `en` are frozen; the viewer works on its own copy. The keys are the same in both (tested).

| Key | Used for | `en` |
|---|---|---|
| `fitRoute` | The fit button | Show whole route |
| `mode3d` | The text of the 2D/3D toggle: it is pressed in 3D and not pressed in 2D (`aria-pressed`), so one word serves both | 3D |
| `mode2d` | Not on the toggle itself. The help names the toggle «2D / 3D», from `mode2d` and `mode3d` | 2D |
| `modeLabel` | The 2D/3D toggle, for screen readers (followed by the mode) | View |
| `basemapLabel` | The map layers button and its list, for screen readers | Map layer |
| `mapControlsLabel` | The group of map buttons in the rail, for screen readers | Map controls |
| `zoomIn`, `zoomOut` | The zoom buttons (only with a mouse: a fine pointer or hover) | Zoom in, Zoom out |
| `zoomReset` | The rail's last button, on a route viewer, shown while the flyover's camera distance is not the preset's own (`zoomOffset` is not 0), also on a touch screen: puts it back | Reset camera distance |
| `compassLabel` | The compass: a press turns north up | North up |
| `compassTurnLabel` | The compass while a 2D flyover plays with north up on (the button is pressed): a press lets the map turn with the route again | Turn the map with the route |
| `fullscreenEnter`, `fullscreenLeave` | The full-screen button, named for what a press does now (`aria-label` and tooltip): `fullscreenEnter` while the viewer is in the page, `fullscreenLeave` while it fills the screen. The button is also `aria-pressed` then, and its icon changes | Full screen, Exit full screen |
| `flyoverLabel` | The group of flyover buttons in the dock, for screen readers | Flyover |
| `basemap_<id>` | The label of the basemap with that id: `basemap_topo`, `basemap_toporaster`, `basemap_topograatone`, and `basemap_mine` for a basemap you add. A basemap without a key is labelled with its id. | Map, Hiking map, Greyscale |
| `terrainUnavailable` | Status line when the elevation model failed | Terrain is unavailable right now. The map is shown flat in 2D. |
| `terrainLoading` | Status line while terrain loads | Loading terrain … |
| `tilesFailed` | `ViewerError` `tiles_failed` | Map tiles could not be loaded. Check your connection and try again. |
| `webglMissing` | `ViewerError` `webgl_missing`, shown instead of a map | Your browser does not support WebGL, which is needed to show the map in 3D. … |
| `webglLost` | `ViewerError` `webgl_lost` | The map lost its graphics context. It often comes back by itself; if not, reload the page. |
| `terrainCreditLabel` | In front of the terrain credit (text: it is escaped) | Terrain |
| `play`, `pause`, `stop` | The flyover buttons (`play` and `pause` are one button) | Play, Pause, Stop |
| `follow` | The pill above the dock while the flyover plays and the camera is detached: brings the camera back | Follow |
| `speedLabel` | The speed button and its list, for screen readers | Speed |
| `profileLabel`, `profileLoading`, `profileUnavailable` | The elevation profile: its name for screen readers and its two notes | Elevation profile, Loading elevation profile …, The elevation profile is not available. |
| `profileShow`, `profileHide` | The dock's profile button, named for what a press does now (`aria-expanded` says whether it is shown) | Show elevation profile, Hide elevation profile |
| `scrubLabel` | The name of the slider while the slim scrub bar stands in for the profile | Position along the route |
| `profileHeightLabel` | In front of the height in the slider's spoken value: «0,4 km / 5,0 km, høyde 312 m» | elevation |
| `routeCardLabel` | The route card (top left), for screen readers | Route |
| `statDistance`, `statAscent`, `statDescent`, `statHighest` | The word for each figure of the route card, for screen readers and the tooltip: «Distanse 5,0 km» | Distance, Ascent, Descent, Highest point |
| `unitKm`, `unitM` | The units of the route card, the dock's readout, the slider's value and the profile's axis | km, m |
| `decimalSeparator` | The character between the whole and the decimals of every number the interface shows: the route card, the dock's readout, the speeds («0,5×»), the profile's axis and readout, the slider's value (`,` in Norwegian, `.` in English) | . |
| `helpLabel`, `helpClose`, `helpTitle` | `helpLabel`: the «?» button in the rail (name and tooltip) and the name of the `?` key's row in the help. `helpClose`: the help's close button (name and tooltip). `helpTitle`: the help's heading, which also names the dialog for screen readers | Help, Close, How to use the map |
| `helpMapHeading`, `helpMouseLabel`, `helpTouchLabel` | The help's first section and the headings of its two gesture groups | The map, Mouse, Touch |
| `helpMouseDrag`, `helpMouseWheel`, `helpMouseTurn` | The mouse gestures: drag, wheel, right-drag or Ctrl-drag (turning; tilting in 3D) | Drag to move the map. … |
| `helpTouchDrag`, `helpTouchPinch`, `helpTouchTurn`, `helpTouchTilt` | The touch gestures: one finger, pinch, twist, two fingers up or down (tilting, in 3D) | Drag with one finger to move the map. … |
| `helpFlyoverHeading`, `helpFlyPlay`, `helpFlyStop`, `helpFlySpeed`, `helpFlyFollow` | The flyover section. Each line comes after the name of its button, taken from `play`, `pause`, `stop`, `speedLabel` and `follow`; `helpFlySpeed` comes before the speeds («0,5× · 1× · 2× · 4× · 8×») | The flyover, Starts the flyover along the route, … |
| `helpProfileHeading`, `helpProfileTimeline`, `helpProfileToggle` | The elevation profile section: it is the timeline, and its button | The elevation profile, … |
| `helpViewHeading`, `helpViewLayers`, `helpViewMode`, `helpViewFit`, `helpViewNorth`, `helpViewNorthFlyover`, `helpViewFullscreen` | The view section: each line comes after the name of its button (`basemapLabel`, `mode2d` / `mode3d`, `fitRoute`, `compassLabel`, `fullscreenEnter` / `fullscreenLeave`); `helpViewLayers` comes before the names of the basemaps; `helpViewNorthFlyover` is added after `helpViewNorth` where there is a flyover; `helpViewFullscreen` is there only while the viewer has the full-screen button | View, Chooses which map is shown:, … |
| `helpLegendHeading`, `helpLegendRoute`, `helpLegendWalked`, `helpLegendStart`, `helpLegendEnd`, `helpLegendPosition` | The legend: what the line and the dots on the map are | Legend, The route, The part already flown, Start, End, Where the flyover is now |
| `helpKeyboardHeading`, `helpKeyboardIntro`, `keySpace`, `keyArrows`, `keyEscape`, `helpKeyMapMove`, `helpKeyMapZoom`, `helpKeySlower`, `helpKeyFaster`, `helpKeyEscapeAction` | The keyboard section (shown only where there is a keyboard to speak of): the names of keys that are words, and what the map's own keys and the speed keys do | Keyboard, … Space, Arrow keys, Esc, … |
| `helpDataHeading` | The map data section: the credits of the map on show, as links | Map data |

### Numbers

The interface shows two kinds of number and nothing else. **Kilometres:** one decimal under 10 km and whole from 10 km («5,0 km», «0,4 km», «12 km»); the route card, the dock's readout («1,2 / 5,0 km»), the slider's spoken value and the profile's readout use the same function (`src/ui/format.ts`), and the profile's axis writes the same numbers without a trailing «,0» («0 1 2 3»), since it names its unit once. **Metres:** whole («173 m»). There is no thousands separator in any language («8848 m», «1234 km»), and no time, date or duration anywhere.

### The route card

A card at the top inline start shows the route's `title` and the totals **you** supply in `route.stats`, each with an icon, a value with its unit and a word from the strings: `distance_m` (Distanse), `ascent_m` (Stigning), `descent_m` (Nedstigning) and `max_alt_m` (Høyeste punkt).

A figure is shown only when it is a finite number that is not negative; a missing, negative or non-finite one is left out. Without `stats.distance_m` the distance is the length along the route as the viewer draws it (the length the profile's axis and the dock's readout use); the three height figures you leave out come from the profile, see below. **`stats.duration_s`, the segments' `times` and `startedAt` are never read and never reach the page.**

The title is set as text (never as markup); a long one is cut with an ellipsis on one line, and stays whole in the element (for a screen reader) and in its `title` (for a pointer).

**Height figures from the profile:** for each of `ascent_m`, `descent_m` and `max_alt_m` that you did not give (absent, negative or not finite), the card shows the figure of the viewer's own elevation profile (from the route's own heights or from the terrain, the rule of `computeStats`: changes under 3 m do not count, and nothing is counted across a gap or a place the terrain has no height for) as soon as the profile is there, and updates when the profile changes (a new route, the terrain answering late). A figure you gave is never replaced. While the terrain is on its way, or when it cannot be had, those figures are absent.

A route with neither a title nor a figure has no card. The card follows `setRoute`: a new route replaces it and `null` removes it. With `controls: false` there is no card.

The Norwegian words are in `src/ui/strings.ts`.

## The built-in controls

With `controls` on (the default) the viewer draws its interface inside its own element. It is made for a phone first and follows the size of that element, not of the window.

- **The rail** (top right): map layers (a list, only with more than one basemap), the 2D/3D toggle, «Vis hele ruta» (route viewers), the compass, zoom in and out (only with a mouse: a fine pointer or hover), [full screen](#full-screen) and [«?»](#help-and-keyboard). The compass needle shows the bearing all the time, also during a flyover; a press turns north up and keeps the tilt (but see [North up in 2D](#north-up-in-2d)). After a zoom made while the flyover follows, a reset button is added last. In a short box (under 500 px high, or 590 px with the zoom buttons) the rail wraps into a second column before it could reach the dock, and under 320 px its columns are three buttons high.
- **The dock** (bottom, route viewers only): the elevation profile, and under it play/pause, stop, how far along you are («0,4 km / 5,0 km»: metres along the route over its length, never a time), the speed (0.5×, 1×, 2×, 4×, 8×) and the button that shows or hides the profile (see the `profile` and `profileToggle` [options](#options)).

  The profile is a filled graph with the part behind the playhead tinted, a dot at the playhead's height, and the lowest and highest heights labelled. Press or drag on it to seek; a readout gives the distance and height under your finger or the mouse pointer. While the profile is hidden, loading or unavailable, a slim scrub bar stands in with the same keys and drag. «Følg» shows above the dock while the flyover plays with the camera let go.
- **The route card** (top left, route viewers only): [the title and totals](#the-route-card).
- **A status line** for «terrain unavailable» and the like, and the credits at the very bottom.

Every button is at least 44 × 44 px. A list closes on a choice, on Escape (focus goes back to its button) and on a press outside, and the arrow keys move in it. The panels are translucent with a blur, and solid for a visitor who asks for reduced transparency (or in a browser without `backdrop-filter`). Under reduced motion the interface's animations and transitions are off, and `autoplay` does not start. The overlay takes no map gesture outside its panels, and «Vis hele ruta» and the opening view put the route in the part of the map the controls do not cover.

### Headless mode

`controls: false` draws no rail, dock or route card (and so no zoom or compass): draw your own from `getState()`, `getFlyover()`, `getProfile()` and the [events](#events). The status messages stay, and so do the credits (unless `credits: false`).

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

## Full screen

With `controls` on and the `fullscreen` option not `false`, the rail has a full-screen button (just before «?»; also the `E` key while focus is in the viewer). A press makes **the viewer's own element**, the map with its whole interface (rail, dock, route card, help, credits), fill the screen. A second press, Escape, or the browser's own control leaves it.

The button's icon, name (`fullscreenEnter` / `fullscreenLeave`) and `aria-pressed` follow what the page really says: they change on `fullscreenchange`, so an exit the browser made is seen too, and not on the press. The button is never disabled (it is the page's, not the map's, like «?»).

- **With the Fullscreen API** (`document.fullscreenEnabled` is true and the element has `requestFullscreen`): `requestFullscreen()` on the viewer's element and `document.exitFullscreen()` out. The element is not moved in the page, so the theme (`data-kart3d-theme`) and your `--kart3d-*` variables, set on it or on an ancestor, apply as before. The map and the interface are laid out for the new size at once in both directions (MapLibre resizes with the element, the layout answers to the element's size by container queries), and a flyover under way carries on.
- **Without it** (iPhone Safari has no element full screen, and Safari before 16.4, some iPads included, has only the `webkit`-prefixed API, which is not used; also an iframe without `allowfullscreen` and a page whose `Permissions-Policy` has `fullscreen=()`, where `document.fullscreenEnabled` is false; and a browser that refuses the request): the same button fills the **window** with CSS, as MapLibre's own full-screen control does.

  The element gets the class `kart3d-fullscreen-fallback` (`position: fixed` over the window, above everything in its stacking context; its size, aspect ratio and transforms are overridden with `!important`), and the page behind it does not scroll: `overflow: hidden` on both the `<html>` and the `<body>` element while it lasts, so a page that scrolls on either is held, and the window's scroll position is put back afterwards. A page that scrolls inside some other element of its own is not held.

  Escape leaves it when no list or the help has taken the key; the key is used up then, so with two viewers in the CSS full screen at once, one Escape leaves one of them (the first to enter). The button leaves it too. Leaving puts the page back as it was, class, inline style and scroll position included. A press while the browser has not yet answered a request is ignored, and a browser full screen that arrives while the CSS one is on ends the CSS one.

  A fixed box covers the window only if no ancestor makes itself the containing block of fixed boxes: one with a `transform`, `translate`, `rotate`, `scale`, `perspective` or `filter`, a `backdrop-filter`, a `will-change` that names `transform`, `perspective` or `filter`, a `contain` of `layout`, `paint`, `strict` or `content`, a `container-type` of `size` or `inline-size` (what Tailwind's `@container` sets), or a `content-visibility` of `auto` or `hidden`. The box then fills that ancestor, as every CSS full screen does.

`destroy()` while the viewer is full screen leaves it (`exitFullscreen()`, or the class and the scroll lock removed) and removes every listener and class the button added. What a host must allow, and what it does not need to do, is in [Hosting](hosting.md#full-screen).

## Help and keyboard

With `controls` on (the default), «?» is the last button of the rail (only the camera distance's reset is ever added after it) and opens the **help**; with `controls: false` there is no help and no key. Nothing here is new API: it is the interface, and the words are the [strings](#strings) above.

**The help** is a modal dialog (`role="dialog"`, `aria-modal="true"`, named by its visible heading through `aria-labelledby`; the scrolling body, which is a tab stop so a keyboard can scroll it, is a labelled `region`) that lives inside the viewer's element, in the overlay: a bottom sheet in a container narrower than 600 px, a centred panel from 600 px up (container queries, like the rest of the interface), scrollable inside itself and never larger than the box, so it works in a small embed and your CSS variables reach it.

It is not a `<dialog>` opened with `showModal()`, because that goes to the browser's top layer, which is the whole window and not the viewer's box.

Focus moves into it when it opens and stays in (Tab wraps), and while it is open the rest of the viewer (the rail, the route card, the dock and the map) is `inert`, so nothing under the dim part can take focus or a key press; the credits line is left live, so a click on a credit link leaves focus there, and Escape and Tab still work from it (they are heard on the viewer's element while the help is open).

Escape, the close button and a press on the dim part outside the panel (down and up both on the dim part) close it, and focus goes back to «?»; what `inert` was set is given back on close and when the viewer is destroyed. A wheel or a finger on the dim part or the header does not scroll your page (`touch-action: none` on the layer, a wheel listener that cancels it; only the body scrolls, with `overscroll-behavior: contain`), and the scroll keys with focus on the panel scroll the help and not the page. Opening it does not touch the viewer: a flyover under way goes on. It rests above the credits line, which stays on screen.

What it says depends on what the viewer has **when it opens** (a viewer that changes while the help is open is not followed, except for the map data, which follow the basemap), in this order:

- **the map** (the mouse and touch gestures, the group that fits the device first: touch where the main pointer is coarse, otherwise the mouse);
- **the flyover** (route viewers: play and pause, stop, the speeds, «Følg»);
- **the elevation profile** (route viewers, while the profile has data and so its button is there: it is the timeline, and its button; a viewer made with `profileToggle: false` has no section, nor an `H` key, whatever `profile` says: the help describes what the visitor can operate, and the slider names itself to screen readers);
- **view** (map layers where there is more than one basemap, named as the basemaps are, 2D/3D, show whole route on route viewers, north up, full screen);
- **legend** (only while a route is shown: the route line, the part already flown and the position dot only with a flyover, start, end);
- **keyboard**;
- **map data** (the credits of the basemap on show, as links that open in a new tab with `rel="noopener noreferrer"`).

**The legend's swatches** are painted in the colours the map's route layers are drawn with now: the same reading (`readMapColors`) of the viewer's element and the theme on screen that the viewer uses for the layers, so a `--kart3d-route` or `--kart3d-walked` you set shows, `oklch()` included, and a theme change while the help is open repaints them.

**The keyboard section** is left out where there is no keyboard to speak of: the test is `matchMedia('(any-pointer: fine), (any-hover: hover)')`, so a phone or a tablet on its own (touch only) has no keyboard section, and anything with a mouse, a trackpad, a pen or hover has it. The keys work either way. Without `matchMedia` the help assumes a mouse and a keyboard.

**Shortcuts** work only while focus is inside the viewer (on the map or on a control in it): never from the page, never with Ctrl, Meta or Alt held, never with Shift (but for `?`), never while a text field, a list (the map layers or the speed list) or the help has the key, and never for a held key (auto-repeat). Each one presses the button that does the same thing, or, for the speeds, makes the choice the speed list makes, so it runs the same code as a click and only when that control is there and enabled.

| Key | Does | When |
|---|---|---|
| Space | Play or pause | Only while the map itself has focus: on a button, a link, a slider or a field Space is theirs |
| K | Play or pause | A route viewer with a route |
| S | Stop, back to the start | A route viewer with a route |
| C | «Følg»: bring the camera back to the flyover | Only while the flyover plays with the camera detached (the button is shown) |
| F | Show the whole route | A route viewer, with a map |
| 3 | Switch between 2D and 3D | With a map |
| H | Show or hide the elevation profile | The profile's button is there |
| L | Open the map layers list | With a map and more than one basemap |
| E | Full screen on or off (expand: `F` is «show the whole route») | The `fullscreen` option is not off |
| `,` and `.` | One step slower or faster: 0.5×, 1×, 2×, 4×, 8× (nothing at either end) | A route viewer with a route |
| `?` | Open the help | Always |
| Esc | Close the open list or the help; otherwise leaves the CSS full screen (in the browser's own full screen the browser takes Escape) | |

None of them is a key MapLibre's keyboard handler uses (checked in MapLibre 6.21, which zooms on keyCode 61, 107, 171, 187 and out on 189, 109, 173, pans on the arrows, and turns and tilts on Shift with the arrows): they keep working on the map, while the map itself has focus (the arrow keys move the profile's slider while it has focus), and are listed in the help (tilting only in 3D, where the pitch can be more than 0).

One case is shared: on a Nordic layout (nb, sv, da) `?` is Shift and the key that is `+` elsewhere (keyCode 187 in Chrome, 171 in Firefox), which MapLibre zooms on whatever Shift says, and its handler sits on the canvas container inside the viewer's element. So the `?` shortcut is taken in the capture phase, and when it opens the help the event goes no further: the map does not also zoom. When there is nothing to open (the help button disabled, a field or a list has the key, the help is open, a modifier is held) the key is not touched and reaches the map as usual.

A key during an input-method composition (`isComposing`, or keyCode 229 as Safari sends the first one) is never a shortcut.

**The gestures** the help describes are the ones MapLibre has on in a viewer's map (the viewer sets none of `dragRotate`, `touchZoomRotate`, `touchPitch`, `pitchWithRotate`, so MapLibre's defaults hold): drag moves the map; the wheel zooms; a right-drag, or Ctrl and a drag, turns it (across) and tilts it (up or down); on a touch screen one finger moves it, two fingers moving apart or together zoom, two fingers twisting turn it and two fingers dragged up or down tilt it. Tilting works in 3D only: a 2D map has `maxPitch` 0. Each is tried with real input on the real map by `npm --prefix demo run verify` (run 16); the touch ones on a real phone are part of the [phone checklist](manual-test.md).

## Theming

**Light and dark.** The `theme` option (`'auto'`, `'light'`, `'dark'`) and `setTheme` decide which one is on screen; `getState().theme` says which. The viewer's element carries `data-kart3d-theme="light"` or `"dark"` from mount to destroy, next to `data-kart3d-mode` and `data-kart3d-terrain`. The library draws no theme switch: your page owns it and calls `setTheme`.

`'auto'` follows the visitor's system setting live (and stops listening on `destroy()`). Dark is a dark interface over a night sky, a dark background and a dimmed basemap (on every basemap, in 2D and 3D, except one whose source sets [`keepInDark`](#sources), which keeps its own look); going back to light restores the original look exactly. Changing theme does not rebuild the map's style and asks for no tile again.

**Your variables win.** Set CSS variables on the map element or on any ancestor, for example `.my-map { --kart3d-accent: #0b6e4f; --kart3d-radius: 0; }`. The defaults are fallbacks at each use, `var(--kart3d-accent, var(--k3d-accent))`, where `--k3d-accent` is an internal variable (not public: do not set it) that has a light and a dark value. The public variables are never declared on the viewer's own elements, so a value set on an ancestor, on the element or later in the cascade wins in both themes: the theme only changes what is used when you set nothing.

**Any CSS colour.** A colour may be hex, `rgb()`, `oklch()`, `color-mix()` or a `var()` to your own token. The elevation profile (a canvas) reads them as they are.

The route and the walked line are on the map, whose own colour parser is not the browser's (it reads `oklch()` and `color()`, but not `color-mix()` or `var()`), so the browser converts them to `rgb()` first. For the route and the walked line on the map, a colour the browser cannot parse is ignored: the next variable (the accent, for the walked line), and in the end the default, is used, and nothing throws. Everywhere else an invalid value behaves as CSS (or, on the profile canvas, as canvas) treats it: in the stylesheet the declaration is dropped, and on the canvas the assignment is ignored, so the colour set before it stays.

| Variable | Light | Dark | What it styles |
|---|---|---|---|
| `--kart3d-font` | `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | same | The interface's font |
| `--kart3d-font-size` | `14px` | same | The interface's font size |
| `--kart3d-bg` | `rgba(255, 255, 255, 0.86)` | `rgba(27, 32, 44, 0.82)` | The rail, dock, lists, help panel and status line, the readout over the profile, and the ring round the profile's dot. Translucent over the map; solid (this colour over white or the dark base) for a visitor who asks for reduced transparency, or without `backdrop-filter` |
| `--kart3d-fg` | `#1b1f23` | `#e6eaf2` | Text, and the profile's height labels |
| `--kart3d-muted` | `#4b5563` | `#9aa4b5` | Secondary text, the profile's kilometre labels and the hairline under a pointer, the scrub bar's track |
| `--kart3d-border` | `rgba(0, 0, 0, 0.18)` | `rgba(255, 255, 255, 0.16)` | Borders, the profile's grid |
| `--kart3d-accent` | `#1d4ed8` | `#7aa2ff` | The pressed button, the profile's line, fill (stronger behind the playhead) and marker, the scrub bar's walked part and thumb, the walked line (unless `--kart3d-walked` is set) |
| `--kart3d-accent-fg` | `#ffffff` | `#0b1220` | Text on the accent |
| `--kart3d-route` | `#e63946` | `#e63946` | The route line on the map |
| `--kart3d-walked` | the accent | the accent | The part of the route already flown, on the map |
| `--kart3d-blur` | `8px` | same | The blur behind the panels (`0` for none) |
| `--kart3d-radius` | `6px` | same | Rounded corners |
| `--kart3d-gap` | `8px` | same | Space between and around controls |
| `--kart3d-shadow` | `0 1px 4px rgba(0, 0, 0, 0.25)` | `0 1px 4px rgba(0, 0, 0, 0.5)` | Shadow of panels |
| `--kart3d-info-bg` | `rgba(255, 255, 255, 0.86)` | `rgba(27, 32, 44, 0.82)` | Background of the quiet status line |
| `--kart3d-error-bg` | `#fde8e8` | `#4a2326` | Background of an error message |
| `--kart3d-z` | `5` | same | The interface's `z-index` over the map, inside the viewer: the viewer's element is a stacking context (it is a size container), so this does not order the interface against the rest of your page |
| `--kart3d-fade` | `#000000` | `#05080f` | The colour of the fade over a cut, and of the dim part behind the help (at half strength) |

The [cursor](#a-cursor-you-move) (`setCursor`) has a colour in each theme (`#7c3aed` light, `#b79cff` dark, with a white ring) and no public variable: the marker on the map and the tick on the profile are drawn in it, and it follows the theme.

The panel of the "no WebGL" message has its own light and dark colours and no public variable. The route colours are read from the viewer's element when the route is drawn and again on every theme change; to make the viewer read them after your palette changed without changing the theme, call `setTheme` with the value already on show. The zoom and compass buttons are kart3d's own, in the rail, and use the same variables as every other button.

## The command: kart3d prepare

```sh
kart3d prepare <file.gpx> [options] > route.json
kart3d --help | --version
```

Reads a GPX file, keeps only the positions, reads the height of the terrain under each point (the terrain the viewer drapes the line on), and prints a `RouteDocument` with `eleSource: "terrain"` and `stats` (`distance_m`, `ascent_m`, `descent_m`, `max_alt_m`). **Dropped:** times, the start time, waypoints and every extension (heart rate, cadence, device). The title stays. A gap between segments stays a gap.

**Only the route goes to stdout** (or to `--out`); the summary and every message go to stderr.

**A server that only runs the command** does not need `maplibre-gl`, but npm installs peer dependencies by default, so a plain `npm i kart3d` pulls it in (about 45 MB of `node_modules` against 1.6 MB). Leave it out with `npm i kart3d --omit=peer`; the command then runs as before, and the map entries are not usable in that folder.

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

Errors are one line on stderr. The command is polite to the terrain host and bounds what it accepts (a tile over 8 MiB or an image over 1024 x 1024 is refused); the details and the reasoning behind the ascent numbers (spacing 20 m, threshold 3 m) are in [architecture.md](architecture.md). The tiles cost: [performance.md](performance.md#terrain-tiles-for-a-route).

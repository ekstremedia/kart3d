# Manual device checklist

What a person checks on a real device, with the result where it has been checked. **Nothing on a phone has been checked yet**: those rows say `PENDING: maintainer, on device`. The rows marked "headless desktop Chrome" are what `npm --prefix demo run verify` does automatically (the check names are in the second column); they were run on an Apple M2 Max with Google Chrome in headless mode, and say nothing about a phone, a touch screen or a real GPU under load.

How to run it: `npm run build && npm --prefix demo run build`, then `npm --prefix demo run preview` (or the deployed demo). On a phone, serve it on the local network and open it there (`npm run demo:dev` listens on all interfaces). For the frame-time numbers on a phone, add `?hud=1` to the address: it shows the frame average, the 95th percentile and the share of frames over 33 ms, over the last 5 seconds. The steps and the table to fill in are in `docs/performance.md`, "PENDING: the phone".

Fill in the Result column with the date, the device and OS, the browser and version, and PASS or FAIL with what you saw.

## The flyover and the profile

| # | Check | Where | Result |
|---|---|---|---|
| 1 | «Spill av» flies the camera along the route over the terrain, tilted, looking at the marker; the walked part of the line fills in behind it | headless desktop Chrome (verify run 6) | PASS, see the verify output for the numbers |
| 2 | «Pause» stops it; «Spill av» goes on from the same metre | headless desktop Chrome (run 6) | PASS |
| 3 | The speeds 0.5×, 1×, 2×, 4× change the rate (about 63, 125, 250, 500 m/s on the 5 km example) and changing speed does not jump | headless desktop Chrome (run 6) | PASS |
| 4 | «Stopp» goes back to the whole route, north up, marker and walked line gone | headless desktop Chrome (run 6) | PASS |
| 5 | Dragging the map with the mouse pauses it and shows «Fortsett»; «Fortsett» eases back and goes on from the same metre | headless desktop Chrome (run 6) | PASS |
| 6 | Zooming with the mouse wheel pauses it too | headless desktop Chrome (run 6) | PASS |
| 7 | **Touching the map with a finger** (drag, pinch, two-finger tilt) pauses it; «Fortsett» resumes at the same metre | iOS Safari | PENDING: maintainer, on device |
| 8 | Same | Android Chrome | PENDING: maintainer, on device |
| 9 | The profile under the map has a marker that follows the flyover | headless desktop Chrome (run 6) | PASS |
| 10 | A click on the profile moves the camera to that place; a drag scrubs; while dragging the flyover is paused and goes on from where the pointer is lifted | headless desktop Chrome (run 6, with the mouse) | PASS |
| 11 | **Dragging a finger on the profile** scrubs, and the page does not scroll or zoom while doing it | iOS Safari | PENDING: maintainer, on device |
| 12 | Same | Android Chrome | PENDING: maintainer, on device |
| 13 | The keyboard on the profile: arrows, Home, End | headless desktop Chrome (run 6) | PASS |

## Phones

| # | Check | Result |
|---|---|---|
| 14 | iOS Safari: open the demo, wait for the terrain, play the 5 km walk at 1× to the end. Does it read well, is it smooth (no stutter you can see), does it get warm? | PENDING: maintainer, on device |
| 15 | Android Chrome: the same | PENDING: maintainer, on device |
| 16 | iOS Safari: play at 4×. Do tiles keep up, how much blank map do you see? | PENDING: maintainer, on device |
| 17 | Android Chrome: the same | PENDING: maintainer, on device |
| 18 | iOS Safari: lock the phone or switch app during a flyover, come back. It should be paused (not as «Fortsett»), and «Spill av» should go on | PENDING: maintainer, on device |
| 19 | Android Chrome: the same | PENDING: maintainer, on device |
| 20 | Rotate the phone during a flyover: the map resizes, the profile redraws at the new width, the flyover goes on | PENDING: maintainer, on device |
| 21 | Phone's reduced motion setting on: `autoplay: true` must not start the flyover (the buttons still work) | PENDING: maintainer, on device. The logic is unit-tested with a fake `matchMedia` |

## Desktop and conditions

| # | Check | Where | Result |
|---|---|---|---|
| 22 | The viewer opens still: not playing, progress 0, the whole route in view | headless desktop Chrome (run 6) | PASS |
| 23 | A route with a gap between segments: the camera cuts (fade, jump), never flies across the gap, and the profile has a break there | headless desktop Chrome (run 7) | PASS |
| 24 | **Tile host blocked** (the terrain host answers nothing): a plain message, the viewer drops to 2D, the flyover still plays, flat, centred on the marker; the profile says it is not available, or uses the route's own heights | headless desktop Chrome (run 9, with the host blocked by a route handler) | PASS |
| 25 | The same with the host blocked at the network level (airplane mode after the page has loaded) | a real browser | PENDING: maintainer |
| 26 | **Repeated imports**: `import('kart3d/route')` many times in a page, and `import('kart3d/route')` in Node with no `window` | the built-entry test (`test/build/importSideEffects.test.ts`) runs this in Node on every `npm test` | PASS (Node). In a browser: PENDING: maintainer |
| 27 | **Open and close ten times**, playing each time: no map, canvas, interface or profile left in the page, the number of event listeners on live targets is the same as before, no frame callback pending, no WebGL context left alive | headless desktop Chrome (run 8) | PASS |
| 28 | Open and close ten times on a phone, and watch the memory in the browser's tools | iOS Safari, Android Chrome | PENDING: maintainer, on device |
| 29 | A **long route** (20 km bike, 150 s at 1×): plays to the end, the profile is readable, tiles keep up | headless desktop Chrome: the frame times are in `docs/performance.md`. The route is the synthetic one | PASS for frame times. Not looked at by eye on a real track |
| 30 | A **long drive** (60 km): the camera backs off (the drive preset grows with speed), the flyover reads as a drive, not as a blur. A GPX file does not say what kind of trip it was, so choose «Bil» in the demo's «Type tur» selector (it sets `route.activity`) before dropping the 60 km file | headless desktop Chrome, real tiles: `verify` (run 11) checks that choosing «Bil» applies the drive preset (the camera is 900 m and more behind the playhead, against 350 m for the foot preset); `npm --prefix demo run frametime` plays the 60 km drive (cases `drive60 1x` and `drive60 4x`) | PASS for the preset and the frame times. Not looked at by eye on a real track: PENDING: maintainer |
| 31 | **Manual navigation during playback**, repeatedly: drag, wheel, double-click zoom, right-drag tilt. Each pauses it once; «Fortsett» always resumes at the same metre | headless desktop Chrome for drag and wheel (run 6). The rest: PENDING: maintainer | partial |
| 32 | **The tab in the background**: switch tab during a flyover, wait ten seconds, come back. It is paused, at the same metre, not marked as the user's pause, and does not jump ahead | headless desktop Chrome (run 6, by faking `visibilityState`). A real background tab: PENDING: maintainer | partial |
| 33 | **Lost WebGL**: the browser takes the graphics context away. The message appears, the flyover is paused, nothing throws, and when the context is back the message goes and the flyover plays again | headless desktop Chrome (run 10, with `WEBGL_lose_context`). A real GPU reset: PENDING: maintainer | PASS for the simulated loss |
| 33b | While the context is lost, «Spill av» is disabled and a click on the profile does nothing | headless desktop Chrome (run 10) | PASS for the simulated loss |
| 34 | Credits are visible and not covered with the profile and the flyover buttons on screen, in 3D and 2D | headless desktop Chrome (runs 1 and 6) | PASS |
| 34b | **A phone-sized screen** (390 x 844, DPR 3): the credits are in view and uncovered, the wrapped toolbar does not overlap the status line, the profile sits above the credits and fits the width | headless desktop Chrome with a phone viewport and touch (run 12; screenshots `17-phone-390x844.png`, `18-phone-flyover.png`). A real phone: PENDING: maintainer | PASS in the emulation |
| 35 | Theming: the profile and the buttons follow `--kart3d-*` variables set on an ancestor | by eye | PENDING: maintainer |
| 36 | A screen reader: the profile is a slider with a value in metres; «Spill av» says it is pressed while playing | VoiceOver / TalkBack | PENDING: maintainer, on device |
| 37 | **Drop a new GPX repeatedly, also while the flyover plays**: each drop shows the new route from the start (progress 0, not playing, the whole route in view), the old route's layers are gone, and playing the new route runs one frame loop, not two | headless desktop Chrome (run 6: a second file dropped during playback; run 1 for the plain drops). A phone: PENDING: maintainer | PASS in the emulation |
| 38 | «Vis hele ruta» while the flyover plays: the flyover pauses as the user's pause («Spill av» continues from the same metre) and the whole route is in view | headless desktop Chrome (run 6) | PASS |

## Things to look at by eye (no automatic check can)

- The camera does not feel seasick on a twisty track: no rapid heading swings at hairpins.
- At a ridge the route does not disappear behind the terrain for more than a moment.
- The marker is easy to see against the basemap, in both the topo and the other basemaps.
- The profile's numbers (km along the bottom, metres on the left) are readable on a phone.
- On a very long route, the first moments after «Spill av» (the ease to the start, 800 ms) feel right.

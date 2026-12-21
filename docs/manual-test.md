# Manual device checklist

What a person checks on a real device, with the result where it has been checked. **Nothing on a phone has been checked yet**: those rows say `PENDING: maintainer, on device`. The rows marked "headless desktop Chrome" are what `npm --prefix demo run verify` does automatically (the check names are in the second column); they were run on an Apple M2 Max with Google Chrome in headless mode, and say nothing about a phone, a touch screen or a real GPU under load.

How to run it: `npm run build && npm --prefix demo run build`, then `npm --prefix demo run preview` (or the deployed demo). On a phone, serve it on the local network and open it there (`npm run demo:dev` listens on all interfaces). For the frame-time numbers on a phone, add `?hud=1` to the address: it shows the frame average, the 95th percentile and the share of frames over 33 ms, over the last 5 seconds. The steps and the table to fill in are in `docs/performance.md`, "PENDING: the phone".

Fill in the Result column with the date, the device and OS, the browser and version, and PASS or FAIL with what you saw.

## The flyover and the profile

| # | Check | Where | Result |
|---|---|---|---|
| 1 | «Spill av» flies the camera along the route over the terrain, tilted, looking at the marker; the walked part of the line fills in behind it | headless desktop Chrome (verify run 6) | PASS, see the verify output for the numbers |
| 2 | «Pause» stops it; «Spill av» goes on from the same metre | headless desktop Chrome (run 6) | PASS |
| 3 | The speeds 0.5×, 1×, 2×, 4×, 8× change the rate (about 31, 62, 125, 250, 500 m/s on the 5 km example) and changing speed does not jump | headless desktop Chrome (run 6, at the earlier pace and four steps; `verify` now checks the five steps and has not been run since) | PASS for the earlier steps. Not re-run for 8× |
| 4 | «Stopp» goes back to the whole route, north up, marker and walked line gone | headless desktop Chrome (run 6) | PASS |
| 5 | Dragging the map with the mouse does not pause it: the playhead and the marker go on, the camera stays where you left it and «Følg» shows; «Følg» brings the camera back to the marker in about a second with no stop and no jump | headless desktop Chrome (run 6) | PASS |
| 6 | «Vis hele ruta» and the compass in a 3D flyover let go of the camera (in a following 2D flyover the compass switches north up instead and leaves the camera on the flyover) | headless desktop Chrome (runs 6 and 14) | PASS |
| 6a | **A zoom while the camera follows no longer lets go of it** (a change from earlier builds): the mouse wheel, and «Zoom inn» and «Zoom ut», change how far behind the marker the camera rides, the flyover keeps following, there is no «Følg», and «Tilbakestill kameraavstand» comes last in the rail | headless desktop Chrome (runs 6 and 14) | PASS |
| 6b | After a zoom, a drag lets go and «Følg» comes back at the distance that was chosen, not the preset's; the reset button puts the preset's distance back and goes away. Standing at the start on the whole route, after «Stopp» and at the end a zoom is a plain map zoom | headless desktop Chrome (run 6, the plain zoom by the unit tests) | PASS |
| 6c | The same in 2D (the same number of zoom levels on the preset's zoom), and paused part way (the camera eases to the new distance and play goes on from the same metre) | unit tests (`test/flyover/followZoom.test.ts`) | PASS. Not looked at in a browser |
| 7 | **Touching the map with a finger**: a drag, a two-finger tilt or a turn past MapLibre's threshold lets go of the camera and the flyover plays on; «Følg» brings the camera back. A **pinch zooms the camera's distance** and does not let go (a pinch that twists the map by a few degrees stays a zoom), and the reset button shows | iOS Safari | PENDING: maintainer, on device |
| 8 | Same | Android Chrome | PENDING: maintainer, on device |
| 8a | A pinch (two synthetic touches) on the demo at 390 x 844 with touch: the flyover follows, the distance changes, the reset button shows with no zoom buttons on screen | headless Chrome with touch emulation, once by hand | PASS. Real fingers not tried |
| 9 | The profile under the map has a marker that follows the flyover | headless desktop Chrome (run 6) | PASS |
| 10 | A click on the profile moves the camera to that place; a drag scrubs; while dragging the flyover is paused and goes on from where the pointer is lifted | headless desktop Chrome (run 6, with the mouse) | PASS |
| 11 | **Dragging a finger on the profile** scrubs, and the page does not scroll or zoom while doing it | iOS Safari | PENDING: maintainer, on device |
| 12 | Same | Android Chrome | PENDING: maintainer, on device |
| 13 | The keyboard on the profile: arrows, Home, End | headless desktop Chrome (run 6) | PASS |
| 13a | A mouse over the profile shows a readout (distance and height, with the language's decimal separator) and does not seek; leaving hides it | headless desktop Chrome (run 6) | PASS |
| 13b | The profile's button hides the graph: one slider (the slim scrub bar, 44 px high) is left, a click, a drag and the keys seek on it, and «Vis hele ruta» then clears the lower dock | headless desktop Chrome (runs 6 and 14) | PASS |
| 13c | A route without heights and the terrain host blocked: the scrub bar stands in, and a click and the keys seek | headless desktop Chrome (run 9) | PASS |
| 13d | **The readout while a finger scrubs** sits above the finger, not under it, on the graph and on the scrub bar, and goes when the finger lifts | iOS Safari, Android Chrome | PENDING: maintainer, on device |
| 13e | **The scrub bar under a thumb**: easy to hit (44 px), the thumb is not hidden by the finger's readout | iOS Safari, Android Chrome | PENDING: maintainer, on device |

## Phones

| # | Check | Result |
|---|---|---|
| 14 | iOS Safari: open the demo, wait for the terrain, play the 5 km walk at 1× to the end. Does it read well, is it smooth (no stutter you can see), does it get warm? | PENDING: maintainer, on device |
| 15 | Android Chrome: the same | PENDING: maintainer, on device |
| 16 | iOS Safari: play at 4×. Do tiles keep up, how much blank map do you see? | PENDING: maintainer, on device |
| 17 | Android Chrome: the same | PENDING: maintainer, on device |
| 18 | iOS Safari: lock the phone or switch app during a flyover, come back. It should be paused, and «Spill av» should go on | PENDING: maintainer, on device |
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
| 29 | A **long route** (20 km bike, 300 s at 1×; 150 s at the earlier pace, which is what the frame times measured): plays to the end, the profile is readable, tiles keep up | headless desktop Chrome: the frame times are in `docs/performance.md`. The route is the synthetic one | PASS for frame times. Not looked at by eye on a real track |
| 30 | A **long drive** (60 km): the camera backs off (the drive preset grows with speed), the flyover reads as a drive, not as a blur. A GPX file does not say what kind of trip it was, so choose «Bil» in the demo's «Type tur» selector in the dialog of «Åpne rute» (it sets `route.activity`) before dropping the 60 km file | headless desktop Chrome, real tiles: `verify` (run 11) checks that choosing «Bil» applies the drive preset (the camera is 900 m and more behind the playhead, against 350 m for the foot preset); `npm --prefix demo run frametime` plays the 60 km drive (cases `drive60 2x` and `drive60 8x`, the ground speeds it was measured at when they were called 1x and 4x) | PASS for the preset and the frame times. Not looked at by eye on a real track: PENDING: maintainer |
| 31 | **Manual navigation during playback**, repeatedly: drag, wheel, double-click zoom, right-drag tilt. Each lets go of the camera and the flyover plays on; «Følg» always brings the camera back, with the playhead never held | headless desktop Chrome for drag and wheel (run 6). The rest: PENDING: maintainer | partial |
| 32 | **The tab in the background**: switch tab during a flyover, wait ten seconds, come back. It is paused, at the same metre, not marked as the user's pause, and does not jump ahead | headless desktop Chrome (run 6, by faking `visibilityState`). A real background tab: PENDING: maintainer | partial |
| 33 | **Lost WebGL**: the browser takes the graphics context away. The message appears, the flyover is paused, nothing throws, and when the context is back the message goes and the flyover plays again | headless desktop Chrome (run 10, with `WEBGL_lose_context`). A real GPU reset: PENDING: maintainer | PASS for the simulated loss |
| 33b | While the context is lost, «Spill av» is disabled and a click on the profile does nothing | headless desktop Chrome (run 10) | PASS for the simulated loss |
| 34 | Credits are visible and not covered with the profile and the flyover buttons on screen, in 3D and 2D | headless desktop Chrome (runs 1 and 6) | PASS |
| 34b | **A phone-sized screen** (390 x 844, DPR 3): the credits are in view and uncovered, the rail is one column, the status line, rail and dock do not overlap, every button is at least 44 x 44 px, the profile sits in the dock above the credits and fits the width | headless desktop Chrome with a phone viewport and touch (runs 12 and 14; screenshots `17-phone-390x844.png`, `18-phone-flyover.png`, `19-shell-*.png`). A real phone: PENDING: maintainer | PASS in the emulation |
| 35 | Theming: the profile and the buttons follow `--kart3d-*` variables set on an ancestor | by eye | PENDING: maintainer |
| 36 | A screen reader: the profile is a slider with a value in metres; «Spill av» says it is pressed while playing | VoiceOver / TalkBack | PENDING: maintainer, on device |
| 37 | **Drop a new GPX repeatedly, also while the flyover plays**: each drop shows the new route from the start (progress 0, not playing, the whole route in view), the old route's layers are gone, and playing the new route runs one frame loop, not two | headless desktop Chrome (run 6: a second file dropped during playback; run 1 for the plain drops). A phone: PENDING: maintainer | PASS in the emulation |
| 38 | «Vis hele ruta» while the flyover plays: the flyover plays on under the overview (the camera is let go, «Følg» shows) and the whole route is in view | headless desktop Chrome (run 6) | PASS |

## The help, the gestures it describes and the keyboard

The help (the «?» button) describes each gesture below. `verify` run 16 tries the mouse gestures with real input and the touch gestures with touch events sent to a phone-sized headless Chrome; that proves the map handles them, not that a thumb does. The rows marked PENDING are for a real device.

| # | Check | Where | Result |
|---|---|---|---|
| 39 | **One finger** drags the map | headless Chrome with touch events (run 16). A real phone: iOS Safari, Android Chrome | PASS in the emulation. Device: PENDING: maintainer, on device |
| 40 | **Pinch** (two fingers apart and together) zooms | headless Chrome with touch events (run 16). A real phone: iOS Safari, Android Chrome | PASS in the emulation. Device: PENDING: maintainer, on device |
| 41 | **Twisting two fingers** turns the map | headless Chrome with touch events (run 16). A real phone: iOS Safari, Android Chrome | PASS in the emulation. Device: PENDING: maintainer, on device |
| 42 | **Two fingers dragged up or down** tilt the map in 3D (and do nothing in 2D, where it is flat) | headless Chrome with touch events (run 16). A real phone: iOS Safari, Android Chrome | PASS in the emulation. Device: PENDING: maintainer, on device |
| 43 | The help opens from «?» on a phone: a bottom sheet that scrolls with a finger (the page and the map under it do not scroll or move), the touch gestures are listed first, there is no keyboard section, the credits line stays on screen under it, and a tap above the sheet closes it | iOS Safari, Android Chrome | PENDING: maintainer, on device |
| 44 | The help with the phone on its side (a centred panel or a sheet, scrollable to the map data) and with the home indicator or a notch: nothing is cut off | iOS Safari, Android Chrome | PENDING: maintainer, on device |
| 45 | The help with a screen reader: it is announced as a dialog named «Slik bruker du kartet», focus is inside it, the swipe does not leave it, and closing puts the focus on «?» | VoiceOver / TalkBack | PENDING: maintainer, on device |
| 46 | **Mouse gestures**: a drag moves, the wheel zooms, a right-drag and Ctrl and a drag turn (across) and tilt (up or down) | headless desktop Chrome (run 16, real mouse input) | PASS |
| 47 | The keyboard: Space on the map, K, S, F, 3, H, L, `,`, `.`, `?` and Escape do what the help's keyboard section says, and nothing from the page | headless desktop Chrome (run 16) | PASS. A real keyboard on a Mac and a Windows or Linux machine, and Space with a screen reader on: PENDING: maintainer |
| 48 | The help's legend: the swatches are the colours on the map, in light and dark and with your own `--kart3d-route` | headless desktop Chrome (run 16) | PASS. By eye on a real screen: PENDING: maintainer |
| 49 | `?` on a real Nordic keyboard (Norwegian, Swedish or Danish layout: Shift and the `+` key) opens the help and the map does not zoom; a plain `+` zooms | Chrome (keyCode 187) and Firefox (keyCode 171), on a real keyboard with that layout | Chrome's key event with that code is sent in run 16 and PASSes. Real keyboards, and Firefox: PENDING: maintainer |
| 50 | While the help is open, a click on a credit link in the credits line and then Shift+Tab does not reach the rail or dock buttons under the dim part, and Escape still closes it, with focus back on «?» | desktop Chrome, Firefox and Safari, with a keyboard | PASS in Chrome (run 16). Firefox and Safari: PENDING: maintainer |
| 51 | Typing with an input method (a Japanese or Chinese IME, or a dead-key composition) with focus on the map or a button of the viewer starts no shortcut | Safari and Chrome, a real IME | PENDING: maintainer (the guards, `isComposing` and keyCode 229, are tested; no IME is available to the tests) |
| 52 | The demo on a real phone: it opens on the map with no panel on it; «Åpne rute» opens a sheet from the bottom edge, which a thumb reaches and closes (the close button, a press above it); the file picker offers the phone's files; a route shown closes the sheet; the theme button (Auto, Lys, Mørk) is easy to hit in the bar and the choice is still there after a reload; the bar clears a notch and the home indicator | iOS Safari and Android Chrome, a real phone | PENDING: maintainer. Headless Chrome (run 17) checks the sizes, the 44 px targets, the sheet and the theme, not a thumb or a notch |
| 53 | Full screen on an iPhone (Safari, no element full screen): the button fills the window with the CSS fallback, a flyover under way goes on, the page behind does not scroll or bounce, the rail and the dock clear the notch and the home indicator, the dynamic toolbar does not leave a gap, and the button leaves it | iOS Safari, a real iPhone | PENDING: maintainer. Headless Chrome with the API taken away (run 20) checks the layout, the scroll lock and the way out, not Safari's toolbar or a notch |
| 54 | Full screen with the browser's API on a phone or tablet that has it (Android Chrome, iPad Safari): the button, a swipe or the system's own exit, and the rotation while in it | Android Chrome, iPadOS Safari | PENDING: maintainer. Run 20 enters and leaves the real API in desktop headless Chrome, not on a touch device |

## Things to look at by eye (no automatic check can)

- The camera does not feel seasick on a twisty track: no rapid heading swings at hairpins.
- At a ridge the route does not disappear behind the terrain for more than a moment.
- The marker is easy to see against the basemap, in both the topo and the other basemaps.
- The profile's numbers (km along the bottom, metres on the left) are readable on a phone.
- The route card (the title and the distance, ascent, descent and highest point) is readable on a phone, in sunlight too, and a long title is cut cleanly.
- On a very long route, the first moments after «Spill av» (the ease to the start, 800 ms) feel right.

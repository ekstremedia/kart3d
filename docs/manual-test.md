# Phone checklist

Run this on a real phone before a release, in one sitting. `npm --prefix demo run verify` checks the same features in headless Chrome, but it cannot show what a thumb, a phone's GPU or iOS Safari do. **Nothing here has been checked on a phone yet.**

## Set up

1. In a clone: `npm ci && npm ci --prefix demo && npm run demo:dev`.
2. On a phone on the same network, open the printed `Network:` address with `?hud=1` added, in a private tab (cold cache). The strip above the viewer then shows the frame average, the 95th percentile and the share of frames over 33 ms, for the last 5 seconds.
3. Copy `synthetic-walk-5km.gpx`, `synthetic-bike-20km.gpx` and `synthetic-drive-60km.gpx` from `test/fixtures/` to the phone. The page opens on Besseggen; the frame-time runs below use these files, not that example.
4. Note the date, commit, phone, OS, browser and connection with the results.

Do the list in iOS Safari and in Android Chrome, if both are at hand.

## Map and gestures

- [ ] The page opens on the map and the terrain comes up, with no panel over it.
- [ ] One finger moves the map, a pinch zooms, two fingers twisting turn it, two fingers up or down tilt it (3D only).
- [ ] 2D and 3D, the map layers, the compass and «Vis hele ruta» work. Buttons are easy to hit.
- [ ] The credits are visible and nothing covers them.
- [ ] «Åpne rute» opens a sheet, a GPX file picked there is shown, and the sheet closes.
- [ ] The theme button goes round Auto, Lys and Mørk, and the choice is kept after a reload.

## Flyover

- [ ] «Spill av» flies along the route; pause goes on from the same place; stop goes back to the whole route.
- [ ] A drag lets go of the camera while the flyover plays on, and «Følg» brings it back without a jump.
- [ ] A pinch during the flyover changes the camera's distance and keeps following. The reset button puts it back.
- [ ] Switching app or locking the phone pauses it; it goes on from the same place afterwards.
- [ ] Rotating the phone resizes the map and the profile, and the flyover goes on.
- [ ] With the phone's reduced motion setting on, nothing starts by itself and the buttons still work.

## Elevation profile

- [ ] A finger dragged along the profile scrubs, without scrolling or zooming the page. The readout is above the finger, not under it.
- [ ] With the profile hidden, the slim scrub bar is easy to drag.
- [ ] The route card and the profile's numbers are readable, also in daylight.

## Help and full screen

- [ ] «?» opens a sheet that scrolls with a finger while the map and page stay still. A tap above it closes it.
- [ ] Full screen fills the screen (on an iPhone, the window), nothing is hidden by the notch, the home indicator or the browser's toolbar, and the same button leaves it.

## By eye, during a flyover

- [ ] Smooth enough, and the phone does not get hot.
- [ ] No rapid swings at hairpins, and the route is not hidden behind ridges for long.
- [ ] The marker and the map's labels can be read.
- [ ] At 8×, tiles keep up well enough.

## Frame times

Play each route and read the strip during the run and at the end. For the drive, set «Type tur» to «Bil» before picking the file.

| Run | Average (ms) | 95th (ms) | Over 33 ms (%) | Blank or blurry map (none, some, distracting) |
|---|---|---|---|---|
| walk 5 km, 1×, Kart | | | | |
| walk 5 km, 1×, Turkart | | | | |
| walk 5 km, 8×, Kart | | | | |
| bike 20 km, 2×, Kart | | | | |
| drive 60 km, 2×, «Bil», Kart | | | | |

The bar: an average of 33 ms or lower (30 fps) for the walk and the bike ride, and labels that can be read at the flyover's pitch.

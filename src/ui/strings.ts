/**
 * Every word the built-in interface shows. The host supplies strings; the package ships `nb`
 * (the default) and `en`. A host passes a full set, or just the keys it wants to change.
 *
 * The `basemap_<id>` keys are the label of the basemap with that id, in the basemap switch. They
 * are named after the id on purpose (the ids are the host's data, not a fixed list): to label a
 * basemap you add through `sources`, pass `basemap_<its id>`. A basemap without a key is labelled
 * with its id.
 */
export interface Strings {
  /** The label of a basemap you added through `sources`: `basemap_<id>`. */
  [key: `basemap_${string}`]: string;
  /** The button that fits the whole route in view. */
  fitRoute: string;
  mode2d: string;
  mode3d: string;
  /** The name of the 2D/3D switch for screen readers. */
  modeLabel: string;
  /** The name of the map layers button and its list, for screen readers. */
  basemapLabel: string;
  /** The name of the group of map buttons (layers, 2D/3D, compass, zoom) for screen readers. */
  mapControlsLabel: string;
  /** The zoom buttons, shown where there is a mouse (on a touch screen, pinch does it). */
  zoomIn: string;
  zoomOut: string;
  /** The rail's last button, shown while the flyover's camera rides at a distance the user chose (a zoom made while it followed): a press brings it back to the preset's own. Shown on a touch screen too. */
  zoomReset: string;
  /** The compass: a press turns the map north up and keeps the tilt. */
  compassLabel: string;
  /** The compass while a 2D flyover plays with north up (the button is pressed): a press lets the map turn with the route again. */
  compassTurnLabel: string;
  /** The full-screen button, named for what a press does now: `fullscreenEnter` while the viewer is in the page, `fullscreenLeave` while it fills the screen. */
  fullscreenEnter: string;
  fullscreenLeave: string;
  /** The name of the group of flyover buttons for screen readers. */
  flyoverLabel: string;
  basemap_topo: string;
  basemap_toporaster: string;
  basemap_topograatone: string;
  /** Shown when the elevation model could not be loaded: the map stays usable, flat. */
  terrainUnavailable: string;
  terrainLoading: string;
  /** Shown when map tiles keep failing to load. */
  tilesFailed: string;
  /** Shown instead of a map when the browser has no WebGL. */
  webglMissing: string;
  /** Shown when the browser took the map's graphics context away. It usually comes back by itself. */
  webglLost: string;
  /** In front of the terrain credit: «Terreng: Mapterhorn, © Kartverket». */
  terrainCreditLabel: string;
  /** The flyover buttons. `play` and `pause` are the same button. */
  play: string;
  pause: string;
  stop: string;
  /** Shown while the flyover plays and the user has moved the map away from it: brings the camera back to the flyover. */
  follow: string;
  speedLabel: string;
  /** The elevation profile under the map: its name for screen readers, and its two small notes. */
  profileLabel: string;
  profileLoading: string;
  profileUnavailable: string;
  /** The button in the dock that shows the profile and the one that hides it (one button, named for what a press does now). */
  profileShow: string;
  profileHide: string;
  /** The name of the slim scrub bar that stands in for the profile when it is hidden, loading or unavailable (same slider, same keys). */
  scrubLabel: string;
  /** In front of the height in the slider's spoken value: «0,4 km / 5 km, høyde 312 m». */
  profileHeightLabel: string;
  /** The route card (top left): its name for screen readers, and the name of each figure the host supplies («Distanse 5,0 km»). */
  routeCardLabel: string;
  statDistance: string;
  statAscent: string;
  statDescent: string;
  statHighest: string;
  /** The axis units. */
  unitKm: string;
  unitM: string;
  /** The character between the whole and the decimals of every number the interface shows: «,» in Norwegian, «.» in English. */
  decimalSeparator: string;
  /** The «?» button in the rail: its name for screen readers and its tooltip, and the name of the `?` key's row in the help. */
  helpLabel: string;
  /** The help's close button: its name for screen readers and its tooltip. */
  helpClose: string;
  /** The help's heading, which names the dialog for screen readers. */
  helpTitle: string;
  /** The help, in the order it is shown: the map, with the gestures of a mouse and of a finger. «Tilt» works only in 3D, and the text says so. */
  helpMapHeading: string;
  helpMouseLabel: string;
  helpTouchLabel: string;
  helpMouseDrag: string;
  helpMouseWheel: string;
  helpMouseTurn: string;
  helpTouchDrag: string;
  helpTouchPinch: string;
  helpTouchTurn: string;
  helpTouchTilt: string;
  /** The flyover. Each line is read after the name of its button («Spill av / Pause», «Stopp», the speed, «Følg»). */
  helpFlyoverHeading: string;
  helpFlyPlay: string;
  helpFlyStop: string;
  /** Read before the speeds: «Velger hvor fort flyvningen går: 0,5× · 1× · 2× · 4× · 8×». */
  helpFlySpeed: string;
  helpFlyFollow: string;
  /** The elevation profile as the timeline, and its button. */
  helpProfileHeading: string;
  helpProfileTimeline: string;
  helpProfileToggle: string;
  /** The map buttons: read after the name of the button, and for the layers before the names of the basemaps. */
  helpViewHeading: string;
  helpViewLayers: string;
  helpViewMode: string;
  helpViewFit: string;
  helpViewNorth: string;
  /** Added after `helpViewNorth` where there is a flyover: what the compass does while a 2D flyover plays. */
  helpViewNorthFlyover: string;
  /** Read after the full-screen button's name (`fullscreenEnter` / `fullscreenLeave`). */
  helpViewFullscreen: string;
  /** The legend: what the line and the dots on the map are, each next to a swatch in the colour drawn on the map. */
  helpLegendHeading: string;
  helpLegendRoute: string;
  helpLegendWalked: string;
  helpLegendStart: string;
  helpLegendEnd: string;
  helpLegendPosition: string;
  /** The keyboard: shown only where there is a keyboard to speak of. The names of keys that are words, and what the map's own keys do. */
  helpKeyboardHeading: string;
  helpKeyboardIntro: string;
  keySpace: string;
  keyArrows: string;
  keyEscape: string;
  helpKeyMapMove: string;
  helpKeyMapZoom: string;
  helpKeySlower: string;
  helpKeyFaster: string;
  helpKeyEscapeAction: string;
  /** The map data: the credits of the map on show, as links. */
  helpDataHeading: string;
}

/** The Norwegian words, the default. Frozen: pass `strings` to a viewer to change single keys. */
export const nb: Readonly<Strings> = Object.freeze<Strings>({
  fitRoute: 'Vis hele ruta',
  mode2d: '2D',
  mode3d: '3D',
  modeLabel: 'Visning',
  basemapLabel: 'Kartlag',
  mapControlsLabel: 'Kartkontroller',
  zoomIn: 'Zoom inn',
  zoomOut: 'Zoom ut',
  zoomReset: 'Tilbakestill kameraavstand',
  compassLabel: 'Nord opp',
  compassTurnLabel: 'Snu kartet med ruta',
  fullscreenEnter: 'Fullskjerm',
  fullscreenLeave: 'Avslutt fullskjerm',
  flyoverLabel: 'Flyvning',
  basemap_topo: 'Kart',
  basemap_toporaster: 'Turkart',
  basemap_topograatone: 'Gråtone',
  terrainUnavailable: 'Terrenget er utilgjengelig akkurat nå. Kartet vises flatt i 2D.',
  terrainLoading: 'Laster terreng …',
  tilesFailed: 'Kartfliser kunne ikke lastes. Sjekk nettforbindelsen og prøv igjen.',
  webglMissing: 'Nettleseren din støtter ikke WebGL, som trengs for å vise kartet i 3D. Prøv en annen nettleser eller slå på maskinvareakselerasjon.',
  webglLost: 'Kartet mistet kontakten med grafikkortet. Det kommer ofte tilbake av seg selv; ellers kan du laste siden på nytt.',
  terrainCreditLabel: 'Terreng',
  play: 'Spill av',
  pause: 'Pause',
  stop: 'Stopp',
  follow: 'Følg',
  speedLabel: 'Hastighet',
  profileLabel: 'Høydeprofil',
  profileLoading: 'Laster høydeprofil …',
  profileUnavailable: 'Høydeprofilen er ikke tilgjengelig.',
  profileShow: 'Vis høydeprofil',
  profileHide: 'Skjul høydeprofil',
  scrubLabel: 'Posisjon langs ruta',
  profileHeightLabel: 'høyde',
  routeCardLabel: 'Rute',
  statDistance: 'Distanse',
  statAscent: 'Stigning',
  statDescent: 'Nedstigning',
  statHighest: 'Høyeste punkt',
  unitKm: 'km',
  unitM: 'm',
  decimalSeparator: ',',
  helpLabel: 'Hjelp',
  helpClose: 'Lukk',
  helpTitle: 'Slik bruker du kartet',
  helpMapHeading: 'Kartet',
  helpMouseLabel: 'Mus',
  helpTouchLabel: 'Berøring',
  helpMouseDrag: 'Dra for å flytte kartet.',
  helpMouseWheel: 'Rull med musehjulet for å zoome.',
  helpMouseTurn: 'Dra med høyre knapp, eller hold Ctrl og dra, for å snu kartet. I 3D vipper du det også.',
  helpTouchDrag: 'Dra med én finger for å flytte kartet.',
  helpTouchPinch: 'Klyp med to fingre for å zoome.',
  helpTouchTurn: 'Vri to fingre rundt hverandre for å snu kartet.',
  helpTouchTilt: 'Dra to fingre opp eller ned for å vippe kartet. Det virker i 3D.',
  helpFlyoverHeading: 'Flyvningen',
  helpFlyPlay: 'Starter flyvningen langs ruta, og stopper den der den er.',
  helpFlyStop: 'Stopper og går tilbake til start.',
  helpFlySpeed: 'Velger hvor fort flyvningen går:',
  helpFlyFollow: 'Flytter du kartet under flyvningen, går den videre uten at kameraet følger med. Denne knappen henter kameraet tilbake.',
  helpProfileHeading: 'Høydeprofilen',
  helpProfileTimeline: 'Høydeprofilen er tidslinjen. Trykk eller dra på den for å gå til det stedet på ruta.',
  helpProfileToggle: 'Knappen nederst viser og skjuler grafen. Skjult er en tynn linje igjen å dra i.',
  helpViewHeading: 'Visning',
  helpViewLayers: 'Velger hvilket kart som vises:',
  helpViewMode: 'Bytter mellom flatt kart og terreng i 3D.',
  helpViewFit: 'Viser hele ruta i kartet.',
  helpViewNorth: 'Snur kartet så nord er opp, og beholder vippingen.',
  helpViewNorthFlyover: 'Mens en 2D-flyvning spilles av og kameraet følger markøren, holder trykket nord opp; et nytt trykk lar kartet snu seg med ruta igjen.',
  helpViewFullscreen: 'Fyller skjermen med kartet og hele grensesnittet. Esc eller samme knapp går ut igjen.',
  helpLegendHeading: 'Tegnforklaring',
  helpLegendRoute: 'Ruta',
  helpLegendWalked: 'Delen som er fløyet',
  helpLegendStart: 'Start',
  helpLegendEnd: 'Slutt',
  helpLegendPosition: 'Der flyvningen er nå',
  helpKeyboardHeading: 'Tastatur',
  helpKeyboardIntro: 'Tastene virker når kartet eller en knapp i det har fokus. Mellomrom, piltaster og + / - virker bare når selve kartet har fokus.',
  keySpace: 'Mellomrom',
  keyArrows: 'Piltaster',
  keyEscape: 'Esc',
  helpKeyMapMove: 'Flytter kartet. Med Shift snur de det, og vipper det i 3D.',
  helpKeyMapZoom: 'Zoomer kartet.',
  helpKeySlower: 'Saktere',
  helpKeyFaster: 'Raskere',
  helpKeyEscapeAction: 'Lukker lista eller hjelpen, ellers går ut av fullskjerm.',
  helpDataHeading: 'Kartdata',
});

/** The English words. Frozen: `strings: { ...en }` gives a viewer a copy to start from. */
export const en: Readonly<Strings> = Object.freeze<Strings>({
  fitRoute: 'Show whole route',
  mode2d: '2D',
  mode3d: '3D',
  modeLabel: 'View',
  basemapLabel: 'Map layer',
  mapControlsLabel: 'Map controls',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomReset: 'Reset camera distance',
  compassLabel: 'North up',
  compassTurnLabel: 'Turn the map with the route',
  fullscreenEnter: 'Full screen',
  fullscreenLeave: 'Exit full screen',
  flyoverLabel: 'Flyover',
  basemap_topo: 'Map',
  basemap_toporaster: 'Hiking map',
  basemap_topograatone: 'Greyscale',
  terrainUnavailable: 'Terrain is unavailable right now. The map is shown flat in 2D.',
  terrainLoading: 'Loading terrain …',
  tilesFailed: 'Map tiles could not be loaded. Check your connection and try again.',
  webglMissing: 'Your browser does not support WebGL, which is needed to show the map in 3D. Try another browser or turn on hardware acceleration.',
  webglLost: 'The map lost its graphics context. It often comes back by itself; if not, reload the page.',
  terrainCreditLabel: 'Terrain',
  play: 'Play',
  pause: 'Pause',
  stop: 'Stop',
  follow: 'Follow',
  speedLabel: 'Speed',
  profileLabel: 'Elevation profile',
  profileLoading: 'Loading elevation profile …',
  profileUnavailable: 'The elevation profile is not available.',
  profileShow: 'Show elevation profile',
  profileHide: 'Hide elevation profile',
  scrubLabel: 'Position along the route',
  profileHeightLabel: 'elevation',
  routeCardLabel: 'Route',
  statDistance: 'Distance',
  statAscent: 'Ascent',
  statDescent: 'Descent',
  statHighest: 'Highest point',
  unitKm: 'km',
  unitM: 'm',
  decimalSeparator: '.',
  helpLabel: 'Help',
  helpClose: 'Close',
  helpTitle: 'How to use the map',
  helpMapHeading: 'The map',
  helpMouseLabel: 'Mouse',
  helpTouchLabel: 'Touch',
  helpMouseDrag: 'Drag to move the map.',
  helpMouseWheel: 'Scroll the wheel to zoom.',
  helpMouseTurn: 'Drag with the right button, or hold Ctrl and drag, to turn the map. In 3D you tilt it too.',
  helpTouchDrag: 'Drag with one finger to move the map.',
  helpTouchPinch: 'Pinch with two fingers to zoom.',
  helpTouchTurn: 'Twist two fingers around each other to turn the map.',
  helpTouchTilt: 'Drag two fingers up or down to tilt the map. It works in 3D.',
  helpFlyoverHeading: 'The flyover',
  helpFlyPlay: 'Starts the flyover along the route, and stops it where it is.',
  helpFlyStop: 'Stops and goes back to the start.',
  helpFlySpeed: 'Chooses how fast the flyover goes:',
  helpFlyFollow: 'If you move the map during the flyover, it carries on without the camera. This button brings the camera back.',
  helpProfileHeading: 'The elevation profile',
  helpProfileTimeline: 'The elevation profile is the timeline. Press or drag on it to go to that place on the route.',
  helpProfileToggle: 'The button at the bottom shows and hides the graph. Hidden, a thin bar is left to drag.',
  helpViewHeading: 'View',
  helpViewLayers: 'Chooses which map is shown:',
  helpViewMode: 'Switches between a flat map and terrain in 3D.',
  helpViewFit: 'Shows the whole route in the map.',
  helpViewNorth: 'Turns the map north up, and keeps the tilt.',
  helpViewNorthFlyover: 'While a 2D flyover plays and the camera follows the marker, a press keeps north up; another press lets the map turn with the route again.',
  helpViewFullscreen: 'Fills the screen with the map and its whole interface. Esc or the same button leaves.',
  helpLegendHeading: 'Legend',
  helpLegendRoute: 'The route',
  helpLegendWalked: 'The part already flown',
  helpLegendStart: 'Start',
  helpLegendEnd: 'End',
  helpLegendPosition: 'Where the flyover is now',
  helpKeyboardHeading: 'Keyboard',
  helpKeyboardIntro: 'The keys work while the map or a button in it has focus. Space, the arrow keys and + / - work only while the map itself has focus.',
  keySpace: 'Space',
  keyArrows: 'Arrow keys',
  keyEscape: 'Esc',
  helpKeyMapMove: 'Moves the map. With Shift they turn it, and tilt it in 3D.',
  helpKeyMapZoom: 'Zooms the map.',
  helpKeySlower: 'Slower',
  helpKeyFaster: 'Faster',
  helpKeyEscapeAction: 'Closes the list or the help, otherwise leaves full screen.',
  helpDataHeading: 'Map data',
});

/** The Norwegian defaults with the host's overrides on top. An `undefined` value keeps the default. */
export function resolveStrings(overrides?: Partial<Strings>): Strings {
  const out: Strings = { ...nb };
  if (overrides) {
    for (const key of Object.keys(overrides) as Array<keyof Strings>) {
      const value = overrides[key];
      if (typeof value === 'string') out[key] = value;
    }
  }
  return out;
}

/** The label of a basemap: `basemap_<id>` from the strings, or the id itself for a host-defined basemap. */
export function basemapLabel(strings: Strings, id: string): string {
  const key = `basemap_${id}` as keyof Strings;
  return Object.hasOwn(strings, key) && typeof strings[key] === 'string' ? strings[key] : id;
}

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
  /** The name of the basemap switch for screen readers. */
  basemapLabel: string;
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
  /** Shown after the user moved the map during the flyover: picks it up where it was. */
  resume: string;
  speedLabel: string;
  /** The elevation profile under the map: its name for screen readers, and its two small notes. */
  profileLabel: string;
  profileLoading: string;
  profileUnavailable: string;
  /** The axis units. */
  unitKm: string;
  unitM: string;
}

/** The Norwegian words, the default. Frozen: pass `strings` to a viewer to change single keys. */
export const nb: Readonly<Strings> = Object.freeze<Strings>({
  fitRoute: 'Vis hele ruta',
  mode2d: '2D',
  mode3d: '3D',
  modeLabel: 'Visning',
  basemapLabel: 'Kartlag',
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
  resume: 'Fortsett',
  speedLabel: 'Hastighet',
  profileLabel: 'Høydeprofil',
  profileLoading: 'Laster høydeprofil …',
  profileUnavailable: 'Høydeprofilen er ikke tilgjengelig.',
  unitKm: 'km',
  unitM: 'm',
});

/** The English words. Frozen: `strings: { ...en }` gives a viewer a copy to start from. */
export const en: Readonly<Strings> = Object.freeze<Strings>({
  fitRoute: 'Show whole route',
  mode2d: '2D',
  mode3d: '3D',
  modeLabel: 'View',
  basemapLabel: 'Map layer',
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
  resume: 'Continue',
  speedLabel: 'Speed',
  profileLabel: 'Elevation profile',
  profileLoading: 'Loading elevation profile …',
  profileUnavailable: 'The elevation profile is not available.',
  unitKm: 'km',
  unitM: 'm',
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

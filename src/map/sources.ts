/**
 * Every address kart3d fetches from lives in this file, and nowhere else.
 *
 * Sources are configuration: these are the Norwegian defaults, and a host can pass a
 * `SourcesConfig` of its own to the viewer to point at other tiles. Credits are built from the
 * same configuration, so a host that swaps a source swaps its credit with it.
 *
 * No tile is stored by kart3d: the browser fetches them from the owners, as served.
 * See docs/data-sources.md for owners, licences and limits.
 */

/** The id of a basemap in a `SourcesConfig`. The defaults are `topo`, `toporaster` and `topograatone`. */
export type BasemapId = string;

export interface BasemapSource {
  /** A tile URL template. Kartverket's cache wants {z}/{y}/{x}, in that order. */
  tiles: string;
  tileSize: number;
  /**
   * The highest tile zoom the server answers. MapLibre asks for map zoom + 1 on 256 px tiles, so
   * leaving this out makes it ask for z19, which Kartverket answers with 400.
   */
  maxzoom: number;
  /** HTML (a link is fine) shown in the credits. */
  attribution: string;
  /**
   * The basemap has a dark look of its own and keeps it in the dark theme: it is not dimmed there (MapLibre's own raster paint is
   * used). Left out or false, the dark theme dims it as it does every basemap. The light theme never changes it either way.
   */
  keepInDark?: boolean;
}

export interface TerrainSource {
  tiles: string;
  tileSize: number;
  /** Declared by us: the origin answers 404 for zoom 17, and with 16 declared MapLibre overzooms cleanly. */
  maxzoom: number;
  encoding: 'terrarium' | 'mapbox';
  /**
   * HTML for the credit, without a label: the viewer puts the label in front, from its strings
   * («Terreng» / «Terrain»). Terrain is always shown at true height (exaggeration 1); that is
   * not a setting and nothing here changes it.
   */
  attribution: string;
}

/**
 * Where the tiles come from: the basemaps (by id) and the elevation model. Pass one as the
 * `sources` option to point a viewer at other tiles; `DEFAULT_SOURCES` is Kartverket's maps and
 * Mapterhorn's terrain. The credits are built from it, so whoever swaps a source answers for its
 * terms and credit.
 */
export interface SourcesConfig {
  /** By id; the ids are what `basemap` and `setBasemap` take, and the order is the switch's. */
  basemaps: Record<BasemapId, BasemapSource>;
  terrain: TerrainSource;
}

const KARTVERKET_CREDIT = '<a href="https://www.kartverket.no/">© Kartverket</a>';

function kartverket(layer: string): Readonly<BasemapSource> {
  return Object.freeze({
    tiles: `https://cache.kartverket.no/v1/wmts/1.0.0/${layer}/default/webmercator/{z}/{y}/{x}.png`,
    tileSize: 256,
    maxzoom: 18,
    attribution: KARTVERKET_CREDIT,
  });
}

/**
 * Kartverket's topographic maps: Kart (`topo`), Turkart (`toporaster`) and Gråtone
 * (`topograatone`). Frozen, like the other defaults: they are shared by every viewer, so build
 * your own object (`{ ...BASEMAPS, mine: ... }`) instead of changing this one.
 */
export const BASEMAPS: Readonly<Record<'topo' | 'toporaster' | 'topograatone', Readonly<BasemapSource>>> = Object.freeze({
  topo: kartverket('topo'),
  toporaster: kartverket('toporaster'),
  topograatone: kartverket('topograatone'),
});

/** The basemap a viewer opens on when `basemap` is not given. */
export const DEFAULT_BASEMAP: BasemapId = 'topo';

/** Mapterhorn's elevation model, built on Kartverket's data. Frozen: spread it to make your own (`{ ...TERRAIN, tiles: ... }`). */
export const TERRAIN: Readonly<TerrainSource> = Object.freeze({
  tiles: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
  tileSize: 512,
  maxzoom: 16,
  encoding: 'terrarium',
  attribution: '<a href="https://mapterhorn.com/attribution">Mapterhorn</a>, © Kartverket',
} satisfies TerrainSource);

/** What a viewer uses when `sources` is not given: `BASEMAPS` and `TERRAIN`. Frozen. */
export const DEFAULT_SOURCES: Readonly<SourcesConfig> = Object.freeze({ basemaps: BASEMAPS, terrain: TERRAIN });

/**
 * The credits to show: the credit of the basemap on show and the terrain credit, which gets
 * `terrainLabel` and a colon in front when one is given («Terreng: Mapterhorn, © Kartverket»).
 * They are shown on every view, also in 2D where no terrain is drawn, so the terrain credit
 * never depends on which layers happen to be loaded.
 *
 * What is HTML and what is text: the `attribution` strings of the sources are HTML and are put on
 * the page as HTML (they come from the host's configuration and must never be built from user
 * input); the terrain label comes from the host's strings, often a translation catalogue, and is
 * escaped here, so it is always text.
 */
export function buildCredits(
  sources: SourcesConfig = DEFAULT_SOURCES,
  basemap: BasemapId = DEFAULT_BASEMAP,
  terrainLabel?: string,
): string[] {
  const credits: string[] = [];
  if (Object.hasOwn(sources.basemaps, basemap)) credits.push((sources.basemaps[basemap] as BasemapSource).attribution);
  credits.push(terrainLabel ? `${escapeHtml(terrainLabel)}: ${sources.terrain.attribution}` : sources.terrain.attribution);
  return credits;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text for an HTML context: what a host's string needs to be shown as it is written. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] as string);
}

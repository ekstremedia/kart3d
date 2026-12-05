/**
 * Builds the MapLibre style: basemap rasters, the elevation model, hillshade, sky and fog.
 * Pure data from a `SourcesConfig`, so it is checked in plain Node.
 *
 * Every basemap is a source and a layer from the start; switching basemap only flips which
 * layer is visible, and a hidden layer loads no tiles. Terrain and hillshade each get their
 * own `raster-dem` source from the same tiles: the same address, so the browser cache serves
 * the second.
 *
 * Sources carry no `attribution`. The credits are drawn by kart3d (`ui/mount.ts`) so they show on
 * every view, including 2D where the elevation model is not in use.
 */

import type { StyleSpecification } from 'maplibre-gl';
import type { BasemapId, SourcesConfig } from './sources.js';

export type ViewMode = '2d' | '3d';

export const TERRAIN_SOURCE = 'kart3d-terrain';
export const HILLSHADE_SOURCE = 'kart3d-hillshade-dem';
export const HILLSHADE_LAYER = 'kart3d-hillshade';
/** Terrain is shown at true height. Not a setting: whatever a config says, this is what is used. */
export const TERRAIN_EXAGGERATION = 1;
const BACKGROUND_LAYER = 'kart3d-background';

/** The source and layer ids of a basemap. */
export function basemapIds(id: BasemapId): { source: string; layer: string } {
  return { source: `kart3d-basemap-${id}`, layer: `kart3d-basemap-${id}` };
}

export interface StyleOptions {
  basemap: BasemapId;
  mode: ViewMode;
}

export function buildStyle(sources: SourcesConfig, options: StyleOptions): StyleSpecification {
  const ids = Object.keys(sources.basemaps);
  const active = ids.includes(options.basemap) ? options.basemap : (ids[0] as BasemapId);
  const t = sources.terrain;
  const dem = { type: 'raster-dem' as const, tiles: [t.tiles], tileSize: t.tileSize, maxzoom: t.maxzoom, encoding: t.encoding };

  const styleSources: StyleSpecification['sources'] = {};
  for (const id of ids) {
    const b = sources.basemaps[id];
    if (!b) continue;
    styleSources[basemapIds(id).source] = { type: 'raster', tiles: [b.tiles], tileSize: b.tileSize, maxzoom: b.maxzoom };
  }
  styleSources[TERRAIN_SOURCE] = dem;
  styleSources[HILLSHADE_SOURCE] = dem;

  const layers: StyleSpecification['layers'] = [
    { id: BACKGROUND_LAYER, type: 'background', paint: { 'background-color': '#dfe6ea' } },
  ];
  for (const id of ids) {
    const { source, layer } = basemapIds(id);
    layers.push({ id: layer, type: 'raster', source, layout: { visibility: id === active ? 'visible' : 'none' } });
  }
  layers.push({
    id: HILLSHADE_LAYER,
    type: 'hillshade',
    source: HILLSHADE_SOURCE,
    layout: { visibility: options.mode === '3d' ? 'visible' : 'none' },
    paint: { 'hillshade-exaggeration': 0.35 },
  });

  const style: StyleSpecification = {
    version: 8,
    sky: {
      'sky-color': '#9ec8f0',
      'horizon-color': '#e8eef4',
      'fog-color': '#e8eef4',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.5,
    },
    sources: styleSources,
    layers,
  };
  if (options.mode === '3d') style.terrain = { source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION };
  return style;
}

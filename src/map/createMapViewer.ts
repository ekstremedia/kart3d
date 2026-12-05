import { MapViewer } from './viewer.js';
import type { MapViewerOptions } from './viewer.js';
import { realDeps } from './maplibre.js';

/**
 * Makes a map viewer in `element`: Kartverket's maps on real terrain, a basemap switch, 2D/3D,
 * credits and a plain state. No route; see `createRouteViewer` in `kart3d/route` for that.
 *
 * Browser only. Load it with a dynamic `import()` from a component that is never rendered on
 * the server. The element needs a size (for example `height: 100vh`).
 */
export function createMapViewer(element: HTMLElement, options: MapViewerOptions = {}): MapViewer {
  return new MapViewer(element, options, realDeps);
}

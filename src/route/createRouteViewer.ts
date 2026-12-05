import { RouteViewer } from './routeViewer.js';
import type { RouteViewerOptions } from './routeViewer.js';
import { realDeps } from '../map/maplibre.js';

/**
 * Makes a route viewer in `element`: the map of `createMapViewer` plus a route drawn on the
 * terrain, and «Vis hele ruta». It opens still, fitted on the whole route.
 *
 * Browser only. Load it with a dynamic `import('kart3d/route')` from a component that is never
 * rendered on the server. The element needs a size (for example `height: 100vh`).
 */
export function createRouteViewer(element: HTMLElement, options: RouteViewerOptions = {}): RouteViewer {
  return new RouteViewer(element, options, realDeps);
}

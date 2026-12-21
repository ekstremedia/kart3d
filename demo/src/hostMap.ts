// ?hostMap=1: what a host does that draws its own live layers on a map viewer (docs/api.md, "The map for a host that draws its own layers").
// A `createMapViewer` with `hostCamera: true` and no built-in controls; the page's own line (a ring on the ground), its own 3D arrow (a custom
// layer that asks the viewer for a pose at each draw, `poseAt`) circling on that ring, and its own chase camera, set from the pose of the arrow
// every frame. The line and the layer are put on again in `onStyleLoad`, so a lost graphics context (the browser checks make one) brings them back.
import type { MapViewer } from 'kart3d';
import { createLayerArrow } from './layerArrow';
import type { LayerArrow } from './layerArrow';
import type { ThemeChoice } from './settings';

/** The middle of the ring: a hill in Telemark, so the terrain is not flat under it. */
const CENTER: [number, number] = [8.65, 59.86];
const RADIUS_M = 500;
/** Seconds for one round. */
const PERIOD_S = 40;
const METRES_PER_DEG = 111195.0802;
const LINE_SOURCE = 'host-ring';
const LINE_LAYER = 'host-ring-line';
const ARROW_LAYER = 'host-arrow';

/** Where the arrow is `seconds` into the ring, and the way it points (degrees clockwise from north). */
export function ringAt(seconds: number): { position: [number, number]; course: number } {
  const angle = (2 * Math.PI * seconds) / PERIOD_S;
  const east = RADIUS_M * Math.sin(angle);
  const north = RADIUS_M * Math.cos(angle);
  const course = (((angle * 180) / Math.PI + 90) % 360 + 360) % 360;
  return {
    position: [CENTER[0] + east / (METRES_PER_DEG * Math.cos((CENTER[1] * Math.PI) / 180)), CENTER[1] + north / METRES_PER_DEG],
    course,
  };
}

export interface HostMapDemo {
  viewer: MapViewer;
  arrow: LayerArrow;
  /** How many times the page's own layers were put on the map, and what each said about the style (`reloaded`). */
  styleLoads: boolean[];
  /** The contexts changes the viewer told about, in order. */
  contextChanges: string[];
  /** How many times `poseAt` gave a pose and how many times it gave null. */
  poses: { given: number; none: number };
  /** Stop and start the arrow's circling (the camera follows it). */
  setRunning(running: boolean): void;
}

export async function startHostMap(element: HTMLElement, theme: ThemeChoice): Promise<HostMapDemo> {
  const { createMapViewer } = await import('kart3d'); // a dynamic import, as a host's page does: MapLibre loads only where there is a map
  const viewer = createMapViewer(element, { basemap: 'topo', mode: '3d', controls: false, theme, hostCamera: true, antialias: true, center: CENTER, zoom: 15 });
  const arrow = createLayerArrow();
  const styleLoads: boolean[] = [];
  const contextChanges: string[] = [];
  const poses = { given: 0, none: 0 };
  let running = true;
  let startedAt = performance.now();
  let pausedAt = 0;
  const now = (): number => ((running ? performance.now() : pausedAt) - startedAt) / 1000;

  viewer.onContextChange((event) => contextChanges.push(event.status));
  viewer.onStyleLoad(({ map, reloaded }) => {
    styleLoads.push(reloaded);
    if (!map.getSource(LINE_SOURCE)) {
      const ring = Array.from({ length: 121 }, (_, i) => ringAt((i * PERIOD_S) / 120).position);
      map.addSource(LINE_SOURCE, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } } });
      map.addLayer({ id: LINE_LAYER, type: 'line', source: LINE_SOURCE, paint: { 'line-color': '#ffd400', 'line-width': 4 } });
    }
    if (!map.getLayer(ARROW_LAYER)) {
      map.addLayer({
        id: ARROW_LAYER,
        type: 'custom',
        renderingMode: '3d',
        onAdd: (_map, gl) => arrow.layer.add?.(gl as WebGL2RenderingContext, { repaint: () => map.triggerRepaint() }),
        onRemove: (_map, gl) => arrow.layer.remove?.(gl as WebGL2RenderingContext),
        render: (gl, args) => {
          const { position, course } = ringAt(now());
          const pose = viewer.poseAt(args.defaultProjectionData.mainMatrix, { position, course, frame: { playing: running } });
          if (!pose) {
            poses.none++;
            return;
          }
          poses.given++;
          arrow.layer.render(gl as WebGL2RenderingContext, pose);
        },
      });
    }
  });

  // The page's own chase camera: it sets the camera from the arrow's place every frame, and the viewer does not move it.
  const follow = (): void => {
    const map = viewer.getMap();
    if (map && !map.isMoving()) {
      const { position, course } = ringAt(now());
      map.jumpTo({ center: position, bearing: course, pitch: 62, zoom: map.getZoom() });
    }
    map?.triggerRepaint();
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);

  return {
    viewer,
    arrow,
    styleLoads,
    contextChanges,
    poses,
    setRunning(next) {
      if (next === running) return;
      if (next) startedAt += performance.now() - pausedAt;
      else pausedAt = performance.now();
      running = next;
    },
  };
}

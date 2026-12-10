// The kart3d demo. It shows what a host does: give MapLibre its worker URL (Vite dev needs it),
// load kart3d/route with a dynamic import(), make a viewer in a box of the page (below an app bar, not the whole window), hand
// it routes, and give it the page's theme. The page's own chrome (demo.css) follows the same choice.
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { createArrow } from './arrow';
import { createLayerArrow } from './layerArrow';
import { watchDrops } from './dropFiles';
import { createErrorReporter } from './errors';
import { EXAMPLE_ROUTE_URL } from './example';
import { startHostMap } from './hostMap';
import { startHud } from './hud';
import { setupRouteDialog } from './routeDialog';
import { parseQuery, readTheme } from './settings';
import { browserStorage, startThemeSwitch } from './themeSwitch';

// Under Vite's dev dependency pre-bundling MapLibre cannot find its own worker. See docs/architecture.md, "Hosting".
maplibregl.setWorkerUrl(workerUrl);

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** How many of the viewer's first `frame` events the page keeps for the browser checks (`kart3dDemo.firstFrames`). */
const FIRST_FRAMES_KEPT = 5;

// The options of the address: ?controls=0 hides the built-in controls (credits and messages stay), for checking the headless
// mode; ?hud=1 shows rolling frame times (for reading the numbers off a phone, docs/performance.md); ?theme=light|dark|auto
// forces a theme for this visit (for checks and screenshots; it is not remembered); ?marker=arrow puts the page's own arrow on the
// route (?markerStart=1 shows it at the start, ?markerTurn=0 does not let the viewer turn it); ?marker=layer puts a plain shaded 3D arrow,
// drawn by the page in the map's own WebGL pass, on the route instead (?markerStart=1 works too); ?antialias=1 smooths its edges;
// ?hostMap=1 shows a map viewer the page draws its own live layers on (no route).
const query = parseQuery(location.search);
const storage = browserStorage();
// The page's chrome gets its theme at once; the viewer gets the same one when it is made, and each later choice.
const themeSwitch = startThemeSwitch({ button: $('demo-theme'), word: $('demo-theme-word'), root: document.documentElement, storage }, readTheme(storage, query));
if (query.hud) startHud(document.querySelector('.demo-bar') as Element);

async function main(): Promise<void> {
  // ?hostMap=1: a map viewer with the page's own line, 3D arrow and camera on it, and no route (see hostMap.ts). The route dialog does nothing here.
  if (query.hostMap) {
    const hostMap = await startHostMap($('map'), themeSwitch.choice);
    themeSwitch.onChange((choice) => hostMap.viewer.setTheme(choice));
    (window as unknown as { kart3dDemo: unknown }).kart3dDemo = { viewer: hostMap.viewer, hostMap };
    return;
  }
  const { createRouteViewer, parseGpxInWorker, MAX_GPX_SIZE, GpxError, RouteError } = await import('kart3d/route');
  // ?marker=arrow: the page's own arrow in place of the round marker (see arrow.ts, and docs/api.md, "A marker of your own").
  // ?marker=layer: the page's own 3D arrow, drawn in the map's WebGL pass (see layerArrow.ts, and docs/api.md, "A 3D marker of your own").
  const layerArrow = query.markerLayer ? createLayerArrow() : null;
  const marker = layerArrow
    ? { layer: layerArrow.layer, showAtStart: query.markerStart }
    : query.marker
      ? { element: createArrow(), turn: query.markerTurn, showAtStart: query.markerStart }
      : null;
  // The frames the viewer sends before the page could listen with `on('frame')` (the route's first one is drawn while it is made): kept
  // for the browser checks, the first few only.
  const firstFrames: unknown[] = [];
  const onFrame = marker ? (frame: unknown): void => void (firstFrames.length < FIRST_FRAMES_KEPT && firstFrames.push(frame)) : undefined;
  const viewer = createRouteViewer($('map'), { basemap: 'topo', mode: '3d', controls: query.controls, theme: themeSwitch.choice, marker, onFrame, antialias: query.antialias });
  themeSwitch.onChange((choice) => viewer.setTheme(choice));
  // ?cursor=1: a slider outside the viewer moves the viewer's cursor along the route, as a host's own graph would (docs/api.md, "A cursor you move").
  if (query.cursor) {
    const slider = $<HTMLInputElement>('demo-cursor');
    const readout = $('demo-cursor-out');
    $('demo-cursor-bar').hidden = false;
    slider.addEventListener('input', () => {
      const length = viewer.getFlyover()?.length_m ?? 0;
      viewer.setCursor(length > 0 ? { distance: (Number(slider.value) / Number(slider.max)) * length } : null);
    });
    $('demo-cursor-clear').addEventListener('click', () => viewer.setCursor(null));
    viewer.on('cursor', (cursor) => {
      readout.textContent = cursor ? `${Math.round(cursor.distance)} m` : 'av';
    });
  }
  // For the browser checks in demo/scripts/verify.mjs.
  // (`createRouteViewer` too, so the checks can open and close viewers on their own elements.)
  // (`createArrow` and `firstFrames` too, for the marker checks.)
  // (`layerArrow` too, the 3D arrow's own counters and its last pose, for the layer marker checks.)
  (window as unknown as { kart3dDemo: unknown }).kart3dDemo = { viewer, createRouteViewer, createArrow, createLayerArrow, layerArrow, firstFrames };

  // An error is shown where the visitor is looking: in the dialog while it is open, in the page's box otherwise.
  const dialogElement = $<HTMLDialogElement>('demo-dialog');
  const errors = createErrorReporter(
    { box: $('demo-error'), heading: $('demo-error-heading'), detail: $('demo-error-detail') },
    { box: $('demo-dialog-error'), heading: $('demo-dialog-error-heading'), detail: $('demo-dialog-error-detail') },
    () => dialogElement.open,
  );
  $('demo-error-close').addEventListener('click', errors.clear);
  const routeDialog = setupRouteDialog({ dialog: dialogElement, opener: $('demo-open'), closeButton: $('demo-dialog-close'), onToggle: errors.refresh });

  /**
   * One route at a time, in the order asked for: a file dropped while the example is still loading
   * (or while an earlier file is still being read) waits its turn and shows last, so it wins.
   * Every task catches its own errors, so a failure never stops the queue.
   */
  let queue: Promise<void> = Promise.resolve();
  function enqueue(task: () => Promise<void>): Promise<void> {
    queue = queue.then(task);
    return queue;
  }
  const openFile = (file: File): Promise<void> => enqueue(() => readFile(file));

  // A GPX file rarely says what kind of trip it was, and the flyover flies a drive further back and higher than a walk. The
  // selector sets `activity` on the route document (a field of the route model; no library setting) before it is shown.
  type Route = Parameters<typeof viewer.setRoute>[0];
  const activitySelect = $<HTMLSelectElement>('activity');
  const withActivity = (route: NonNullable<Route>): NonNullable<Route> => {
    const activity = activitySelect.value as NonNullable<Route>['activity'] | '';
    return activity ? { ...route, activity } : route;
  };
  // A new choice applies to the route on show, as if it had been loaded with it.
  let loaded: Route = null;
  // A route on show closes the dialog: the visitor came to see it.
  const show = (route: NonNullable<Route>): void => {
    loaded = route;
    viewer.setRoute(withActivity(route));
    routeDialog.close();
  };
  activitySelect.addEventListener('change', () => {
    if (loaded) viewer.setRoute(withActivity(loaded));
  });

  async function readFile(file: File): Promise<void> {
    errors.clear();
    // Check the size BEFORE reading the file into memory.
    if (file.size > MAX_GPX_SIZE) {
      errors.show('Kunne ikke vise filen', `${file.name} er ${(file.size / 1048576).toFixed(1)} MB. Grensen er ${MAX_GPX_SIZE / 1048576} MB.`);
      return;
    }
    try {
      const text = await file.text(); // read here in the browser, never uploaded
      show(await parseGpxInWorker(text));
    } catch (error) {
      if (error instanceof GpxError || error instanceof RouteError) {
        errors.show('Kunne ikke vise filen', error.message); // the core's messages are English; the heading is ours
      } else {
        errors.show('Noe gikk galt', error instanceof Error ? error.message : String(error));
      }
    }
  }

  async function loadExample(): Promise<void> {
    errors.clear();
    try {
      const response = await fetch(EXAMPLE_ROUTE_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      show(await parseGpxInWorker(await response.text()));
    } catch (error) {
      errors.show('Kunne ikke laste eksempelruta', error instanceof Error ? error.message : String(error));
    }
  }

  // The file picker.
  const input = $<HTMLInputElement>('file');
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void openFile(file);
    input.value = ''; // the same file can be chosen again
  });
  $('example').addEventListener('click', () => void enqueue(loadExample));

  // Drag and drop on the whole page, with the dialog closed (as before) or open.
  watchDrops({ overlay: $('demo-drop'), dialogIsOpen: () => dialogElement.open, onFile: (file) => void openFile(file) });

  await enqueue(loadExample);
  // The dialog opens by itself only when there is nothing to show: the example did not load, and no file was dropped meanwhile.
  await queue;
  if (viewer.getRoute() === null) routeDialog.open();
}

void main();

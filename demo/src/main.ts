// The kart3d demo. It shows what a host does: give MapLibre its worker URL (Vite dev needs it),
// load kart3d/route with a dynamic import(), make a viewer, and hand it routes.
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'kart3d/style.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { EXAMPLE_ROUTE_URL } from './example';
import { startHud } from './hud';

// Under Vite's dev dependency pre-bundling MapLibre cannot find its own worker. See docs/architecture.md, "Hosting".
maplibregl.setWorkerUrl(workerUrl);

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

async function main(): Promise<void> {
  const { createRouteViewer, parseGpxInWorker, MAX_GPX_SIZE, GpxError, RouteError } = await import('kart3d/route');
  // ?controls=0 hides the built-in toolbar (credits and messages stay), for checking the headless mode.
  const query = new URLSearchParams(location.search);
  const controls = query.get('controls') !== '0';
  // ?hud=1 shows rolling frame times (for reading the numbers off a phone). See docs/performance.md.
  if (query.get('hud') === '1') startHud();
  const viewer = createRouteViewer($('map'), { basemap: 'topo', mode: '3d', controls });
  // For the browser checks in demo/scripts/verify.mjs.
  // (`createRouteViewer` too, so the checks can open and close viewers on their own elements.)
  (window as unknown as { kart3dDemo: unknown }).kart3dDemo = { viewer, createRouteViewer };

  const errorBox = $('demo-error');
  const showError = (heading: string, detail: string): void => {
    $('demo-error-heading').textContent = heading;
    $('demo-error-detail').textContent = detail;
    errorBox.hidden = false;
  };
  const clearError = (): void => {
    errorBox.hidden = true;
  };
  $('demo-error-close').addEventListener('click', clearError);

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
  const show = (route: NonNullable<Route>): void => {
    loaded = route;
    viewer.setRoute(withActivity(route));
  };
  activitySelect.addEventListener('change', () => {
    if (loaded) viewer.setRoute(withActivity(loaded));
  });

  async function readFile(file: File): Promise<void> {
    clearError();
    // Check the size BEFORE reading the file into memory.
    if (file.size > MAX_GPX_SIZE) {
      showError('Kunne ikke vise filen', `${file.name} er ${(file.size / 1048576).toFixed(1)} MB. Grensen er ${MAX_GPX_SIZE / 1048576} MB.`);
      return;
    }
    try {
      const text = await file.text(); // read here in the browser, never uploaded
      show(await parseGpxInWorker(text));
    } catch (error) {
      if (error instanceof GpxError || error instanceof RouteError) {
        showError('Kunne ikke vise filen', error.message); // the core's messages are English; the heading is ours
      } else {
        showError('Noe gikk galt', error instanceof Error ? error.message : String(error));
      }
    }
  }

  async function loadExample(): Promise<void> {
    clearError();
    try {
      const response = await fetch(EXAMPLE_ROUTE_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      show(await parseGpxInWorker(await response.text()));
    } catch (error) {
      showError('Kunne ikke laste eksempelruta', error instanceof Error ? error.message : String(error));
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

  // Drag and drop on the whole page.
  const overlay = $('demo-drop');
  let depth = 0;
  const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    overlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) overlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    const file = e.dataTransfer?.files[0];
    if (file) void openFile(file);
  });

  await enqueue(loadExample);
}

void main();

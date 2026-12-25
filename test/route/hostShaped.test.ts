// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { canvasSpy } from '../helpers/canvasSpy.js';
import { encodeTerrarium } from '../helpers/encodeTerrarium.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import { mountUi } from '../../src/ui/mount.js';
import { nb } from '../../src/ui/strings.js';
import type { TileImage } from '../../src/core/terrain.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import type { StyleSpecification } from 'maplibre-gl';

// What a host with a strict policy and a trip page of its own hands the viewer, and what the page must hold afterwards: a route of
// about 2000 vertices in two segments, a gap between them, a drive, no times, some heights missing, and four totals (no duration).

const METRES_PER_DEG = 111_195.0802;
const A_VERTICES = 1200;
const B_VERTICES = 800;

/** Heights missing at every seventh vertex of the first segment; the second has them all. A line north from `lat0`, 5 m between vertices. */
function segment(lon: number, lat0: number, vertices: number, missing: (i: number) => boolean): Coord[] {
  return Array.from({ length: vertices }, (_, i): Coord => [lon, lat0 + (i * 5) / METRES_PER_DEG, missing(i) ? null : 100 + (i % 50)]);
}

const SEGMENT_A = segment(10, 60, A_VERTICES, (i) => i % 7 === 3);
const SEGMENT_B = segment(10.4, 60.3, B_VERTICES, () => false);
const HOST_ROUTE: RouteDocument = {
  version: 1,
  title: 'Dagstur med bil',
  activity: 'drive',
  segments: [{ coords: SEGMENT_A }, { coords: SEGMENT_B }],
  stats: { distance_m: 9876, ascent_m: 321.4, descent_m: 300, max_alt_m: 1451 },
};
const GAP_AT_M = (A_VERTICES - 1) * 5;

const flatTile = (): TileImage => {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  const [r, g, b] = encodeTerrarium(200);
  for (let i = 0; i < 64; i++) data.set([r, g, b, 255], i * 4);
  return { width: 8, height: 8, data };
};

/** Every text and every attribute value of the element and below it: all the page could say about a time. */
function everything(root: Element): string[] {
  const out: string[] = [];
  const walk = (node: Element): void => {
    // (The geometry of an icon, `d="M3 12h18"`, is a drawing, not text: its «12h18» would look like a time.)
    for (const attr of [...node.attributes]) if (!(attr.name === 'd' && node.localName === 'path')) out.push(`${attr.name}=${attr.value}`);
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) out.push(child.textContent ?? '');
      else walk(child as Element);
    }
  };
  walk(root);
  return out;
}

// The shapes of a time: a date, a clock time, an epoch in milliseconds, a unit of time in words or as a letter after a number ("2 t",
// "3 h", "45 s", "1h20m", "5 min"), an ISO duration ("PT1H", "P1DT2H"). A number and "m" or "km" is a length, and is not one of them.
// (demo/scripts/verify/lib/card.mjs has the same list.)
const TIME_SHAPED = /\d{4}-\d\d-\d\d|\d{1,2}:\d\d|\b1\d{12}\b|\b(sek|sekund|sekunder|minutt|minutter|time|timer|seconds?|minutes?|hours?)\b|\d\s*(min|[hts])\b|\d[hH]\d|\bP(\d+[YMWD])*T?\d+[YMWDHS]/i;

function setup() {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const fetchTerrainTile = vi.fn(async () => flatTile());
  const deps: ViewerDeps = {
    hasWebGl: () => true,
    createMap: (_container, init) => map.useStyle(init.style as StyleSpecification),
    mountUi,
    frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
    visibility: new FakeVisibility(),
    prefersReducedMotion: () => false,
    systemTheme: { current: () => 'light', subscribe: () => () => {} },
    fetchTerrainTile,
  };
  // The host's container, with the host's own tokens on it: a dark page, an oklch() accent, a color-mix() surface, its own font.
  const element = document.createElement('div');
  element.style.setProperty('--kart3d-accent', 'oklch(0.72 0.11 150)');
  element.style.setProperty('--kart3d-bg', 'color-mix(in oklab, #202733 85%, transparent)');
  element.style.setProperty('--kart3d-font', "'Inter Variable', system-ui, sans-serif");
  element.style.background = '#202733';
  document.body.append(element);
  const viewer = new RouteViewer(element, { route: HOST_ROUTE, theme: 'dark', strings: nb }, deps);
  map.finishLoad();
  return { map, viewer, frames, element, fetchTerrainTile };
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasSpy().ctx as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('a host-shaped route in a host-shaped container', () => {
  it('shows exactly the four figures the host supplied, and the title', () => {
    const { element } = setup();
    const figures = [...element.querySelectorAll('.kart3d-card-stat')].map((li) => [li.querySelector('.kart3d-card-label')?.textContent, li.querySelector('.kart3d-card-value')?.textContent]);
    expect(figures).toEqual([['Distanse', '9,9 km'], ['Stigning', '321 m'], ['Nedstigning', '300 m'], ['Høyeste punkt', '1451 m']]);
    expect(element.querySelector('.kart3d-card-title')?.textContent).toBe('Dagstur med bil');
  });

  // (That the host's tokens are WORN, the oklch() accent on the buttons and the walked line, the color-mix() surface and the font, needs
  // a browser's own colour parser: it is checked in run 19 of the browser checks (demo/scripts/verify/19-host-route.mjs). Here the
  // tokens are only on the container, so that the code that reads them (src/ui/colors.ts) runs with host-like values in every test
  // of this file.)
  it('has the theme the host gave it on its container', () => {
    const { element, viewer } = setup();
    expect(element.getAttribute('data-kart3d-theme')).toBe('dark');
    expect(viewer.getState().theme).toBe('dark');
  });

  it('breaks the profile at the gap, takes every height from the terrain (some were missing) and is one slider', async () => {
    const { viewer, element, fetchTerrainTile } = setup();
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    const data = viewer.getProfile().data;
    expect(data?.source).toBe('terrain');
    expect(fetchTerrainTile).toHaveBeenCalled();
    expect(data?.heights_m.filter((h) => h === null)).toHaveLength(1);
    const gapIndex = data?.heights_m.indexOf(null) ?? -1;
    expect(data?.distances_m[gapIndex]).toBeCloseTo(GAP_AT_M, -1); // at the end of the first segment
    expect(data?.length_m).toBeCloseTo(GAP_AT_M + (B_VERTICES - 1) * 5, 0);
    expect(element.querySelectorAll('[role="slider"]')).toHaveLength(1);
  });

  it('a full flyover never targets a point between the two segments, and cuts once', () => {
    const { viewer, frames, map } = setup();
    const cuts: number[] = [];
    viewer.on('cut', (c) => cuts.push(c.at_m));
    viewer.setSpeed(4);
    viewer.play();
    frames.run(200_000);
    expect(viewer.getFlyover()?.ended).toBe(true);
    expect(cuts).toHaveLength(1);
    expect(cuts[0]).toBeCloseTo(GAP_AT_M, -1);
    const aTop = 60 + (A_VERTICES * 5) / METRES_PER_DEG;
    const bTop = 60.3 + (B_VERTICES * 5) / METRES_PER_DEG;
    const targets = map.calls.filter(([name]) => name === 'calculateCameraOptionsFromTo').map(([, , , to]) => to as [number, number]);
    expect(targets.length).toBeGreaterThan(100);
    for (const [lon, lat] of targets) {
      const onA = Math.abs(lon - 10) < 1e-7 && lat >= 60 - 1e-7 && lat <= aTop;
      const onB = Math.abs(lon - 10.4) < 1e-7 && lat >= 60.3 - 1e-7 && lat <= bTop;
      expect(onA || onB, `${lon}, ${lat}`).toBe(true);
    }
    expect(targets.some(([lon]) => lon === 10)).toBe(true);
    expect(targets.some(([lon]) => lon === 10.4)).toBe(true);
  });

  it('the pattern for a time catches every shape of one, and none of the figures of the card', () => {
    for (const time of ['2 t', '3 h', '45 s', '1h20m', 'PT1H', 'P1DT2H', '5 min', '08:15', '2026-06-20', '1781000000000', '2 timer', '90 seconds']) expect(TIME_SHAPED.test(time), time).toBe(true);
    for (const figure of ['9,9 km', '321 m', '1451 m', '5 km', '0,5×', '390', 'Dagstur med bil', 'kart3d-card', 'rgb(31, 36, 48)', '12.5 %']) expect(TIME_SHAPED.test(figure), figure).toBe(false);
  });

  it('puts nothing time-shaped in any text or attribute of the page, before, during and after the flight', () => {
    const { viewer, frames, element } = setup();
    const check = (when: string) => expect(everything(element).filter((s) => TIME_SHAPED.test(s)), when).toEqual([]);
    check('before');
    viewer.setSpeed(2);
    viewer.play();
    frames.run(5000);
    check('during');
    frames.run(200_000);
    check('after');
    expect(everything(element).join('\n')).toContain('Dagstur med bil');
    expect(element.querySelectorAll('time, [datetime], [data-duration]')).toHaveLength(0);
  });

  it('twenty theme changes while it plays leave the listeners, the layers and the tile requests where they were', async () => {
    const { viewer, frames, map, fetchTerrainTile } = setup();
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    viewer.play();
    frames.run(1000);
    const before = { listeners: map.listenerCount(), layers: map.layers.length, sources: map.sources.size, tiles: fetchTerrainTile.mock.calls.length, loops: frames.pendingCount };
    const styleCalls = () => map.calls.filter(([name]) => ['setStyle', 'addSource', 'addLayer', 'removeLayer', 'removeSource'].includes(name)).length;
    const changes = styleCalls();
    const states: string[] = [];
    viewer.on('state', (s) => states.push(s.theme));
    for (let i = 0; i < 20; i++) {
      viewer.setTheme(i % 2 === 0 ? 'light' : 'dark');
      frames.run(200);
    }
    expect(states).toHaveLength(20);
    expect(viewer.getFlyover()?.playing).toBe(true);
    expect({ listeners: map.listenerCount(), layers: map.layers.length, sources: map.sources.size, tiles: fetchTerrainTile.mock.calls.length, loops: frames.pendingCount }).toEqual(before);
    expect(styleCalls()).toBe(changes);
    expect(map.rejected).toEqual([]);
  });

  it('leaves nothing behind when it is destroyed after all of it', () => {
    const { viewer, frames, map, element } = setup();
    viewer.play();
    frames.run(500);
    viewer.destroy();
    expect(map.listenerCount()).toBe(0);
    expect(frames.pendingCount).toBe(0);
    expect(element.querySelector('.kart3d-ui')).toBeNull();
  });
});

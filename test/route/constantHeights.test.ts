// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { FakeFrames, FakeVisibility } from '../helpers/fakeFrames.js';
import { canvasSpy } from '../helpers/canvasSpy.js';
import { syntheticTile } from '../helpers/syntheticTerrain.js';
import { RouteViewer } from '../../src/route/routeViewer.js';
import { mountUi } from '../../src/ui/mount.js';
import { nb } from '../../src/ui/strings.js';
import type { Coord, RouteDocument } from '../../src/core/route.js';
import type { ViewerDeps } from '../../src/map/viewer.js';
import type { StyleSpecification } from 'maplibre-gl';

// A route whose points all carry one height (a recorder that reports a fixed altitude, a file with <ele>0</ele> everywhere): the viewer
// treats it as a route without heights, so the profile is the terrain's, and the route card shows its three height figures from it.

const DEG = 111_195.0802;
/** A line going north, 100 m between points, with `ele(i)` as the height of point i. */
const line = (count: number, ele: (i: number) => number | null): Coord[] =>
  Array.from({ length: count }, (_, i): Coord => [10, 60 + (i * 100) / DEG, ele(i)]);

/** The made-up ground: a ridge that rises 5 m per 100 m of latitude from 100 m, so a 4 km route climbs about 200 m. */
const ground = (_lon: number, lat: number): number => 100 + ((lat - 60) * DEG) / 20;

function setup(route: RouteDocument, fetchOverride?: ViewerDeps['fetchTerrainTile']) {
  const map = new FakeMap();
  map.emitMoveEvents = true;
  map.terrainHeight = () => 100;
  const frames = new FakeFrames();
  const fetchTerrainTile = vi.fn(async (tile: { x: number; y: number; z: number }) => syntheticTile(tile, ground, 64));
  const deps: ViewerDeps = {
    hasWebGl: () => true,
    createMap: (_container, init) => map.useStyle(init.style as StyleSpecification),
    mountUi,
    frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
    visibility: new FakeVisibility(),
    prefersReducedMotion: () => false,
    systemTheme: { current: () => 'light', subscribe: () => () => {} },
    fetchTerrainTile: fetchOverride ?? fetchTerrainTile,
  };
  const element = document.createElement('div');
  document.body.append(element);
  const viewer = new RouteViewer(element, { route, strings: nb }, deps);
  map.finishLoad();
  return { viewer, element, fetchTerrainTile };
}

const figures = (element: HTMLElement) =>
  [...element.querySelectorAll('.kart3d-card-stat')].map((li) => `${li.querySelector('.kart3d-card-label')?.textContent} ${li.querySelector('.kart3d-card-value')?.textContent}`);

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasSpy().ctx as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('a route with one height on every point', () => {
  const constant = (ele: number): RouteDocument => ({ version: 1, segments: [{ coords: line(41, () => ele) }] });

  it('gets the terrain\'s profile, and the card\'s three height figures from it, once the terrain answers', async () => {
    const { viewer, element, fetchTerrainTile } = setup(constant(-30));
    expect(viewer.getProfile().status).toBe('loading');
    expect(figures(element)).toEqual(['Distanse 4,0 km']);
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    const data = viewer.getProfile().data;
    expect(fetchTerrainTile).toHaveBeenCalled();
    expect(data?.source).toBe('terrain');
    expect(data?.max_m).toBeGreaterThan(250);
    expect(data?.min_m).toBeGreaterThan(90);
    const cardFigures = figures(element);
    expect(cardFigures).toHaveLength(4);
    expect(cardFigures[1]).toMatch(/^Stigning (1[89]\d|2\d\d) m$/);
    expect(cardFigures[2]).toBe('Nedstigning 0 m');
    expect(cardFigures[3]).toMatch(/^Høyeste punkt (29\d|30\d) m$/);
  });

  it('a host that supplied its own figures keeps them, also the zeros it made up', async () => {
    const route: RouteDocument = { ...constant(0), stats: { distance_m: 4000, ascent_m: 0, descent_m: 0 } };
    const { viewer, element } = setup(route);
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    expect(figures(element)).toEqual(['Distanse 4,0 km', 'Stigning 0 m', 'Nedstigning 0 m', expect.stringMatching(/^Høyeste punkt \d+ m$/)]);
  });

  it('follows a new route: the figures on the card change with the profile', async () => {
    const { viewer, element } = setup(constant(0));
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('ready'));
    expect(figures(element)).toHaveLength(4);
    viewer.setRoute({ version: 1, title: 'Annen', segments: [{ coords: line(41, (i) => 100 + i * 2) }] });
    // Real heights: the route's own, ready at once, and the card has them from the same profile.
    expect(viewer.getProfile().data?.source).toBe('route');
    expect(figures(element)).toEqual(['Distanse 4,0 km', 'Stigning 80 m', 'Nedstigning 0 m', 'Høyeste punkt 180 m']);
    expect(element.querySelector('.kart3d-card-title')?.textContent).toBe('Annen');
  });

  it('a new route while the terrain for the old one is still on its way: the old tiles arrive and the card keeps the new route\'s figures', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let fetches = 0;
    const slow = async (tile: { x: number; y: number; z: number }) => {
      fetches += 1;
      await gate;
      return syntheticTile(tile, ground, 64);
    };
    const { viewer, element } = setup(constant(-30), slow as ViewerDeps['fetchTerrainTile']);
    await vi.waitFor(() => expect(fetches).toBeGreaterThan(0));
    expect(viewer.getProfile().status).toBe('loading');
    expect(figures(element)).toEqual(['Distanse 4,0 km']);
    // Route B has real heights: its profile is ready at once, and the card shows its figures.
    viewer.setRoute({ version: 1, title: 'B', segments: [{ coords: line(41, (i) => 100 + i * 2) }] });
    const b = ['Distanse 4,0 km', 'Stigning 80 m', 'Nedstigning 0 m', 'Høyeste punkt 180 m'];
    expect(figures(element)).toEqual(b);
    // Now A's tiles arrive: nothing of A may reach the profile or the card.
    release();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(viewer.getProfile().data?.source).toBe('route');
    expect(viewer.getProfile().data?.max_m).toBe(180);
    expect(figures(element)).toEqual(b);
    expect(element.querySelector('.kart3d-card-title')?.textContent).toBe('B');
  });

  it('two distinct values stay the route\'s own heights', () => {
    const { viewer } = setup({ version: 1, segments: [{ coords: line(41, (i) => (i === 40 ? -29 : -30)) }] });
    expect(viewer.getProfile().status).toBe('ready');
    expect(viewer.getProfile().data?.source).toBe('route');
  });
});

describe('a route whose terrain cannot be had', () => {
  it('has the profile unavailable and no height figures, as for any route without heights', async () => {
    const map = new FakeMap();
    const frames = new FakeFrames();
    const deps: ViewerDeps = {
      hasWebGl: () => true,
      createMap: (_container, init) => map.useStyle(init.style as StyleSpecification),
      mountUi,
      frames: { raf: frames.raf, cancelRaf: frames.cancel, now: frames.nowFn },
      visibility: new FakeVisibility(),
      prefersReducedMotion: () => false,
      systemTheme: { current: () => 'light', subscribe: () => () => {} },
      fetchTerrainTile: async () => {
        throw new Error('blocked');
      },
    };
    const element = document.createElement('div');
    document.body.append(element);
    const viewer = new RouteViewer(element, { route: { version: 1, segments: [{ coords: line(41, () => -30) }] }, strings: nb }, deps);
    map.finishLoad();
    await vi.waitFor(() => expect(viewer.getProfile().status).toBe('unavailable'));
    expect(figures(element)).toEqual(['Distanse 4,0 km']);
  });
});

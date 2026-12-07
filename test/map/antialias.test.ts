import { describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../helpers/fakeMap.js';
import { MapViewer } from '../../src/map/viewer.js';
import type { MapInit, ViewerDeps } from '../../src/map/viewer.js';

function initFor(options: ConstructorParameters<typeof MapViewer>[1] = {}): MapInit {
  const createMap = vi.fn((_el: HTMLElement, _init: MapInit) => new FakeMap());
  const deps: ViewerDeps = { hasWebGl: () => true, createMap, mountUi: () => () => {} };
  new MapViewer({} as HTMLElement, options, deps);
  return createMap.mock.calls[0]?.[1] as MapInit;
}

describe('antialias', () => {
  it('is off unless asked for (MapLibre\'s own default), and a creation option that reaches the map\'s init', () => {
    expect(initFor().antialias).toBe(false);
    expect(initFor({ antialias: false }).antialias).toBe(false);
    expect(initFor({ antialias: true }).antialias).toBe(true);
  });

  it('counts only a true: anything else is the default', () => {
    expect(initFor({ antialias: 1 as never }).antialias).toBe(false);
    expect(initFor({ antialias: 'yes' as never }).antialias).toBe(false);
    expect(initFor({ antialias: undefined }).antialias).toBe(false);
  });
});

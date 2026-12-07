// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { HOST_MARKER_ALIGNMENT, HostMarkerPlacer, assertHostMarker, markerFactory } from '../../src/map/hostMarker.js';
import type { MarkerFactory } from '../../src/map/hostMarker.js';
import type { FlyoverFrame } from '../../src/flyover/types.js';
import { FakeMap } from '../helpers/fakeMap.js';
import { fakeMarkerFactory } from '../helpers/fakeMarker.js';

/** A frame whose camera heading is never the course: a marker turned to the wrong one shows. */
const frame = (lon: number, course: number): FlyoverFrame => ({ progress_m: 100, fraction: 0.1, position: [lon, 60], heading: (course + 37) % 360, course, speed_mps: 50, playing: true });
const arrow = (): HTMLElement => {
  const el = document.createElement('div');
  el.className = 'arrow';
  el.textContent = 'content';
  return el;
};

function setup() {
  const map = new FakeMap();
  const made = fakeMarkerFactory();
  return { map, placer: new HostMarkerPlacer(map, made.factory), ...made };
}

describe('HostMarkerPlacer', () => {
  it('asks for a marker that lies flat on the map, turns with it and is not rounded to whole pixels', () => {
    const { placer, markers } = setup();
    const element = arrow();
    placer.set({ element });
    expect(markers).toHaveLength(1);
    expect(markers[0]?.init).toEqual({ element, rotationAlignment: 'map', pitchAlignment: 'map', subpixelPositioning: true });
    expect(HOST_MARKER_ALIGNMENT).toBe('map');
  });

  it('puts the position before the marker on the map, and turns it to the course, not to the camera\'s heading', () => {
    const { placer, markers } = setup();
    placer.set({ element: arrow() });
    expect(placer.active).toBe(true);
    placer.place(frame(10, 90));
    expect(markers[0]?.names()).toEqual(['setLngLat', 'setRotation', 'show']);
    expect(markers[0]?.lngLat).toEqual([10, 60]);
    expect(markers[0]?.rotation).toBe(90);
    expect(markers[0]?.onMap).toBe(true);
    expect(markers[0]?.calls.filter(([n]) => n === 'setRotation')).toEqual([['setRotation', 90]]);
  });

  it('puts it on the map once, and does not ask for the same turn twice', () => {
    const { placer, markers } = setup();
    placer.set({ element: arrow() });
    placer.place(frame(10, 90));
    placer.place(frame(10.1, 90));
    placer.place(frame(10.2, 91));
    expect(markers[0]?.shows).toBe(1);
    expect(markers[0]?.calls.filter(([n]) => n === 'setRotation')).toHaveLength(2);
    expect(markers[0]?.calls.filter(([n]) => n === 'setLngLat')).toHaveLength(3);
  });

  it('with turn: false it never turns the element', () => {
    const { placer, markers } = setup();
    placer.set({ element: arrow(), turn: false });
    placer.place(frame(10, 90));
    placer.place(frame(10.1, 180));
    expect(markers[0]?.names()).not.toContain('setRotation');
    expect(markers[0]?.rotation).toBe(0);
    expect(markers[0]?.init.rotationAlignment).toBe('map'); // still flat on the map
  });

  it('hide() takes it off the map and the next frame puts the same marker back', () => {
    const { placer, markers } = setup();
    const element = arrow();
    placer.set({ element });
    placer.place(frame(10, 90));
    placer.hide();
    expect(markers[0]?.onMap).toBe(false);
    placer.hide(); // nothing to hide
    expect(markers[0]?.calls.filter(([n]) => n === 'remove')).toHaveLength(1);
    placer.place(frame(10.1, 90));
    expect(markers).toHaveLength(1);
    expect(markers[0]?.shows).toBe(2);
    expect(placer.active).toBe(true);
  });

  it('showAtStart is the host\'s choice, off unless asked', () => {
    const { placer } = setup();
    expect(placer.showAtStart).toBe(false);
    placer.set({ element: arrow() });
    expect(placer.showAtStart).toBe(false);
    placer.set({ element: arrow(), showAtStart: true });
    expect(placer.showAtStart).toBe(true);
    placer.set(null);
    expect(placer.showAtStart).toBe(false);
  });

  it('clearing takes the element off the map and gives back its classes and style, and leaves its content, and its own classes and style', () => {
    const { placer, markers } = setup();
    const element = arrow();
    element.style.width = '24px';
    element.style.transform = 'scale(2)'; // the host's own, before it was a marker
    placer.set({ element });
    placer.place(frame(10, 90));
    expect(element.classList.contains('maplibregl-marker')).toBe(true);
    expect(element.style.transform).toContain('rotateZ(90deg)');
    element.classList.add('hosts-own-later'); // a change the host made while it was placed stays
    placer.set(null);
    expect(markers[0]?.onMap).toBe(false);
    expect(placer.active).toBe(false);
    expect([...element.classList].sort()).toEqual(['arrow', 'hosts-own-later']);
    expect(element.style.transform).toBe('scale(2)');
    expect(element.style.width).toBe('24px');
    expect(element.textContent).toBe('content');
    expect(element.isConnected).toBe(false);
  });

  it('a new marker replaces the old: the old element is off the map and given back', () => {
    const { placer, markers } = setup();
    const a = arrow();
    const b = arrow();
    placer.set({ element: a });
    placer.place(frame(10, 0));
    placer.set({ element: b });
    expect(markers[0]?.onMap).toBe(false);
    expect(a.classList.contains('maplibregl-marker')).toBe(false);
    expect(markers).toHaveLength(2);
    placer.place(frame(10, 0));
    expect(markers[1]?.onMap).toBe(true);
  });

  it('destroy() is the same as clearing, and a later frame does nothing', () => {
    const { placer, markers } = setup();
    placer.set({ element: arrow() });
    placer.place(frame(10, 0));
    placer.destroy();
    placer.place(frame(10.1, 0));
    placer.hide();
    expect(markers[0]?.onMap).toBe(false);
    expect(markers[0]?.shows).toBe(1);
    expect(placer.active).toBe(false);
  });

  it('without a marker factory in the dependencies nothing is drawn and it is not active, so the round marker stays', () => {
    const placer = new HostMarkerPlacer(new FakeMap(), undefined);
    placer.set({ element: arrow() });
    expect(placer.active).toBe(false);
    expect(() => placer.place(frame(10, 0))).not.toThrow();
  });

  it('a marker that throws does not break the frame, and is told once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const factory: MarkerFactory = () => ({
      setLngLat: () => {
        throw new Error('no style');
      },
      setRotation: () => {},
      show: () => {},
      remove: () => {},
    });
    const placer = new HostMarkerPlacer(new FakeMap(), factory);
    placer.set({ element: arrow() });
    expect(() => {
      placer.place(frame(10, 0));
      placer.place(frame(10.1, 0));
    }).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('assertHostMarker', () => {
  it('lets null, undefined and an object with an element through', () => {
    expect(() => assertHostMarker(null)).not.toThrow();
    expect(() => assertHostMarker(undefined)).not.toThrow();
    expect(() => assertHostMarker({ element: arrow() })).not.toThrow();
    expect(() => assertHostMarker({ element: arrow(), turn: false, showAtStart: true })).not.toThrow();
  });

  it('throws a TypeError for anything else, a bare element included', () => {
    for (const bad of [{}, { element: 'x' }, { element: {} }, arrow(), 'arrow', 7, true, [], { element: null }]) {
      expect(() => assertHostMarker(bad)).toThrow(TypeError);
    }
  });

  it('throws a TypeError for a turn or showAtStart that is given and is not a boolean', () => {
    for (const bad of ['false', 0, 1, null, {}, []]) {
      expect(() => assertHostMarker({ element: arrow(), turn: bad })).toThrow(/marker\.turn/);
      expect(() => assertHostMarker({ element: arrow(), showAtStart: bad })).toThrow(/marker\.showAtStart/);
    }
    expect(() => assertHostMarker({ element: arrow(), turn: undefined, showAtStart: undefined })).not.toThrow();
  });
});

describe('a marker that cannot be made', () => {
  it('is told, leaves nothing on the element, and the marker is not active (the round one stays)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const element = arrow();
    element.style.transform = 'scale(2)';
    const factory: MarkerFactory = (_map, init) => {
      init.element.classList.add('maplibregl-marker');
      init.element.style.opacity = '0.5';
      throw new Error('boom');
    };
    const placer = new HostMarkerPlacer(new FakeMap(), factory);
    expect(() => placer.set({ element })).not.toThrow();
    expect(placer.active).toBe(false);
    expect(element.className).toBe('arrow');
    expect(element.style.transform).toBe('scale(2)');
    expect(element.style.opacity).toBe('');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(() => placer.place(frame(10, 0))).not.toThrow();
    warn.mockRestore();
  });
});

describe('markerFactory: one marker per element', () => {
  /** What MapLibre's `Marker` does that matters here: classes and two listeners at construction, and nothing undone by `remove()`. */
  class RealLike {
    static made = 0;
    rotation = 0;
    mapsAddedTo: unknown[] = [];
    constructor(readonly element: HTMLElement) {
      RealLike.made++;
      element.classList.add('maplibregl-marker', 'maplibregl-marker-anchor-center');
      element.addEventListener('mousedown', (e) => e.preventDefault());
      element.addEventListener('dragstart', (e) => e.preventDefault());
    }
    setLngLat(): this {
      return this;
    }
    setRotation(degrees: number): this {
      this.rotation = degrees;
      return this;
    }
    addTo(map: unknown): this {
      this.mapsAddedTo.push(map);
      return this;
    }
    remove(): this {
      return this;
    }
  }

  it('makes the real marker once for an element, however often it is given, so its listeners do not pile up', () => {
    RealLike.made = 0;
    const raw: RealLike[] = [];
    const factory = markerFactory((i) => {
      const marker = new RealLike(i.element);
      raw.push(marker);
      return marker;
    });
    const map = new FakeMap();
    const element = arrow();
    const listeners = vi.spyOn(element, 'addEventListener');
    for (let i = 0; i < 3; i++) {
      const placer = new HostMarkerPlacer(map, factory);
      placer.set({ element });
      placer.place(frame(10, 90));
      placer.destroy();
    }
    expect(RealLike.made).toBe(1);
    expect(listeners).toHaveBeenCalledTimes(2); // one mousedown and one dragstart, not six
    expect(raw).toHaveLength(1);
    expect(raw[0]?.mapsAddedTo).toHaveLength(3);
  });

  it('puts back the classes the placer took off, and starts the rotation from 0 again', () => {
    const raw: RealLike[] = [];
    const factory = markerFactory((i) => {
      const marker = new RealLike(i.element);
      raw.push(marker);
      return marker;
    });
    const element = arrow();
    const placer = new HostMarkerPlacer(new FakeMap(), factory);
    placer.set({ element });
    placer.place(frame(10, 90));
    expect(raw[0]?.rotation).toBe(90);
    expect(element.classList.contains('maplibregl-marker')).toBe(true);
    placer.set(null);
    expect(element.className).toBe('arrow');
    placer.set({ element, turn: false });
    expect(element.className).toBe('arrow maplibregl-marker maplibregl-marker-anchor-center');
    expect(raw[0]?.rotation).toBe(0);
  });

  it('makes a marker of its own for each element', () => {
    RealLike.made = 0;
    const factory = markerFactory((i) => new RealLike(i.element));
    const map = new FakeMap();
    for (const element of [arrow(), arrow()]) {
      const placer = new HostMarkerPlacer(map, factory);
      placer.set({ element });
    }
    expect(RealLike.made).toBe(2);
  });
});

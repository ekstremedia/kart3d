import type { MarkerFactory, MarkerInit, MarkerLike } from '../../src/map/hostMarker.js';
import type { MapLike } from '../../src/map/mapLike.js';

/**
 * A stand-in for MapLibre's `Marker` that records what was done to it. Like the real one it adds `maplibregl-marker` and an anchor
 * class to the element when it is made, writes `transform` when it is shown or moved, takes the element out of the page on `remove()`
 * and does not undo any of the rest, so a test can see what the placer puts back.
 */
export class FakeMarker implements MarkerLike {
  lngLat: [number, number] | null = null;
  rotation = 0;
  onMap = false;
  /** Every call, in order: `setLngLat`, `setRotation`, `show`, `remove`. */
  calls: Array<[name: string, ...args: unknown[]]> = [];
  /** How many times the element was put on the map. */
  shows = 0;

  constructor(
    readonly map: MapLike,
    readonly init: MarkerInit,
  ) {
    init.element.classList.add('maplibregl-marker', 'maplibregl-marker-anchor-center');
  }

  setLngLat(lngLat: [number, number]): this {
    this.calls.push(['setLngLat', lngLat]);
    // The real marker throws from `addTo` (it positions itself) when it has no position yet; the placer must not get there.
    this.lngLat = lngLat;
    this.paint();
    return this;
  }

  setRotation(degrees: number): this {
    this.calls.push(['setRotation', degrees]);
    this.rotation = degrees;
    this.paint();
    return this;
  }

  show(): this {
    this.calls.push(['show']);
    if (!this.lngLat) throw new Error('A marker needs a position before it is put on the map.');
    this.shows++;
    this.onMap = true;
    this.map.getCanvasContainer(); // the real one appends the element to the map's canvas container
    this.paint();
    return this;
  }

  remove(): this {
    this.calls.push(['remove']);
    this.onMap = false;
    this.init.element.remove();
    return this;
  }

  /** Where the fake put the element, as a transform the real marker would write. */
  private paint(): void {
    if (!this.onMap || !this.lngLat) return;
    this.init.element.style.transform = `translate(${this.lngLat[0]}px, ${this.lngLat[1]}px) rotateZ(${this.rotation}deg)`;
  }

  names(): string[] {
    return this.calls.map(([name]) => name);
  }
}

/** A `MarkerFactory` that makes `FakeMarker`s and keeps them, newest last. */
export function fakeMarkerFactory(): { factory: MarkerFactory; markers: FakeMarker[] } {
  const markers: FakeMarker[] = [];
  const factory: MarkerFactory = (map, init) => {
    const marker = new FakeMarker(map, init);
    markers.push(marker);
    return marker;
  };
  return { factory, markers };
}

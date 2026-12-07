// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, isReactive, nextTick, ref } from 'vue';
import { defineKart3dViewer } from '../../src/vue/Kart3dViewer.js';
import type { HostMarkerLayer } from '../../src/map/hostMarker.js';

/** A viewer that records what the component does to it (the part the marker and antialias props need). */
function setup() {
  const viewer = {
    setRoute: vi.fn(),
    setBasemap: vi.fn(),
    setMode: vi.fn(),
    setTheme: vi.fn(),
    setMarker: vi.fn(),
    setCursor: vi.fn(),
    destroy: vi.fn(),
    getState: () => ({ mode: '3d', ready: false }),
    on: vi.fn(() => () => {}),
  };
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const createRouteViewer = vi.fn((_el: HTMLElement, _options: Record<string, unknown>) => viewer);
  const Component = defineKart3dViewer(async () => {
    await gate;
    return { createRouteViewer } as never;
  });
  return { Component, createRouteViewer, release, viewer };
}

const mounted: Array<{ unmount(): void }> = [];
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount();
});
const layer = (): HostMarkerLayer => ({ render() {} });

describe('Kart3dViewer: a layer marker', () => {
  it('hands the viewer the layer marker as an option, and follows the prop through setMarker', async () => {
    const a = { layer: layer(), showAtStart: true };
    const b = { layer: layer() };
    const s = setup();
    const wrapper = mount(s.Component, { props: { marker: a } });
    mounted.push(wrapper);
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toEqual({ controls: true, fullscreen: true, autoplay: false, marker: a });
    await wrapper.setProps({ marker: b });
    expect(s.viewer.setMarker).toHaveBeenLastCalledWith(b);
    await wrapper.setProps({ marker: null });
    expect(s.viewer.setMarker).toHaveBeenLastCalledWith(null);
  });

  it('a new layer on the same reactive marker sets it again, with the plain object and its plain layer', async () => {
    const first = layer();
    const marker = ref<{ layer?: HostMarkerLayer; element?: HTMLElement; showAtStart?: boolean }>({ layer: first });
    const s = setup();
    const Host = defineComponent({ setup: () => () => h(s.Component, { marker: marker.value }) });
    mounted.push(mount(Host));
    s.release();
    await flushPromises();
    const given = (s.createRouteViewer.mock.calls[0]?.[1] as { marker: { layer: HostMarkerLayer } }).marker;
    expect(isReactive(given)).toBe(false);
    expect(given.layer).toBe(first);
    expect(s.viewer.setMarker).not.toHaveBeenCalled();
    const second = layer();
    marker.value.layer = second;
    await nextTick();
    expect(s.viewer.setMarker).toHaveBeenCalledTimes(1);
    const set = s.viewer.setMarker.mock.calls[0]?.[0] as { layer: HostMarkerLayer };
    expect(isReactive(set)).toBe(false);
    expect(set.layer).toBe(second);
    marker.value.showAtStart = true;
    await nextTick();
    expect(s.viewer.setMarker).toHaveBeenCalledTimes(2);
  });
});

describe('Kart3dViewer: antialias', () => {
  it('is read once and given to the viewer as an option; left out, the viewer\'s own default stands', async () => {
    const off = setup();
    mounted.push(mount(off.Component));
    off.release();
    await flushPromises();
    expect(off.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('antialias');

    const on = setup();
    const wrapper = mount(on.Component, { props: { antialias: true } });
    mounted.push(wrapper);
    on.release();
    await flushPromises();
    expect(on.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ antialias: true });
    await wrapper.setProps({ antialias: false });
    expect(on.createRouteViewer).toHaveBeenCalledTimes(1); // no new viewer, and nothing to set: it is fixed for the viewer's life
    expect(on.viewer.setMarker).not.toHaveBeenCalled();

    const explicit = setup();
    mounted.push(mount(explicit.Component, { props: { antialias: false } }));
    explicit.release();
    await flushPromises();
    expect(explicit.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ antialias: false });
  });
});

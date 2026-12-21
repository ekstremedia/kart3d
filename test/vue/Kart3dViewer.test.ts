// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, isReactive, nextTick, ref } from 'vue';
import { defineKart3dViewer } from '../../src/vue/Kart3dViewer.js';
import type { RouteDocument } from '../../src/core/route.js';

const routeA: RouteDocument = { version: 1, segments: [{ coords: [[10, 59, 1], [10.01, 59.01, 2]] }] };
const routeB: RouteDocument = { version: 1, segments: [{ coords: [[11, 60, 1], [11.01, 60.01, 2]] }] };

type Listener = (payload: unknown) => void;

/** A viewer that records what the component does to it. */
function fakeViewer(initialState: Record<string, unknown> = { mode: '3d', ready: false }) {
  const listeners = new Map<string, Set<Listener>>();
  let state = { ...initialState };
  const viewer = {
    setRoute: vi.fn(),
    setBasemap: vi.fn(),
    setMode: vi.fn(),
    setTheme: vi.fn(),
    setMarker: vi.fn(),
    setCursor: vi.fn(),
    destroy: vi.fn(),
    play: vi.fn(),
    getState: () => state,
    on: vi.fn((event: string, listener: Listener) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)?.add(listener);
      return () => listeners.get(event)?.delete(listener);
    }),
  };
  return {
    viewer,
    listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
    emit: (event: string, payload: unknown) => listeners.get(event)?.forEach((l) => l(payload)),
    setState: (next: Record<string, unknown>) => (state = { ...state, ...next }),
  };
}

/** A component whose engine is a fake, and whose loading the test releases by hand. */
function setup(fake = fakeViewer()) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const createRouteViewer = vi.fn((_el: HTMLElement, _options: Record<string, unknown>) => fake.viewer);
  const load = vi.fn(async () => {
    await gate;
    return { createRouteViewer } as never;
  });
  const Component = defineKart3dViewer(load);
  return { Component, createRouteViewer, load, release, fake };
}

const mounted: Array<{ unmount(): void }> = [];
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount();
});
function mountIt(s: ReturnType<typeof setup>, props: Record<string, unknown> = {}, attrs: Record<string, unknown> = {}) {
  const wrapper = mount(s.Component, { props, attrs });
  mounted.push(wrapper);
  return wrapper;
}

describe('Kart3dViewer', () => {
  it('renders a plain container at once, and loads the engine only once it is mounted', async () => {
    const s = setup();
    const wrapper = mountIt(s, {}, { class: 'map', style: 'height: 300px' });
    expect(wrapper.element.tagName).toBe('DIV');
    expect(wrapper.classes()).toContain('map');
    expect(wrapper.attributes('style')).toContain('height: 300px');
    expect(s.createRouteViewer).not.toHaveBeenCalled();
    s.release();
    await flushPromises();
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
    expect(s.createRouteViewer.mock.calls[0]?.[0]).toBe(wrapper.element);
  });

  it('takes a height prop as pixels or as any CSS length', () => {
    expect(mountIt(setup(), { height: 420 }).attributes('style')).toContain('height: 420px');
    expect(mountIt(setup(), { height: '60vh' }).attributes('style')).toContain('height: 60vh');
  });

  it('hands the viewer the props it was given, and nothing it was not given', async () => {
    const s = setup();
    const strings = { play: 'Play' };
    const sources = { basemaps: {}, terrain: {} } as never;
    mountIt(s, { route: routeA, strings, basemap: 'toporaster', mode: '2d', theme: 'dark', profile: false, controls: false, fullscreen: false, autoplay: true, sources, drawBudget: 500 });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toEqual({ route: routeA, strings, basemap: 'toporaster', mode: '2d', theme: 'dark', profile: false, controls: false, fullscreen: false, autoplay: true, sources, drawBudget: 500 });

    const bare = setup();
    mountIt(bare);
    bare.release();
    await flushPromises();
    // controls and fullscreen are on unless said otherwise; the others are left to the viewer's own defaults.
    expect(bare.createRouteViewer.mock.calls[0]?.[1]).toEqual({ controls: true, fullscreen: true, autoplay: false });
  });

  it('hands the credits prop on when it is given, and nothing when it is not', async () => {
    const s = setup();
    mountIt(s, { credits: false });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ credits: false });
    const bare = setup();
    mountIt(bare);
    bare.release();
    await flushPromises();
    expect(bare.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('credits');
  });

  it('hands the route card and profile toggle props on when they are given, and nothing when they are not', async () => {
    const s = setup();
    mountIt(s, { routeCard: false, profileToggle: false, profile: false });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ routeCard: false, profileToggle: false, profile: false });
    const bare = setup();
    mountIt(bare);
    bare.release();
    await flushPromises();
    expect(bare.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('routeCard');
    expect(bare.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('profileToggle');
  });

  it('emits ready with the viewer, and exposes it', async () => {
    const s = setup();
    const wrapper = mountIt(s);
    expect((wrapper.vm as unknown as { viewer: unknown }).viewer).toBeNull();
    s.release();
    await flushPromises();
    expect(wrapper.emitted('ready')?.[0]).toEqual([s.fake.viewer]);
    expect((wrapper.vm as unknown as { viewer: unknown }).viewer).toBe(s.fake.viewer);
  });

  it('follows the route, the basemap and the mode props by calling the viewer', async () => {
    const s = setup();
    const wrapper = mountIt(s, { route: routeA, basemap: 'topo', mode: '3d' });
    s.release();
    await flushPromises();
    await wrapper.setProps({ route: routeB });
    expect(s.fake.viewer.setRoute).toHaveBeenLastCalledWith(routeB);
    await wrapper.setProps({ route: null });
    expect(s.fake.viewer.setRoute).toHaveBeenLastCalledWith(null);
    await wrapper.setProps({ basemap: 'topograatone' });
    expect(s.fake.viewer.setBasemap).toHaveBeenCalledWith('topograatone');
    await wrapper.setProps({ mode: '2d' });
    expect(s.fake.viewer.setMode).toHaveBeenCalledWith('2d');
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
  });

  it('follows the theme prop live through setTheme, and a changed value only once', async () => {
    const s = setup();
    const wrapper = mountIt(s, { theme: 'dark' });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ theme: 'dark' });
    expect(s.fake.viewer.setTheme).not.toHaveBeenCalled();
    await wrapper.setProps({ theme: 'light' });
    expect(s.fake.viewer.setTheme).toHaveBeenLastCalledWith('light');
    await wrapper.setProps({ theme: 'auto' });
    expect(s.fake.viewer.setTheme).toHaveBeenLastCalledWith('auto');
    await wrapper.setProps({ theme: 'auto' });
    expect(s.fake.viewer.setTheme).toHaveBeenCalledTimes(2);
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
  });

  it('reads the NEW tokens when an ancestor\'s attribute changes in the same render as the theme prop', async () => {
    // A host's `<div :data-theme="t"><Kart3dViewer :theme="t" /></div>`: both change from one state. `setTheme` reads the CSS variables
    // at once, so it must run after the ancestor's attribute is patched (a pre-flush watcher runs before it).
    const style = document.createElement('style');
    style.textContent = '.host[data-theme="light"] { --kart3d-accent: #111111 } .host[data-theme="dark"] { --kart3d-accent: #eeeeee }';
    document.head.append(style);
    const s = setup();
    const seen: string[] = [];
    let container: HTMLElement | undefined;
    s.createRouteViewer.mockImplementation((el: HTMLElement) => {
      container = el;
      return s.fake.viewer;
    });
    // (happy-dom does not inherit custom properties, so the variable is read where the stylesheet puts it, on the ancestor.)
    const token = () => getComputedStyle((container as HTMLElement).closest('.host') as HTMLElement).getPropertyValue('--kart3d-accent').trim();
    s.fake.viewer.setTheme.mockImplementation(() => seen.push(token()));
    const t = ref<'light' | 'dark'>('light');
    const Host = defineComponent({ render: () => h('div', { class: 'host', 'data-theme': t.value }, [h(s.Component, { theme: t.value })]) });
    const wrapper = mount(Host, { attachTo: document.body });
    mounted.push(wrapper);
    s.release();
    await flushPromises();
    expect(token()).toBe('#111111'); // the stylesheet is read at all
    t.value = 'dark';
    await nextTick();
    expect(seen).toEqual(['#eeeeee']);
    style.remove();
  });

  it('does not lose a theme that changes while the engine loads, and a theme removed is left alone', async () => {
    const s = setup();
    const wrapper = mountIt(s, { theme: 'dark' });
    await wrapper.setProps({ theme: 'light' });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ theme: 'light' });
    expect(s.fake.viewer.setTheme).not.toHaveBeenCalled();
    // Left out again: the viewer keeps what it has (there is no value to give it).
    await wrapper.setProps({ theme: undefined });
    expect(s.fake.viewer.setTheme).not.toHaveBeenCalled();
  });

  it('reads profile once: a change after the viewer exists does nothing', async () => {
    const s = setup();
    const wrapper = mountIt(s, { profile: true });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ profile: true });
    await wrapper.setProps({ profile: false });
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
    for (const call of [s.fake.viewer.setRoute, s.fake.viewer.setBasemap, s.fake.viewer.setMode, s.fake.viewer.setTheme, s.fake.viewer.destroy]) expect(call).not.toHaveBeenCalled();
  });

  it('leaves profile to the viewer\'s own default (a box under 420 px starts it hidden) when it is not given', async () => {
    const s = setup();
    mountIt(s);
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('profile');
    expect(s.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('theme');
  });

  it('gives the viewer the plain route object, not the reactive proxy of a ref', async () => {
    const s = setup();
    const route = ref(routeA);
    const Host = defineComponent({ setup: () => () => h(s.Component, { route: route.value }) });
    const wrapper = mount(Host);
    mounted.push(wrapper);
    // A ref makes the route deeply reactive: what the component sees is a proxy.
    expect(isReactive(route.value)).toBe(true);
    s.release();
    await flushPromises();
    const given = s.createRouteViewer.mock.calls[0]?.[1]?.route;
    expect(given).toBe(routeA);
    expect(isReactive(given)).toBe(false);
    route.value = routeB;
    await nextTick();
    expect(s.fake.viewer.setRoute).toHaveBeenLastCalledWith(routeB);
    expect(s.fake.viewer.setRoute.mock.calls[0]?.[0]).toBe(routeB);
  });

  it('reports a route the viewer refuses as an error event, and carries on', async () => {
    const s = setup();
    const wrapper = mountIt(s, { route: routeA });
    s.release();
    await flushPromises();
    const problem = new Error('no_segments');
    s.fake.viewer.setRoute.mockImplementationOnce(() => {
      throw problem;
    });
    await wrapper.setProps({ route: { version: 1, segments: [] } });
    expect(wrapper.emitted('error')?.[0]).toEqual([problem]);
    await wrapper.setProps({ route: routeB });
    expect(s.fake.viewer.setRoute).toHaveBeenLastCalledWith(routeB);
  });

  it('maps the viewer events to component events', async () => {
    const s = setup();
    const wrapper = mountIt(s, { controls: true });
    s.release();
    await flushPromises();
    s.fake.emit('state', { mode: '2d' });
    s.fake.emit('progress', { metres: 5 });
    s.fake.emit('cut', { from: 1 });
    s.fake.emit('profile', { status: 'ready' });
    expect(wrapper.emitted('state')).toEqual([[{ mode: '2d' }]]);
    expect(wrapper.emitted('progress')).toEqual([[{ metres: 5 }]]);
    expect(wrapper.emitted('cut')).toEqual([[{ from: 1 }]]);
    expect(wrapper.emitted('profile')).toEqual([[{ status: 'ready' }]]);
  });

  it('hands the viewer the host\'s marker as an option, and follows the marker prop through setMarker', async () => {
    const a = { element: document.createElement('div'), showAtStart: true };
    const b = { element: document.createElement('div'), turn: false };
    const s = setup();
    const wrapper = mountIt(s, { marker: a });
    s.release();
    await flushPromises();
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toEqual({ controls: true, fullscreen: true, autoplay: false, marker: a });
    expect(s.fake.viewer.setMarker).not.toHaveBeenCalled();
    await wrapper.setProps({ marker: b });
    expect(s.fake.viewer.setMarker).toHaveBeenLastCalledWith(b);
    await wrapper.setProps({ marker: null });
    expect(s.fake.viewer.setMarker).toHaveBeenLastCalledWith(null);
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
  });

  it('gives the viewer the plain marker object, not the reactive proxy of a ref', async () => {
    const element = document.createElement('div');
    const marker = ref({ element });
    const s = setup();
    const Host = defineComponent({ setup: () => () => h(s.Component, { marker: marker.value }) });
    mounted.push(mount(Host));
    s.release();
    await flushPromises();
    const given = (s.createRouteViewer.mock.calls[0]?.[1] as { marker: { element: HTMLElement } }).marker;
    expect(isReactive(given)).toBe(false);
    expect(given.element).toBe(element);
  });

  it('a change to turn, showAtStart or element on the same reactive marker sets it again, with the plain object', async () => {
    const element = document.createElement('div');
    const marker = ref<{ element: HTMLElement; turn?: boolean; showAtStart?: boolean }>({ element });
    const s = setup();
    const Host = defineComponent({ setup: () => () => h(s.Component, { marker: marker.value }) });
    mounted.push(mount(Host));
    s.release();
    await flushPromises();
    expect(s.fake.viewer.setMarker).not.toHaveBeenCalled();
    marker.value.turn = false;
    await nextTick();
    expect(s.fake.viewer.setMarker).toHaveBeenCalledTimes(1);
    const given = s.fake.viewer.setMarker.mock.calls[0]?.[0] as { turn?: boolean };
    expect(isReactive(given)).toBe(false);
    expect(given.turn).toBe(false);
    marker.value.showAtStart = true;
    await nextTick();
    expect(s.fake.viewer.setMarker).toHaveBeenCalledTimes(2);
    marker.value.element = document.createElement('div');
    await nextTick();
    expect(s.fake.viewer.setMarker).toHaveBeenCalledTimes(3);
    // A change to something else on it is nothing to set again.
    (marker.value as { other?: number }).other = 1;
    await nextTick();
    expect(s.fake.viewer.setMarker).toHaveBeenCalledTimes(3);
  });

  it('a marker given before the engine has loaded is not lost', async () => {
    const a = { element: document.createElement('div') };
    const s = setup();
    const wrapper = mountIt(s);
    await wrapper.setProps({ marker: a });
    s.release();
    await flushPromises();
    expect((s.createRouteViewer.mock.calls[0]?.[1] as { marker?: unknown }).marker).toBe(a);
  });

  it('reports a marker the viewer refuses as an error event, and carries on', async () => {
    const s = setup();
    s.fake.viewer.setMarker.mockImplementation(() => {
      throw new TypeError('bad marker');
    });
    const wrapper = mountIt(s);
    s.release();
    await flushPromises();
    await wrapper.setProps({ marker: { element: document.createElement('div') } });
    expect(wrapper.emitted('error')?.[0]?.[0]).toBeInstanceOf(TypeError);
  });

  it('follows the cursor prop through setCursor: a distance, a coordinate and null, as plain values', async () => {
    const s = setup();
    const wrapper = mountIt(s);
    s.release();
    await flushPromises();
    expect(s.fake.viewer.setCursor).not.toHaveBeenCalled();
    await wrapper.setProps({ cursor: { distance: 1200 } });
    expect(s.fake.viewer.setCursor).toHaveBeenLastCalledWith({ distance: 1200 });
    await wrapper.setProps({ cursor: [10.1, 60.2] });
    expect(s.fake.viewer.setCursor).toHaveBeenLastCalledWith([10.1, 60.2]);
    await wrapper.setProps({ cursor: null });
    expect(s.fake.viewer.setCursor).toHaveBeenLastCalledWith(null);
    expect(s.fake.viewer.setCursor).toHaveBeenCalledTimes(3);
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
  });

  it('a new object with the same place is no change; a distance of 0 is one', async () => {
    const s = setup();
    const wrapper = mountIt(s, { cursor: { distance: 500 } });
    s.release();
    await flushPromises();
    expect(s.fake.viewer.setCursor).toHaveBeenCalledTimes(1);
    await wrapper.setProps({ cursor: { distance: 500 } });
    expect(s.fake.viewer.setCursor).toHaveBeenCalledTimes(1);
    await wrapper.setProps({ cursor: { distance: 0 } });
    expect(s.fake.viewer.setCursor).toHaveBeenCalledTimes(2);
    expect(s.fake.viewer.setCursor).toHaveBeenLastCalledWith({ distance: 0 });
  });

  it('a cursor given from the start is set once the viewer exists, and one given while the engine loads is not lost', async () => {
    const early = setup();
    mountIt(early, { cursor: [10, 60] });
    early.release();
    await flushPromises();
    expect(early.fake.viewer.setCursor).toHaveBeenCalledWith([10, 60]);
    expect(early.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('cursor'); // not an option: it is a place on a route, which the viewer has by then

    const late = setup();
    const wrapper = mountIt(late);
    await wrapper.setProps({ cursor: { distance: 42 } });
    expect(late.fake.viewer.setCursor).not.toHaveBeenCalled();
    late.release();
    await flushPromises();
    expect(late.fake.viewer.setCursor).toHaveBeenCalledWith({ distance: 42 });
  });

  it('gives the viewer plain values, not the reactive proxy of a ref', async () => {
    const place = ref<{ distance: number }>({ distance: 10 });
    const coord = ref<[number, number]>([10, 60]);
    const which = ref<'distance' | 'coord'>('distance');
    const s = setup();
    const Host = defineComponent({ setup: () => () => h(s.Component, { cursor: which.value === 'distance' ? place.value : coord.value }) });
    mounted.push(mount(Host));
    s.release();
    await flushPromises();
    which.value = 'coord';
    await nextTick();
    for (const [given] of s.fake.viewer.setCursor.mock.calls) expect(isReactive(given)).toBe(false);
    expect(s.fake.viewer.setCursor).toHaveBeenLastCalledWith([10, 60]);
    coord.value[1] = 61; // a change inside the array is seen
    await nextTick();
    expect(s.fake.viewer.setCursor).toHaveBeenLastCalledWith([10, 61]);
  });

  it('reports a cursor the viewer refuses as an error event, and carries on', async () => {
    const s = setup();
    s.fake.viewer.setCursor.mockImplementation(() => {
      throw new TypeError('bad cursor');
    });
    const wrapper = mountIt(s);
    s.release();
    await flushPromises();
    await wrapper.setProps({ cursor: { distance: 5 } });
    expect(wrapper.emitted('error')?.[0]?.[0]).toBeInstanceOf(TypeError);
  });

  it('sends frames as the frame event only when the host listens, as an option so the first frame is not missed', async () => {
    const quiet = setup();
    mountIt(quiet);
    quiet.release();
    await flushPromises();
    expect(quiet.createRouteViewer.mock.calls[0]?.[1]).not.toHaveProperty('onFrame');

    const listening = setup();
    const onFrame = vi.fn();
    const wrapper = mountIt(listening, {}, { onFrame });
    listening.release();
    await flushPromises();
    const option = (listening.createRouteViewer.mock.calls[0]?.[1] as { onFrame: (f: unknown) => void }).onFrame;
    option({ progress_m: 5 });
    option(null);
    expect(wrapper.emitted('frame')).toEqual([[{ progress_m: 5 }], [null]]);
    expect(onFrame).toHaveBeenCalledTimes(2);
  });

  it('does not ask for the profile (which fetches terrain tiles) when nobody listens and there are no controls', async () => {
    const quiet = setup();
    mountIt(quiet, { controls: false });
    quiet.release();
    await flushPromises();
    expect(quiet.fake.listenerCount('profile')).toBe(0);

    const listening = setup();
    mountIt(listening, { controls: false }, { onProfile: () => undefined });
    listening.release();
    await flushPromises();
    expect(listening.fake.listenerCount('profile')).toBe(1);
  });

  it('reports a viewer that came up without WebGL as an error event', async () => {
    const s = setup(fakeViewer({ mode: '2d', ready: false, error: { code: 'webgl_missing', message: 'No WebGL' } }));
    const wrapper = mountIt(s);
    s.release();
    await flushPromises();
    expect(wrapper.emitted('error')?.[0]).toEqual([{ code: 'webgl_missing', message: 'No WebGL' }]);
    expect(wrapper.emitted('ready')).toBeTruthy();
    // The same error is not reported twice, a different one is.
    s.fake.emit('state', { error: { code: 'webgl_missing', message: 'No WebGL' } });
    s.fake.setState({ error: { code: 'tiles_failed', message: 'x' } });
    s.fake.emit('state', { error: { code: 'tiles_failed', message: 'x' } });
    expect(wrapper.emitted('error')).toHaveLength(2);
  });

  it('reports a viewer that cannot be made (a bad route, a throw) as an error and makes none', async () => {
    const s = setup();
    const problem = new Error('bad route');
    s.createRouteViewer.mockImplementationOnce(() => {
      throw problem;
    });
    const wrapper = mountIt(s, { route: routeA });
    s.release();
    await flushPromises();
    expect(wrapper.emitted('error')?.[0]).toEqual([problem]);
    expect(wrapper.emitted('ready')).toBeUndefined();
    expect((wrapper.vm as unknown as { viewer: unknown }).viewer).toBeNull();
  });

  it('reports an engine that cannot be loaded as an error event', async () => {
    const problem = new Error('chunk failed');
    const Component = defineKart3dViewer(async () => Promise.reject(problem));
    const wrapper = mount(Component);
    mounted.push(wrapper);
    await flushPromises();
    expect(wrapper.emitted('error')?.[0]).toEqual([problem]);
  });

  it('destroys the viewer when it unmounts, once, and stops listening', async () => {
    const s = setup();
    const wrapper = mountIt(s, { controls: true });
    s.release();
    await flushPromises();
    expect(s.fake.listenerCount('state')).toBe(1);
    wrapper.unmount();
    expect(s.fake.viewer.destroy).toHaveBeenCalledTimes(1);
    expect(s.fake.listenerCount('state')).toBe(0);
    expect(s.fake.listenerCount('progress')).toBe(0);
    s.fake.emit('state', { mode: '2d' });
    expect(wrapper.emitted('state')).toBeUndefined();
    mounted.length = 0;
  });

  it('creates nothing when it is unmounted before the engine has loaded', async () => {
    const s = setup();
    const wrapper = mountIt(s);
    wrapper.unmount();
    s.release();
    await flushPromises();
    expect(s.load).toHaveBeenCalledTimes(1);
    expect(s.createRouteViewer).not.toHaveBeenCalled();
    expect(s.fake.viewer.destroy).not.toHaveBeenCalled();
    mounted.length = 0;
  });

  it('does not lose a prop that changes while the engine loads, and still makes only one viewer', async () => {
    const s = setup();
    const wrapper = mountIt(s, { route: routeA, basemap: 'topo', mode: '3d' });
    await wrapper.setProps({ route: routeB, basemap: 'toporaster', mode: '2d' });
    await nextTick();
    s.release();
    await flushPromises();
    expect(s.createRouteViewer).toHaveBeenCalledTimes(1);
    expect(s.createRouteViewer.mock.calls[0]?.[1]).toMatchObject({ route: routeB, basemap: 'toporaster', mode: '2d' });
    // The viewer was made with them: no second call is needed.
    expect(s.fake.viewer.setRoute).not.toHaveBeenCalled();
  });

  it('swapping it away with v-if destroys the viewer, ten times over, with one viewer alive at a time', async () => {
    let alive = 0;
    let destroyed = 0;
    const Component = defineKart3dViewer(async () => ({
      createRouteViewer: () => {
        alive++;
        const fake = fakeViewer();
        fake.viewer.destroy.mockImplementation(() => {
          alive--;
          destroyed++;
        });
        return fake.viewer;
      },
    }) as never);
    const Host = defineComponent({ props: { show: Boolean }, setup: (props) => () => (props.show ? h(Component) : null) });
    const wrapper = mount(Host, { props: { show: false } });
    mounted.push(wrapper);
    for (let i = 0; i < 10; i++) {
      await wrapper.setProps({ show: true });
      await flushPromises();
      expect(alive).toBe(1);
      await wrapper.setProps({ show: false });
      expect(alive).toBe(0);
    }
    expect(destroyed).toBe(10);
  });
});

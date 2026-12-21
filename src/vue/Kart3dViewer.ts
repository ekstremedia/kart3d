/**
 * `<Kart3dViewer>`: the route viewer as a Vue 3 component. Props in, events out, nothing more.
 *
 * Never rendered on the server in any way that matters, and safe if it is: on the server (Nuxt,
 * Inertia SSR) it renders a plain container `<div>` and nothing else. The engine (MapLibre and
 * the viewer) is loaded with a dynamic `import()` in `onMounted`, which only runs in a browser,
 * so nothing touches `window`, `document` or `maplibre-gl` at import time or during a server
 * render, and the bundler keeps the engine in a chunk of its own.
 *
 * It is a `defineComponent` in a `.ts` file, not a `.vue` file: a single-file component would
 * need Vue's compiler in the library build, for a component that is one `<div>`.
 *
 * Only `route`, `basemap`, `mode`, `theme`, `marker` and `cursor` are followed after the viewer exists. `strings`,
 * `profile`, `profileToggle`, `routeCard`, `controls`, `fullscreen`, `credits`, `autoplay`, `antialias`, `sources` and `drawBudget` are read once, when the viewer is
 * made; give the component a new `:key` to make a new viewer with new values.
 */

import { defineComponent, getCurrentInstance, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch } from 'vue';
import type { PropType } from 'vue';
import type { RouteDocument } from '../core/route.js';
import type { CutEvent, FlyoverFrame, FlyoverProgress } from '../flyover/types.js';
import type { HostMarker } from '../map/hostMarker.js';
import type { CursorTarget } from '../core/cursor.js';
import type { RouteViewer, RouteViewerOptions } from '../route/routeViewer.js';
import type { SourcesConfig } from '../map/sources.js';
import type { ThemeSetting } from '../map/mapTheme.js';
import type { ViewMode } from '../map/style.js';
import type { RouteViewerState, ViewerError } from '../map/viewer.js';
import type { ProfileInfo } from '../terrain/profileLoader.js';
import type { Strings } from '../ui/strings.js';

/** What the component needs of the engine: the route entry's factory. */
export interface RouteEngine {
  createRouteViewer(element: HTMLElement, options?: RouteViewerOptions): RouteViewer;
}

/** The props of `<Kart3dViewer>`. Only `route`, `basemap`, `mode`, `theme`, `marker` and `cursor` are followed after the viewer exists; the others are read once. */
export interface Kart3dViewerProps {
  /** The route to show; null for none. Changing it calls `setRoute` on the viewer. */
  route?: RouteDocument | null;
  /** Strings of the interface, in the host's language. Missing keys fall back to Norwegian. */
  strings?: Partial<Strings>;
  /** A basemap id: 'topo', 'toporaster' or 'topograatone', or one in `sources`. Default 'topo'. Changing it calls `setBasemap`. */
  basemap?: string;
  /** '3d' (the default) or '2d'. Changing it calls `setMode`. */
  mode?: ViewMode;
  /**
   * 'light', 'dark' or 'auto' (the default: the visitor's system setting). Changing it calls `setTheme`, after the render, so that
   * an attribute of an ancestor that changes in the same render (`:data-theme`) is already on the page when the viewer reads your CSS
   * variables. Set it to the value it already has and Vue sees no change, so to make the viewer read them again call
   * `viewer.setTheme(theme)` on the exposed viewer.
   */
  theme?: 'auto' | 'light' | 'dark';
  /** Whether the elevation profile starts shown. Unset: shown, but hidden in a box under 420 px high. Read once. */
  profile?: boolean;
  /** Whether the dock has the button that shows and hides the elevation profile. Unset: it has (`false` with `profile: false` is no profile graph at all). Read once. */
  profileToggle?: boolean;
  /** Whether the route card (the title and the figures, top left) is drawn. Unset: it is. Read once. */
  routeCard?: boolean;
  /**
   * Your own marker in place of the round one: a DOM element kart3d puts at the playhead, on the ground, flat on the map and turned to
   * the route's course, or a 3D thing you draw in the map's WebGL pass (`{ layer }`) (`HostMarker`). A new object, a new `element`, `layer`, `turn` or `showAtStart` calls `setMarker` (a change to the
   * fields of a reactive object is seen; a plain object that is mutated is not: give a new one); `null` brings the round marker
   * back. Give the element to kart3d (make it with `document.createElement` or from a template ref that Vue does not render): it
   * is moved into the map.
   */
  marker?: HostMarker | null;
  /**
   * Smooth the edges of what is drawn in 3D, which matters for a `marker` with a `layer` (the map's WebGL context is made with
   * `antialias`). Default false. Read once: it is fixed for the life of the viewer, so give the component a new `:key` to change it.
   */
  antialias?: boolean;
  /**
   * A cursor the host moves (`RouteViewer.setCursor`): `{ distance }` in metres along the route, `[lon, lat]` snapped to the nearest
   * place on it, or null for none. A second marker on the map and a tick on the elevation profile; the camera and the playback are
   * never touched. A change of the value calls `setCursor` (a new `{ distance }` or `[lon, lat]`, or the same one with other numbers;
   * a plain object or array that is mutated in place is not seen: give a new one). The viewer clears its cursor on a new route and on
   * stop, and the prop is applied again only when its value changes, so a host that keeps the cursor across those sets it again.
   */
  cursor?: CursorTarget | null;
  /** The built-in controls: the rail, the flyover buttons and the elevation profile. Default true. */
  controls?: boolean;
  /** The full-screen button in the rail (it needs `controls`): the viewer's own box fills the screen. Default true; `false` leaves the button out. Read once. */
  fullscreen?: boolean;
  /** Whether the viewer draws its own credits line. Default true; `false`: the host shows the credits of `sources` itself (e.g. MapLibre's AttributionControl on `getMap()`). Read once. */
  credits?: boolean;
  /** Start the flyover as soon as the route is drawn. Default false; it never starts for a visitor who has asked for reduced motion. */
  autoplay?: boolean;
  /** Other tile sources than the Norwegian defaults. */
  sources?: SourcesConfig;
  /** The most vertices drawn over the whole route; the route itself is kept whole. Default 20 000. */
  drawBudget?: number;
  /** The height of the container: a number is pixels, a string is any CSS length. Or give the component a height in your own CSS. */
  height?: number | string;
}

/**
 * What a template ref to `<Kart3dViewer>` gives you: the exposed `viewer`, null until the viewer
 * exists (and again after the component is unmounted). The same viewer arrives with the `ready` event.
 */
export interface Kart3dViewerInstance {
  readonly viewer: RouteViewer | null;
}

/** Whatever was thrown, as an `Error`: the `error` event's payload is an `Error` or a `ViewerError`. */
function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}

/** The prop as a plain value for `setCursor`: a reactive proxy of an object or an array is copied out. */
function cursorOf(value: CursorTarget | null | undefined): CursorTarget | null {
  if (!value) return null;
  return Array.isArray(value) ? [value[0], value[1]] : { distance: (value as { distance: number }).distance };
}

/**
 * Makes the component around a way of loading the engine. `Kart3dViewer` is this with the real
 * one; tests pass a fake, which is why this is exported from the module and not from the package.
 */
export function defineKart3dViewer(loadEngine: () => Promise<RouteEngine>) {
  return defineComponent({
    name: 'Kart3dViewer',
    props: {
      // Documented on `Kart3dViewerProps`.
      route: { type: Object as PropType<RouteDocument | null>, default: null },
      strings: { type: Object as PropType<Partial<Strings>>, default: undefined },
      basemap: { type: String, default: undefined },
      mode: { type: String as PropType<ViewMode>, default: undefined },
      theme: { type: String as PropType<ThemeSetting>, default: undefined },
      // `default: undefined` keeps the viewer's own default (a Boolean prop would otherwise be false when left out).
      profile: { type: Boolean, default: undefined },
      profileToggle: { type: Boolean, default: undefined },
      routeCard: { type: Boolean, default: undefined },
      marker: { type: Object as PropType<HostMarker | null>, default: null },
      // `default: undefined` keeps the viewer's own default (false).
      antialias: { type: Boolean, default: undefined },
      cursor: { type: [Object, Array] as PropType<CursorTarget | null>, default: null },
      controls: { type: Boolean, default: true },
      fullscreen: { type: Boolean, default: true },
      credits: { type: Boolean, default: undefined },
      autoplay: { type: Boolean, default: false },
      sources: { type: Object as PropType<SourcesConfig>, default: undefined },
      drawBudget: { type: Number, default: undefined },
      height: { type: [Number, String] as PropType<number | string>, default: undefined },
    },
    emits: {
      state: (_state: RouteViewerState) => true,
      progress: (_progress: FlyoverProgress) => true,
      frame: (_frame: FlyoverFrame | null) => true,
      cut: (_cut: CutEvent) => true,
      profile: (_profile: ProfileInfo) => true,
      ready: (_viewer: RouteViewer) => true,
      error: (_error: Error | ViewerError) => true,
    },
    setup(props, { emit, expose }) {
      const container = shallowRef<HTMLElement | null>(null);
      const viewer = shallowRef<RouteViewer | null>(null);
      const instance = getCurrentInstance();
      let unmounted = false;
      let stop: Array<() => void> = [];
      let lastErrorCode: string | undefined;

      const reportViewerError = (error: ViewerError | undefined): void => {
        if (!error || error.code === lastErrorCode) return;
        lastErrorCode = error.code;
        emit('error', error);
      };

      onMounted(async () => {
        let engine: RouteEngine;
        try {
          engine = await loadEngine();
        } catch (error) {
          if (!unmounted) emit('error', asError(error));
          return;
        }
        // Gone while the engine loaded: make nothing. A prop that changed meanwhile is read here, now, not earlier.
        const element = container.value;
        if (unmounted || !element) return;

        const options: RouteViewerOptions = { controls: props.controls, fullscreen: props.fullscreen, autoplay: props.autoplay };
        if (props.route) options.route = toRaw(props.route);
        if (props.strings) options.strings = props.strings;
        if (props.basemap !== undefined) options.basemap = props.basemap;
        if (props.mode !== undefined) options.mode = props.mode;
        if (props.theme !== undefined) options.theme = props.theme;
        if (props.profile !== undefined) options.profile = props.profile;
        if (props.profileToggle !== undefined) options.profileToggle = props.profileToggle;
        if (props.routeCard !== undefined) options.routeCard = props.routeCard;
        if (props.credits !== undefined) options.credits = props.credits;
        if (props.sources) options.sources = props.sources;
        if (props.drawBudget !== undefined) options.drawBudget = props.drawBudget;
        if (props.marker) options.marker = toRaw(props.marker);
        if (props.antialias !== undefined) options.antialias = props.antialias;
        // As an option, not a listener added after the viewer exists: a route given now draws a first frame (the marker at the
        // start) inside the factory. Only when the host listens: a frame is sent at the frame rate.
        if (instance?.vnode.props?.onFrame) options.onFrame = (frame) => emit('frame', frame);

        let created: RouteViewer;
        try {
          created = engine.createRouteViewer(element, options);
        } catch (error) {
          emit('error', asError(error));
          return;
        }
        stop = [
          created.on('state', (state) => {
            emit('state', state);
            reportViewerError(state.error);
          }),
          created.on('progress', (progress) => emit('progress', progress)),
          created.on('cut', (cut) => emit('cut', cut)),
        ];
        // Listening to the profile is what makes the viewer fetch terrain tiles for it. The built-in controls draw one anyway;
        // without them it is only asked for when the host listens.
        if (props.controls || instance?.vnode.props?.onProfile) stop.push(created.on('profile', (profile) => emit('profile', profile)));
        viewer.value = created;
        // A cursor the host had from the start; later ones come through the watcher below.
        if (props.cursor) guarded((v) => v.setCursor(cursorOf(props.cursor)));
        emit('ready', created);
        reportViewerError(created.getState().error);
      });

      onBeforeUnmount(() => {
        unmounted = true;
        for (const off of stop) off();
        stop = [];
        viewer.value?.destroy();
        viewer.value = null;
      });

      const guarded = (apply: (v: RouteViewer) => void): void => {
        const v = viewer.value;
        if (!v) return;
        try {
          apply(v);
        } catch (error) {
          emit('error', asError(error));
        }
      };
      watch(() => props.route, (route) => guarded((v) => v.setRoute(route ? toRaw(route) : null)));
      watch(() => props.basemap, (basemap) => basemap !== undefined && guarded((v) => v.setBasemap(basemap)));
      watch(() => props.mode, (mode) => mode !== undefined && guarded((v) => v.setMode(mode)));
      // The fields as well as the object: `turn` and `showAtStart` changed on a reactive marker set it again, and so does a new `element` or `layer`.
      watch(
        () => {
          const marker = props.marker;
          return marker ? [marker, marker.element, marker.layer, marker.turn, marker.showAtStart] : null;
        },
        () => {
          const marker = props.marker;
          guarded((v) => v.setMarker(marker ? toRaw(marker) : null));
        },
      );
      // By value: a host moves the cursor at its pointer's rate, usually with a new object each time, and the same place twice is no change.
      watch(
        () => {
          const c = props.cursor;
          return !c ? null : Array.isArray(c) ? `p${c[0]},${c[1]}` : `d${(c as { distance: number }).distance}`;
        },
        () => guarded((v) => v.setCursor(cursorOf(props.cursor))),
      );
      // After the render (`flush: 'post'`): `setTheme` reads the CSS variables at once, and a host that sets its own attribute from the
      // same state (`<div :data-theme="t"><Kart3dViewer :theme="t" />`) has it patched on the ancestor only after this component's
      // pre-flush watchers have run, so before the render the viewer would read the old tokens.
      watch(() => props.theme, (theme) => theme !== undefined && guarded((v) => v.setTheme(theme)), { flush: 'post' });

      expose({ viewer });

      return () => {
        const { height } = props;
        const style = { width: '100%', ...(height === undefined ? {} : { height: typeof height === 'number' ? `${height}px` : height }) };
        return h('div', { ref: container, class: 'kart3d-viewer', style });
      };
    },
  });
}

/**
 * The component. The engine is `kart3d/route`, loaded on first mount in the browser: this is a
 * relative import so it resolves to the same module as a host's own `import('kart3d/route')`.
 */
export const Kart3dViewer = defineKart3dViewer(() => import('../route/index.js'));

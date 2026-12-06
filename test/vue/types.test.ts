import { describe, expectTypeOf, it } from 'vitest';
import type { Kart3dViewer, Kart3dViewerInstance, Kart3dViewerProps } from '../../src/vue/index.js';
import type { RouteViewer } from '../../src/route/routeViewer.js';
import type { CutEvent, FlyoverFrame, FlyoverProgress } from '../../src/flyover/types.js';
import type { HostMarker } from '../../src/map/hostMarker.js';
import type { CursorTarget, RouteCursor } from '../../src/core/cursor.js';
import type { RouteViewerState, ViewerError } from '../../src/map/viewer.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';

// These are checked by `tsc` (npm run typecheck), not at run time: the point is that a host's
// handler gets typed payloads, so `@state="(s) => s.mode"` compiles under vue-tsc.

type Props = InstanceType<typeof Kart3dViewer>['$props'];
type Payload<K extends keyof Props> = NonNullable<Props[K]> extends (payload: infer P) => unknown ? P : never;

describe('<Kart3dViewer> event payloads are typed', () => {
  it('state, progress, cut, profile, ready and error carry the viewer\'s own types', () => {
    expectTypeOf<Payload<'onState'>>().toEqualTypeOf<RouteViewerState>();
    expectTypeOf<Payload<'onProgress'>>().toEqualTypeOf<FlyoverProgress>();
    expectTypeOf<Payload<'onCut'>>().toEqualTypeOf<CutEvent>();
    expectTypeOf<Payload<'onProfile'>>().toEqualTypeOf<ProfileInfo>();
    expectTypeOf<Payload<'onFrame'>>().toEqualTypeOf<FlyoverFrame | null>();
    expectTypeOf<Payload<'onReady'>>().toEqualTypeOf<RouteViewer>();
    expectTypeOf<Payload<'onError'>>().toEqualTypeOf<Error | ViewerError>();
  });

  it('a handler can read the payload without a cast', () => {
    const onState: Props['onState'] = (state) => {
      expectTypeOf(state.mode).toEqualTypeOf<'2d' | '3d'>();
      expectTypeOf(state.flyover?.playing).toEqualTypeOf<boolean | undefined>();
    };
    expectTypeOf(onState).not.toBeAny();
  });
});

describe('the exported prop and instance types', () => {
  it('the component accepts the documented props', () => {
    expectTypeOf<Kart3dViewerProps['mode']>().toEqualTypeOf<'2d' | '3d' | undefined>();
    expectTypeOf<Kart3dViewerProps['theme']>().toEqualTypeOf<'auto' | 'light' | 'dark' | undefined>();
    expectTypeOf<Kart3dViewerProps['profile']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<Props['theme']>().toExtend<Kart3dViewerProps['theme']>();
    expectTypeOf<Props['profile']>().toExtend<Kart3dViewerProps['profile']>();
    expectTypeOf<Props['route']>().toExtend<Kart3dViewerProps['route']>();
    expectTypeOf<Kart3dViewerProps['marker']>().toEqualTypeOf<HostMarker | null | undefined>();
    expectTypeOf<Props['marker']>().toExtend<Kart3dViewerProps['marker']>();
    expectTypeOf<Kart3dViewerProps['cursor']>().toEqualTypeOf<CursorTarget | null | undefined>();
    expectTypeOf<Props['cursor']>().toExtend<Kart3dViewerProps['cursor']>();
  });

  it('the viewer\'s cursor methods and event are typed', () => {
    expectTypeOf<RouteViewer['setCursor']>().parameter(0).toEqualTypeOf<CursorTarget | null>();
    expectTypeOf<RouteViewer['getCursor']>().returns.toEqualTypeOf<RouteCursor | null>();
    expectTypeOf<{ distance: number }>().toExtend<CursorTarget>();
    expectTypeOf<[number, number]>().toExtend<CursorTarget>();
    expectTypeOf<RouteCursor['position']>().toEqualTypeOf<[lon: number, lat: number]>();
  });

  it('a template ref gives the viewer, null until it exists', () => {
    expectTypeOf<Kart3dViewerInstance['viewer']>().toEqualTypeOf<RouteViewer | null>();
  });
});

import { describe, expect, it, vi } from 'vitest';
import { nextTick, reactive, ref, watch } from 'vue';
import type { Kart3dViewerInstance } from '../../src/vue/index.js';
import type { RouteViewer } from '../../src/route/routeViewer.js';

// The component sketched in docs/hosting.md, «Following a site's theme switch», without its template: the types are checked by `tsc`
// (npm run typecheck), the logic here. If the component stops exposing `viewer`, or `setTheme` changes, this stops compiling.
describe('the palette watcher of docs/hosting.md', () => {
  function sketch(viewer: RouteViewer | null) {
    const props = reactive<{ theme: 'light' | 'dark' | 'auto'; palette: string }>({ theme: 'dark', palette: 'a' });
    const map = ref<Kart3dViewerInstance | null>({ viewer });
    watch(() => props.palette, () => map.value?.viewer?.setTheme(props.theme), { flush: 'post' });
    return { props, map };
  }

  it('calls setTheme with the value already on show when only the palette changes', async () => {
    const setTheme = vi.fn();
    const { props } = sketch({ setTheme } as unknown as RouteViewer);
    props.palette = 'b';
    await nextTick();
    expect(setTheme).toHaveBeenCalledTimes(1);
    expect(setTheme).toHaveBeenCalledWith('dark');
  });

  it('does nothing before the engine has loaded (the exposed viewer is null)', async () => {
    const { props } = sketch(null);
    props.palette = 'b';
    await expect(nextTick()).resolves.toBeUndefined();
  });
});

import { renderToString } from 'vue/server-renderer';
import { createSSRApp, h } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { defineKart3dViewer } from '../../src/vue/Kart3dViewer.js';

// Server rendering (Nuxt, Inertia SSR) in plain Node: no window, no document. The component must
// render a plain container and must not start loading the engine.
describe('Kart3dViewer on the server', () => {
  it('runs with no window and no document', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('renders a plain container div with a height, and loads nothing', async () => {
    const load = vi.fn(async () => {
      throw new Error('the engine must not be loaded on the server');
    });
    const Component = defineKart3dViewer(load);
    const html = await renderToString(createSSRApp({ render: () => h(Component, { height: 320, class: 'map', route: null }) }));
    expect(html).toBe('<div class="kart3d-viewer map" style="width:100%;height:320px;"></div>');
    expect(load).not.toHaveBeenCalled();
  });

  it('renders the same with a CSS length and with no height at all', async () => {
    const Component = defineKart3dViewer(async () => ({}) as never);
    expect(await renderToString(createSSRApp({ render: () => h(Component, { height: '60vh' }) }))).toContain('height:60vh');
    expect(await renderToString(createSSRApp({ render: () => h(Component) }))).toBe('<div class="kart3d-viewer" style="width:100%;"></div>');
  });
});

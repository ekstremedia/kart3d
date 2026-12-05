import { defineConfig } from 'vite';

// The demo consumes the library the way a host does: `kart3d` is linked from the repository root
// (`file:..`) and resolved through its `exports` map to `dist/`, so build the library first
// (`npm run build` at the root). `maplibre-gl` is the demo's own dependency (the peer dependency
// of kart3d); `dedupe` makes the linked library use that same copy, so `setWorkerUrl()` in
// main.ts reaches the MapLibre the library creates its map with.
// `base` is the GitHub Pages path; set DEMO_BASE=/ to serve from a root.
export default defineConfig({
  base: process.env.DEMO_BASE ?? '/kart3d/',
  resolve: { dedupe: ['maplibre-gl'] },
  server: { port: 5174, fs: { allow: ['..'] } },
  preview: { port: 4174 },
  build: { chunkSizeWarningLimit: 2000 },
});

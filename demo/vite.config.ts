import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

// The demo consumes the library the way a host does: `kart3d` is linked from the repository root
// (`file:..`) and resolved through its `exports` map to `dist/`, so build the library first
// (`npm run build` at the root). `maplibre-gl` is the demo's own dependency (the peer dependency
// of kart3d); `dedupe` makes the linked library use that same copy, so `setWorkerUrl()` in
// main.ts reaches the MapLibre the library creates its map with.
// `base` is the GitHub Pages path; set DEMO_BASE=/ to serve from a root.
//
// The dev server (`npm --prefix demo run dev -- --port 4323 --strictPort`, then http://localhost:4323/kart3d/) shows a rebuilt
// library with a plain reload, no `--force` and no restart: `npm run build` and the page reloads itself. The cause of the old
// stale page was not Vite's pre-bundling (a linked package outside node_modules is not pre-bundled, and
// `optimizeDeps.exclude: ['kart3d']` changes nothing): scripts/build.mjs swaps the whole `dist/` folder in at the end, and the
// file watcher reports a replaced folder as a folder only, never as changed files, so the modules Vite had already
// transformed were served again unchanged. `rebuiltLibrary` below listens for that folder and drops them.
// (A second dev server for the same project is refused by Vite 8; `--bypass-lock` starts one anyway, on its own port.)

const distDir = fileURLToPath(new URL('../dist', import.meta.url));

/** Dev server only: when the library's `dist/` folder is replaced by a new build, forget what was served from it and reload the page. */
function rebuiltLibrary(): Plugin {
  return {
    name: 'kart3d-rebuilt-library',
    apply: 'serve',
    configureServer(server) {
      server.watcher.add(distDir);
      let timer: ReturnType<typeof setTimeout> | undefined;
      server.watcher.on('addDir', (dir) => {
        if (dir !== distDir) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          server.environments.client.moduleGraph.invalidateAll();
          server.ws.send({ type: 'full-reload' });
        }, 100);
      });
    },
  };
}

/**
 * The smallest Content Security Policy under which the built demo runs with no violation (measured, docs/hosting.md). What
 * kart3d itself needs of it: scripts and workers from the page's own origin (`worker-src` falls back to `script-src`), tiles
 * from the two tile hosts. The rest is the demo's own: `connect-src 'self'` for the example route it fetches, `img-src data:`
 * for its `data:,` icon.
 */
const STRICT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  'img-src data:',
  "connect-src 'self' https://cache.kartverket.no https://tiles.mapterhorn.com",
].join('; ');

/**
 * Preview server only, and only when asked for with DEMO_STRICT (for the browser checks, off by default, so the demo that is
 * built and served is the one a visitor gets): serves the built demo as a host with a strict policy would, with a
 * `Content-Security-Policy` header on every response and `<meta name="referrer" content="no-referrer">` in the page.
 * DEMO_STRICT=1 uses `STRICT_POLICY`; any other value is taken as the policy itself, to try a smaller or a different one.
 * The built files are not changed.
 */
function strictPreview(): Plugin {
  const setting = process.env.DEMO_STRICT;
  const policy = setting === '1' ? STRICT_POLICY : setting;
  return {
    name: 'kart3d-strict-preview',
    apply: 'serve',
    configurePreviewServer(server) {
      if (!policy || setting === '0') return;
      const base = server.config.base;
      const indexFile = fileURLToPath(new URL('./dist/index.html', import.meta.url));
      server.middlewares.use((request, response, next) => {
        // The header goes on every response, whatever it is (the page, the scripts, the worker files, the styles, the example route).
        response.setHeader('Content-Security-Policy', policy);
        // The page is the base itself (with or without its last slash) and `index.html` under it; the meta goes into that, for GET only
        // (a HEAD gets the same headers and no body). Any other address the preview server answers itself, with the same header.
        const path = (request.url ?? '').split('?')[0];
        const isPage = path === base || path === base.replace(/\/$/, '') || path === `${base}index.html`;
        if (!isPage || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
        const page = readFileSync(indexFile, 'utf8').replace('<head>', '<head>\n    <meta name="referrer" content="no-referrer" />');
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.setHeader('Content-Length', Buffer.byteLength(page));
        response.end(request.method === 'HEAD' ? undefined : page);
      });
    },
  };
}

export default defineConfig({
  base: process.env.DEMO_BASE ?? '/kart3d/',
  resolve: { dedupe: ['maplibre-gl'] },
  plugins: [rebuiltLibrary(), strictPreview()],
  server: { port: 5174, fs: { allow: ['..'] } },
  preview: { port: 4174 },
  build: { chunkSizeWarningLimit: 2000 },
});

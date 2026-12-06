import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The hosts load the engine with a dynamic import() and never on the server, but a stray import
// on the server (an SSR build that follows the import graph) must not crash. This builds the
// package and imports each entry in a plain Node process with no window, no document and no
// navigator, and checks the import adds nothing to the global scope.

const root = fileURLToPath(new URL('../../', import.meta.url));

const probe = (entry: string): string => `
  const before = new Set(Reflect.ownKeys(globalThis));
  const mod = await import(${JSON.stringify(pathToFileURL(join(root, entry)).href)});
  const added = Reflect.ownKeys(globalThis).filter((k) => !before.has(k)).map(String);
  console.log(JSON.stringify({
    window: typeof window, document: typeof document, navigator: typeof navigator,
    added, exports: Object.keys(mod).sort(),
  }));
`;

// Globals that importing Vue adds, none of them ours:
// - the three `__VUE_*` hooks Vue's own runtime registers when it loads;
// - `ch`, on Node 22.12 only (the oldest Node `engines` allows): Node's bundled cjs-module-lexer (JavaScript, 1.4.x)
//   assigns an undeclared `ch` in `tryParseObjectHasOwnProperty`. It runs when Node reads a CommonJS file for its named
//   exports and finds `Object.prototype.hasOwnProperty.call(exports, k)` in a re-export loop, which is what
//   `vue/dist/vue.cjs.js` has (`Object.keys(runtimeDom).forEach(...)`). Newer Nodes read it with another parser and do not leak.
// Only the vue entry (and the test that imports every module) reaches Vue, so only those two use this filter. The base and
// route entries still must add nothing at all, and so must any other global a kart3d module adds.
const VUE_THIRD_PARTY_GLOBALS = new Set(['ch']);
export function ownGlobals(added: string[]): string[] {
  return added.filter((key) => !key.startsWith('__VUE_') && !VUE_THIRD_PARTY_GLOBALS.has(key));
}

function run(entry: string): { window: string; document: string; navigator: string; added: string[]; exports: string[] } {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', probe(entry)], { cwd: root, encoding: 'utf8' });
  return JSON.parse(out);
}

describe('the built entries import without side effects in plain Node', () => {
  // dist/ is built once before the tests start (test/globalSetup.ts).
  it('is built', () => {
    expect(existsSync(join(root, 'dist/index.js'))).toBe(true);
  });

  it('every file the package.json exports map points to exists, and only CSS is a side effect', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      exports: Record<string, string | Record<string, string>>;
      sideEffects: string[];
      peerDependencies: Record<string, string>;
      peerDependenciesMeta: Record<string, { optional?: boolean }>;
      bin: Record<string, string>;
      dependencies: Record<string, string>;
      private?: boolean;
    };
    const targets = Object.values(pkg.exports).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v)));
    expect(targets.length).toBeGreaterThan(4);
    for (const target of targets) expect(existsSync(join(root, target)), target).toBe(true);
    expect(Object.keys(pkg.exports).sort()).toEqual(['.', './package.json', './route', './style.css', './vue']);
    expect(pkg.sideEffects).toEqual(['**/*.css']);
    expect(pkg.peerDependencies['maplibre-gl']).toBe('^6.21.0');
    // Decision 5: the base needs no Vue. It is a peer for the vue entry only, and optional.
    expect(pkg.peerDependencies.vue).toBe('^3.3.0');
    expect(pkg.peerDependenciesMeta.vue).toEqual({ optional: true });
    expect(pkg.bin).toEqual({ kart3d: './dist/cli/kart3d.js' });
    // The one runtime dependency is the WebP decoder of the command line: WASM, no native binary, imported by the command only.
    expect(pkg.dependencies).toEqual({ '@jsquash/webp': expect.any(String) });
  });

  it('the built code does not bundle maplibre-gl: it is imported as a package', () => {
    const js = readFileSync(join(root, 'dist/map/maplibre.js'), 'utf8');
    expect(js).toMatch(/from 'maplibre-gl'/);
    expect(js.length).toBeLessThan(5000);
  });

  it('kart3d', () => {
    const r = run('dist/index.js');
    expect([r.window, r.document]).toEqual(['undefined', 'undefined']);
    expect(r.added).toEqual([]);
    // The whole public surface, on purpose: adding or removing an export is a decision.
    expect(r.exports).toEqual(['BASEMAPS', 'DEFAULT_SOURCES', 'TERRAIN', 'createMapViewer', 'en', 'nb']);
  });

  it('kart3d/route', () => {
    const r = run('dist/route/index.js');
    expect([r.window, r.document]).toEqual(['undefined', 'undefined']);
    expect(r.added).toEqual([]);
    expect(r.exports).toEqual([
      'GpxError', 'MAX_GPX_SIZE', 'RouteError', 'createRouteViewer', 'en', 'nb', 'parseGpx', 'parseGpxInWorker',
      'routeBounds', 'routeLength', 'validateRoute',
    ]);
    // How a viewer is built is not API: no classes, no deps, no fake-map seam. The geometry helpers and the clock are internal too.
    for (const hidden of ['MapViewer', 'RouteViewer', 'realDeps', 'ViewerDeps', 'MapLike', 'FlyoverController', 'Clock', 'haversine', 'simplifyRoute', 'resampleRoute', 'checkGpxSize']) {
      expect(r.exports).not.toContain(hidden);
    }
  });

  it('kart3d/vue imports on the server (vue installed, no window) and adds nothing to the global scope', () => {
    const r = run('dist/vue/index.js');
    expect([r.window, r.document]).toEqual(['undefined', 'undefined']);
    // Vue and Node's own CommonJS reader add a few globals (see ownGlobals); nothing of ours does.
    expect(ownGlobals(r.added)).toEqual([]);
    expect(r.exports).toEqual(['Kart3dViewer']);
  });

  it('every module of the package imports without side effects, not only the entries: the interface, the map and the sampler too', () => {
    // The two files that are not libraries: the command (it runs when it is imported) and the GPX worker (it sets `onmessage`).
    const files = distFiles('dist').filter((f) => !['dist/cli/kart3d.js', 'dist/worker/gpxWorker.js'].includes(f));
    expect(files.length).toBeGreaterThan(40);
    for (const file of ['dist/ui/mount.js', 'dist/ui/help.js', 'dist/ui/routeCard.js', 'dist/map/maplibre.js', 'dist/map/mapTheme.js', 'dist/terrain/browserTiles.js']) expect(files).toContain(file);
    const script = `
      const before = new Set(Reflect.ownKeys(globalThis));
      const failed = [];
      for (const file of ${JSON.stringify(files)}) {
        try { await import(new URL(file, ${JSON.stringify(pathToFileURL(root).href + '/')}).href); } catch (error) { failed.push(file + ': ' + String(error).split('\\n')[0]); }
      }
      console.log(JSON.stringify({ failed, window: typeof window, document: typeof document, added: Reflect.ownKeys(globalThis).filter((k) => !before.has(k)).map(String) }));
    `;
    const r = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' })) as { failed: string[]; window: string; document: string; added: string[] };
    expect(r.failed).toEqual([]);
    expect([r.window, r.document]).toEqual(['undefined', 'undefined']);
    expect(ownGlobals(r.added)).toEqual([]);
  });

  it('the allow-list for Vue is narrow: a global of our own is still caught', () => {
    expect(ownGlobals(['__VUE_OPTIONS_API__', '__VUE_PROD_DEVTOOLS__', 'ch'])).toEqual([]);
    expect(ownGlobals(['ch', 'leaked', '__VUE_PROD_HYDRATION_MISMATCH_DETAILS__', 'chart'])).toEqual(['leaked', 'chart']);
    expect(ownGlobals(['kart3dLeak'])).toEqual(['kart3dLeak']);
  });

  it('the base and the route entry need no Vue: nothing they import reaches the vue entry or vue', () => {
    for (const entry of ['dist/index.js', 'dist/route/index.js']) {
      const files = importGraph(entry);
      expect([...files].filter((f) => f.startsWith('dist/vue/')), entry).toEqual([]);
      expect(bareImports(files).filter((s) => s === 'vue' || s.startsWith('@vue/')), entry).toEqual([]);
    }
  });

  it('the command imports only Node, core, the sampler and the source list: no DOM, no MapLibre, no viewer', () => {
    const files = importGraph('dist/cli/kart3d.js');
    for (const file of files) {
      expect(file, 'a viewer or interface file in the command').not.toMatch(/^dist\/(ui|flyover|route|vue|worker)\//);
      expect(file).not.toMatch(/maplibre|viewer|mount|createMapViewer|browserTiles/i);
    }
    const bare = bareImports(files);
    expect(bare.filter((s) => !s.startsWith('node:') && s !== '@jsquash/webp/decode.js')).toEqual([]);
    expect(files).toContain('dist/terrain/sampler.js');
    expect(files).toContain('dist/core/gpx.js');
  });

  it('the command file has the shebang, is executable, and answers --version and --help under node', () => {
    const file = join(root, 'dist/cli/kart3d.js');
    expect(readFileSync(file, 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);
    expect(statSync(file).mode & 0o111).not.toBe(0);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
    expect(execFileSync(process.execPath, [file, '--version'], { encoding: 'utf8' })).toBe(`${pkg.version}\n`);
    const help = execFileSync(process.execPath, [file, '--help'], { encoding: 'utf8' });
    expect(help).toMatch(/Usage:\s+kart3d prepare/);
    expect(help).toContain('--trim-start');
    // A usage error is exit 1 with nothing on stdout.
    const bad = spawnSync(process.execPath, [file, 'frobnicate'], { encoding: 'utf8' });
    expect([bad.status, bad.stdout]).toEqual([1, '']);
    expect(bad.stderr).toMatch(/unknown command/);
  });
});

/** Every `.js` file under `dir` (relative to the package root). */
function distFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return distFiles(path);
    return entry.name.endsWith('.js') ? [path] : [];
  });
}

/** Every file (relative to the package root) reachable from `entry` by static or dynamic relative imports. */
function importGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(join(root, file), 'utf8');
    for (const match of source.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
      queue.push(join(dirname(file), match[1] as string));
    }
  }
  return seen;
}

/** Every package (not relative) specifier imported by those files. */
function bareImports(files: Set<string>): string[] {
  const out = new Set<string>();
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8');
    for (const match of source.matchAll(/(?:from|import\()\s*['"]([^.'"][^'"]*)['"]/g)) out.add(match[1] as string);
  }
  return [...out].sort();
}

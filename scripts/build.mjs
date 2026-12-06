// Builds the library into dist/: ES modules and types from tsc (the entries, the Vue component and the command), plus the stylesheet.
// Used by `npm run build` and, through `prepack`, by `npm pack` and `npm publish`.
//
// It builds next to dist/ and swaps the folders at the end, so a failing build leaves the old dist/ as it was,
// and a dev server or a test that is reading dist/ meanwhile does not find it half empty.
import { chmodSync, copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const next = join(root, 'node_modules/.cache/kart3d-build');
const old = join(root, 'node_modules/.cache/kart3d-build-old');

rmSync(next, { recursive: true, force: true });
mkdirSync(dirname(next), { recursive: true });
execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(root, 'tsconfig.build.json'), '--outDir', next], { stdio: 'inherit', cwd: root });
copyFileSync(join(root, 'src/ui/kart3d.css'), join(next, 'kart3d.css'));
// The file `bin` points to: tsc keeps its #! line, and it must be executable (npm also sets this on install).
chmodSync(join(next, 'cli/kart3d.js'), 0o755);
// worker/protocol.ts holds types only and every import of it is `import type`, so its emitted `export {}` is never loaded.
rmSync(join(next, 'worker/protocol.js'));

rmSync(old, { recursive: true, force: true });
try {
  renameSync(dist, old);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
renameSync(next, dist);
rmSync(old, { recursive: true, force: true });

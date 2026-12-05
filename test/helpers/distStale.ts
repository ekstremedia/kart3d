import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** What `scripts/build.mjs` reads besides src/. */
const BUILD_INPUTS = ['package.json', 'tsconfig.json', 'tsconfig.build.json', 'scripts/build.mjs'];

/** True when dist/ is missing or any file it is built from is newer than the last file the build wrote. */
export function distIsStale(root: string): boolean {
  let builtAt: number;
  try {
    builtAt = statSync(join(root, 'dist/cli/kart3d.js')).mtimeMs;
  } catch {
    return true;
  }
  const newer = (file: string): boolean => {
    try {
      return statSync(file).mtimeMs > builtAt;
    } catch {
      return false;
    }
  };
  if (BUILD_INPUTS.some((f) => newer(join(root, f)))) return true;
  // src/ui/kart3d.css and every .ts below src/.
  for (const entry of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && newer(join(entry.parentPath, entry.name))) return true;
  }
  return false;
}

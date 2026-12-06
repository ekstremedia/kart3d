import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { distIsStale } from './helpers/distStale.js';

// The build tests and the command-line test run the built package (dist/). It is built here, once,
// before any test file starts (building inside a test file would swap dist/ under the others), and
// only when it is missing or older than its sources: a plain unit-test run leaves a fresh dist/
// alone, so it cannot disturb a running `npm run demo:dev`, which reads it. When it does build,
// scripts/build.mjs builds next to dist/ and swaps at the end.
export default function setup(): void {
  const root = fileURLToPath(new URL('../', import.meta.url));
  if (!distIsStale(root)) return;
  try {
    execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], { cwd: root, stdio: 'pipe', encoding: 'utf8' });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    // tsc prints its errors on stdout: they are the reason the build failed, so they go in the message.
    throw new Error(`The build for the tests failed:\n${stdout ?? ''}${stderr ?? ''}`, { cause: error });
  }
}

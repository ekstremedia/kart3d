import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { distIsStale } from '../helpers/distStale.js';

// The tests that run the built package build it first, but only when it is missing or older than what it is built
// from: a plain unit-test run then leaves dist/ alone (a running `npm run demo:dev` reads it).
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'kart3d-stale-'));
  roots.push(root);
  mkdirSync(join(root, 'src/core'), { recursive: true });
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'src/core/a.ts'), 'a');
  writeFileSync(join(root, 'src/index.ts'), 'i');
  writeFileSync(join(root, 'package.json'), '{}');
  writeFileSync(join(root, 'tsconfig.json'), '{}');
  writeFileSync(join(root, 'scripts/build.mjs'), '');
  return root;
}
const touch = (file: string, seconds: number): void => utimesSync(file, seconds, seconds);
function built(root: string, seconds: number): void {
  mkdirSync(join(root, 'dist/cli'), { recursive: true });
  writeFileSync(join(root, 'dist/cli/kart3d.js'), '');
  touch(join(root, 'dist/cli/kart3d.js'), seconds);
}

describe('distIsStale', () => {
  it('is stale when there is no dist/', () => {
    expect(distIsStale(project())).toBe(true);
  });

  it('is fresh when every source is older than the build', () => {
    const root = project();
    for (const f of ['src/core/a.ts', 'src/index.ts', 'package.json', 'tsconfig.json', 'scripts/build.mjs']) touch(join(root, f), 1000);
    built(root, 2000);
    expect(distIsStale(root)).toBe(false);
  });

  it('is stale when a source file, deep in src/, is newer than the build', () => {
    const root = project();
    for (const f of ['src/core/a.ts', 'src/index.ts', 'package.json', 'tsconfig.json', 'scripts/build.mjs']) touch(join(root, f), 1000);
    built(root, 2000);
    touch(join(root, 'src/core/a.ts'), 3000);
    expect(distIsStale(root)).toBe(true);
  });

  it.each(['package.json', 'tsconfig.json', 'scripts/build.mjs'])('is stale when %s is newer than the build', (file) => {
    const root = project();
    for (const f of ['src/core/a.ts', 'src/index.ts', 'package.json', 'tsconfig.json', 'scripts/build.mjs']) touch(join(root, f), 1000);
    built(root, 2000);
    touch(join(root, file), 3000);
    expect(distIsStale(root)).toBe(true);
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// core/ is pure TypeScript: no DOM, no MapLibre, no timers of its own, no packages. The type
// check enforces part of this (tsconfig.core.json has no DOM lib); this test enforces the rest.

const coreDir = fileURLToPath(new URL('../../src/core', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

/** Removes comments and string literals, so a word in prose or a message is not a use. */
function code(source: string): string {
  return source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    '',
  );
}

/** Module specifiers that are not relative paths. */
function nonRelativeImports(source: string): string[] {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const found: string[] = [];
  for (const match of stripped.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)) {
    const specifier = match[1] as string;
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) found.push(specifier);
  }
  return found;
}

const FORBIDDEN: Array<[label: string, pattern: RegExp]> = [
  ['maplibre', /maplibre/i],
  ['document', /\bdocument\b/],
  ['window', /\bwindow\b/],
  ['navigator', /\bnavigator\b/],
  ['DOMParser', /\bDOMParser\b/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['Worker', /\bWorker\b/],
  ['fetch', /\bfetch\s*\(/],
  ['requestAnimationFrame', /\brequestAnimationFrame\b/],
  ['Date.now', /\bDate\s*\.\s*now\b/],
  ['performance.now', /\bperformance\s*\.\s*now\b/],
  ['setTimeout/setInterval', /\bset(?:Timeout|Interval)\b/],
];

describe('core/ stays pure', () => {
  const sources = files(coreDir).map((path) => ({
    name: relative(coreDir, path),
    raw: readFileSync(path, 'utf8'),
  }));

  it('has the files of the architecture', () => {
    const names = sources.map((s) => s.name).sort();
    expect(names).toEqual(['cameraPath.ts', 'clock.ts', 'cursor.ts', 'geometry.ts', 'gpx.ts', 'markerPose.ts', 'presets.ts', 'profile.ts', 'route.ts', 'stats.ts', 'terrain.ts', 'trim.ts', 'xml.ts']);
  });

  for (const [label, pattern] of FORBIDDEN) {
    it(`does not use ${label}`, () => {
      const offenders = sources.filter((s) => pattern.test(code(s.raw))).map((s) => s.name);
      expect(offenders).toEqual([]);
    });
  }

  it('imports only from relative paths: no packages, no node: built-ins', () => {
    const bad = sources.flatMap(({ name, raw }) => nonRelativeImports(raw).map((spec) => `${name}: ${spec}`));
    expect(bad).toEqual([]);
  });

  it('never imports from outside core/', () => {
    const bad: string[] = [];
    for (const { name, raw } of sources) {
      for (const match of raw.matchAll(/\bfrom\s+'(\.\.[^']*)'/g)) bad.push(`${name}: ${match[1]}`);
    }
    expect(bad).toEqual([]);
  });

  it('the checker itself catches a violation (so a green run means something)', () => {
    const sample = "import x from 'maplibre-gl';\nconst a = new DOMParser(); // document\nconst t = Date.now();";
    const hits = FORBIDDEN.filter(([, p]) => p.test(code(sample))).map(([label]) => label);
    expect(hits).toEqual(['DOMParser', 'Date.now']);
    expect(nonRelativeImports(sample)).toEqual(['maplibre-gl']);
    expect(nonRelativeImports("import { a } from './a.js';\nimport 'node:fs';")).toEqual(['node:fs']);
  });
});

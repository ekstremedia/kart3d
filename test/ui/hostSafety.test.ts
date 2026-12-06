import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// What a host with a strict Content Security Policy needs from the interface: no HTML string but the credits, no style
// element, no eval, nothing fetched (no url() in the stylesheet, no data: URL anywhere), icons built with DOM calls.
const dir = fileURLToPath(new URL('../../src/ui/', import.meta.url));
const sources = readdirSync(dir)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => [f, readFileSync(`${dir}${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')] as const);
const css = readFileSync(`${dir}kart3d.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the interface\'s code under a strict policy', () => {
  it('uses innerHTML in one place only: the host-configured credit strings', () => {
    expect(sources.filter(([, text]) => /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment/.test(text)).map(([f]) => f)).toEqual(['credits.ts']);
  });

  it('never makes a style element, evaluates a string or sets a style attribute as text', () => {
    for (const [file, text] of sources) {
      expect(text, file).not.toMatch(/createElement\(\s*['"]style['"]|\beval\s*\(|new Function\s*\(|setAttribute\(\s*['"]style['"]/);
    }
  });

  it('has no data: URL, no external URL and no request in the code, and no url() in the stylesheet', () => {
    for (const [file, withNamespace] of sources) {
      const text = withNamespace.replaceAll('http://www.w3.org/2000/svg', ''); // the SVG namespace is a name, not an address
      expect(text, file).not.toMatch(/['"`]data:|https?:\/\/|\bfetch\s*\(|XMLHttpRequest|WebAssembly/);
    }
    expect(css).not.toMatch(/url\(|@import|@font-face/);
  });

  it('draws its icons with createElementNS, from path data, not from a string of markup', () => {
    const icons = sources.find(([f]) => f === 'icons.ts')?.[1] ?? '';
    expect(icons).toMatch(/createElementNS/);
    expect(icons).not.toMatch(/<svg|<path/);
  });
});

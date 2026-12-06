// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { icon } from '../../src/ui/icons.js';
import type { IconName } from '../../src/ui/icons.js';

const NAMES: IconName[] = ['layers', 'fit', 'compass', 'plus', 'minus', 'play', 'pause', 'stop', 'chevron', 'profile', 'distance', 'ascent', 'descent', 'peak', 'help', 'close'];

describe('the icons', () => {
  it.each(NAMES)('%s is an SVG element made with createElementNS, hidden from screen readers, with paths', (name) => {
    const svg = icon(name);
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    const paths = [...svg.querySelectorAll('path')];
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      expect(path.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(path.getAttribute('d')).toMatch(/^[MmLlHhVvCcAaZz0-9 .,-]+$/);
    }
  });

  it('every call makes a new element, so an icon can be in two places', () => {
    expect(icon('plus')).not.toBe(icon('plus'));
  });

  it('the compass has a needle group that turns, with a north and a south half the stylesheet colours', () => {
    const svg = icon('compass');
    expect(svg.querySelector('g.kart3d-needle .kart3d-needle-n')).not.toBeNull();
    expect(svg.querySelector('g.kart3d-needle .kart3d-needle-s')).not.toBeNull();
  });
});

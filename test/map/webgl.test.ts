import { describe, expect, it } from 'vitest';
import { detectWebGl } from '../../src/map/webgl.js';

describe('detectWebGl', () => {
  it('is false in plain Node, where there is no document', () => {
    expect(detectWebGl()).toBe(false);
  });

  it('is true when a canvas gives a webgl2 context', () => {
    const doc = { createElement: () => ({ getContext: (k: string) => (k === 'webgl2' ? {} : null) }) };
    expect(detectWebGl(doc)).toBe(true);
  });

  it('is true when only webgl 1 is there', () => {
    const doc = { createElement: () => ({ getContext: (k: string) => (k === 'webgl' ? {} : null) }) };
    expect(detectWebGl(doc)).toBe(true);
  });

  it('gives the probe context back to the browser (a viewer opened and closed many times must not pile up contexts)', () => {
    let lost = 0;
    const gl = { getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: () => lost++ } : null) };
    const doc = { createElement: () => ({ getContext: (k: string) => (k === 'webgl2' ? gl : null) }) };
    expect(detectWebGl(doc)).toBe(true);
    expect(lost).toBe(1);
  });

  it('is false when no context can be made', () => {
    const doc = { createElement: () => ({ getContext: () => null }) };
    expect(detectWebGl(doc)).toBe(false);
  });

  it('is false, not a crash, when asking for a context throws', () => {
    const doc = { createElement: () => ({ getContext: () => { throw new Error('blocked'); } }) };
    expect(detectWebGl(doc)).toBe(false);
  });
});

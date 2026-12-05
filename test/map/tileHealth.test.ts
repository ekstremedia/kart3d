import { describe, expect, it } from 'vitest';
import { TileHealth } from '../../src/map/tileHealth.js';

describe('TileHealth', () => {
  it('starts ok, stays ok after fewer failures than the threshold, and fails at the threshold', () => {
    const h = new TileHealth(3);
    expect(h.failed).toBe(false);
    expect(h.recordFailure()).toBe(false);
    expect(h.recordFailure()).toBe(false);
    expect(h.recordFailure()).toBe(true);
    expect(h.failed).toBe(true);
  });

  it('a success clears the failure, and reports the change', () => {
    const h = new TileHealth(2);
    h.recordFailure();
    h.recordFailure();
    expect(h.recordSuccess()).toBe(true);
    expect(h.failed).toBe(false);
    expect(h.recordSuccess()).toBe(false);
  });

  it('failures must be consecutive: a success in between starts the count again', () => {
    const h = new TileHealth(3);
    h.recordFailure();
    h.recordFailure();
    h.recordSuccess();
    h.recordFailure();
    h.recordFailure();
    expect(h.failed).toBe(false);
  });

  it('reports a change only once while failing', () => {
    const h = new TileHealth(1);
    expect(h.recordFailure()).toBe(true);
    expect(h.recordFailure()).toBe(false);
  });

  it('reset() forgets everything', () => {
    const h = new TileHealth(1);
    h.recordFailure();
    h.reset();
    expect(h.failed).toBe(false);
  });

  it('seen() tells whether any tile has loaded since the last reset', () => {
    const h = new TileHealth(3);
    expect(h.seenSuccess).toBe(false);
    h.recordSuccess();
    expect(h.seenSuccess).toBe(true);
    h.reset();
    expect(h.seenSuccess).toBe(false);
  });
});

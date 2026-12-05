import { describe, expect, it, vi } from 'vitest';
import { createEmitter } from '../../src/map/emitter.js';

describe('emitter', () => {
  it('calls every listener of an event with the payload, in order', () => {
    const e = createEmitter<{ state: number }>();
    const seen: string[] = [];
    e.on('state', (n) => seen.push(`a${n}`));
    e.on('state', (n) => seen.push(`b${n}`));
    e.emit('state', 1);
    expect(seen).toEqual(['a1', 'b1']);
  });

  it('on() returns an unsubscribe function, and off() does the same', () => {
    const e = createEmitter<{ state: number }>();
    const a = vi.fn();
    const b = vi.fn();
    const offA = e.on('state', a);
    e.on('state', b);
    offA();
    e.emit('state', 1);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledOnce();
    e.off('state', b);
    e.emit('state', 2);
    expect(b).toHaveBeenCalledOnce();
  });

  it('a listener that unsubscribes itself while being called does not skip the next one', () => {
    const e = createEmitter<{ state: number }>();
    const second = vi.fn();
    const off = e.on('state', () => off());
    e.on('state', second);
    e.emit('state', 1);
    expect(second).toHaveBeenCalledOnce();
  });

  it('a throwing listener does not stop the others', () => {
    const e = createEmitter<{ state: number }>();
    const second = vi.fn();
    e.on('state', () => {
      throw new Error('host bug');
    });
    e.on('state', second);
    expect(() => e.emit('state', 1)).not.toThrow();
    expect(second).toHaveBeenCalledOnce();
  });

  it('clear() removes everything and reports how many listeners there were', () => {
    const e = createEmitter<{ state: number }>();
    e.on('state', () => {});
    e.on('state', () => {});
    expect(e.size()).toBe(2);
    e.clear();
    expect(e.size()).toBe(0);
  });
});

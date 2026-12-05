import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { EXIT_BROKEN_PIPE, exitQuietlyOnBrokenPipe } from '../../src/cli/pipe.js';

describe('a reader that went away (kart3d prepare ... | head)', () => {
  it('ends the process with 141 and says nothing when the stream reports EPIPE', () => {
    const stream = new EventEmitter();
    const exit = vi.fn();
    exitQuietlyOnBrokenPipe(stream, exit);
    stream.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
    expect(exit).toHaveBeenCalledWith(EXIT_BROKEN_PIPE);
    expect(EXIT_BROKEN_PIPE).toBe(141);
  });

  it('does not hide any other stream error: it is thrown as it would have been', () => {
    const stream = new EventEmitter();
    exitQuietlyOnBrokenPipe(stream, vi.fn());
    const problem = Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    expect(() => stream.emit('error', problem)).toThrow(problem);
  });
});

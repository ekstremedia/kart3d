/**
 * `kart3d prepare route.gpx | head` closes the pipe before the route is written, and Node then
 * raises an `error` event with code EPIPE on stdout, which nobody listens to: a stack trace and a
 * crash. A reader that goes away is not a bug: the process ends quietly with 141, the shell's
 * number for a process killed by SIGPIPE (so a pipeline with `pipefail` still sees that the
 * route did not get through). Any other stream error is not touched.
 */

export const EXIT_BROKEN_PIPE = 141;

interface ErrorSource {
  on(event: 'error', listener: (error: NodeJS.ErrnoException) => void): unknown;
}

export function exitQuietlyOnBrokenPipe(stream: ErrorSource, exit: (code: number) => void = (code) => process.exit(code)): void {
  stream.on('error', (error) => {
    if (error.code === 'EPIPE') {
      exit(EXIT_BROKEN_PIPE);
      return;
    }
    throw error;
  });
}

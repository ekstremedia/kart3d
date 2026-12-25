// One run of the browser checks, in a process of its own, started by ../../verify.mjs: `node child.mjs <run file>`. It runs the
// file, closes what the run started and says that it came to the end. An error in the run ends the process, with its stack.
import { pathToFileURL } from 'node:url';
import { closers } from './env.mjs';

await import(pathToFileURL(process.argv[2]));
for (const close of closers.reverse()) await close();
// Nothing that is still open keeps the process: what was printed and sent goes out first.
process.send?.({ done: true }, () => process.stdout.write('', () => process.exit(0)));
if (!process.send) process.exit(0);

#!/usr/bin/env node
// The file `bin` points to: `kart3d prepare route.gpx`. All of the work is in main.ts.
import { createRequire } from 'node:module';
import { run } from './main.js';
import { exitQuietlyOnBrokenPipe } from './pipe.js';

// dist/cli/kart3d.js and src/cli/kart3d.ts are both two levels below the package root.
const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };

exitQuietlyOnBrokenPipe(process.stdout);
exitQuietlyOnBrokenPipe(process.stderr);

// exitCode, not process.exit(): a large route on a pipe is written in full before the process ends.
process.exitCode = await run(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr, version, vars: process.env });

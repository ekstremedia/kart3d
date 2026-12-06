/**
 * The `kart3d` command, as a function: `run(argv, env)` returns the exit code and prints through
 * `env`, so it is tested without a process. `kart3d.ts` is the file `bin` points to and only
 * calls this.
 *
 * Exit codes: 0 done; 1 the user's input (usage, a bad or too large file, an invalid GPX, an
 * option that makes no sense) and any unexpected internal error; 2 the terrain could not be had
 * (network, the host) or the run passed `--timeout`. 141 is not returned from here: `kart3d.ts`
 * ends the process with it when the reader of stdout goes away (a closed pipe). Expected errors
 * are one line on stderr; a stack trace is never printed (`KART3D_DEBUG=1` in `env.vars` adds it).
 * Stdout carries the route and nothing else.
 *
 * This file and what it imports are Node, `core/` and the terrain sampler: no DOM, no MapLibre,
 * no viewer.
 */

import { stat, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { MAX_GPX_SIZE, GpxError } from '../core/gpx.js';
import { RouteError } from '../core/route.js';
import { TERRAIN } from '../map/sources.js';
import type { TerrainSource } from '../map/sources.js';
import { createNodeTileFetcher } from './nodeTiles.js';
import type { NodeTileFetcher } from './nodeTiles.js';
import { PrepareError, prepare, DEFAULT_SPACING_M, DEFAULT_THRESHOLD_M } from './prepare.js';
import type { PrepareOptions } from './prepare.js';
import { loadWebpDecoder } from './webp.js';

export interface CliEnv {
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
  version: string;
  /** The environment variables the command reads (only `KART3D_DEBUG`). The real process passes `process.env`. */
  vars?: Record<string, string | undefined>;
  /** Makes the tile fetcher (loads the WebP decoder). The default is the real one; tests pass a fake. */
  makeFetcher?(options: { userAgent: string }): Promise<NodeTileFetcher>;
}

/** The whole run, in seconds, tiles and retries included. */
const DEFAULT_TIMEOUT_S = 300;
/** The largest GPX file the command reads, in MiB (the parser's own limit). */
const GPX_LIMIT_MIB = MAX_GPX_SIZE / (1024 * 1024);

const USAGE = `Usage:
  kart3d prepare <file.gpx> [options]   clean a route and give it terrain heights
  kart3d --help | --version
`;

const PREPARE_HELP = `kart3d prepare: turn a GPX track into a route document with honest heights.

Usage:
  kart3d prepare <file.gpx> [options] > route.json

Reads the positions of the track, drops times, waypoints and every extension, reads the height of
the terrain under each point, and prints the route (JSON, eleSource "terrain") with its length,
ascent, descent and highest point. A summary goes to stderr. Only the route goes to stdout.

Options:
  --trim-start <m>     cut this many metres off the start of the route (hide where it begins)
  --trim-end <m>       cut this many metres off the end
  -o, --out <file>     write the route to a file instead of stdout (never over the input file)
  --spacing <m>        metres between height samples for the ascent (default ${DEFAULT_SPACING_M})
  --threshold <m>      smallest height change that counts as climbing (default ${DEFAULT_THRESHOLD_M})
  --zoom <n>           terrain tile zoom (default 12, lower for a long route)
  --terrain-url <url>  tile address with {z}/{x}/{y}, for a source of your own (WebP, Terrarium).
                       You choose the host and the command fetches from it: only name one you trust.
  --timeout <seconds>  stop the whole run after this long (default ${DEFAULT_TIMEOUT_S})
  -q, --quiet          no summary on stderr
  -h, --help           this text
  -v, --version        the version

Terrain: ${TERRAIN.tiles.replace('{z}/{x}/{y}.webp', '...')} (Mapterhorn, built on Kartverket's 1 m terrain model, CC BY 4.0).

Exit codes:
  0  done
  1  wrong usage, a file that cannot be read, a GPX that is not valid or is over ${GPX_LIMIT_MIB} MiB,
     a trim that leaves nothing, a route that needs too many tiles, and any unexpected
     internal error (one line on stderr; KART3D_DEBUG=1 adds the stack)
  2  the terrain could not be fetched, or the run passed --timeout; nothing is printed
`;

/** A one-line message for the user. */
class UsageError extends Error {}

/** Plain decimals: digits with an optional fraction. No sign, no spaces, no exponent, no 0x or 0b, no Infinity or NaN. */
const DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/** The options that take a number, and the smallest value each accepts (`ABOVE_ZERO` means more than 0). */
const ABOVE_ZERO = Number.MIN_VALUE;
const NUMERIC: Record<string, number> = { '--trim-start': 0, '--trim-end': 0, '--spacing': ABOVE_ZERO, '--threshold': 0, '--zoom': 0, '--timeout': ABOVE_ZERO };

function number(name: string, text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const min = NUMERIC[name] as number;
  const value = DECIMAL.test(text) ? Number(text) : Number.NaN;
  if (!Number.isFinite(value) || value < min) {
    throw new UsageError(`${name} must be a number ${min === 0 ? 'of 0 or more' : 'above 0'}, got "${text}".`);
  }
  return value;
}

/** parseArgs refuses `--trim-start -5` as ambiguous, in three lines and without the value: say what is wrong in one. */
function friendlyArgError(error: unknown, argv: string[]): Error {
  const message = error instanceof Error ? error.message : String(error);
  const ambiguous = /Option '(-{1,2}[\w-]+)' argument is ambiguous/.exec(message);
  if ((error as { code?: string }).code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' && ambiguous) {
    const name = ambiguous[1] as string;
    const given = argv[argv.indexOf(name) + 1] ?? '';
    if (name in NUMERIC) {
      try {
        number(name, given);
      } catch (numberError) {
        return numberError as Error;
      }
    }
    return new UsageError(`${name} needs a value; to give one that starts with a dash write ${name.startsWith('--') ? `${name}=${given}` : `${name}${given}`}.`);
  }
  return error instanceof Error ? error : new Error(message);
}

/** Refuses to write the route over the GPX it was made from, whatever the path: a symlink or a hard link to it counts. */
async function refuseInputAsOutput(input: string, out: string): Promise<void> {
  const [a, b] = await Promise.all([stat(input), stat(out).catch(() => null)]);
  if (b && a.ino === b.ino && a.dev === b.dev) {
    throw new UsageError(`--out ${out} is the input file ${input}; the route is not written over it. Give another name.`);
  }
}

function terrainFromUrl(url: string | undefined): TerrainSource | undefined {
  if (url === undefined) return undefined;
  if (!/^https?:\/\//.test(url) || !['{z}', '{x}', '{y}'].every((p) => url.includes(p))) {
    throw new UsageError('--terrain-url must be an http(s) address with {z}, {x} and {y} in it.');
  }
  return { tiles: url, tileSize: 512, maxzoom: 22, encoding: 'terrarium', attribution: '' };
}

const mib = (bytes: number): string => (bytes / (1024 * 1024)).toFixed(1);

async function defaultMakeFetcher({ userAgent }: { userAgent: string }): Promise<NodeTileFetcher> {
  return createNodeTileFetcher({ userAgent, decode: await loadWebpDecoder() });
}

async function readGpx(file: string): Promise<string> {
  let info;
  try {
    info = await stat(file);
  } catch (error) {
    throw new UsageError(`cannot read ${file}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}.`);
  }
  if (!info.isFile()) throw new UsageError(`cannot read ${file}: not a file.`);
  // The size is checked before the file is read: a huge file is never loaded into memory.
  if (info.size > MAX_GPX_SIZE) throw new UsageError(`${file} is ${mib(info.size)} MiB; the limit is ${GPX_LIMIT_MIB} MiB.`);
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    throw new UsageError(`cannot read ${file}: ${(error as Error).message}.`);
  }
}

function summaryText(file: string, summary: Awaited<ReturnType<typeof prepare>>['summary'], fetcher: NodeTileFetcher, terrain: TerrainSource | undefined): string {
  const km = summary.distance_m >= 1000 ? `${(summary.distance_m / 1000).toFixed(2)} km` : `${Math.round(summary.distance_m)} m`;
  const tiles = summary.tiles.needed === 1 ? '1 tile' : `${summary.tiles.needed} tiles`;
  const lines = [
    file,
    `  length   ${km}`,
    `  ascent   ${Math.round(summary.ascent_m)} m   descent ${Math.round(summary.descent_m)} m`,
    `  highest  ${Math.round(summary.max_alt_m)} m`,
    `  terrain  ${tiles} at zoom ${summary.zoom}, ${mib(fetcher.stats.bytes)} MiB fetched`,
  ];
  if (!terrain) lines.push('Heights: Mapterhorn, © Kartverket (CC BY 4.0). Credit them where the route is shown.');
  return `${lines.join('\n')}\n`;
}

async function prepareCommand(argv: string[], env: CliEnv): Promise<number> {
  let parsed;
  try {
    parsed = parsePrepareArgs(argv);
  } catch (error) {
    throw friendlyArgError(error, argv);
  }
  const { values, positionals } = parsed;
  return runPrepare(values, positionals, env);
}

function parsePrepareArgs(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'trim-start': { type: 'string' },
      'trim-end': { type: 'string' },
      out: { type: 'string', short: 'o' },
      spacing: { type: 'string' },
      threshold: { type: 'string' },
      zoom: { type: 'string' },
      'terrain-url': { type: 'string' },
      quiet: { type: 'boolean', short: 'q' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      timeout: { type: 'string' },
    },
  });
}

async function runPrepare(values: ReturnType<typeof parsePrepareArgs>['values'], positionals: string[], env: CliEnv): Promise<number> {
  if (values.help) {
    env.stdout.write(PREPARE_HELP);
    return 0;
  }
  if (values.version) {
    env.stdout.write(`${env.version}\n`);
    return 0;
  }
  if (positionals.length === 0) throw new UsageError('prepare needs a GPX file: kart3d prepare <file.gpx>');
  if (positionals.length > 1) throw new UsageError('prepare takes one GPX file at a time.');
  const file = positionals[0] as string;

  const terrain = terrainFromUrl(values['terrain-url']);
  const options: PrepareOptions = {};
  if (terrain) options.terrain = terrain;
  const trimStart = number('--trim-start', values['trim-start']);
  const trimEnd = number('--trim-end', values['trim-end']);
  const spacing = number('--spacing', values.spacing);
  const threshold = number('--threshold', values.threshold);
  const zoom = number('--zoom', values.zoom);
  const timeout = number('--timeout', values.timeout) ?? DEFAULT_TIMEOUT_S;
  if (trimStart !== undefined) options.trimStartM = trimStart;
  if (trimEnd !== undefined) options.trimEndM = trimEnd;
  if (spacing !== undefined) options.spacingM = spacing;
  if (threshold !== undefined) options.thresholdM = threshold;
  if (zoom !== undefined) options.zoom = zoom;

  const text = await readGpx(file);
  if (values.out) await refuseInputAsOutput(file, values.out);
  const fetcher = await (env.makeFetcher ?? defaultMakeFetcher)({ userAgent: `kart3d-cli/${env.version}` });
  // One deadline for the whole run, however many tiles and retries: a host that answers slowly does not hold a cron job for ever.
  const deadline = AbortSignal.timeout(timeout * 1000);
  try {
    const { route, summary } = await prepare(text, options, { fetchTile: fetcher.fetchTile, signal: deadline });
    // Indented, but a point [lon, lat, ele] on one line: 700 points are 700 lines, not 3500.
    const json = `${JSON.stringify(route, null, 2).replace(/\[\s+(-?[\d.eE+-]+),\s+(-?[\d.eE+-]+),\s+(-?[\d.eE+-]+|null)\s+\]/g, '[$1, $2, $3]')}\n`;
    if (values.out) {
      try {
        await writeFile(values.out, json);
      } catch (error) {
        throw new UsageError(`cannot write ${values.out}: ${(error as Error).message}.`);
      }
    } else {
      env.stdout.write(json);
    }
    if (!values.quiet) env.stderr.write(summaryText(file, summary, fetcher, terrain));
    return 0;
  } catch (error) {
    if (deadline.aborted && (error as Error).name === 'AbortError') {
      env.stderr.write(`kart3d: the run took longer than ${timeout} s (--timeout) and was stopped; no route is printed.\n`);
      return 2;
    }
    if (error instanceof PrepareError) {
      if (error.code === 'terrain_unavailable') {
        const why = fetcher.stats.lastError ? ` Last error: ${fetcher.stats.lastError}` : '';
        env.stderr.write(`kart3d: ${error.message}${why}\n`);
        return 2;
      }
      throw new UsageError(error.message);
    }
    if (error instanceof GpxError || error instanceof RouteError) throw new UsageError(`${file} is not valid: ${error.message}`);
    throw error;
  }
}

export async function run(argv: string[], env: CliEnv): Promise<number> {
  try {
    const [command, ...rest] = argv;
    if (command === undefined) {
      env.stderr.write(USAGE);
      return 1;
    }
    if (command === '--help' || command === '-h' || command === 'help') {
      env.stdout.write(`${USAGE}\n${PREPARE_HELP}`);
      return 0;
    }
    if (command === '--version' || command === '-v') {
      env.stdout.write(`${env.version}\n`);
      return 0;
    }
    if (command === 'prepare') return await prepareCommand(rest, env);
    env.stderr.write(`kart3d: unknown command "${command}".\n${USAGE}`);
    return 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // parseArgs explains itself over several lines; the first is the error.
    const isArgError = String((error as { code?: unknown }).code ?? '').startsWith('ERR_PARSE_ARGS');
    env.stderr.write(`kart3d: ${isArgError ? (message.split('\n')[0] as string) : message}\n`);
    if (env.vars?.KART3D_DEBUG && error instanceof Error && error.stack) env.stderr.write(`${error.stack}\n`);
    return 1;
  }
}

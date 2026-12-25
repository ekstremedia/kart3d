// Browser checks for the kart3d demo, in headless Chrome (playwright-core: the Chrome or Chromium that CHROME names, or Playwright's
// own browser when it is unset). Prints PASS or FAIL per check and exits 1 if any failed.
//
//   npm run build               (at the repository root: builds the library)
//   npm --prefix demo run build (builds the demo)
//   npm --prefix demo run verify
//
// That runs everything. One run or a few, by number or name, and the list of them (mind the `--`, or npm keeps the options):
//   npm --prefix demo run verify -- 10 14
//   npm --prefix demo run verify -- context-lost shell
//   VERIFY_ONLY=2,5 npm --prefix demo run verify      (the same from the environment; arguments win over it)
//   npm --prefix demo run verify -- --list
//   npm --prefix demo run verify -- --jobs 1          (one at a time)
// A number or name that no run has is an error.
//
// Each run is a file in verify/ whose header says what it checks, started in a process of its own with its own browser and server;
// what the runs share is in verify/lib/. `--jobs N` runs N of them side by side (the default, DEFAULT_JOBS below, is three, and one
// under DEMO_STRICT) and prints each run's output whole when it ends; a run whose file has a line `// Alone: <why>` is run by
// itself, after the others. With one at a time the lines are printed as they come. A run that crashes, or is not done in
// VERIFY_TIMEOUT seconds (default 900), fails, and the others still run.
//
// Each run serves demo/dist itself (vite preview, on a port of its own from 4174 up), so nothing else needs to run. To check the
// dev server instead (Vite's dev mode resolves the GPX worker and MapLibre's worker differently):
//   npm --prefix demo run dev &
//   BASE=http://localhost:5174/kart3d/ npm --prefix demo run verify
//
// It needs network access to cache.kartverket.no and tiles.mapterhorn.com for the real-map runs.
//
// The demo opens on Besseggen. Run 0 sees it that way; every other run answers the example's address with the synthetic 5 km walk,
// whose title and figures the checks expect (see `launch` in verify/lib/browser.mjs).
//
// DEMO_STRICT=1 serves the demo of every run with that policy and meta (runs 18 and 19 use a strict server whatever the variable
// says). The runs then poll what they wait for, string or function, from their own process, because a policy without 'unsafe-eval'
// stops Playwright polling in the page. Any other value is a policy to try. In every run under a policy, each browser context checks,
// when the run closes it, that no Content-Security-Policy violation was reported in the page or in a worker (see `launch`), and that
// the headers of every request that was not cancelled could be read.
//
// The tile servers are not ours. A tile request that fails in transport (net::ERR_FAILED, ERR_HTTP2_*, ERR_CONNECTION_*, a
// CORS-less error answer) or that is answered with 429 or 5xx is printed as a WARN with its URL and cause, and does not fail the
// run while it is rare (at most max(2, 0.5 % of the run's tile requests)) and the viewer did not report tiles failing; each run
// prints its tile traffic. Everything else fails (see `judge` in verify/lib/report.mjs). Nothing is retried or cached.
//
// Env: CHROME (the path of the Chromium or Chrome to run; unset, Playwright's own browser is used:
//      `npx playwright install chromium`), OUT (screenshots dir, default <tmp>/kart3d-verify),
//      BASE (a running dev server to check instead of the built demo),
//      W, H, DPR (viewport, default 1280x800 @1), VERIFY_ONLY and VERIFY_TIMEOUT (above).
//      Screenshots never go in the repository.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { OUT, STRICT } from './verify/lib/env.mjs';

// Three at a time, measured on a 12-core Apple silicon Mac: the frame rates, speeds and distances the checks read stayed close to
// what they are one at a time. Four at a time was little faster, and brought the checks of runs 6, 14 and 24 near their limits.
// Under DEMO_STRICT the checks poll from here instead of in the page, and three at a time made checks of runs 6, 14 and 24 fail on
// a busy machine: there the default is one.
const DEFAULT_JOBS = STRICT ? 1 : 3;

const dir = fileURLToPath(new URL('./verify/', import.meta.url));
const runs = readdirSync(dir)
  .filter((file) => /^\d\d-[\w-]+\.mjs$/.test(file))
  .sort()
  .map((file) => ({ file, number: Number(file.slice(0, 2)), name: file.slice(3, -4), alone: /^\/\/ Alone: (.+)$/m.exec(readFileSync(join(dir, file), 'utf8'))?.[1] }));

/** Ends with exit 2: nothing was run. */
function refuse(message) {
  console.error(`verify: ${message}\nusage: npm --prefix demo run verify -- [--list] [--jobs N] [run number or name ...]`);
  process.exit(2);
}

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { list: { type: 'boolean' }, jobs: { type: 'string' } } });
} catch (error) {
  refuse(error.message);
}
const jobs = Number(args.values.jobs ?? DEFAULT_JOBS);
if (!Number.isInteger(jobs) || jobs < 1) refuse(`--jobs takes a whole number from 1, not «${args.values.jobs}»`);
const timeout = Number(process.env.VERIFY_TIMEOUT || 900);
if (!(timeout > 0)) refuse(`VERIFY_TIMEOUT takes a number of seconds, not «${process.env.VERIFY_TIMEOUT}»`);

const asked = args.positionals.length > 0 ? args.positionals : process.env.VERIFY_ONLY ? [process.env.VERIFY_ONLY] : null;
const words = (asked ?? []).flatMap((a) => a.split(/[\s,]+/)).filter(Boolean);
const named = (word) => runs.find((r) => (/^\d+$/.test(word) ? r.number === Number(word) : word === r.name || word === r.file.slice(0, -4)));
const unknown = words.filter((word) => !named(word));
if (unknown.length > 0) refuse(`no run is called ${unknown.join(', ')} (--list prints them)`);
if (asked && words.length === 0) refuse('no run was named');
const selected = asked ? runs.filter((r) => words.some((word) => named(word) === r)) : runs;

if (args.values.list) {
  for (const r of selected) console.log(`${String(r.number).padStart(2)}  ${r.name}${r.alone ? `  (alone: ${r.alone})` : ''}`);
  process.exit(0);
}

// Ctrl-C (or SIGTERM): no more runs are started, those under way are told to stop (killed if they have not after 5 s), and the
// runner ends when they are gone.
const running = new Set();
let stopping = false;
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    const gone = [...running].map((child) => new Promise((done) => child.once('exit', done)));
    for (const child of running) child.kill(signal);
    setTimeout(() => running.forEach((child) => child.kill('SIGKILL')), 5000).unref();
    await Promise.all(gone);
    process.exit(code);
  });
}

/** One run in its own process. `live`: its lines are printed as they come, otherwise all together when it has ended. */
function execute(run, live) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [join(dir, 'lib', 'child.mjs'), join(dir, run.file)], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    running.add(child);
    const result = { run, checks: 0, failed: 0, warnings: 0, done: false, timedOut: false };
    const block = [];
    child.stdout.on('data', (chunk) => (live ? process.stdout.write(chunk) : block.push(chunk)));
    child.stderr.on('data', (chunk) => (live ? process.stderr.write(chunk) : block.push(chunk)));
    child.on('message', (message) => {
      if ('check' in message) {
        result.checks++;
        if (!message.check) result.failed++;
      }
      result.warnings += message.warnings ?? 0;
      result.done ||= !!message.done;
    });
    // SIGTERM lets Playwright close its browser; a run that does not go then is killed (the browser ends when its pipe closes).
    let kill;
    const limit = setTimeout(() => {
      result.timedOut = true;
      child.kill('SIGTERM');
      kill = setTimeout(() => child.kill('SIGKILL'), 10000);
    }, timeout * 1000);
    // Something the run left behind could hold its output open: that is not waited for.
    child.on('exit', () => setTimeout(() => (child.stdout.destroy(), child.stderr.destroy()), 5000).unref());
    child.on('close', (code, signal) => {
      clearTimeout(limit);
      clearTimeout(kill);
      running.delete(child);
      result.seconds = Math.round((Date.now() - started) / 1000);
      // Why the run did not come to its end as it should, if it did not.
      if (result.timedOut) result.broken = `TIMED OUT after ${timeout} s`;
      else if (code !== 0 || !result.done) result.broken = `CRASHED (${signal ?? `exit ${code}`})`;
      else if (result.checks === 0) result.broken = 'NO CHECKS RAN';
      if (stopping) return; // the runner is ending: this run is not reported, and nothing more is started
      if (!live) process.stdout.write(Buffer.concat(block));
      if (result.broken) console.log(`\nrun ${run.number} (${run.name}): ${result.broken}, after ${result.checks} check(s)`);
      resolve(result);
    });
  });
}

const began = Date.now();
const results = [];
const together = jobs > 1 ? selected.filter((r) => !r.alone) : [];
const queue = [...together];
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let run = queue.shift(); run; run = queue.shift()) results.push(await execute(run, false));
  }),
);
for (const run of selected.filter((r) => !together.includes(r))) results.push(await execute(run, true));

results.sort((a, b) => a.run.number - b.run.number);
const total = (key) => results.reduce((sum, r) => sum + r[key], 0);
const failures = total('failed');
const warnings = total('warnings');
const broken = results.filter((r) => r.broken);
console.log('\n== Summary ==');
for (const r of results) {
  const outcome = [r.broken, r.failed > 0 && `${r.failed} FAILED`].filter(Boolean).join(', ') || 'ok';
  console.log(`${String(r.run.number).padStart(2)}  ${r.run.name.padEnd(20)} ${String(r.checks).padStart(4)} checks ${String(r.seconds).padStart(5)} s  ${outcome}`);
}
console.log(`${total('checks')} checks in ${results.length} of ${runs.length} runs, ${jobs} at a time, ${Math.round((Date.now() - began) / 1000)} s`);
console.log(`\nscreenshots: ${OUT}`);
const warned = warnings > 0;
if (failures === 0 && broken.length === 0) {
  console.log(`ALL CHECKS PASSED${warned ? `, with ${warnings} WARNING(S): tile-host failures within the bound, listed above` : ''}`);
} else {
  const unfinished = broken.length > 0 ? `${failures > 0 ? ', and ' : ''}${broken.length} RUN(S) DID NOT FINISH` : '';
  console.log(`${failures > 0 ? `${failures} CHECK(S) FAILED` : ''}${unfinished}${warned ? `, and ${warnings} warning(s)` : ''}`);
  process.exitCode = 1;
}

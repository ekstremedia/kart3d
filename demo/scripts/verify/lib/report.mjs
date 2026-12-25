// PASS and FAIL lines, the warnings, and what a run's network and console errors mean (`judge`). The counts for the summary go
// to ../../verify.mjs, which started the run, as they are made: a run that crashes later has already reported them.
import { V, TILE_HOSTS } from './env.mjs';

export function check(name, ok, detail = '') {
  process.send?.({ check: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
export const isTileUrl = (url) => TILE_HOSTS.some((h) => (url ?? '').startsWith(h));
/** The tile URL a console error is about: the one Chrome gives as its source, or the one in a CORS message («Access to fetch at '<url>' ...»). */
const tileUrlOf = (e) => (isTileUrl(e.url) ? e.url : (e.text.match(/(?:at|from) '([^']+)'/g) ?? []).map((m) => m.slice(m.indexOf("'") + 1, -1)).find(isTileUrl));
/** How a tile request failed in transport: the network dropped it or the server answered with something the browser refused (a CORS-less error response). */
const TRANSPORT = /^net::ERR_(FAILED|HTTP2_\w+|CONNECTION_\w+)$/;
/** The share of a run's tile requests that may fail in transport, and still count as the tile server's trouble, not ours (never fewer than two). */
const TILE_FAILURE_SHARE = 0.005;

/**
 * What a run's errors mean. Hard failures, always: a page error, a console error that is not about a tile request, a failed or
 * 4xx (other than 429) request to any other host or to a tile host with a wrong URL, and the viewer itself saying `tiles_failed`.
 * A tile request to a tile host that failed in transport (ERR_FAILED, ERR_HTTP2_*, ERR_CONNECTION_*, a CORS-less error answer) or
 * that the server answered with 429 or 5xx is the tile server's trouble, not the viewer's: it is a WARN naming the URL and the cause,
 * and only while it is rare (at most max(2, 0.5 % of the run's tile requests), counted by URL) and the viewer did not report
 * tiles failing. More than that fails the run. Nothing is retried and nothing is cached: a failed tile stays failed.
 * `requests: false` leaves out the failed requests of other hosts (a run that blocks or delays a host on purpose).
 */
async function judge(page, log, { requests = true } = {}) {
  const hard = [...log.pageErrors, ...log.violations.map((v) => `Content-Security-Policy violation: ${v}`)];
  const failures = new Map(); // tile URL -> why
  const addFailure = (url, why) => { if (!failures.has(url)) failures.set(url, why); };
  const cause = (url, what) => [what, log.causes.get(url)].filter(Boolean).join(', ');
  for (const f of log.netFailures) {
    if (isTileUrl(f.url) && TRANSPORT.test(f.why)) addFailure(f.url, cause(f.url, f.why));
    else if (requests || isTileUrl(f.url)) hard.push(`FAILED ${f.why} ${f.url}`);
  }
  for (const f of log.httpFailures) {
    if (isTileUrl(f.url) && (f.status === 429 || f.status >= 500)) addFailure(f.url, `HTTP ${f.status}`);
    else if (requests || isTileUrl(f.url)) hard.push(`${f.status} ${f.url}`);
  }
  for (const e of log.errors) {
    const url = tileUrlOf(e);
    if (/ERR_ABORTED/.test(e.text) && log.aborted.has(e.url)) continue; // a request MapLibre cancelled
    if (!url) hard.push(e.url ? `${e.text} (${e.url})` : e.text);
    else if (failures.has(url)) continue; // the console line of a failure counted above
    else if (/net::ERR_(FAILED|HTTP2_\w+|CONNECTION_\w+)|Access-Control-Allow-Origin|status of (429|5\d\d)/.test(e.text)) addFailure(url, cause(url, /Access-Control/.test(e.text) ? 'console: CORS, no Access-Control-Allow-Origin' : `console: ${e.text}`));
    else hard.push(`${e.text} (${url})`);
  }
  const tileRequests = log.requests.filter(isTileUrl).length;
  const bound = Math.max(2, Math.floor(TILE_FAILURE_SHARE * tileRequests));
  const code = await page.evaluate(`${V}.getState().error?.code ?? null`).catch(() => null);
  const warn = [...failures].map(([url, why]) => `tile host failure: ${why}  ${url}`);
  if (code === 'tiles_failed') hard.push('the viewer itself reported tiles_failed');
  if (failures.size > bound) hard.push(`${failures.size} tile-host failures: more than the ${bound} that count as the tile server's trouble (0.5 % of ${tileRequests} tile requests, at least 2)`);
  const reasons = new Map();
  for (const why of failures.values()) reasons.set(why, (reasons.get(why) ?? 0) + 1);
  const summary = `tiles: ${tileRequests} requested, ${log.served} answered ok, ${log.aborted.size} cancelled, ${failures.size} failed${[...reasons].map(([why, n]) => `; ${n} x ${why}`).join('')}`;
  return { hard, warn, summary };
}

/** A check that the run had no errors that matter, with the run's tile traffic and any WARN lines (see `judge`) printed under it. */
export async function noErrors(name, page, log, options) {
  const { hard, warn, summary } = await judge(page, log, options);
  check(name, hard.length === 0, hard.slice(0, 3).join(' | '));
  console.log(`      ${summary}`);
  for (const w of warn) console.log(`WARN  ${w}`);
  if (hard.length === 0) process.send?.({ warnings: warn.length }); // over the bound they are part of the failure, not a warning
}

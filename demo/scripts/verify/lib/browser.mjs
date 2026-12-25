// A browser for a run: `launch` (with what is recorded of its network and console) and `startPage`.
import { chromium } from 'playwright-core';
import { CHROME, W, H, DPR, STRICT, isExample, WALK } from './env.mjs';
import { URL_ } from './server.mjs';
import { check } from './report.mjs';

/**
 * Under a policy without 'unsafe-eval', Playwright cannot poll in the page, neither a string expression nor a function (it passes
 * both to the page's own `eval`, which the policy refuses), but `page.evaluate` runs either through the debugger. This polls
 * from here, every 100 ms, the way `waitForFunction(predicate, arg, { timeout })` waits.
 */
async function pollExpression(page, predicate, arg, { timeout = 30000 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await (arg == null ? page.evaluate(predicate) : page.evaluate(predicate, arg))) return;
    if (Date.now() > end) throw new Error(`Timeout ${timeout}ms exceeded waiting for: ${String(predicate).slice(0, 120)}`);
    await new Promise((done) => setTimeout(done, 100));
  }
}

// `walk: false` leaves the example as it is (run 0).
export async function launch({ args = [], init, block = null, delay = null, size = { width: W, height: H }, dpr = DPR, mobile = false, strict = STRICT, walk = true } = {}) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', ...args] });
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: dpr, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  // Registered before any other route, so it is tried last: a run that blocks or delays the example gets the request first.
  if (walk) await ctx.route(isExample, (r) => r.fulfill({ path: WALK, contentType: 'application/gpx+xml' }));
  if (block) await ctx.route(block, (r) => r.abort());
  // `delay`: the requests that match are answered 6 s late, so what waits for them (the profile's heights) is still loading.
  if (delay) await ctx.route(delay, async (r) => { await new Promise((done) => setTimeout(done, 6000)); await r.continue().catch(() => {}); });
  const page = await ctx.newPage();
  // What a run saw on the network and in the console is recorded here; `judge` decides what it means (see below).
  const log = {
    errors: [], pageErrors: [], workers: [], requests: [], writes: [], aborted: new Set(),
    netFailures: [], httpFailures: [], served: 0,
    /**
     * Content-Security-Policy violations (a strict run only), `<directive> <blocked address>`: the page's own, from the event on
     * `document`, and a worker's, from a listener that is put inside each worker as soon as Playwright reports it (a worker's
     * violations do not reach the page, and Playwright does not forward a worker's log entries). A violation in the first moments of
     * a worker, before the listener is in, is not seen this way: what it blocks is a request, and a blocked request is a failure `judge` fails on.
     */
    violations: [],
    /** The Referer of every request, as the browser sent it (a strict run only): [{ url, referer }], `referer` is null when there was none. */
    referers: [],
    /** The requests whose headers could not be read (a strict run only), by URL: a request the browser cancelled has none to read. */
    unread: [],
    /** Chrome's own account of why a request failed (Network.loadingFailed), by URL: the blocked reason and the CORS error. */
    causes: new Map(),
  };
  page.on('console', (m) => {
    // What the listener inside a worker says (see `log.violations`).
    if (m.text().startsWith(WORKER_VIOLATION)) log.violations.push(`${m.text().slice(WORKER_VIOLATION.length)} (in a worker)`);
    else if (m.type() === 'error') log.errors.push({ text: m.text(), url: m.location().url });
  });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('worker', (w) => log.workers.push(w.url()));
  page.on('request', (r) => {
    log.requests.push(r.url());
    if (r.method() !== 'GET' && r.method() !== 'HEAD' && r.method() !== 'OPTIONS') log.writes.push(`${r.method()} ${r.url()}`);
    if (r.postData()) log.writes.push(`body ${r.url()}`);
  });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    // MapLibre cancels tile requests that the camera has moved away from: Chrome logs them, but they are not errors.
    if (why === 'net::ERR_ABORTED') log.aborted.add(r.url());
    else log.netFailures.push({ url: r.url(), why });
  });
  page.on('response', (r) => {
    if (r.status() >= 400) log.httpFailures.push({ status: r.status(), url: r.url() });
    else log.served++;
  });
  // The reason Chrome gives for a failed request (a CORS error says more than net::ERR_FAILED does).
  const cdp = await ctx.newCDPSession(page);
  const urls = new Map();
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFailed', (e) => {
    const url = urls.get(e.requestId);
    if (url && !e.canceled) log.causes.set(url, [e.blockedReason && `blocked: ${e.blockedReason}`, e.corsErrorStatus && `CORS: ${e.corsErrorStatus.corsError}`].filter(Boolean).join(', '));
  });
  await cdp.send('Network.enable');
  if (strict) {
    // The context's request event includes the requests of workers; the headers are read from the browser's own account of them.
    const pending = new Set();
    ctx.on('request', (r) => {
      const read = r.allHeaders().then((h) => log.referers.push({ url: r.url(), referer: h.referer || null }), () => log.unread.push(r.url()));
      pending.add(read);
      read.finally(() => pending.delete(read));
    });
    log.headersRead = () => Promise.all([...pending]);
    await page.exposeFunction('__kart3dViolation', (v) => log.violations.push(v));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.__kart3dViolation(`${e.effectiveDirective} ${e.blockedURI}`)));
    // A worker's violation is an event on the worker's own global scope; it tells the page by a console error with a marker.
    page.on('worker', (w) => w.evaluate((marker) => self.addEventListener('securitypolicyviolation', (e) => console.error(`${marker}${e.effectiveDirective} ${e.blockedURI}`)), WORKER_VIOLATION).catch(() => {}));
    page.waitForFunction = (predicate, arg, options) => pollExpression(page, predicate, arg, options);
    // Closing the context is where a strict run says what it saw: no violation anywhere in it, in the page or in a worker, whichever
    // check looked at the run, and no request whose headers could not be read (but one the browser cancelled, which has none).
    const number = ++strictContexts;
    const close = browser.close.bind(browser);
    browser.close = async () => {
      await log.headersRead().catch(() => {});
      const unread = log.unread.filter((u) => !log.aborted.has(u) && !log.netFailures.some((f) => f.url === u));
      check(`strict, context ${number} (${size.width} x ${size.height}): no Content-Security-Policy violation, in the page or in a worker, and the headers of every request that was not cancelled were read`, log.violations.length === 0 && unread.length === 0, JSON.stringify({ violations: log.violations.slice(0, 3), unread: unread.slice(0, 3), requests: log.requests.length }));
      await close();
    };
  }
  if (init) await page.addInitScript(init);
  return { browser, page, log };
}
/** For `.catch`: a wait that ran out of time gives `value` (the check after it says what that means); any other error is thrown again. */
export const onTimeout = (value) => (error) => {
  if (/Timeout \d+ms exceeded/.test(String(error?.message))) return value;
  throw error;
};
const WORKER_VIOLATION = '__kart3d_csp ';
let strictContexts = 0;

export const startPage = async (opts = {}, url = URL_) => {
  const r = await launch(opts);
  await r.page.goto(url, { waitUntil: 'domcontentloaded' });
  await r.page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  return r;
};

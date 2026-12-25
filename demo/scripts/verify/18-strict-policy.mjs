// Run 18: a strict policy and no referrer: the demo served with the smallest Content-Security-Policy that lets it run (a strict
// server of its own, see demo/vite.config.ts and docs/hosting.md) and `<meta name="referrer" content="no-referrer">`: the page
// plays, changes basemap, mode and theme, opens the help and parses a big file in a worker with no violation; every request
// goes to the page or a tile host; no tile request carries a Referer (the page's own and the profile sampler's); what a fetch
// made inside MapLibre's worker carries with and without a Referrer-Policy header on the worker script; and what the tile
// requests carry when the meta is missing (the whole address then goes to the page's own origin and the origin to the tile
// hosts), the header in its place, and a looser policy of the page's own; the server-rendered container's style attribute under
// style-src 'self'; the policy's header on every kind of file.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { demoDir, V } from './lib/env.mjs';
import { check, isTileUrl, noErrors } from './lib/report.mjs';
import { launch, startPage } from './lib/browser.mjs';
import { settle, toggleMode, chooseBasemap, dropFile, waitNewRoute } from './lib/page.mjs';
import { BIG_POINTS, generateGpx } from './lib/gpx.mjs';
import { sleep, readyWithRoute } from './lib/flyover.mjs';
import { STRICT_URL, STRICT_ORIGIN, countFetches, tilesIn, tileRequestsOf, allTilesRead, tileCounts, probeFromWorker } from './lib/strict.mjs';

// ------------------------------------------------------------------------------------------- run 18
console.log('\n== 18. A strict policy and no referrer: nothing refused, nothing sent but tile requests, and none of them carries a Referer ==');
{
  // The strict server serves demo/dist, whatever BASE says about the server of the other runs: it must be the build of what is on disk now.
  const newest = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((t, e) => Math.max(t, statSync(join(e.parentPath ?? e.path, e.name)).mtimeMs), 0);
  const built = statSync(join(demoDir, 'dist', 'index.html')).mtimeMs;
  const sources = Math.max(newest(join(demoDir, 'src')), statSync(join(demoDir, 'index.html')).mtimeMs, newest(join(demoDir, '..', 'dist')));
  check('strict server: demo/dist is newer than the demo\'s sources and the library\'s dist (npm run build, then npm --prefix demo run build)', built >= sources, `${new Date(built).toISOString()} against ${new Date(sources).toISOString()}`);
}
{
  // The server first: the header on the page and on the script, no inline script, the meta.
  const response = await fetch(STRICT_URL);
  const html = await response.text();
  const policy = response.headers.get('content-security-policy') ?? '';
  const directive = (name) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';
  const script = html.match(/<script[^>]*\bsrc="([^"]+)"/)?.[1];
  const scriptPolicy = script ? ((await fetch(new URL(script, STRICT_URL))).headers.get('content-security-policy') ?? '') : '';
  check('strict server: the page and its script come with a Content-Security-Policy whose script-src is \'self\' alone', directive('script-src') === "script-src 'self'" && scriptPolicy === policy && !/unsafe-eval/.test(policy), policy);
  // And every other kind of file the demo is made of: a lazy script chunk, a stylesheet, MapLibre's worker, the GPX worker, the example route; a HEAD and the base without its slash.
  const assets = readdirSync(join(demoDir, 'dist', 'assets'));
  const sample = Object.fromEntries([['chunk', /^route-.*\.js$/], ['stylesheet', /\.css$/], ['MapLibre worker', /^maplibre-gl-worker-.*\.mjs$/], ['GPX worker', /^gpxWorker-.*\.js$/], ['example route', /\.gpx$/]].map(([kind, re]) => [kind, assets.find((a) => re.test(a))]));
  const policies = {};
  for (const [kind, file] of Object.entries(sample)) policies[kind] = file ? (await fetch(new URL(`assets/${file}`, STRICT_URL))).headers.get('content-security-policy') : 'no such file in dist/assets';
  policies.HEAD = (await fetch(STRICT_URL, { method: 'HEAD' })).headers.get('content-security-policy');
  policies['base without a slash'] = (await fetch(STRICT_URL.replace(/\/$/, ''))).headers.get('content-security-policy');
  const bare = await (await fetch(STRICT_URL.replace(/\/$/, ''))).text();
  check('strict server: the same header is on a script chunk, a stylesheet, MapLibre\'s worker, the GPX worker, the example route, a HEAD request and the base without its slash, and that last one has the meta too', Object.values(policies).every((p) => p === policy) && /<meta name="referrer" content="no-referrer"/.test(bare), JSON.stringify(Object.fromEntries(Object.entries(policies).map(([k, p]) => [k, p === policy]))));
  check('strict server: the page has <meta name="referrer" content="no-referrer"> and no inline script', /<meta name="referrer" content="no-referrer"/.test(html) && !/<script(?![^>]*\bsrc=)[^>]*>/.test(html), `${html.length} bytes`);
  check('strict server: connect-src allows the two tile hosts and the page itself, and nothing else', directive('connect-src') === "connect-src 'self' https://cache.kartverket.no https://tiles.mapterhorn.com", directive('connect-src'));
}
{
  // The token in the address: it must not reach any host, whatever else is true.
  const { browser, page, log } = await startPage({ strict: true, init: countFetches }, `${STRICT_URL}?token=SECRET123`);
  await readyWithRoute(page);
  check('strict: the policy and the meta are what the page runs under (the meta is in the document, the header was read for it)', await page.evaluate(() => document.querySelector('meta[name="referrer"]')?.content === 'no-referrer'));
  await page.evaluate(`${V}.setSpeed(2); ${V}.play()`);
  await sleep(page, 2500);
  await chooseBasemap(page, 'toporaster');
  await settle(page).catch(() => {});
  await toggleMode(page);
  await settle(page).catch(() => {});
  await toggleMode(page);
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.getByRole('button', { name: 'Hjelp', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.evaluate(`${V}.pause()`);
  await settle(page).catch(() => {});
  // A file over 2 MiB goes to the GPX worker, which the policy must also let start.
  await dropFile(page, 'big.gpx', generateGpx(BIG_POINTS));
  await waitNewRoute(page);
  await settle(page).catch(() => {});
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  await log.headersRead();
  const tiles = tilesIn(log);
  const fetches = await page.evaluate(() => window.__fetches);
  const tileFetches = fetches.filter((f) => isTileUrl(f.url));
  check('strict: the viewer opened, played, changed basemap, mode and theme, opened the help and parsed a big file in a worker, and the page reported no violation', log.violations.length === 0 && (await page.getByRole('button', { name: 'Hjelp', exact: true }).count()) === 1 && /maplibre-gl-worker/.test(log.workers.join(' ')) && /gpxWorker/.test(log.workers.join(' ')), JSON.stringify({ violations: log.violations, workers: log.workers.map((w) => w.split('/').pop()) }));
  check('strict: no console message about a policy, and no page error', !log.errors.some((e) => /Content Security Policy/i.test(e.text)) && log.pageErrors.length === 0, JSON.stringify([...log.errors.map((e) => e.text.slice(0, 120)), ...log.pageErrors]));
  const hosts = new Set(log.requests.filter((u) => /^https?:/.test(u)).map((u) => new URL(u).origin));
  check('strict: every request went to the page\'s own origin or to one of the two tile hosts', [...hosts].every((h) => h === STRICT_ORIGIN || isTileUrl(`${h}/`)), [...hosts].join(' '));
  check('strict: tile requests were made (basemap and elevation), more than a hundred', tiles.length > 100 && tiles.some((r) => r.url.includes('mapterhorn')) && tiles.some((r) => r.url.includes('kartverket')), tileCounts(tiles));
  check('strict, the page with the no-referrer meta: no tile request carries a Referer, and every tile request was counted (the Referer of each was read, but for the ones the browser cancelled)', tiles.every((r) => r.referer === null) && allTilesRead(log), `${tiles.length} tile requests read of ${tileRequestsOf(log).length} (${tileCounts(tiles)}); with a Referer: ${tiles.filter((r) => r.referer).length}; cancelled, no headers: ${log.unread.length}`);
  check('strict, with the meta: no request at all, to any host, carries a Referer', log.referers.length > 0 && log.referers.every((r) => r.referer === null), `${log.referers.length} requests read; with a Referer: ${log.referers.filter((r) => r.referer).length}`);
  check('strict: every tile request was made by the page\'s own thread, none by MapLibre\'s worker (the Referer rule of a worker is not the page\'s, see below)', tileFetches.length === log.requests.filter(isTileUrl).length, `${tileFetches.length} fetches, ${log.requests.filter(isTileUrl).length} requests`);
  check('strict: the token in the address (?token=SECRET123) was never sent anywhere, in a Referer or in any other request', log.referers.every((r) => !(r.referer ?? '').includes('SECRET123') && (r.url.startsWith(STRICT_ORIGIN) || !r.url.includes('SECRET123'))), `${log.referers.length} requests read`);
  // What a worker does. MapLibre's own worker is the one a viewer starts; a request made in it follows the policy of the worker's script, not the page's.
  const plain = await probeFromWorker(page, log, 'worker-under-meta');
  check('strict: a fetch made inside MapLibre\'s worker, whatever the page\'s meta says, carries the page\'s origin and nothing more as Referer (the worker has its own referrer policy)', plain.found && plain.seen && plain.referer === `${STRICT_ORIGIN}/`, JSON.stringify(plain));
  check('strict: the token is not in that one either', !(plain.referer ?? '').includes('SECRET123'));
  // The listener inside the worker works: a fetch made there to a host the policy does not allow is reported (and taken out again, so that it is not counted against the page).
  const before = log.violations.length;
  const refused = await page.workers().find((w) => /maplibre-gl-worker/.test(w.url()))?.evaluate((u) => fetch(u).then(() => 'answered', () => 'refused'), 'https://example.invalid/not-allowed').catch((e) => String(e));
  await sleep(page, 300);
  const reported = log.violations.splice(before);
  check('strict: a violation inside MapLibre\'s worker is seen (a fetch there to a host outside connect-src is refused and reported as a connect-src violation of the worker)', refused === 'refused' && reported.length === 1 && /^connect-src https:\/\/example\.invalid\/not-allowed \(in a worker\)$/.test(reported[0]), JSON.stringify({ refused, reported }));
  log.errors.splice(0, log.errors.length, ...log.errors.filter((e) => !/example\.invalid/.test(e.text + e.url)));
  await noErrors('strict: no console errors, no page errors, no failed request but the tile hosts\'', page, log);
  await browser.close();
}
{
  // A host that serves its worker script with Referrer-Policy: no-referrer is covered in the worker too.
  const { browser, page, log } = await launch({ strict: true });
  await page.context().route('**/maplibre-gl-worker-*.mjs', async (route) => {
    const upstream = await route.fetch();
    await route.fulfill({ response: upstream, headers: { ...upstream.headers(), 'referrer-policy': 'no-referrer' } });
  });
  await page.goto(`${STRICT_URL}?token=SECRET123`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await readyWithRoute(page);
  const covered = await probeFromWorker(page, log, 'worker-with-header');
  check('strict: with the worker script served with Referrer-Policy: no-referrer, a fetch made inside MapLibre\'s worker carries no Referer', covered.found && covered.seen && covered.referer === null, JSON.stringify(covered));
  await browser.close();
}
{
  // Without the meta (a host that forgot it): kart3d sends the browser's default, the page's origin and not its path, query or token.
  const { browser, page, log } = await launch({ strict: true });
  const pathname = new URL(STRICT_URL).pathname;
  await page.context().route((url) => url.pathname === pathname, async (route) => {
    const upstream = await route.fetch();
    await route.fulfill({ response: upstream, body: (await upstream.text()).replace(/<meta name="referrer"[^>]*>/, '') });
  });
  await page.goto(`${STRICT_URL}?token=SECRET123`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await readyWithRoute(page);
  await log.headersRead();
  const tiles = tilesIn(log);
  check('strict, a page without the meta: the tile requests carry the page\'s origin as Referer (the browser\'s default policy), never its path or the token', !(await page.evaluate(() => !!document.querySelector('meta[name="referrer"]'))) && tiles.length > 20 && tiles.every((r) => r.referer === `${STRICT_ORIGIN}/`) && allTilesRead(log), `${tiles.length} tile requests, Referers: ${[...new Set(tiles.map((r) => r.referer))].join(' ')}`);
  // The default policy sends the whole address to the page's OWN origin: so a token in the address reaches the host's own server (its logs) in the requests the page makes there.
  const leaks = log.referers.filter((r) => (r.referer ?? '').includes('SECRET123'));
  check('strict, a page without the meta: the requests to the page\'s own origin (script chunks, the workers\' files, the example route) carry the whole address, token included, and no request to another host does', leaks.length > 0 && leaks.every((r) => r.url.startsWith(STRICT_ORIGIN)) && log.referers.filter((r) => !r.url.startsWith(STRICT_ORIGIN)).every((r) => !(r.referer ?? '').includes('SECRET123')), `${leaks.length} requests to the page's origin carried it, for example ${[...new Set(leaks.map((r) => new URL(r.url).pathname.split('/').pop()))].slice(0, 4).join(', ')}`);
  await browser.close();
}
// The same page, served another way: what a host does instead of the meta, and what it does if it loosens the policy.
const asServed = async (page, { meta = '', headers = {} } = {}) => {
  const pathname = new URL(STRICT_URL).pathname;
  await page.context().route((url) => url.pathname === pathname, async (route) => {
    const upstream = await route.fetch();
    await route.fulfill({ response: upstream, headers: { ...upstream.headers(), ...headers }, body: (await upstream.text()).replace(/<meta name="referrer"[^>]*>/, meta) });
  });
  await page.goto(`${STRICT_URL}?token=SECRET123`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
};
{
  // The header instead of the meta: Referrer-Policy: no-referrer on the page, no meta in it.
  const { browser, page, log } = await launch({ strict: true });
  await asServed(page, { headers: { 'referrer-policy': 'no-referrer' } });
  await readyWithRoute(page);
  await log.headersRead();
  const tiles = tilesIn(log);
  check('strict, a page with the Referrer-Policy: no-referrer HEADER and no meta: no request at all carries a Referer', !(await page.evaluate(() => !!document.querySelector('meta[name="referrer"]'))) && tiles.length > 20 && log.referers.every((r) => r.referer === null) && allTilesRead(log), `${tiles.length} tile requests, ${log.referers.length} requests read, with a Referer: ${log.referers.filter((r) => r.referer).length}`);
  // The page's header does not reach a fetch made inside MapLibre's worker either: only the header of the worker's own script does.
  const inWorker = await probeFromWorker(page, log, 'worker-under-page-header');
  check('strict, with the HEADER on the page: a fetch made inside MapLibre\'s worker still carries the page\'s origin (the worker\'s policy is the one on its own script)', inWorker.found && inWorker.seen && inWorker.referer === `${STRICT_ORIGIN}/`, JSON.stringify(inWorker));
  await browser.close();
}
{
  // A host that sets a looser policy of its own gets what that says: kart3d does not override it.
  const { browser, page, log } = await launch({ strict: true });
  await asServed(page, { meta: '<meta name="referrer" content="unsafe-url" />' });
  await readyWithRoute(page);
  await log.headersRead();
  const tiles = tilesIn(log);
  check('strict, a page whose own policy is unsafe-url: the tile requests carry the whole address, token included (kart3d does not override the page\'s policy)', tiles.length > 20 && tiles.every((r) => (r.referer ?? '').includes('token=SECRET123')), `${tiles.length} tile requests, Referer of the first: ${tiles[0]?.referer}`);
  await browser.close();
}
{
  // The server-rendered container: a `style` attribute that is part of the parsed page is refused under style-src 'self'; the same style set from script is not.
  const { browser, page, log } = await launch({ strict: true });
  const policy = (await fetch(STRICT_URL)).headers.get('content-security-policy');
  await page.context().route(`${STRICT_ORIGIN}/ssr.html`, (route) => route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': policy }, body: '<!doctype html><meta charset="utf-8"><div id="a" class="kart3d-viewer" style="width:100%;height:300px"></div>' }));
  await page.goto(`${STRICT_ORIGIN}/ssr.html`, { waitUntil: 'load' });
  await page.evaluate(() => { const d = document.createElement('div'); d.style.width = '100%'; d.style.setProperty('--x', '1'); document.body.append(d); });
  await sleep(page, 300);
  const reported = log.violations.splice(0);
  check('strict, style-src \'self\': a style attribute in the server-rendered page is refused (style-src-attr), and styles set from script (element.style) are not', reported.length === 1 && /^style-src-attr /.test(reported[0]), JSON.stringify(reported));
  await browser.close();
}

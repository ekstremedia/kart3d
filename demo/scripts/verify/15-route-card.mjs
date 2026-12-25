// Run 15: the route card: the example's title and distance, a route with totals, a long title, setRoute(null), the theme,
// English words and numbers, and nothing time-shaped anywhere in the interface for a route with times, a duration and a start.
import { join } from 'node:path';
import { OUT, V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch, startPage } from './lib/browser.mjs';
import { waitState, settle } from './lib/page.mjs';
import { layoutProbe } from './lib/probes.mjs';
import { routeUnderShell } from './lib/shell.mjs';
import { cardFigures, timeShapedIn } from './lib/card.mjs';

// ------------------------------------------------------------------------------------------- run 15
console.log('\n== 15. The route card: the title and the host\'s totals, numbers the way the language writes them, nothing time-shaped ==');
const cardOf = (page) => page.getByRole('group', { name: 'Rute', exact: true });
// A route the host built: the example's line, a title, totals and every time-shaped field there is.
const hostRoute = (title) =>
  `(() => { const r = window.__exampleRoute ?? ${V}.getRoute(); return { ...r, title: ${JSON.stringify(title)}, startedAt: '2026-07-14T08:15:30.000Z', stats: { distance_m: 12345, ascent_m: 172.6, descent_m: 140, max_alt_m: 1234, duration_s: 5423 }, segments: r.segments.map((s) => ({ ...s, times: s.coords.map((_, i) => 1752480930000 + i * 1000) })) }; })()`;
const LUMA = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
for (const { name, size, mobile, dpr } of [
  { name: '360 x 640', size: { width: 360, height: 640 }, mobile: true, dpr: 3 },
  { name: '1280 x 800', size: { width: 1280, height: 800 }, mobile: false, dpr: 1 },
]) {
  const tag = `route card at ${name}`;
  const { browser, page, log } = await launch({ size, mobile, dpr });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});

  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 45000 }); // the card's height figures come from it
  await page.waitForFunction(`document.querySelectorAll('.kart3d-card-stat').length === 4`, null, { timeout: 10000 });
  await page.evaluate(`window.__exampleRoute = ${V}.getRoute()`); // the base of the routes below, which survives setRoute(null)
  // The example: a title and no totals, so the distance is the one along the route, and the three height figures are the elevation profile's.
  const example = await page.evaluate(() => ({ title: document.querySelector('.kart3d-card-title')?.textContent, titleAttr: document.querySelector('.kart3d-card-title')?.title }));
  const exampleFigures = await cardFigures(page);
  check(`${tag}: the example route (a title, no totals) shows its title, its own distance written with a comma, and ascent, descent and highest point from the profile`, (await cardOf(page).isVisible()) && example.title === 'Synthetic walk 5 km' && example.titleAttr === example.title && exampleFigures.map((f) => f[0]).join() === 'Distanse,Stigning,Nedstigning,Høyeste punkt' && /^\d,\d km$/.test(exampleFigures[0][1]) && exampleFigures.slice(1).every((f) => /^\d+ m$/.test(f[1])), JSON.stringify({ ...example, exampleFigures }));
  const opened = await layoutProbe(page);
  check(`${tag}: the card is beside the rail, and nothing overlaps (the rail, the card, the status line when it is shown, the dock, the credits)`, !!opened.rects.card && !!opened.rects.rail && opened.rects.card.r <= opened.rects.rail.x + 0.5 && opened.overlaps.length === 0 && opened.outside.length === 0, JSON.stringify({ rects: opened.rects, overlaps: opened.overlaps, outside: opened.outside }));
  check(`${tag}: the example's times and start (in its GPX) are nowhere in the interface`, (await timeShapedIn(page)).length === 0, JSON.stringify((await timeShapedIn(page)).slice(0, 3)));
  const openingRoute = await routeUnderShell(page);
  check(`${tag}: the opening view keeps the whole route clear of the card, the rail, the dock and the credits (every vertex)`, openingRoute.bad === 0, JSON.stringify(openingRoute));

  // A long title: one line, cut, whole in the tooltip and in the page's text.
  const LONG = 'Fra hytta over fjellet og ned til sjøen langs den gamle stien og tilbake igjen over de tre toppene, en lang tittel som må kuttes';
  await page.evaluate(`${V}.setRoute(${hostRoute(LONG)})`);
  await settle(page).catch(() => {});
  const long = await page.evaluate(() => { const t = document.querySelector('.kart3d-card-title'); return { cut: t.scrollWidth > t.clientWidth, oneLine: t.getBoundingClientRect().height < 30, text: t.textContent, tip: t.title }; });
  const longProbe = await layoutProbe(page);
  check(`${tag}: a long title is cut with an ellipsis on one line, whole in its tooltip and in the text a screen reader reads, and the card and the rail still overlap nothing`, long.cut && long.oneLine && long.text === LONG && long.tip === LONG && longProbe.overlaps.length === 0 && longProbe.outside.length === 0, JSON.stringify({ cut: long.cut, oneLine: long.oneLine, overlaps: longProbe.overlaps, outside: longProbe.outside, card: longProbe.rects.card }));

  // A route with every total, and the times, the duration and the start a host might leave in by mistake.
  await page.evaluate(`${V}.setRoute(${hostRoute('Rundtur til toppen')})`);
  await settle(page).catch(() => {});
  const full = await cardFigures(page);
  check(`${tag}: a route with totals shows distance, ascent, descent and highest point as supplied (whole metres, whole km from 10), and no duration`, JSON.stringify(full) === JSON.stringify([['Distanse', '12 km'], ['Stigning', '173 m'], ['Nedstigning', '140 m'], ['Høyeste punkt', '1234 m']]), JSON.stringify(full));
  const timeShaped = await timeShapedIn(page);
  check(`${tag}: a route with times, a duration (5423 s) and a start has none of them in any text, title, label or attribute of the interface`, timeShaped.length === 0, JSON.stringify(timeShaped.slice(0, 3)));
  const fullProbe = await layoutProbe(page);
  const fullRoute = await routeUnderShell(page);
  check(`${tag}: the card with four figures overlaps nothing, stays inside the viewer, beside the rail${mobile ? ', and wraps its figures to a second row when it must' : ''}, and a new route fits clear of it (every vertex)`, fullProbe.overlaps.length === 0 && fullProbe.outside.length === 0 && fullRoute.bad === 0 && fullProbe.rects.card.r <= fullProbe.rects.rail.x + 0.5, JSON.stringify({ overlaps: fullProbe.overlaps, outside: fullProbe.outside, card: fullProbe.rects.card, rail: fullProbe.rects.rail, route: fullRoute }));
  await page.screenshot({ path: join(OUT, `20-card-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });

  // setRoute(null) takes the card away; a route brings it back.
  await page.evaluate(`${V}.setRoute(null)`);
  await page.waitForTimeout(100);
  check(`${tag}: setRoute(null) removes the card`, (await cardOf(page).count()) === 0 && (await page.locator('.kart3d-card-title, .kart3d-card-stat').count()) === 0);
  await page.evaluate(`${V}.setRoute(${hostRoute('Tilbake')})`);
  await settle(page).catch(() => {});
  check(`${tag}: a route brings the card back with the new title`, (await cardOf(page).count()) === 1 && (await page.locator('.kart3d-card-title').textContent()) === 'Tilbake');

  // The card reads in both themes: dark text on a light card, light text on a dark one.
  const light = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.kart3d-card-title')); return { color: c.color, bg: getComputedStyle(document.querySelector('.kart3d-card')).backgroundColor }; });
  await page.evaluate(`${V}.setTheme('dark')`);
  await page.waitForTimeout(150);
  const dark = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.kart3d-card-title')); return { color: c.color, bg: getComputedStyle(document.querySelector('.kart3d-card')).backgroundColor }; });
  check(`${tag}: the card follows the theme: dark text on a light card, light text on a dark one`, LUMA(light.color) < 100 && LUMA(light.bg) > 200 && LUMA(dark.color) > 180 && LUMA(dark.bg) < 80, JSON.stringify({ light, dark }));
  await page.screenshot({ path: join(OUT, `21-card-dark-${name.replace(/[^0-9a-z]+/gi, '-')}.png`) });
  await noErrors(`${tag}: no page errors, no console errors`, page, log, { requests: false });
  await browser.close();
}
{
  // The status line beside the card at 360 px: the terrain host is blocked, so the longest status text («Terrenget er utilgjengelig …»)
  // stays on show under the card, whether the card has a title and one figure or a long title and four figures in two rows.
  const { browser, page, log } = await startPage({ size: { width: 360, height: 640 }, dpr: 3, mobile: true, block: '**://tiles.mapterhorn.com/**' });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await waitState(page, (s) => s.terrain === 'unavailable', 45000).catch(() => {});
  const statusBelow = (probe) => !!probe.rects.status && !!probe.rects.card && probe.rects.status.y >= probe.rects.card.b - 0.5 && probe.rects.status.b <= 640 && probe.rects.status.x >= 0 && probe.rects.status.r <= 360 && probe.overlaps.length === 0 && probe.outside.length === 0;
  const small = await layoutProbe(page);
  check('route card at 360 x 640 with the status line: the status line is on screen under the card (a title and one figure), and nothing overlaps', statusBelow(small), JSON.stringify({ status: small.rects.status, card: small.rects.card, overlaps: small.overlaps, outside: small.outside }));
  await page.evaluate(`${V}.setRoute(${hostRoute('Fra hytta over fjellet og ned til sjøen langs den gamle stien og tilbake igjen over de tre toppene')})`);
  await settle(page).catch(() => {});
  const tall = await layoutProbe(page);
  const routeWithStatus = await routeUnderShell(page);
  check('route card at 360 x 640 with the status line: with a long title and four figures (two rows) the status line is still on screen under the card, nothing overlaps, and the route is clear of the card', statusBelow(tall) && !!tall.rects.card && tall.rects.card.h > small.rects.card.h + 10 && routeWithStatus.bad === 0, JSON.stringify({ status: tall.rects.status, card: tall.rects.card, overlaps: tall.overlaps, outside: tall.outside, route: routeWithStatus }));
  await page.screenshot({ path: join(OUT, '22-card-status-360x640.png') });
  // The blocked host's requests fail on purpose, so only page errors are judged here (as in the other blocked-host runs).
  check('route card at 360 x 640 with the status line: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}
{
  // The language is the host's: a viewer given English words and writes «5.0 km» with a point.
  const { browser, page, log } = await launch({ size: { width: 390, height: 844 }, mobile: true, dpr: 3 });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  const english = await page.evaluate(async () => {
    const host = document.createElement('div');
    host.id = 'english-host';
    host.style.cssText = 'position:fixed;left:0;top:0;width:390px;height:560px;z-index:1000';
    document.body.append(host);
    const route = { ...window.kart3dDemo.viewer.getRoute(), title: 'Round trip', stats: { distance_m: 5000, ascent_m: 80 } };
    const strings = { decimalSeparator: '.', routeCardLabel: 'Route', statDistance: 'Distance', statAscent: 'Ascent', play: 'Play' };
    const v = window.kart3dDemo.createRouteViewer(host, { route, strings });
    const until = performance.now() + 45000; // the two figures the host left out come from the profile: wait for the terrain's
    while (host.querySelectorAll('.kart3d-card-stat').length < 4 && performance.now() < until) await new Promise((done) => setTimeout(done, 100));
    const figures = [...host.querySelectorAll('.kart3d-card-stat')].map((li) => [li.querySelector('.kart3d-card-label').textContent, li.querySelector('.kart3d-card-value').textContent]);
    const group = host.querySelector('.kart3d-card')?.getAttribute('aria-label');
    const readout = host.querySelector('.kart3d-readout')?.textContent;
    v.destroy();
    host.remove();
    return { figures, group, readout };
  });
  check('route card in English: the words are the host\'s, the figures it gave are shown as given (the profile\'s fill in only the two it left out), and the numbers use a point («5.0 km», and «0.0 / 5.0 km» in the dock)', JSON.stringify(english.figures.slice(0, 2)) === JSON.stringify([['Distance', '5.0 km'], ['Ascent', '80 m']]) && english.figures.length === 4 && english.figures.slice(2).every((f) => /^\d+ m$/.test(f[1])) && english.group === 'Route' && /^\d\.\d \/ \d\.\d km$/.test(english.readout ?? ''), JSON.stringify(english));
  await noErrors('route card in English: no page errors, no console errors', page, log, { requests: false });
  await browser.close();
}

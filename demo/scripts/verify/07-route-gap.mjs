// Run 7: a gap in the route is a cut.
import { V, MAP } from './lib/env.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { settle } from './lib/page.mjs';
import { flyoverOf, readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 7
console.log('\n== 7. A gap in the route is a cut, never a flight across it ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  // Two straight stretches 1.7 km and 2.2 km, 5 km apart, with no height at any point (so the profile reads the terrain).
  const A = { lon: 10.15, lat0: 59.28, lat1: 59.295 }, B = { lon: 10.23, lat0: 59.335, lat1: 59.355 };
  await page.evaluate(({ A, B }) => {
    const line = (lon, a, b) => Array.from({ length: 41 }, (_, i) => [lon, a + ((b - a) * i) / 40, null]);
    window.kart3dDemo.viewer.setRoute({ version: 1, title: 'Two segments', segments: [{ coords: line(A.lon, A.lat0, A.lat1) }, { coords: line(B.lon, B.lat0, B.lat1) }] });
    window.__cuts = []; window.__samples = []; window.__fade = 0; window.__states = [];
    window.kart3dDemo.viewer.on('cut', (c) => window.__cuts.push(c));
    window.kart3dDemo.viewer.on('progress', (p) => { if (p.position) window.__samples.push(p.position); });
    window.kart3dDemo.viewer.on('state', (s) => window.__states.push(s.flyover));
    setInterval(() => { if (document.querySelector('.kart3d-fade.kart3d-fading')) window.__fade++; }, 25);
  }, { A, B });
  await settle(page).catch(() => {});
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 });
  const prof = await page.evaluate(`(() => { const d = ${V}.getProfile().data; return { source: d.source, breaks: d.heights_m.filter((h) => h === null).length, length: d.length_m }; })()`);
  check('the profile has a break at the gap (one segment ends, the next begins) and its heights come from the terrain', prof.breaks === 1 && prof.source === 'terrain', JSON.stringify(prof));
  const flyLen = (await flyoverOf(page)).length_m;
  check('the route length is the two stretches added: the gap has no length', Math.abs(flyLen - (1668 + 2224)) < 40, `${flyLen.toFixed(0)} m`);
  await page.evaluate(`${V}.setSpeed(8); ${V}.play()`);
  await page.waitForFunction(`${V}.getFlyover().ended`, null, { timeout: 40000 });
  const r = await page.evaluate(() => ({ cuts: window.__cuts, samples: window.__samples, fade: window.__fade, flyover: window.kart3dDemo.viewer.getFlyover() }));
  const onA = (p) => Math.abs(p[0] - A.lon) < 2e-4 && p[1] >= A.lat0 - 1e-4 && p[1] <= A.lat1 + 1e-4;
  const onB = (p) => Math.abs(p[0] - B.lon) < 2e-4 && p[1] >= B.lat0 - 1e-4 && p[1] <= B.lat1 + 1e-4;
  const offLine = r.samples.filter((p) => !onA(p) && !onB(p));
  check('one cut event, at the end of the first stretch, with a fade time', r.cuts.length === 1 && Math.abs(r.cuts[0].at_m - 1668) < 40 && r.cuts[0].duration_ms > 0, JSON.stringify(r.cuts));
  check('the playhead was never between the stretches: every one of the progress positions is on one of the two lines', r.samples.length > 30 && offLine.length === 0 && r.samples.some(onA) && r.samples.some(onB), `${r.samples.length} samples, ${offLine.length} off the lines`);
  check('the fade was shown during the cut', r.fade >= 5, `${r.fade} polls (25 ms each)`);
  check('the walked line is two lines, one per segment, when it is over', await page.evaluate(`${MAP}.getSource('kart3d-route-walked').serialize().data.features[0].geometry.coordinates.length`) === 2);
  check('it played on after the cut to the end of the second stretch', r.flyover.ended && Math.abs(r.flyover.progress_m - flyLen) < 1);
  await noErrors('cut run: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

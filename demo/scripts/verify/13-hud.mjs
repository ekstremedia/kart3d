// Run 13: ?hud=1, the frame-time readout, on a desktop and a phone screen.
import { W, H, DPR, V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check } from './lib/report.mjs';
import { launch, onTimeout } from './lib/browser.mjs';
import { waitState, settle } from './lib/page.mjs';
import { creditsOk } from './lib/probes.mjs';

// ------------------------------------------------------------------------------------------- run 13
console.log('\n== 13. ?hud=1 shows rolling frame times and covers nothing ==');
for (const [label, size, mobile] of [['desktop', { width: W, height: H }, false], ['phone 390 x 844', { width: 390, height: 844 }, true]]) {
  const { browser, page, log } = await launch({ size, mobile, dpr: mobile ? 3 : DPR });
  await page.goto(`${URL_}?hud=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  // Only a timeout is let through (the readout is checked below); any other failure of the wait is a failure of the run.
  await page.waitForFunction(() => /frame avg \d+\.\d ms · p95 \d+\.\d ms · >33 ms \d+\.\d %/.test(document.getElementById('demo-hud')?.textContent ?? ''), null, { timeout: 10000 }).catch(onTimeout(undefined));
  const hud = await page.evaluate(() => {
    const e = document.getElementById('demo-hud');
    if (!e) return null;
    const b = e.getBoundingClientRect();
    const overlaps = ['.kart3d-rail', '.kart3d-status', '.kart3d-dock', '.kart3d-follow', '.kart3d-credits', '.demo-bar', '#map'].flatMap((sel) =>
      [...document.querySelectorAll(sel)].filter((o) => !o.hidden && o.getBoundingClientRect().width > 0).filter((o) => {
        const r = o.getBoundingClientRect();
        return r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y;
      }).map(() => sel),
    );
    return { text: e.textContent, inView: b.x >= 0 && b.right <= innerWidth && b.y >= 0 && b.bottom <= innerHeight, overlaps };
  });
  check(`hud (${label}): shown with average, p95 and the share of slow frames`, !!hud && /frame avg [\d.]+ ms · p95 [\d.]+ ms · >33 ms [\d.]+ %/.test(hud.text), hud?.text);
  check(`hud (${label}): inside the screen, and not on top of the rail, status, dock, credits, the app bar or the viewer's box at all (it is a strip between them)`, !!hud && hud.inView && hud.overlaps.length === 0, JSON.stringify(hud));
  const credits = await creditsOk(page, size);
  check(`hud (${label}): the credits are still shown and not covered`, credits.ok, credits.text);
  check(`hud (${label}): no page errors`, log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

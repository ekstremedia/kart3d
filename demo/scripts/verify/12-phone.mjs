// Run 12: a phone-sized screen (390 x 844 at DPR 3).
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { check } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { waitState, settle } from './lib/page.mjs';
import { layoutProbe, creditsOk } from './lib/probes.mjs';
import { sleep, flyoverOf } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 12
console.log('\n== 12. A phone: 390 x 844 at DPR 3, terrain host blocked so the status line shows ==');
{
  const size = { width: 390, height: 844 };
  const { browser, page, log } = await startPage({ size, dpr: 3, mobile: true, block: '**://tiles.mapterhorn.com/**' });
  await waitState(page, (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
  await page.waitForFunction(`${V}.getProfile().status === 'ready'`, null, { timeout: 30000 }).catch(() => {});
  const probe = await layoutProbe(page);
  const rects = probe.rects;
  const credits = await creditsOk(page, size);
  check('phone: the credits are in view, readable, and nothing is on top of them (centre and corners)', credits.ok, credits.text);
  check('phone: the rail is one column (every button above the next, one x) and all of it is inside the screen width', !!rects.rail && probe.railColumns === 1 && rects.rail.r <= 390 + 0.5, JSON.stringify({ rail: rects.rail, columns: probe.railColumns }));
  check('phone: the dock is one row of controls under the profile (play, stop and speed at one height)', !!rects.dock && probe.dockRow.length === 3 && Math.max(...probe.dockRow) - Math.min(...probe.dockRow) < 2, JSON.stringify(probe.dockRow));
  check('phone: the status line is shown, and does not overlap the rail, the dock or the credits', !!rects.status && probe.overlaps.length === 0, JSON.stringify({ status: rects.status, overlaps: probe.overlaps }));
  check('phone: the rail buttons and the dock buttons are not covered by anything else, and the status line takes no pointer event', probe.coveredControls.length === 0 && probe.statusInert === true, JSON.stringify({ covered: probe.coveredControls, statusInert: probe.statusInert }));
  check('phone: the profile is shown, in the dock above the credits (its bottom is not below the credits\' top)', !!rects.profile && !!rects.credits && rects.profile.b <= rects.credits.y + 0.5 && rects.profile.y >= rects.dock.y, JSON.stringify({ profileBottom: rects.profile && rects.profile.b, creditsTop: rects.credits && rects.credits.y }));
  check('phone: the profile is not covered by the demo\'s own panel, and fits the width', probe.profileFree === true && !!rects.profile && rects.profile.r <= 390 + 0.5, JSON.stringify({ free: probe.profileFree, profile: rects.profile, panel: rects.panel }));
  // Target size is for what a thumb presses: the buttons. The credit links are inline text in a line of credits, which the
  // 44 px rule excepts; that is a decision (they stay as small as the credits' text), not an oversight.
  check('phone: no zoom buttons on a touch screen (a pinch zooms), and no target under 44 x 44 px', !probe.zoomShown && probe.small.length === 0, JSON.stringify({ zoom: probe.zoomShown, small: probe.small }));
  // A drag that starts on the status line moves the map (it has nothing to press, so it is not in the way).
  if (rects.status) {
    const from = { x: rects.status.x + rects.status.w / 2, y: rects.status.y + rects.status.h / 2 };
    const before = await page.evaluate(`${MAP}.getCenter().toArray()`);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 60, from.y + 120, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.evaluate(`${MAP}.getCenter().toArray()`);
    check('phone: a drag that starts on the status line moves the map', Math.abs(after[0] - before[0]) + Math.abs(after[1] - before[1]) > 1e-4, JSON.stringify({ before, after }));
    await page.evaluate(`${V}.fitRoute()`);
    await settle(page).catch(() => {});
  }
  await page.screenshot({ path: join(OUT, '17-phone-390x844.png') });
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 2500);
  check('phone: the flyover plays, and the profile marker follows it', (await flyoverOf(page)).playing && Number(await page.locator('.kart3d-profile').getAttribute('aria-valuenow')) > 50);
  await page.screenshot({ path: join(OUT, '18-phone-flyover.png') });
  check('phone run: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

// Run 11: the drive preset, chosen with the «Type tur» selector in the dialog of «Åpne rute».
import { V } from './lib/env.mjs';
import { check, noErrors } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { settle, openRouteDialog } from './lib/page.mjs';
import { sleep, readyWithRoute, startCamSampler, stopCamSampler } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 11
console.log('\n== 11. The drive preset, chosen with the demo\'s «Type tur» selector ==');
{
  const { browser, page, log } = await startPage();
  await readyWithRoute(page);
  const medianBack = async () => {
    const cams = (await page.evaluate('window.__cam.filter((s) => s.playing)')).map((s) => s.back).sort((a, b) => a - b);
    return { n: cams.length, median: cams[Math.floor(cams.length / 2)] ?? NaN };
  };
  const flyFor = async (ms) => {
    await page.evaluate(`${V}.seek(300); ${V}.setSpeed(1)`);
    await startCamSampler(page);
    await page.evaluate(`${V}.play()`);
    await sleep(page, ms);
    await page.evaluate(`${V}.pause()`);
    await stopCamSampler(page);
    return medianBack();
  };
  const foot = await flyFor(4000);
  check('with «Som i filen» the route has no activity and the camera is the foot preset: about 350 m behind', (await page.evaluate(`${V}.getRoute().activity`)) === undefined && foot.n >= 20 && Math.abs(foot.median - 350) < 60, `${foot.median.toFixed(0)} m behind over ${foot.n} samples`);
  // «Type tur» is in the dialog: opened, set, and closed again with Escape (a change of trip type does not close it by itself).
  await openRouteDialog(page);
  await page.locator('#activity').selectOption('drive');
  await page.waitForFunction(`${V}.getRoute().activity === 'drive'`, null, { timeout: 10000 });
  check('choosing a trip type leaves the dialog open (no new route was shown)', await page.locator('#demo-dialog').isVisible());
  await page.keyboard.press('Escape');
  await settle(page).catch(() => {});
  const drive = await flyFor(4000);
  check('choosing «Bil» sets route.activity = drive, and the drive preset is applied: the camera is clearly further back (about 900 m and more) than the foot preset\'s 350 m', drive.n >= 20 && drive.median > 700 && drive.median > foot.median * 2, `${drive.median.toFixed(0)} m behind (foot ${foot.median.toFixed(0)}) over ${drive.n} samples`);
  await openRouteDialog(page);
  await page.locator('#activity').selectOption('');
  await page.keyboard.press('Escape');
  await settle(page).catch(() => {});
  const foot2 = await flyFor(3000);
  check('...and back on «Som i filen» it is the foot preset again', foot2.n >= 15 && Math.abs(foot2.median - 350) < 60, `${foot2.median.toFixed(0)} m behind`);
  await noErrors('drive preset run: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

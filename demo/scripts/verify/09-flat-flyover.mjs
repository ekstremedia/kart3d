// Run 9: the flyover with the terrain host blocked (flat).
import { join } from 'node:path';
import { OUT, V, MAP } from './lib/env.mjs';
import { check } from './lib/report.mjs';
import { startPage } from './lib/browser.mjs';
import { waitState, settle } from './lib/page.mjs';
import { sleep, flyoverOf, PROFILE_PAD, SCRUB_PAD, readyWithRoute, profileBox } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 9
console.log('\n== 9. Terrain host blocked: the flyover still plays, flat ==');
{
  const { browser, page, log } = await startPage({ block: '**://tiles.mapterhorn.com/**' });
  await waitState(page, (s) => s.terrain === 'unavailable', 45000).catch(() => {});
  await readyWithRoute(page, { terrain: false });
  await page.waitForFunction(`${V}.getProfile().status === 'unavailable'`, null, { timeout: 30000 }).catch(() => {});
  const prof = await page.evaluate(`${V}.getProfile()`);
  const note = (await page.locator('.kart3d-profile-note').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('no terrain tiles for the profile: «unavailable», no data, one small note, no canvas, no error box', prof.status === 'unavailable' && prof.data === null && note.includes('Høydeprofilen er ikke tilgjengelig') && !(await page.locator('.kart3d-profile canvas').isVisible()) && !(await page.locator('#demo-error').isVisible()), `${prof.status} "${note}"`);
  // Seeking does not depend on the profile: the scrub bar stands in, with the same slider role, keys and drag.
  const blocked = page.locator('.kart3d-profile');
  check('no heights: the scrub bar stands in: one slider, with the route\'s length as its range, not disabled', (await page.getByRole('slider').count()) === 1 && (await blocked.getAttribute('aria-valuemax')) === String(Math.round((await flyoverOf(page)).length_m)) && (await blocked.getAttribute('aria-disabled')) === 'false');
  const blockedBar = await blocked.boundingBox();
  await page.mouse.click(blockedBar.x + SCRUB_PAD + (blockedBar.width - 2 * SCRUB_PAD) * 0.5, blockedBar.y + blockedBar.height / 2);
  await sleep(page, 300);
  const blockedSeek = await flyoverOf(page);
  check('no heights, terrain host blocked: a click on the scrub bar at 50 % seeks there', Math.abs(blockedSeek.progress_m / blockedSeek.length_m - 0.5) < 0.02, `${(blockedSeek.progress_m / blockedSeek.length_m).toFixed(3)}`);
  await blocked.focus();
  await page.keyboard.press('Home');
  await sleep(page, 200);
  check('...and the keyboard steps it (Home goes to the start)', (await flyoverOf(page)).progress_m === 0);
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 3500);
  const fly = await flyoverOf(page);
  const cam = await page.evaluate(`(() => { const m = ${MAP}; const c = m.getCenter(); const f = ${V}.getFlyover(); return { off: Math.hypot((c.lng - f.position[0]) * 111195 * Math.cos(f.position[1] * Math.PI / 180), (c.lat - f.position[1]) * 111195), pitch: m.getPitch(), zoom: m.getZoom(), mode: ${V}.getState().mode }; })()`);
  check('flat flight: it plays (progress grows), the map is in 2D at pitch 0 centred on the playhead', fly.playing && fly.progress_m > 50 && cam.mode === '2d' && cam.pitch === 0 && cam.off < 40, JSON.stringify({ p: fly.progress_m, ...cam }));
  await page.screenshot({ path: join(OUT, '14-flat-flight.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  // A route that has heights gets its profile from them, even with the terrain host blocked.
  await page.evaluate(`${V}.setRoute({ version: 1, title: 'With heights', segments: [{ coords: Array.from({ length: 200 }, (_, i) => [10.15 + i * 0.0003, 59.28 + Math.sin(i / 20) * 0.003, 2000 + 469 * Math.sin(i / 15)]) }] })`);
  await settle(page).catch(() => {});
  const own = await page.evaluate(`({ status: ${V}.getProfile().status, source: ${V}.getProfile().data && ${V}.getProfile().data.source })`);
  check('with the host blocked, a route whose points all have heights still shows its profile, from those heights', own.status === 'ready' && own.source === 'route' && (await page.locator('.kart3d-profile canvas').isVisible()), JSON.stringify(own));
  // The heights are above 1000 m: «2469 m» is wider than the least room at the left, so the plot starts further in, and the label is
  // whole (no ink in the canvas's first pixel column, where a label that began left of the canvas would show).
  const wide = await profileBox(page);
  const inkAtEdge = await page.evaluate(() => {
    const c = document.querySelector('.kart3d-profile canvas');
    const px = c.getContext('2d').getImageData(0, 0, 1, c.height).data;
    return Array.from({ length: c.height }, (_, i) => px[i * 4 + 3]).filter((a) => a > 0).length;
  });
  check('heights above 1000 m: the plot starts further in than the least room, and no height label is cut off at the left edge', wide.left > PROFILE_PAD.left && inkAtEdge === 0, `plot at ${wide.left} px, ${inkAtEdge} inked pixels in the first column`);
  await page.mouse.click(wide.xAt(wide.length * 0.5), wide.y);
  await sleep(page, 300);
  const seeked = await flyoverOf(page);
  check('flat: a click on the profile still seeks, and the camera goes there', Math.abs(seeked.progress_m / seeked.length_m - 0.5) < 0.02, `${(seeked.progress_m / seeked.length_m).toFixed(3)}`);
  check('blocked run: no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
  await browser.close();
}

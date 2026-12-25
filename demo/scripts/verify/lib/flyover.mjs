// The flyover and the elevation profile: what runs 6 and up read and do.
import { V, MAP } from './env.mjs';
import { waitState, settle } from './page.mjs';

// ------------------------------------------------------------------------------------------- shared by runs 6 and up
export const sleep = (page, ms) => page.waitForTimeout(ms);
export const flyoverOf = (page) => page.evaluate(`${V}.getFlyover()`);
export const PROFILE_PAD = { left: 44, right: 10 }; // src/ui/profile.ts: the room round the plot in the canvas (the left one is the least, see plotLeft)
export const SCRUB_PAD = 14; // src/ui/scrubBar.ts: where the scrub bar's track starts and ends inside the element
export const readyWithRoute = async (page, { terrain = true } = {}) => {
  await waitState(page, terrain ? (s) => s.ready && s.terrain === 'ok' : (s) => s.ready);
  await page.waitForFunction(`${V}.getRoute() !== null && ${V}.getFlyover() && ${V}.getFlyover().hasRoute`, null, { timeout: 30000 });
  await settle(page).catch(() => {});
};
// Metres per second the playhead moved over `ms` of wall time.
export const measureRate = (page, ms) =>
  page.evaluate(`new Promise((resolve) => { const a = ${V}.getFlyover().progress_m, t0 = performance.now(); setTimeout(() => resolve((${V}.getFlyover().progress_m - a) / ((performance.now() - t0) / 1000)), ${ms}); })`);
// Where the plot starts in the canvas: src/ui/profile.ts keeps room for the height labels at the left, measured in the canvas's font
// (a label of four digits is wider than the least room). The same measurement is made here, in the page, for the route's lowest and
// highest height, so a seek by position stays right for any height and any font; the seeks themselves are what checks it.
const plotLeft = (page, canvasWidth) =>
  page.evaluate(`(() => {
    const data = ${V}.getProfile().data;
    const font = getComputedStyle(document.querySelector('.kart3d-profile')).getPropertyValue('--kart3d-font').trim() || 'system-ui, sans-serif';
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '11px ' + font;
    const widest = Math.max(...[data.min_m, data.max_m].map((h) => ctx.measureText(Math.round(h) + ' m').width));
    return Math.max(${PROFILE_PAD.left}, Math.min(96, Math.floor(${canvasWidth} * 0.4), Math.ceil(widest) + 10));
  })()`);
export const profileBox = async (page) => {
  const box = await page.locator('.kart3d-profile canvas').boundingBox();
  const length = (await flyoverOf(page)).length_m;
  const left = await plotLeft(page, box.width);
  const xAt = (metres) => box.x + left + (metres / length) * (box.width - left - PROFILE_PAD.right);
  return { box, length, left, xAt, y: box.y + box.height / 2 };
};
export const distanceToRoute = (page, [lon, lat]) =>
  page.evaluate(`(() => { const r = ${V}.getRoute(); let best = Infinity;
    const k = 111195, cl = Math.cos(${lat} * Math.PI / 180);
    for (const s of r.segments) for (const c of s.coords) best = Math.min(best, Math.hypot((c[0] - ${lon}) * k * cl, (c[1] - ${lat}) * k));
    return best; })()`);

// A sampler that runs DURING the flight: ten times a second it works out where the map's camera really is (from the map's own
// centre, centre height, pitch, bearing and zoom, not from what the flyover says it asked for) and what the map says the ground is
// under that point at that moment. Samples go to window.__cam; stop it with stopCamSampler.
export const startCamSampler = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    window.__cam = [];
    const FOV = 0.6435011087932844; // MapLibre's vertical field of view
    window.__camTimer = setInterval(() => {
      const c = m.getCenter();
      const pitch = (m.getPitch() * Math.PI) / 180, bearing = (m.getBearing() * Math.PI) / 180;
      const distancePx = (0.5 * m.getContainer().clientHeight) / Math.tan(FOV / 2);
      const metresPerPx = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** m.getZoom());
      const d = distancePx * metresPerPx;
      const alt = m.getCenterElevation() + d * Math.cos(pitch);
      const back = d * Math.sin(pitch);
      const lat = c.lat - (Math.cos(bearing) * back) / 111195;
      const lon = c.lng - (Math.sin(bearing) * back) / (111195 * Math.cos((c.lat * Math.PI) / 180));
      const g = m.queryTerrainElevation([lon, lat]);
      const f = ${V}.getFlyover();
      window.__cam.push({ alt, back, ground: g, claimed: f.altitude, playing: f.playing });
    }, 100);
  })()`);
export const stopCamSampler = (page) => page.evaluate('clearInterval(window.__camTimer)');

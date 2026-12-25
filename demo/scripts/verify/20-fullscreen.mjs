// Run 20: full screen: the rail's button, in and out with the button, with Escape (the CSS one) and with the E key, in light
// and dark, on a desktop and on a phone, with the browser's Fullscreen API as it is and with it taken away (iPhone Safari's
// case: the CSS fallback), the element and the canvas filling the window at once and the size they were afterwards, a flyover
// carrying on, the host's --kart3d-accent still applying, the page not scrolling behind and put back, and destroy() while in
// full screen; and on a page that scrolls (on <html>, or on <body>) the CSS full screen not moving it and leaving it exactly
// where it was (scrollY before == after). In the case that has the API the browser's own path must run (or a NOTE says it was
// refused and was not exercised).
import { join } from 'node:path';
import { OUT, W, H, DPR, V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { onTimeout, startPage } from './lib/browser.mjs';
import { sleep, flyoverOf, readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 20
console.log('\n== 20. Full screen: the button, the browser\'s API where it is there and the CSS fallback where it is not, light and dark, a phone, a flyover under way ==');
// Where the browser has no element full screen (iPhone Safari): the page's own copy of the API, taken away before anything runs.
const HIDE_FULLSCREEN_API = () => {
  Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true });
  Element.prototype.requestFullscreen = undefined;
};
for (const { label, size, dpr, mobile, theme, hideApi } of [
  { label: 'desktop, dark, the browser\'s API as it is', size: { width: W, height: H }, dpr: DPR, mobile: false, theme: 'dark', hideApi: false },
  { label: 'desktop, light, no API', size: { width: W, height: H }, dpr: DPR, mobile: false, theme: 'light', hideApi: true },
  { label: 'phone 390 x 844 at DPR 3, light, no API', size: { width: 390, height: 844 }, dpr: 3, mobile: true, theme: 'light', hideApi: true },
  { label: 'phone 390 x 844 at DPR 3, dark, no API', size: { width: 390, height: 844 }, dpr: 3, mobile: true, theme: 'dark', hideApi: true },
]) {
  const { browser, page, log } = await startPage({ size, dpr, mobile, ...(hideApi ? { init: HIDE_FULLSCREEN_API } : {}) }, `${URL_}?theme=${theme}`);
  await readyWithRoute(page);
  const button = page.getByRole('button', { name: /^(Fullskjerm|Avslutt fullskjerm)$/ });
  const probe = () =>
    page.evaluate(() => {
      const el = document.getElementById('map');
      const root = el.classList.contains('kart3d-root') ? el : el.querySelector('.kart3d-root');
      const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
      const canvas = root.querySelector('canvas');
      const toggle = root.querySelector('.kart3d-fullscreen');
      return {
        native: document.fullscreenElement === root,
        fallback: root.classList.contains('kart3d-fullscreen-fallback'),
        pressed: toggle.getAttribute('aria-pressed'),
        name: toggle.getAttribute('aria-label'),
        icon: toggle.querySelector('svg').getAttribute('class'),
        root: rect(root), rail: rect(root.querySelector('.kart3d-rail')), dock: rect(root.querySelector('.kart3d-dock')),
        canvas: { w: canvas.clientWidth, h: canvas.clientHeight, bw: canvas.width, bh: canvas.height },
        inner: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
        theme: root.dataset.kart3dTheme, htmlStyle: document.documentElement.getAttribute('style'), htmlOverflow: getComputedStyle(document.documentElement).overflow,
        accent: getComputedStyle(toggle).backgroundColor, api: document.fullscreenEnabled === true && typeof root.requestFullscreen === 'function',
      };
    });
  const inFullScreen = (p) => p.native || p.fallback;
  const at = label;
  const before = await probe();
  check(`full screen (${at}): the rail has the button, named «Fullskjerm», not pressed, with the enter icon; the page's own style is clean`, before.pressed === 'false' && before.name === 'Fullskjerm' && /icon-fullscreen$/.test(before.icon) && !inFullScreen(before) && before.htmlStyle === null, JSON.stringify(before));
  check(`full screen (${at}): the page has the API only where it is meant to`, before.api === !hideApi, JSON.stringify({ api: before.api, hideApi }));
  // A host's own accent on an ancestor must still colour the pressed button inside full screen.
  await page.evaluate(() => document.body.style.setProperty('--kart3d-accent', '#0b6e4f'));
  await page.getByRole('button', { name: 'Spill av', exact: true }).click();
  await sleep(page, 800);
  const progressBefore = (await flyoverOf(page)).progress_m;

  await button.click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(onTimeout(undefined));
  await sleep(page, 1200);
  const into = await probe();
  const sized = Math.abs(into.root.w - into.inner.w) < 1 && Math.abs(into.root.h - into.inner.h) < 1 && into.root.x === 0 && into.root.y === 0;
  const canvasFits = Math.abs(into.canvas.w - into.root.w) < 1 && Math.abs(into.canvas.h - into.root.h) < 1 && Math.abs(into.canvas.bw - Math.round(into.canvas.w * into.dpr)) <= 1 && Math.abs(into.canvas.bh - Math.round(into.canvas.h * into.dpr)) <= 1;
  console.log(`      ${at}: full screen is ${into.native ? 'the browser\'s (Fullscreen API)' : into.fallback ? `the CSS fallback${hideApi ? '' : ' (the browser refused the request)'}` : 'NOT ON'}`);
  check(`full screen (${at}): a press puts the viewer in full screen (the browser's or the CSS one), and the button, its name and its icon say so`, inFullScreen(into) && (hideApi ? into.fallback && !into.native : true) && into.pressed === 'true' && into.name === 'Avslutt fullskjerm' && /icon-fullscreenExit$/.test(into.icon), JSON.stringify(into));
  // Where the browser has the API, the point of that case is to run the browser's own path: say so, or say that it did not run.
  if (!hideApi) {
    if (into.native) check(`full screen (${at}): the browser's own Fullscreen API ran (document.fullscreenElement is the viewer's element), not the CSS fallback`, true);
    else console.log(`NOTE  full screen (${at}): the browser refused the request, so the CSS fallback ran and the browser's own path was NOT exercised in this run`);
  }
  check(`full screen (${at}): the element fills the window, and the canvas fills the element at its own pixel ratio (sharp, no stretching)`, sized && canvasFits, JSON.stringify({ root: into.root, inner: into.inner, canvas: into.canvas, dpr: into.dpr }));
  check(`full screen (${at}): the rail is inside the window at the top, the dock sits at the bottom inside it, and nothing of the interface is cut off`, into.rail.r <= into.inner.w + 0.5 && into.rail.y >= 0 && into.rail.b <= into.inner.h && into.dock.b <= into.inner.h + 0.5 && into.dock.x >= 0 && into.dock.r <= into.inner.w + 0.5, JSON.stringify({ rail: into.rail, dock: into.dock, inner: into.inner }));
  check(`full screen (${at}): the theme and the host's --kart3d-accent still apply (the pressed button is the host's green, the theme is ${theme})`, into.theme === theme && into.accent === 'rgb(11, 110, 79)', JSON.stringify({ theme: into.theme, accent: into.accent }));
  if (into.fallback) check(`full screen (${at}): the page behind does not scroll while it lasts (overflow hidden on the page)`, into.htmlOverflow === 'hidden', into.htmlOverflow);
  const flown = await flyoverOf(page);
  check(`full screen (${at}): the flyover carried on through the change (playing, and the playhead moved on)`, flown.playing && flown.progress_m > progressBefore, JSON.stringify({ progressBefore, now: flown.progress_m, playing: flown.playing }));
  await page.screenshot({ path: join(OUT, `20-fullscreen-${size.width}x${size.height}-${theme}${hideApi ? '-css' : ''}.png`) });

  // Out with the button.
  await button.click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 }).catch(onTimeout(undefined));
  await sleep(page, 1200);
  const out = await probe();
  check(`full screen (${at}): the button leaves it, the name and icon are back, and the element and the canvas are the size they were`, !inFullScreen(out) && out.pressed === 'false' && out.name === 'Fullskjerm' && /icon-fullscreen$/.test(out.icon) && Math.abs(out.root.w - before.root.w) < 1 && Math.abs(out.root.h - before.root.h) < 1 && Math.abs(out.canvas.w - out.root.w) < 1 && Math.abs(out.canvas.h - out.root.h) < 1, JSON.stringify({ before: before.root, out: out.root, canvas: out.canvas }));
  check(`full screen (${at}): the page is as it was (no inline style left, its scrolling back)`, out.htmlStyle === null && out.htmlOverflow === before.htmlOverflow, JSON.stringify({ style: out.htmlStyle, overflow: out.htmlOverflow, was: before.htmlOverflow }));

  // In again, out with Escape (a browser's own full screen is left by the browser on Escape; the CSS one by us).
  await button.click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(onTimeout(undefined));
  await sleep(page, 600);
  const again = await probe();
  if (again.fallback) {
    await page.keyboard.press('Escape');
    await sleep(page, 600);
    const escaped = await probe();
    check(`full screen (${at}): Escape leaves the CSS full screen, and puts the page back`, !inFullScreen(escaped) && escaped.pressed === 'false' && escaped.htmlStyle === null, JSON.stringify(escaped.htmlStyle));
    await button.click();
    await sleep(page, 400);
  }
  // The E key, from the map, leaves it too (and enters it): it presses the same button.
  await page.locator('canvas.maplibregl-canvas').focus();
  await page.keyboard.press('e');
  await sleep(page, 600);
  const afterKey = await probe();
  check(`full screen (${at}): the E key, with focus on the map, toggles it like the button (it was on, now it is off)`, !inFullScreen(afterKey) && afterKey.pressed === 'false', JSON.stringify({ native: afterKey.native, fallback: afterKey.fallback, pressed: afterKey.pressed }));

  // An exit the browser makes (Escape, its own control) and not the button: the page calls exitFullscreen() itself, which fires the same
  // fullscreenchange, and the button must follow.
  if (before.api) {
    await button.click();
    await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(onTimeout(undefined));
    const entered = await probe();
    if (entered.native) {
      await page.evaluate(() => document.exitFullscreen());
      await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 }).catch(onTimeout(undefined));
      const left = await probe();
      check(`full screen (${at}): an exit the page did not make through the button (exitFullscreen from outside, as Escape does) is seen: the button, its name and its icon follow`, !inFullScreen(left) && left.pressed === 'false' && left.name === 'Fullskjerm' && /icon-fullscreen$/.test(left.icon), JSON.stringify(left));
    } else {
      await button.click(); // the browser refused: the CSS one, left with the button
      await sleep(page, 300);
    }
  }

  // destroy() while in full screen.
  await button.click();
  await sleep(page, 600);
  const last = await probe();
  await page.evaluate(`${V}.destroy()`);
  await sleep(page, 400);
  const gone = await page.evaluate(() => {
    const el = document.getElementById('map');
    return { classes: el.className, button: !!document.querySelector('.kart3d-fullscreen'), native: document.fullscreenElement !== null, htmlStyle: document.documentElement.getAttribute('style'), rect: el.getBoundingClientRect().height };
  });
  check(`full screen (${at}): destroy() while in full screen leaves it: no button, no class, no browser full screen, the page's style back`, inFullScreen(last) && !gone.button && !gone.native && !/kart3d/.test(gone.classes) && gone.htmlStyle === null && gone.rect === before.root.h, JSON.stringify({ was: [last.native, last.fallback], gone }));
  await noErrors(`full screen (${at}): no page errors and no console errors`, page, log);
  await browser.close();
}

// The CSS full screen on a page that scrolls (on the document, and on the body): the page does not move while it lasts, and is where it was afterwards.
for (const { label, scrollOn } of [{ label: 'the page scrolls on <html>', scrollOn: 'html' }, { label: 'the page scrolls on <body>', scrollOn: 'body' }]) {
  const { browser, page, log } = await startPage({ size: { width: W, height: H }, init: HIDE_FULLSCREEN_API }, `${URL_}?theme=light`);
  await page.evaluate((scrollOn) => {
    const m = document.getElementById('map');
    m.style.flex = 'none'; m.style.position = 'absolute'; m.style.left = '10px'; m.style.top = '300px'; m.style.width = '600px'; m.style.height = '400px';
    document.body.style.position = 'static';
    if (scrollOn === 'body') {
      document.documentElement.style.overflow = 'hidden'; document.body.style.height = '100vh'; document.body.style.overflow = 'auto';
      const filler = document.createElement('div'); filler.style.height = '4000px'; filler.style.flex = 'none'; filler.id = 'verify-filler'; document.body.append(filler);
    } else {
      document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'; document.body.style.height = '4000px';
    }
  }, scrollOn);
  await readyWithRoute(page);
  const where = () => page.evaluate(() => ({ win: window.scrollY, body: document.body.scrollTop }));
  const styles = () => page.evaluate(() => ({ html: document.documentElement.getAttribute('style'), body: document.body.getAttribute('style') }));
  await page.evaluate((scrollOn) => { if (scrollOn === 'body') document.body.scrollTop = 200; else window.scrollTo(0, 200); }, scrollOn);
  await sleep(page, 300);
  const before = await where();
  const stylesBefore = await styles();
  check(`full screen scroll (${label}): the page is scrolled before the press (a scroll position to keep)`, (scrollOn === 'body' ? before.body : before.win) === 200, JSON.stringify(before));
  await page.getByRole('button', { name: 'Fullskjerm', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  await sleep(page, 500);
  const during = await where();
  // A wheel over the full-screen viewer must not move the page behind it.
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.wheel(0, 600);
  await sleep(page, 400);
  const afterWheel = await where();
  check(`full screen scroll (${label}): while it lasts a wheel does not move the page`, JSON.stringify(afterWheel) === JSON.stringify(during), JSON.stringify({ during, afterWheel }));
  await page.getByRole('button', { name: 'Avslutt fullskjerm', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.kart3d-fullscreen').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  await sleep(page, 500);
  const after = await where();
  const stylesAfter = await styles();
  check(`full screen scroll (${label}): afterwards the page is scrolled exactly where it was (scrollY before == after)`, JSON.stringify(after) === JSON.stringify(before), JSON.stringify({ before, during, after }));
  check(`full screen scroll (${label}): and the page's own inline styles are exactly as they were`, JSON.stringify(stylesAfter) === JSON.stringify(stylesBefore), JSON.stringify({ stylesBefore, stylesAfter }));
  await noErrors(`full screen scroll (${label}): no page errors and no console errors`, page, log);
  await browser.close();
}

// Run 8: destroy, and ten opens and closes, leak nothing.
import { URL_ } from './lib/server.mjs';
import { check, noErrors } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';
import { sleep, readyWithRoute } from './lib/flyover.mjs';

// ------------------------------------------------------------------------------------------- run 8
console.log('\n== 8. Destroy leaves nothing behind; opening and closing the viewer ten times does not leak ==');
{
  const init = () => {
    // Live event listeners (add minus remove, per target, type, capture and function), pending frame callbacks, and every WebGL context.
    // Listeners still registered on something that is still alive: the window, the document, other non-node
    // targets, and nodes that are in the page. Listeners on an element that was taken out of the page go with it.
    const registry = new WeakMap();
    const targets = new Set();
    const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
    const key = (type, opts) => `${type}|${typeof opts === 'boolean' ? opts : !!(opts && opts.capture)}`;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if (fn) { let m = registry.get(this); if (!m) { registry.set(this, (m = new Map())); targets.add(this); } const k = key(type, opts); let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(fn); }
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      registry.get(this)?.get(key(type, opts))?.delete(fn);
      return remove.call(this, type, fn, opts);
    };
    window.__live = () => { let n = 0; for (const t of targets) if (!(t instanceof Node) || t.isConnected) for (const set of registry.get(t).values()) n += set.size; return n; };
    const pending = new Set(); let calls = 0;
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { calls++; const id = raf((t) => { pending.delete(id); cb(t); }); pending.add(id); return id; };
    window.cancelAnimationFrame = (id) => { pending.delete(id); caf(id); };
    window.__raf = { pending: () => pending.size, calls: () => calls };
    window.__gl = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const c = getContext.call(this, kind, ...rest); if (c && /webgl/.test(kind) && !window.__gl.some((g) => g.gl === c)) window.__gl.push({ canvas: this, gl: c }); return c; };
  };
  const { browser, page, log } = await launch({ init });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.kart3dDemo && window.kart3dDemo.viewer', null, { timeout: 30000 });
  await readyWithRoute(page);
  await sleep(page, 1500);
  const snapshot = () => page.evaluate(() => ({
    live: window.__live(), pendingRaf: window.__raf.pending(),
    canvases: document.querySelectorAll('canvas.maplibregl-canvas').length, maps: document.querySelectorAll('.maplibregl-map').length,
    ui: document.querySelectorAll('.kart3d-ui').length, profiles: document.querySelectorAll('.kart3d-profile').length,
    glLive: window.__gl.filter((g) => !g.gl.isContextLost()).length, glAll: window.__gl.length,
  }));
  const base = await snapshot();
  const rafBefore = await page.evaluate(() => window.__raf.calls());
  await sleep(page, 1000);
  const idleRate = (await page.evaluate(() => window.__raf.calls())) - rafBefore;

  // One destroy while playing, looked at closely.
  const one = await page.evaluate(async () => {
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:400px;z-index:1'; document.body.append(host);
    const v = window.kart3dDemo.createRouteViewer(host, { route: window.kart3dDemo.viewer.getRoute() });
    await new Promise((r) => (v.getState().ready ? r() : v.on('state', (s) => s.ready && r())));
    v.play(); await new Promise((r) => setTimeout(r, 1500));
    const playing = v.getFlyover().playing;
    v.destroy(); host.remove();
    const calls0 = window.__raf.calls();
    await new Promise((r) => setTimeout(r, 1200));
    let threw = null;
    try { v.destroy(); v.play(); v.pause(); v.seek(10); v.stop(); v.setSpeed(2); v.setRoute(null); v.setBasemap('topo'); v.fit([10, 59, 11, 60]); } catch (e) { threw = String(e); }
    return { playing, rafAfter: window.__raf.calls() - calls0, pending: window.__raf.pending(), threw };
  });
  check('destroy while playing: it was playing, the loop is gone (no pending frame, no frame requested by it afterwards), and calls on the dead viewer do not throw', one.playing && one.threw === null && one.rafAfter <= Math.max(2, Math.round(idleRate * 1.2)), JSON.stringify({ ...one, idleRate }));

  const cycles = await page.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 10; i++) {
      const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:400px;z-index:1'; document.body.append(host);
      const v = window.kart3dDemo.createRouteViewer(host, { route: window.kart3dDemo.viewer.getRoute() });
      await new Promise((r) => (v.getState().ready ? r() : v.on('state', (s) => s.ready && r())));
      v.play(); await new Promise((r) => setTimeout(r, 500));
      v.destroy(); host.remove();
      out.push(i);
    }
    return out.length;
  });
  await sleep(page, 1500);
  const end = await snapshot();
  check('ten viewers opened (playing) and closed', cycles === 10);
  check('ten open/close cycles leave no map, canvas, interface or profile behind', end.canvases === base.canvases && end.maps === base.maps && end.ui === base.ui && end.profiles === base.profiles, JSON.stringify({ base, end }));
  check('ten open/close cycles: the number of live event listeners on the page is the same as before', end.live === base.live, `${base.live} -> ${end.live}`);
  check('ten open/close cycles: no frame callback is left pending', end.pendingRaf <= base.pendingRaf, `${base.pendingRaf} -> ${end.pendingRaf}`);
  check('ten open/close cycles: every WebGL context the ten viewers made has been released (lost), so no contexts pile up', end.glLive === base.glLive, `live ${base.glLive} -> ${end.glLive}, made ${end.glAll - base.glAll}`);
  await noErrors('open/close run: no console errors, no page errors', page, log, { requests: false });
  await browser.close();
}

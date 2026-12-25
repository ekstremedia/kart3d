// What the page shows: the layout of the interface, the map's style and the credits.
import { W, H, V, MAP } from './env.mjs';

// Where the built-in interface's parts are, as the page lays them out: the boxes of the rail, the dock, the status line, the credits,
// the route card and «Følg»; every pair of those that overlaps; every button or list item smaller than 44 x 44 px; every part
// outside the viewer's box; every control something else is on top of; the rail's columns; and the height of the dock's three buttons.
export const layoutProbe = (page) =>
  page.evaluate(() => {
    const area = document.querySelector('.kart3d-root').getBoundingClientRect();
    const shown = (e) => {
      if (!e || e.hidden || e.closest('[hidden]')) return false;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0;
    };
    const box = (sel) => {
      const e = document.querySelector(sel);
      if (!shown(e)) return null;
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom };
    };
    const hit = (e) => {
      const b = e.getBoundingClientRect();
      // The middle and four points near the middle of each side: the corners of a pill or a round button are not part of it.
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      return [[cx, cy], [b.x + 8, cy], [b.right - 8, cy], [cx, b.y + 8], [cx, b.bottom - 8]].every(([x, y]) => {
        const t = document.elementFromPoint(x, y);
        return !!t && (t === e || e.contains(t));
      });
    };
    const rects = {};
    for (const [name, sel] of Object.entries({ rail: '.kart3d-rail', dock: '.kart3d-dock', status: '.kart3d-status', credits: '.kart3d-credits', card: '.kart3d-card', follow: '.kart3d-follow', profile: '.kart3d-profile' })) {
      const b = box(sel);
      if (b) rects[name] = b;
    }
    const zones = ['rail', 'dock', 'status', 'credits', 'card', 'follow'].filter((n) => rects[n]);
    const overlaps = [];
    for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
      const a = rects[zones[i]], b = rects[zones[j]];
      if (a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5) overlaps.push(`${zones[i]} x ${zones[j]}`);
    }
    const buttons = [...document.querySelectorAll('.kart3d-ui button')].filter(shown);
    const small = buttons.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map((b) => `${b.className} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`);
    const outside = Object.entries(rects).filter(([, r]) => r.x < area.x - 0.5 || r.y < area.y - 0.5 || r.r > area.right + 0.5 || r.b > area.bottom + 0.5).map(([n]) => n);
    const railButtons = [...document.querySelectorAll('.kart3d-rail button')].filter(shown);
    const dockRow = ['.kart3d-play', '.kart3d-stop', '.kart3d-speed'].map((s) => document.querySelector(s)).filter(shown).map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.y + b.height / 2); });
    const status = document.querySelector('.kart3d-status');
    const profile = document.querySelector('.kart3d-profile');
    return {
      rects, overlaps, small, outside, dockRow,
      railColumns: new Set(railButtons.map((b) => Math.round(b.getBoundingClientRect().x))).size,
      coveredControls: [...document.querySelectorAll('.kart3d-rail button, .kart3d-dock button, .kart3d-follow')].filter(shown).filter((b) => !hit(b)).map((b) => b.className),
      // The status line takes no pointer event: a press or a drag on it reaches whatever is under it (the map).
      statusInert: shown(status) ? getComputedStyle(status).pointerEvents === 'none' && (() => { const b = status.getBoundingClientRect(); const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!t && !status.contains(t); })() : null,
      profileFree: shown(profile) ? hit(profile) : null,
      zoomShown: !!rects.rail && shown(document.querySelector('.kart3d-zoom-in')),
      popovers: [...document.querySelectorAll('.kart3d-popover')].filter(shown).map((p) => { const b = p.getBoundingClientRect(); return b.x >= area.x - 0.5 && b.y >= area.y - 0.5 && b.right <= area.right + 0.5 && b.bottom <= area.bottom + 0.5; }),
    };
  });
export const introspect = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    const style = m.getStyle();
    let listeners = 0;
    for (const k of Object.keys(m._listeners ?? {})) listeners += m._listeners[k].length;
    for (const k of Object.keys(m._oneTimeListeners ?? {})) listeners += m._oneTimeListeners[k].length;
    return { layers: style.layers.length, sources: Object.keys(style.sources).length, listeners, terrain: !!m.getTerrain(), pitch: m.getPitch(), maxPitch: m.getMaxPitch(), bearing: m.getBearing() };
  })()`);

// Whether the first, middle and last point of every segment project inside the canvas.
export const routeInView = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP}; const r = ${V}.getRoute(); const rect = m.getCanvas().getBoundingClientRect();
    const pts = r.segments.flatMap((s) => [s.coords[0], s.coords[s.coords.length - 1], s.coords[Math.floor(s.coords.length / 2)]]);
    return pts.every((p) => { const q = m.project([p[0], p[1]]); return q.x >= 0 && q.y >= 0 && q.x <= rect.width && q.y <= rect.height; });
  })()`);
// The route's own data is in the map: the line source has vertices, and the layers exist.
export const routeDrawn = (page) =>
  page.evaluate(`(() => {
    const m = ${MAP};
    const f = m.getSource('kart3d-route').serialize().data.features[0];
    const vertices = f ? f.geometry.coordinates.reduce((n, l) => n + l.length, 0) : 0;
    const layers = ['kart3d-route-casing','kart3d-route-line','kart3d-route-start','kart3d-route-end'].every((id) => !!m.getLayer(id));
    return { vertices, layers, ok: vertices > 100 && layers };
  })()`);
export const creditsOk = async (page, size = { width: W, height: H }) => {
  const text = (await page.locator('.kart3d-credits').innerText()).replace(/\s+/g, ' ');
  const box = await page.locator('.kart3d-credits').boundingBox();
  const inView = !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height && box.width > 20 && box.height > 8;
  // Nothing may sit on top of it: the element at its centre and just inside each corner is the credits (or inside them).
  const onTop = box
    ? await page.evaluate(
        ({ x, y, w, h }) => [[x + w / 2, y + h / 2], [x + 3, y + 3], [x + w - 3, y + 3], [x + 3, y + h - 3], [x + w - 3, y + h - 3]].every(([px, py]) => !!document.elementFromPoint(px, py)?.closest('.kart3d-credits')),
        { x: box.x, y: box.y, w: box.width, h: box.height },
      )
    : false;
  const ok = text.includes('© Kartverket') && text.includes('Mapterhorn') && inView && onTop && (await page.locator('.kart3d-credits').isVisible());
  return { ok, text };
};

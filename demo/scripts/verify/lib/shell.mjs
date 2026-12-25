// Where the route is under the interface (runs 14 and 15).
import { V, MAP } from './env.mjs';

// Every vertex of the route, as the map projects it now: how many are off the viewer, how many are under the rail, the dock, the
// credits or the route card (`bad` is the sum, 0 when the whole route is on the map and clear of the interface), and how many there are.
export const routeUnderShell = (page) =>
  page.evaluate(`(() => {
    const root = document.querySelector('.kart3d-root').getBoundingClientRect();
    const covers = ['.kart3d-rail', '.kart3d-dock', '.kart3d-credits', '.kart3d-card'].map((s) => document.querySelector(s)).filter((e) => e && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
    let total = 0, off = 0, under = 0;
    for (const s of ${V}.getRoute().segments) for (const p of s.coords) {
      total++;
      const q = ${MAP}.project([p[0], p[1]]);
      const x = root.x + q.x, y = root.y + q.y;
      if (!(x >= root.x && x <= root.right && y >= root.y && y <= root.bottom)) off++;
      else if (covers.some((c) => x > c.x && x < c.right && y > c.y && y < c.bottom)) under++;
    }
    return { total, off, under, bad: off + under };
  })()`);

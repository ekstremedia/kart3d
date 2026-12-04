# kart3d

A toolkit for 3D maps on the web, on top of [MapLibre GL JS](https://maplibre.org/): Norwegian maps draped over real terrain, a route drawn on it, and a flyover along the route.

**Status: planned, nothing implemented yet.** The plan is [`plans/Kart3d.md`](plans/Kart3d.md).

## What it will do first

- Show Kartverket's topographic map on 3D terrain, with a 2D/3D toggle.
- Draw a route from a GPX file or from a host's own data.
- Fly the camera along the route, with play, pause, speed and an elevation profile as the timeline.
- Prepare a GPX on a server: `kart3d prepare route.gpx` prints the cleaned route with terrain heights and honest totals.

Pins, a live position, area layers and drawing a route come after that.

## Data sources

| Source | Used for | Licence and credit |
|---|---|---|
| [Kartverket cache](https://cache.kartverket.no/) | basemap tiles, shown as served | CC BY 4.0, «© Kartverket» |
| [Mapterhorn](https://mapterhorn.com/) | terrain tiles, from Kartverket's 1 m terrain model in Norway | CC BY 4.0 (source data), © Kartverket |

Checked 2026-12-04. Sources are configuration; these are the defaults.

## Private tracks

GPX files are ignored by git everywhere except `test/fixtures/`, which holds small synthetic files only. Never commit a real activity track.

## Licence

MIT, see [`LICENSE`](LICENSE). The map and terrain data have their own licences and credits, listed above.

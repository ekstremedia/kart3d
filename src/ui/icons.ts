/**
 * The interface's icons, as inline SVG built with DOM calls (`createElementNS`): no HTML string, no `data:` URL, no icon
 * font, nothing fetched. They are 24 x 24, drawn with the text colour (`currentColor`), and hidden from screen readers: the
 * button around an icon carries the name. The compass has two classes the stylesheet colours: `kart3d-needle-n` and
 * `kart3d-needle-s`.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export type IconName = 'layers' | 'fit' | 'fullscreen' | 'fullscreenExit' | 'compass' | 'plus' | 'minus' | 'play' | 'pause' | 'stop' | 'chevron' | 'profile' | 'distance' | 'ascent' | 'descent' | 'peak' | 'help' | 'close' | 'follow' | 'zoomReset';

interface Shape {
  /** The path's `d`. */
  d: string;
  /** Drawn as a filled shape (default: a 2 px line). */
  filled?: boolean;
  /** A class for the stylesheet, for a shape that has a colour of its own. */
  className?: string;
}

const ICONS: Record<IconName, Shape[]> = {
  layers: [{ d: 'M12 2.5 3 7.5l9 5 9-5z' }, { d: 'M3 12l9 5 9-5' }, { d: 'M3 16.5l9 5 9-5' }],
  // «Show the whole route»: a route that winds from a start ring to an end ring (not corner brackets, which mean full screen).
  fit: [{ d: 'M7 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z' }, { d: 'M17 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z' }, { d: 'M9.5 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h6.5' }],
  // Full screen: four corner brackets, each pointing out to its corner; leaving it: the same corners pointing in.
  fullscreen: [{ d: 'M4 9V4h5' }, { d: 'M20 9V4h-5' }, { d: 'M4 15v5h5' }, { d: 'M20 15v5h-5' }],
  fullscreenExit: [{ d: 'M9 4v5H4' }, { d: 'M15 4v5h5' }, { d: 'M9 20v-5H4' }, { d: 'M15 20v-5h5' }],
  // Two needles that turn together (the class `kart3d-needle` is on their group): north is the accent, south is quiet.
  compass: [
    { d: 'M12 2.5l4 9.5H8z', filled: true, className: 'kart3d-needle-n' },
    { d: 'M12 21.5l4-9.5H8z', filled: true, className: 'kart3d-needle-s' },
  ],
  plus: [{ d: 'M12 5v14M5 12h14' }],
  minus: [{ d: 'M5 12h14' }],
  play: [{ d: 'M8 5v14l11-7z', filled: true }],
  pause: [{ d: 'M7 5h4v14H7zM13 5h4v14h-4z', filled: true }],
  stop: [{ d: 'M6.5 6.5h11v11h-11z', filled: true }],
  chevron: [{ d: 'M6 9l6 6 6-6' }],
  // The elevation profile: a line of hills over an axis.
  profile: [{ d: 'M3 19h18' }, { d: 'M3 15l5-6 4 3 4-6 5 7' }],
  // The route card's figures. Distance: a measuring line with an arrowhead at each end. Ascent and descent: an arrow up and an
  // arrow down. The highest point: a peak.
  distance: [{ d: 'M3 6v12M21 6v12M3 12h18' }, { d: 'M7 8l-4 4 4 4M17 8l4 4-4 4' }],
  ascent: [{ d: 'M12 20V5' }, { d: 'M5 12l7-7 7 7' }],
  descent: [{ d: 'M12 4v15' }, { d: 'M5 12l7 7 7-7' }],
  peak: [{ d: 'M2.5 20l7-12 4 6 2.5-3.5 5.5 9.5z' }],
  // Help: a question mark in a circle. Close: a cross.
  help: [{ d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z' }, { d: 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7' }, { d: 'M12 17h.01' }],
  close: [{ d: 'M6 6l12 12M18 6L6 18' }],
  // «Følg»: a target, the camera coming back to what it follows.
  follow: [{ d: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' }, { d: 'M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4' }],
  // The camera distance back to the preset's: a magnifying glass with an equals sign in its lens.
  zoomReset: [{ d: 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z' }, { d: 'M15.7 15.7 21 21' }, { d: 'M7.5 9.2h6M7.5 11.8h6' }],
};

/** A new icon element. Every call makes its own, so an icon can sit in several places. */
export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', `kart3d-icon kart3d-icon-${name}`);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const parent = name === 'compass' ? svg.appendChild(document.createElementNS(SVG_NS, 'g')) : svg;
  if (name === 'compass') parent.setAttribute('class', 'kart3d-needle');
  for (const shape of ICONS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shape.d);
    if (shape.filled) {
      path.setAttribute('fill', 'currentColor');
      path.setAttribute('stroke', 'none');
    }
    if (shape.className) path.setAttribute('class', shape.className);
    parent.append(path);
  }
  return svg;
}

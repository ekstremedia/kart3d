// A plain arrow, made the way a host would make its own marker: an element with a drawing in it and a size in CSS (demo.css,
// `.demo-arrow`). It points up on the screen when the viewer turns it to the route's heading on a map that turns with the route.
// The viewer places it and turns it; it never changes what is in it.

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createArrow(): HTMLElement {
  const element = document.createElement('div');
  element.className = 'demo-arrow';
  element.dataset.demoArrow = '';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 2 20 21 12 16.5 4 21z');
  svg.append(path);
  element.append(svg);
  return element;
}

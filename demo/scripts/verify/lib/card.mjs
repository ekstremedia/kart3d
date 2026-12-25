// What the route card shows, and whether anything on the page looks like a time (runs 15, 19 and 23).

// [word, value] of each figure of the card (inside `root`, the viewer's element, or the whole page).
export const cardFigures = (page, root = 'document') =>
  page.evaluate(`[...${root}.querySelectorAll('.kart3d-card-stat')].map((li) => [li.querySelector('.kart3d-card-label').textContent, li.querySelector('.kart3d-card-value').textContent])`);
// Everything the interface puts on the page that could be a time: every text, and every attribute value (titles, labels, data-*),
// of the viewer's element and below it. A date, a clock time, an epoch in milliseconds, the duration given below, a unit of time in words
// or as a letter after a number ("2 t", "3 h", "45 s", "1h20m", "5 min"), or an ISO duration ("PT1H"). A number and "m" or "km" is a length.
// (The geometry of an icon, `d="M3 12h18"` on a `path`, is a drawing and is left out: its «12h18» would look like a time.)
const TIME_SHAPED = String.raw`\d{4}-\d\d-\d\d|\d{1,2}:\d\d|\b1\d{12}\b|\b5423\b|\b(sek|sekund|sekunder|minutt|minutter|time|timer|seconds?|minutes?|hours?)\b|\d\s*(min|[hts])\b|\d[hH]\d|\bP(\d+[YMWD])*T?\d+[YMWDHS]`;
export const timeShapedIn = (page, root = 'document.querySelector(".kart3d-root")') =>
  page.evaluate(`(() => {
    const re = new RegExp(${JSON.stringify(TIME_SHAPED)}, 'i');
    const bad = [];
    const walk = (n) => {
      for (const a of n.attributes ?? []) if (re.test(a.value) && !(a.name === 'd' && n.localName === 'path')) bad.push(a.name + '=' + a.value);
      for (const c of n.childNodes) { if (c.nodeType === 3) { if (re.test(c.textContent)) bad.push(c.textContent); } else walk(c); }
    };
    const root = ${root};
    walk(root);
    return bad;
  })()`);

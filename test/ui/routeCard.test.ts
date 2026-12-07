// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { ProfileData } from '../../src/core/profile.js';
import type { RouteDocument } from '../../src/core/route.js';
import { createRouteCard, describeCard, hasRouteCard } from '../../src/ui/routeCard.js';
import type { CardHost } from '../../src/ui/routeCard.js';
import { en, nb } from '../../src/ui/strings.js';
import type { ProfileInfo } from '../../src/terrain/profileLoader.js';

const route = (extra: Partial<RouteDocument> = {}): RouteDocument => ({
  version: 1,
  segments: [{ coords: [[10, 60, 100], [10.01, 60, 120]] }],
  ...extra,
});

const FULL = { distance_m: 5000, ascent_m: 172.6, descent_m: 140, max_alt_m: 1234 };

describe('describeCard: what the card says for a route', () => {
  it('has the title and the four figures the host supplied, in the order distance, ascent, descent, highest point', () => {
    const card = describeCard(route({ title: 'Rundtur', stats: FULL }), 4800, nb);
    expect(card).toEqual({
      title: 'Rundtur',
      figures: [
        { kind: 'distance', label: 'Distanse', value: '5,0 km' },
        { kind: 'ascent', label: 'Stigning', value: '173 m' },
        { kind: 'descent', label: 'Nedstigning', value: '140 m' },
        { kind: 'highest', label: 'Høyeste punkt', value: '1234 m' },
      ],
    });
  });

  it('writes the numbers the way the language does', () => {
    const card = describeCard(route({ stats: { distance_m: 5000, ascent_m: 10 } }), 0, en);
    expect(card?.figures.map((f) => [f.label, f.value])).toEqual([['Distance', '5.0 km'], ['Ascent', '10 m']]);
  });

  it('leaves out each figure the host did not supply, and invents none', () => {
    for (const key of ['ascent_m', 'descent_m', 'max_alt_m'] as const) {
      const card = describeCard(route({ stats: { [key]: 80 } }), 0, nb);
      expect(card?.figures).toHaveLength(1);
    }
    expect(describeCard(route({ title: 'Kun tittel' }), 0, nb)).toEqual({ title: 'Kun tittel', figures: [] });
    expect(describeCard(route({ stats: { ascent_m: 80 } }), 4000, nb)?.figures.map((f) => f.kind)).toEqual(['distance', 'ascent']);
  });

  it('leaves out a negative or a non-finite figure, and one that is not a number', () => {
    const bad = { distance_m: -1, ascent_m: Number.NaN, descent_m: Infinity, max_alt_m: '900' } as unknown as RouteDocument['stats'];
    expect(describeCard(route({ stats: bad }), 0, nb)).toBeNull();
    const mixed = { ascent_m: -5, descent_m: 60, max_alt_m: -Infinity } as RouteDocument['stats'];
    expect(describeCard(route({ stats: mixed }), 0, nb)?.figures).toEqual([{ kind: 'descent', label: 'Nedstigning', value: '60 m' }]);
  });

  it('keeps a figure of zero: a flat route climbs 0 m', () => {
    expect(describeCard(route({ stats: { ascent_m: 0 } }), 0, nb)?.figures).toEqual([{ kind: 'ascent', label: 'Stigning', value: '0 m' }]);
  });

  it('shows the distance along the drawn route when the host supplied none, and the host\'s own distance over it when it did', () => {
    expect(describeCard(route({ title: 'Eksempel' }), 5000, nb)?.figures).toEqual([{ kind: 'distance', label: 'Distanse', value: '5,0 km' }]);
    expect(describeCard(route({ stats: { distance_m: 12_345 } }), 5000, nb)?.figures[0]?.value).toBe('12 km');
  });

  it('has no distance of its own where the route has no length (or none is known): the figure is left out', () => {
    expect(describeCard(route({ title: 'T' }), 0, nb)?.figures).toEqual([]);
    expect(describeCard(route({ title: 'T' }), null, nb)?.figures).toEqual([]);
    expect(describeCard(route({ title: 'T' }), Number.NaN, nb)?.figures).toEqual([]);
  });

  it('is absent without a title and without any figure', () => {
    expect(describeCard(null, 5000, nb)).toBeNull();
    expect(describeCard(undefined, 5000, nb)).toBeNull();
    expect(describeCard(route(), 0, nb)).toBeNull();
    expect(describeCard(route({ stats: {} }), 0, nb)).toBeNull();
  });

  it('takes a title that is only spaces, or not text, for no title; and cuts the spaces round a real one', () => {
    expect(describeCard(route({ title: '   ' }), 0, nb)).toBeNull();
    expect(describeCard(route({ title: 42 as unknown as string }), 0, nb)).toBeNull();
    expect(describeCard(route({ title: '  Rundtur ' }), 0, nb)?.title).toBe('Rundtur');
  });

  it('never shows the duration: a route with only a duration has no card', () => {
    expect(describeCard(route({ stats: { duration_s: 5400 } }), 0, nb)).toBeNull();
    expect(JSON.stringify(describeCard(route({ stats: { ...FULL, duration_s: 5400 } }), 5000, nb))).not.toContain('5400');
  });
});

/** The part of a route viewer the card reads, with a way to change the route and tell the card. */
function fakeHost(initial: RouteDocument | null | undefined, length_m: number | null = 5000) {
  let current = initial;
  let length = length_m;
  const listeners = new Set<() => void>();
  const host: CardHost = {
    getRoute: () => current as RouteDocument | null,
    getFlyover: () => (length === null ? null : { length_m: length }),
  };
  return {
    host,
    listeners,
    onRouteChange: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setRoute(next: RouteDocument | null, nextLength = length) {
      current = next;
      length = nextLength;
      for (const listener of [...listeners]) listener();
    },
  };
}

const cards: Array<() => void> = [];
afterEach(() => {
  for (const dispose of cards.splice(0)) dispose();
});

function mount(initial: RouteDocument | null | undefined, options: { length?: number | null; strings?: typeof nb } = {}) {
  const fake = fakeHost(initial, options.length === undefined ? 5000 : options.length);
  const card = createRouteCard({ viewer: fake.host, strings: options.strings ?? nb, onRouteChange: fake.onRouteChange });
  document.body.append(card.element);
  cards.push(() => {
    card.dispose();
    card.element.remove();
  });
  return { ...fake, card, el: card.element };
}

describe('hasRouteCard', () => {
  it('is true for a viewer that has a route and a flyover, false for a plain map viewer', () => {
    expect(hasRouteCard(fakeHost(null).host)).toBe(true);
    expect(hasRouteCard({ getState: () => ({}) })).toBe(false);
  });
});

describe('the route card element', () => {
  it('shows the title and each figure with an icon, a word for screen readers and a value with its unit', () => {
    const { el } = mount(route({ title: 'Rundtur', stats: FULL }));
    expect(el.hidden).toBe(false);
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-label')).toBe('Rute');
    expect(el.querySelector('.kart3d-card-title')?.textContent).toBe('Rundtur');
    const items = [...el.querySelectorAll('.kart3d-card-stat')];
    expect(items.map((li) => li.querySelector('.kart3d-card-label')?.textContent)).toEqual(['Distanse', 'Stigning', 'Nedstigning', 'Høyeste punkt']);
    expect(items.map((li) => li.querySelector('.kart3d-card-value')?.textContent)).toEqual(['5,0 km', '173 m', '140 m', '1234 m']);
    for (const li of items) {
      const icon = li.querySelector('svg');
      expect(icon?.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      expect(li.getAttribute('title')).toBe(li.querySelector('.kart3d-card-label')?.textContent);
    }
    expect(el.querySelector('ul')?.getAttribute('role')).toBe('list');
  });

  it('gives each kind of figure its own icon', () => {
    const { el } = mount(route({ stats: FULL }));
    const names = [...el.querySelectorAll('.kart3d-card-stat svg')].map((svg) => svg.getAttribute('class'));
    expect(new Set(names).size).toBe(4);
  });

  it('keeps a long title whole for a pointer (title attribute) and for a screen reader (the text itself): only the stylesheet cuts it', () => {
    const long = 'Fra hytta over fjellet og ned til sjøen langs den gamle stien og tilbake igjen '.repeat(4).trim();
    const { el } = mount(route({ title: long }));
    const title = el.querySelector('.kart3d-card-title') as HTMLElement;
    expect(title.textContent).toBe(long);
    expect(title.title).toBe(long);
  });

  it('has no title element for a route without a title, and no list for a route without figures', () => {
    const noTitle = mount(route({ stats: { ascent_m: 5 } }), { length: null });
    expect(noTitle.el.querySelector('.kart3d-card-title')).toBeNull();
    expect(noTitle.el.querySelectorAll('.kart3d-card-stat')).toHaveLength(1);
    const onlyTitle = mount(route({ title: 'T' }), { length: null });
    expect(onlyTitle.el.querySelector('.kart3d-card-title')?.textContent).toBe('T');
    expect(onlyTitle.el.querySelector('ul')).toBeNull();
  });

  it('shows the viewer\'s own length when the host gave no distance, and the host\'s distance when it did', () => {
    const own = mount(route({ title: 'Eksempel' }), { length: 4200 });
    expect(own.el.querySelector('.kart3d-card-value')?.textContent).toBe('4,2 km');
    const given = mount(route({ stats: { distance_m: 9000 } }), { length: 4200 });
    expect(given.el.querySelector('.kart3d-card-value')?.textContent).toBe('9,0 km');
  });

  it('is absent (hidden and empty) without a route, and for a route with nothing to show', () => {
    for (const nothing of [null, undefined, route(), route({ stats: { duration_s: 600 } })]) {
      const { el } = mount(nothing, { length: 0 });
      expect(el.hidden).toBe(true);
      expect(el.childElementCount).toBe(0);
    }
  });

  it('follows the route: a new one replaces the card, and null removes it', () => {
    const m = mount(route({ title: 'Første', stats: { ascent_m: 10 } }));
    const first = m.el.querySelector('.kart3d-card-title');
    expect(first?.textContent).toBe('Første');
    m.setRoute(route({ title: 'Andre', stats: { descent_m: 20 } }), 1000);
    expect(m.el.querySelector('.kart3d-card-title')?.textContent).toBe('Andre');
    expect([...m.el.querySelectorAll('.kart3d-card-label')].map((n) => n.textContent)).toEqual(['Distanse', 'Nedstigning']);
    expect(m.el.querySelector('.kart3d-card-value')?.textContent).toBe('1,0 km');
    m.setRoute(null, 0);
    expect(m.el.hidden).toBe(true);
    expect(m.el.childElementCount).toBe(0);
    m.setRoute(route({ title: 'Tilbake' }), 0);
    expect(m.el.hidden).toBe(false);
    expect(m.el.querySelector('.kart3d-card-title')?.textContent).toBe('Tilbake');
  });

  it('leaves the DOM alone when the route changed to one that looks the same', () => {
    const m = mount(route({ title: 'Lik', stats: FULL }));
    const before = m.el.querySelector('.kart3d-card-title');
    m.setRoute(route({ title: 'Lik', stats: FULL }));
    expect(m.el.querySelector('.kart3d-card-title')).toBe(before);
  });

  it('says its words in the language it is given', () => {
    const { el } = mount(route({ title: 'Round trip', stats: { distance_m: 5000, max_alt_m: 800 } }), { strings: en });
    expect(el.getAttribute('aria-label')).toBe('Route');
    expect([...el.querySelectorAll('.kart3d-card-label')].map((n) => n.textContent)).toEqual(['Distance', 'Highest point']);
    expect([...el.querySelectorAll('.kart3d-card-value')].map((n) => n.textContent)).toEqual(['5.0 km', '800 m']);
  });

  it('listens until it is disposed, and then no more', () => {
    const m = mount(route({ title: 'A' }));
    expect(m.listeners.size).toBe(1);
    m.card.dispose();
    expect(m.listeners.size).toBe(0);
    m.setRoute(route({ title: 'B' }));
    expect(m.el.querySelector('.kart3d-card-title')?.textContent).toBe('A');
  });

  it('shows a title as text only: markup in it stays text, and no element or handler comes of it', () => {
    const evil = '<img src=x onerror="window.pwned=1"><b>fet</b>';
    const { el } = mount(route({ title: evil }));
    expect(el.querySelector('.kart3d-card-title')?.textContent).toBe(evil);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('b')).toBeNull();
    expect((el.querySelector('.kart3d-card-title') as HTMLElement).title).toBe(evil);
    expect([...el.querySelectorAll('*')].map((node) => node.localName).filter((name) => !['div', 'ul', 'li', 'span', 'svg', 'path'].includes(name))).toEqual([]);
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
  });
});

describe('what never reaches the page: a route with times, a duration and a start', () => {
  const TIMED = route({
    title: 'Tidsstyrt',
    startedAt: '2025-07-14T08:15:30.000Z',
    stats: { ...FULL, duration_s: 5423 },
    segments: [{ coords: [[10, 60, 100], [10.01, 60, 120]], times: [1_752_480_930_000, 1_752_486_353_000] }],
  });

  /** Every piece of text the card puts on the page: text nodes and every attribute value of every element. */
  function everything(root: Element): string[] {
    const out: string[] = [];
    const walk = (node: Element): void => {
      for (const attr of [...node.attributes]) out.push(`${attr.name}=${attr.value}`);
      for (const child of [...node.childNodes]) {
        if (child.nodeType === 3) out.push(child.textContent ?? '');
        else walk(child as Element);
      }
    };
    walk(root);
    return out;
  }

  it('shows no time of day, no date and no duration, in any text, attribute, title, label or data attribute', () => {
    const { el } = mount(TIMED);
    const page = everything(el).join('\n');
    expect(page).toContain('Tidsstyrt');
    for (const shape of ['2025', '1752480930000', '1752486353000', '5423', /\d:\d\d/, /T\d\d:/, /\bsek|\bmin\b|\btimer?\b|\bhours?\b|\bseconds?\b|\bminutes?\b/i]) {
      if (typeof shape === 'string') expect(page, String(shape)).not.toContain(shape);
      else expect(page, String(shape)).not.toMatch(shape);
    }
    expect(el.querySelectorAll('[data-duration],[datetime],time')).toHaveLength(0);
    expect([...el.querySelectorAll('*')].flatMap((node) => [...node.attributes].map((a) => a.name)).filter((name) => name.startsWith('data-'))).toEqual([]);
  });

  it('is the same card as one for the route without them', () => {
    const { el } = mount(TIMED);
    const plain = mount({ ...TIMED, startedAt: undefined, stats: FULL, segments: [{ coords: TIMED.segments[0]!.coords }] });
    expect(el.innerHTML).toBe(plain.el.innerHTML);
  });
});

// ---------------------------------------------------------------------------------------- figures from the profile

/** A profile that climbs 100 m, drops 40 m and ends at 160 m: ascent 100, descent 40, highest 160 (the rule of computeStats). */
const heightsProfile = (source: ProfileData['source'] = 'terrain', heights: Array<number | null> = [60, 100, 160, 120, 120]): ProfileData => ({
  length_m: 4000,
  source,
  distances_m: heights.map((_, i) => i * 1000),
  heights_m: heights,
  min_m: 0,
  max_m: 0,
});

const pairs = (card: ReturnType<typeof describeCard>) => card?.figures.map((f) => [f.kind, f.value]);

describe('describeCard: height figures from the profile', () => {
  const noHeights = route({ title: 'Flat' });

  it('takes ascent, descent and the highest point from the profile when the host gave none (either source)', () => {
    for (const source of ['terrain', 'route'] as const) {
      expect(pairs(describeCard(noHeights, 4000, nb, heightsProfile(source)))).toEqual([
        ['distance', '4,0 km'],
        ['ascent', '100 m'],
        ['descent', '40 m'],
        ['highest', '160 m'],
      ]);
    }
  });

  it('takes only the figures the host left out, each on its own, and shows the host\'s as given', () => {
    const card = describeCard(route({ stats: { ascent_m: 12.4, max_alt_m: 900 } }), 4000, nb, heightsProfile());
    expect(pairs(card)).toEqual([
      ['distance', '4,0 km'],
      ['ascent', '12 m'],
      ['descent', '40 m'],
      ['highest', '900 m'],
    ]);
  });

  it('never replaces a figure the host gave, a given 0 included, and does not touch a card the host filled in', () => {
    const given = { distance_m: 5000, ascent_m: 0, descent_m: 0, max_alt_m: 0 };
    expect(pairs(describeCard(route({ stats: given }), 4000, nb, heightsProfile()))).toEqual([
      ['distance', '5,0 km'],
      ['ascent', '0 m'],
      ['descent', '0 m'],
      ['highest', '0 m'],
    ]);
    expect(describeCard(route({ stats: FULL }), 4800, nb, heightsProfile())).toEqual(describeCard(route({ stats: FULL }), 4800, nb));
  });

  it('a negative or non-finite figure from the host counts as not given', () => {
    const bad = { ascent_m: -1, descent_m: Number.NaN } as RouteDocument['stats'];
    expect(pairs(describeCard(route({ stats: bad }), 0, nb, heightsProfile()))).toEqual([
      ['ascent', '100 m'],
      ['descent', '40 m'],
      ['highest', '160 m'],
    ]);
  });

  it('has none without a profile, and none for a profile without a height', () => {
    expect(pairs(describeCard(noHeights, 4000, nb, null))).toEqual([['distance', '4,0 km']]);
    expect(pairs(describeCard(noHeights, 4000, nb))).toEqual([['distance', '4,0 km']]);
    expect(pairs(describeCard(noHeights, 4000, nb, heightsProfile('terrain', [null, null])))).toEqual([['distance', '4,0 km']]);
  });

  it('a profile that only has a title to go with it makes a card of its own', () => {
    expect(describeCard(route(), 0, nb, heightsProfile())?.figures.map((f) => f.kind)).toEqual(['ascent', 'descent', 'highest']);
  });
});

describe('the route card follows the profile', () => {
  function profiledHost(initial: RouteDocument | null, info: ProfileInfo) {
    let current = info;
    let route = initial;
    const routeListeners = new Set<() => void>();
    const profileListeners = new Set<(info: ProfileInfo) => void>();
    const host: CardHost = {
      getRoute: () => route,
      getFlyover: () => ({ length_m: 4000 }),
      getProfile: () => current,
      on: (_event, listener) => {
        profileListeners.add(listener);
        return () => profileListeners.delete(listener);
      },
    };
    return {
      host,
      profileListeners,
      onRouteChange: (listener: () => void) => {
        routeListeners.add(listener);
        return () => routeListeners.delete(listener);
      },
      setProfile(next: ProfileInfo) {
        current = next;
        for (const listener of [...profileListeners]) listener(next);
      },
      setRoute(next: RouteDocument | null, nextProfile: ProfileInfo) {
        route = next;
        current = nextProfile;
        for (const listener of [...profileListeners]) listener(nextProfile);
        for (const listener of [...routeListeners]) listener();
      },
    };
  }
  const ready = (data: ProfileData): ProfileInfo => ({ status: 'ready', data });
  const loading: ProfileInfo = { status: 'loading', data: null };
  const labels = (el: HTMLElement) => [...el.querySelectorAll('.kart3d-card-stat')].map((li) => `${li.querySelector('.kart3d-card-label')?.textContent} ${li.querySelector('.kart3d-card-value')?.textContent}`);

  function mountProfiled(initial: RouteDocument | null, info: ProfileInfo) {
    const fake = profiledHost(initial, info);
    const card = createRouteCard({ viewer: fake.host, strings: nb, onRouteChange: fake.onRouteChange });
    document.body.append(card.element);
    cards.push(() => {
      card.dispose();
      card.element.remove();
    });
    return { ...fake, card, el: card.element };
  }

  it('shows the three figures as soon as the terrain answers, and not before', () => {
    const m = mountProfiled(route({ title: 'Flat' }), loading);
    expect(labels(m.el)).toEqual(['Distanse 4,0 km']);
    m.setProfile(ready(heightsProfile()));
    expect(labels(m.el)).toEqual(['Distanse 4,0 km', 'Stigning 100 m', 'Nedstigning 40 m', 'Høyeste punkt 160 m']);
  });

  it('shows them at once when the profile is already there (the route\'s own heights), and takes them off when it goes', () => {
    const m = mountProfiled(route(), ready(heightsProfile('route')));
    expect(labels(m.el)).toHaveLength(4);
    m.setProfile({ status: 'unavailable', data: null });
    expect(labels(m.el)).toEqual(['Distanse 4,0 km']);
    m.setProfile({ status: 'none', data: null });
    expect(labels(m.el)).toEqual(['Distanse 4,0 km']);
  });

  it('updates for a new route and its new profile, and keeps what the host gave', () => {
    const m = mountProfiled(route({ title: 'Første' }), ready(heightsProfile()));
    m.setRoute(route({ title: 'Andre', stats: { max_alt_m: 700 } }), ready(heightsProfile('terrain', [10, 30, 20])));
    expect(m.el.querySelector('.kart3d-card-title')?.textContent).toBe('Andre');
    expect(labels(m.el)).toEqual(['Distanse 4,0 km', 'Stigning 20 m', 'Nedstigning 10 m', 'Høyeste punkt 700 m']);
    m.setRoute(null, { status: 'none', data: null });
    expect(m.el.hidden).toBe(true);
  });

  it('a host without a profile (a stand-in) has only what the route gave; dispose lets go of the profile event', () => {
    const plain = mount(route({ title: 'T', stats: { ascent_m: 5 } }));
    expect(labels(plain.el)).toEqual(['Distanse 5,0 km', 'Stigning 5 m']);
    const m = mountProfiled(route(), loading);
    expect(m.profileListeners.size).toBe(1);
    m.card.dispose();
    expect(m.profileListeners.size).toBe(0);
  });
});

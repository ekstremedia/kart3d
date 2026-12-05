import { describe, expect, it } from 'vitest';
import { XmlError, localName, parseXml, type XmlHandler } from '../../src/core/xml.js';

type Event = string;

function events(text: string): Event[] {
  const out: Event[] = [];
  const handler: XmlHandler = {
    open(name, attrs) {
      const a = [...attrs].map(([k, v]) => `${k}=${v}`).join(',');
      out.push(`<${name}${a ? ' ' + a : ''}>`);
    },
    close(name) {
      out.push(`</${name}>`);
    },
    text(value) {
      out.push(`#${value}`);
    },
  };
  parseXml(text, handler);
  return out;
}

function failure(text: string): XmlError {
  try {
    parseXml(text, { open() {}, close() {}, text() {} });
  } catch (error) {
    expect(error).toBeInstanceOf(XmlError);
    return error as XmlError;
  }
  throw new Error('expected parseXml to throw');
}

describe('parseXml events', () => {
  it('reports open, text and close in document order', () => {
    expect(events('<a x="1"><b>hi</b><c/></a>')).toEqual(['<a x=1>', '<b>', '#hi', '</b>', '<c>', '</c>', '</a>']);
  });

  it('accepts single and double quotes and any attribute order, with spaces around =', () => {
    expect(events(`<p lon='10.5' lat = "59.25"/>`)).toEqual(['<p lon=10.5,lat=59.25>', '</p>']);
  });

  it('skips the XML declaration, comments and whitespace between elements', () => {
    expect(events('<?xml version="1.0"?>\n<!-- hello -->\n<a>\n  <!-- x --><b/>\n</a>\n')).toEqual([
      '<a>',
      '<b>',
      '</b>',
      '</a>',
    ]);
  });

  it('delivers CDATA as text without decoding entities in it', () => {
    expect(events('<a><![CDATA[1 < 2 &amp; <b>]]></a>')).toEqual(['<a>', '#1 < 2 &amp; <b>', '</a>']);
  });

  it('decodes the five predefined entities and numeric references in text and attributes', () => {
    expect(events('<a t="&quot;x&quot; &#65;&#x42;">&lt;&amp;&gt;&apos;</a>')).toEqual([
      '<a t="x" AB>',
      "#<&>'",
      '</a>',
    ]);
  });

  it('refuses numeric references to control characters and non-characters, but allows tab, LF and CR', () => {
    expect(events('<a>a&#1;b&#xFFFE;c&#xFFFF;d&#9;e&#10;f&#13;g&#x1F;h&#0;i</a>')).toEqual([
      '<a>',
      '#a&#1;b&#xFFFE;c&#xFFFF;d\te\nf\rg&#x1F;h&#0;i',
      '</a>',
    ]);
  });

  it('decodes numeric references to ordinary characters, including above the BMP', () => {
    expect(events('<a>&#32;&#x20AC;&#x1F600;</a>')).toEqual(['<a>', '# \u20ac\u{1F600}', '</a>']);
  });

  it('leaves an unknown entity as literal text: it is never expanded', () => {
    expect(events('<a>&xxe; &#99999999; &amp</a>')).toEqual(['<a>', '#&xxe; &#99999999; &amp', '</a>']);
  });

  it('keeps the characters of a namespace prefix in the name; localName strips them', () => {
    expect(events('<gpxtpx:hr xmlns:gpxtpx="u">1</gpxtpx:hr>')).toEqual([
      '<gpxtpx:hr xmlns:gpxtpx=u>',
      '#1',
      '</gpxtpx:hr>',
    ]);
    expect(localName('gpxtpx:hr')).toBe('hr');
    expect(localName('trkpt')).toBe('trkpt');
  });

  it('splits text around comments and CDATA, so a consumer has to join it', () => {
    expect(events('<a>one<!-- c -->two<![CDATA[three]]></a>')).toEqual(['<a>', '#one', '#two', '#three', '</a>']);
  });
});

describe('parseXml errors', () => {
  it.each([
    ['empty input', ''],
    ['only whitespace', '  \n '],
    ['plain text', 'hello'],
    ['an unclosed element', '<a><b></b>'],
    ['a mismatched closing tag', '<a><b></a></b>'],
    ['a closing tag with nothing open', '</a>'],
    ['two root elements', '<a/><b/>'],
    ['text after the root', '<a/>junk'],
    ['an unquoted attribute', '<a x=1/>'],
    ['an attribute with no value', '<a x/>'],
    ['an unterminated attribute value', '<a x="1/>'],
    ['a repeated attribute', '<a x="1" x="2"/>'],
    ['an unterminated comment', '<a><!-- oops</a>'],
    ['an unterminated CDATA section', '<a><![CDATA[oops</a>'],
    ['an unterminated tag', '<a'],
    ['a stray <', '<a> < </a>'],
  ])('rejects %s', (_name, text) => {
    expect(failure(text).code).toBe('invalid_xml');
  });

  it('keeps file-derived text in messages short: a 1 MB tag name gives a short message', () => {
    const huge = 'a'.repeat(1_000_000);
    for (const text of [`<${huge}></b>`, `<a><${huge}></a>`, `<a ${huge}/>`, `<a x="1" ${huge}="2" ${huge}="3"/>`]) {
      const error = failure(text);
      expect(error.message.length).toBeLessThan(300);
    }
    const error = failure(`<${huge}></b>`);
    expect(error.message).toContain('\u2026');
  });

  it('says on which line the problem is', () => {
    const error = failure('<a>\n<b>\n</a>');
    expect(error.message).toMatch(/line 3/);
  });
});

describe('parseXml DOCTYPE and entities', () => {
  it('ignores a plain DOCTYPE', () => {
    expect(events('<!DOCTYPE gpx><gpx/>')).toEqual(['<gpx>', '</gpx>']);
  });

  it('rejects an ENTITY declaration in the internal subset, and never expands it', () => {
    const text = '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "boom">]><a>&x;</a>';
    expect(failure(text).code).toBe('entity_declaration');
  });

  it('rejects a billion-laughs payload without expanding it', () => {
    const lols = [
      '<!ENTITY lol "lol">',
      '<!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">',
      '<!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">',
    ].join('');
    const text = `<!DOCTYPE lolz [${lols}]><lolz>&lol3;</lolz>`;
    expect(failure(text).code).toBe('entity_declaration');
  });

  it('rejects an external entity (XXE)', () => {
    const text = '<!DOCTYPE a [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><a>&xxe;</a>';
    expect(failure(text).code).toBe('entity_declaration');
  });

  it('accepts an internal subset without entities, and a "]" inside a comment', () => {
    expect(events('<!DOCTYPE a [<!ELEMENT a (#PCDATA)><!-- ] -->]><a>x</a>')).toEqual(['<a>', '#x', '</a>']);
  });

  it('a "]" inside a quoted string in the internal subset does not end the subset', () => {
    expect(events('<!DOCTYPE a [<!ATTLIST a b CDATA "x]y">]><a>x</a>')).toEqual(['<a>', '#x', '</a>']);
    expect(events("<!DOCTYPE a [<!ATTLIST a b CDATA 'x]y'>]><a/>")).toEqual(['<a>', '</a>']);
  });

  it('a ">" or "]" inside a quoted string outside the subset does not end the DOCTYPE', () => {
    expect(events('<!DOCTYPE a SYSTEM "a>b]c.dtd"><a/>')).toEqual(['<a>', '</a>']);
  });

  it('rejects an unterminated string inside the internal subset or the DOCTYPE', () => {
    expect(failure('<!DOCTYPE a [<!ATTLIST a b CDATA "x]><a/>').code).toBe('invalid_xml');
    expect(failure('<!DOCTYPE a SYSTEM "x><a/>').code).toBe('invalid_xml');
  });

  it('rejects an entity declaration that comes after other declarations and comments', () => {
    const text = '<!DOCTYPE a [<!ELEMENT a ANY><!-- c --><!ATTLIST a b CDATA "1"><!ENTITY x "y">]><a/>';
    expect(failure(text).code).toBe('entity_declaration');
  });

  it('rejects an unterminated DOCTYPE', () => {
    expect(failure('<!DOCTYPE a [<!ELEMENT a ANY>').code).toBe('invalid_xml');
  });
});

/**
 * A small streaming XML tokenizer in plain JavaScript.
 *
 * It exists because `DOMParser` is missing in a worker and `core/` has no DOM. It reports
 * elements and text to a handler as it scans, and builds no tree, so a 20 MB GPX file does not
 * become a 20 MB object graph first.
 *
 * Safety: entity expansion is OFF. Only the five predefined entities (&amp; &lt; &gt; &quot;
 * &apos;) and numeric character references are decoded. Any other `&name;` stays as literal
 * text. A DOCTYPE is skipped, but one that declares an ENTITY is rejected with
 * `entity_declaration`, so nothing like a billion-laughs payload or an external entity can reach
 * the data. DTDs are never loaded.
 *
 * It checks well-formedness where that is cheap (matching tags, one root, quoted attributes,
 * terminated comments) and throws an XmlError with a line number. It is not a validating or
 * fully conforming parser: it does not check name characters or `--` inside comments.
 */

export type XmlErrorCode = 'invalid_xml' | 'entity_declaration';

export class XmlError extends Error {
  readonly code: XmlErrorCode;
  /** Zero-based offset into the text. */
  readonly offset: number;

  constructor(code: XmlErrorCode, message: string, text: string, offset: number) {
    let line = 1;
    for (let i = text.indexOf('\n'); i !== -1 && i < offset; i = text.indexOf('\n', i + 1)) line++;
    super(`${message} (line ${line})`);
    this.name = 'XmlError';
    this.code = code;
    this.offset = offset;
  }
}

/** Longest piece of file text that goes into an error message. */
const MAX_MESSAGE_TEXT = 64;

/** Cuts file-derived text to 64 characters, with an ellipsis, so an error message stays short whatever the file holds. */
export function clipText(value: string): string {
  return value.length > MAX_MESSAGE_TEXT ? `${value.slice(0, MAX_MESSAGE_TEXT)}\u2026` : value;
}

export interface XmlHandler {
  /** Called for every opening tag, and for a self-closing tag followed straight by `close`. */
  open(name: string, attrs: ReadonlyMap<string, string>): void;
  close(name: string): void;
  /**
   * Text between tags, entities decoded. Whitespace-only text is skipped. Text around a comment
   * or a CDATA section arrives in several pieces; join them if you need the whole.
   */
  text(value: string): void;
}

/** `gpxtpx:hr` becomes `hr`. */
export function localName(name: string): string {
  const i = name.indexOf(':');
  return i === -1 ? name : name.slice(i + 1);
}

const PREDEFINED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(value: string): string {
  if (value.indexOf('&') === -1) return value;
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (whole: string, body: string) => {
    if (body.charCodeAt(0) === 35) {
      const code = body.charCodeAt(1) === 120 ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      // Not a legal XML character: leave the reference as literal text. Tab, LF and CR are the
      // only control characters XML allows.
      if (
        code > 0x10ffff ||
        (code >= 0xd800 && code <= 0xdfff) ||
        (code < 0x20 && code !== 9 && code !== 10 && code !== 13) ||
        code === 0xfffe ||
        code === 0xffff ||
        Number.isNaN(code)
      ) {
        return whole;
      }
      return String.fromCodePoint(code);
    }
    // Own property check: a name like "constructor" must not resolve to something inherited.
    return Object.prototype.hasOwnProperty.call(PREDEFINED, body) ? (PREDEFINED[body] as string) : whole;
  });
}

function isSpace(code: number): boolean {
  return code === 32 || code === 10 || code === 13 || code === 9;
}

function isBlank(text: string): boolean {
  for (let i = 0; i < text.length; i++) if (!isSpace(text.charCodeAt(i))) return false;
  return true;
}

/** Scans `<!DOCTYPE ...>` starting at `start` and returns the offset just after it. */
function skipDoctype(text: string, start: number): number {
  let i = start + 9; // after "<!DOCTYPE"
  const n = text.length;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 34 || c === 39) {
      const end = text.indexOf(text[i] as string, i + 1);
      if (end === -1) break;
      i = end + 1;
    } else if (c === 91) {
      // Internal subset, up to the matching "]".
      i++;
      while (i < n) {
        if (text.startsWith('<!--', i)) {
          const end = text.indexOf('-->', i + 4);
          if (end === -1) throw new XmlError('invalid_xml', 'Unterminated comment in DOCTYPE', text, i);
          i = end + 3;
          continue;
        }
        if (text.startsWith('<!ENTITY', i)) {
          throw new XmlError(
            'entity_declaration',
            'The file declares an XML entity, which is not allowed (entity expansion is disabled)',
            text,
            i,
          );
        }
        const d = text.charCodeAt(i);
        if (d === 34 || d === 39) {
          const end = text.indexOf(text[i] as string, i + 1);
          if (end === -1) throw new XmlError('invalid_xml', 'Unterminated string in DOCTYPE', text, i);
          i = end + 1;
          continue;
        }
        if (d === 93) break;
        i++;
      }
      if (i >= n) break;
      i++; // the "]"
    } else if (c === 62) {
      return i + 1;
    } else {
      i++;
    }
  }
  throw new XmlError('invalid_xml', 'Unterminated DOCTYPE', text, start);
}

/** Parses `text` and reports to `handler`. Throws XmlError on malformed input. */
export function parseXml(text: string, handler: XmlHandler): void {
  const n = text.length;
  const stack: string[] = [];
  let rootSeen = false;
  let pos = 0;

  while (pos < n) {
    const lt = text.indexOf('<', pos);
    if (lt === -1) {
      const rest = text.slice(pos);
      if (!isBlank(rest)) {
        throw new XmlError(
          'invalid_xml',
          stack.length === 0 ? 'Text outside the root element' : `Unexpected end of file inside <${clipText(stack[stack.length - 1] as string)}>`,
          text,
          pos,
        );
      }
      break;
    }

    if (lt > pos) {
      const chunk = text.slice(pos, lt);
      if (stack.length === 0) {
        if (!isBlank(chunk)) throw new XmlError('invalid_xml', 'Text outside the root element', text, pos);
      } else if (!isBlank(chunk)) {
        handler.text(decodeEntities(chunk));
      }
    }
    pos = lt;
    const next = text.charCodeAt(pos + 1);

    if (next === 33) {
      // "<!"
      if (text.startsWith('<!--', pos)) {
        const end = text.indexOf('-->', pos + 4);
        if (end === -1) throw new XmlError('invalid_xml', 'Unterminated comment', text, pos);
        pos = end + 3;
      } else if (text.startsWith('<![CDATA[', pos)) {
        const end = text.indexOf(']]>', pos + 9);
        if (end === -1) throw new XmlError('invalid_xml', 'Unterminated CDATA section', text, pos);
        if (stack.length === 0) throw new XmlError('invalid_xml', 'CDATA outside the root element', text, pos);
        const raw = text.slice(pos + 9, end);
        if (raw.length > 0) handler.text(raw);
        pos = end + 3;
      } else if (text.startsWith('<!DOCTYPE', pos)) {
        if (rootSeen) throw new XmlError('invalid_xml', 'DOCTYPE after the root element started', text, pos);
        pos = skipDoctype(text, pos);
      } else {
        throw new XmlError('invalid_xml', 'Unknown markup declaration', text, pos);
      }
    } else if (next === 63) {
      // "<?" processing instruction or the XML declaration.
      const end = text.indexOf('?>', pos + 2);
      if (end === -1) throw new XmlError('invalid_xml', 'Unterminated processing instruction', text, pos);
      pos = end + 2;
    } else if (next === 47) {
      // "</name>"
      const end = text.indexOf('>', pos + 2);
      if (end === -1) throw new XmlError('invalid_xml', 'Unterminated closing tag', text, pos);
      const name = text.slice(pos + 2, end).trim();
      const open = stack.pop();
      const openName = open === undefined ? '' : clipText(open);
      if (open === undefined) throw new XmlError('invalid_xml', `Closing tag </${clipText(name)}> has nothing to close`, text, pos);
      if (open !== name) {
        throw new XmlError('invalid_xml', `Closing tag </${clipText(name)}> does not match <${openName}>`, text, pos);
      }
      handler.close(name);
      pos = end + 1;
    } else {
      pos = parseOpenTag(text, pos, stack, rootSeen, handler);
      rootSeen = true;
    }
  }

  if (stack.length > 0) {
    throw new XmlError('invalid_xml', `The file ends before <${clipText(stack[stack.length - 1] as string)}> is closed`, text, n);
  }
  if (!rootSeen) throw new XmlError('invalid_xml', 'The file has no root element', text, 0);
}

/** Parses an opening tag at `start` (which is a "<"), and returns the offset after it. */
function parseOpenTag(text: string, start: number, stack: string[], rootSeen: boolean, handler: XmlHandler): number {
  const n = text.length;
  let i = start + 1;
  const nameStart = i;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (isSpace(c) || c === 47 || c === 62) break;
    if (c === 60) throw new XmlError('invalid_xml', "Unexpected '<' in a tag name", text, i);
    i++;
  }
  if (i === nameStart) throw new XmlError('invalid_xml', "Unexpected '<' that does not start a tag", text, start);
  const name = text.slice(nameStart, i);
  const shown = clipText(name);
  if (stack.length === 0 && rootSeen) {
    throw new XmlError('invalid_xml', `Second root element <${shown}>; a document has one`, text, start);
  }

  const attrs = new Map<string, string>();
  let selfClosing = false;
  for (;;) {
    while (i < n && isSpace(text.charCodeAt(i))) i++;
    if (i >= n) throw new XmlError('invalid_xml', `Unterminated tag <${shown}`, text, start);
    const c = text.charCodeAt(i);
    if (c === 62) {
      i++;
      break;
    }
    if (c === 47) {
      if (text.charCodeAt(i + 1) !== 62) throw new XmlError('invalid_xml', `Unexpected '/' in tag <${shown}>`, text, i);
      selfClosing = true;
      i += 2;
      break;
    }
    // attribute name
    const attrStart = i;
    while (i < n) {
      const d = text.charCodeAt(i);
      if (isSpace(d) || d === 61 || d === 62 || d === 47 || d === 60) break;
      i++;
    }
    const attrName = text.slice(attrStart, i);
    if (attrName.length === 0) throw new XmlError('invalid_xml', `Bad attribute in tag <${shown}>`, text, i);
    while (i < n && isSpace(text.charCodeAt(i))) i++;
    if (text.charCodeAt(i) !== 61) {
      throw new XmlError('invalid_xml', `Attribute "${clipText(attrName)}" of <${shown}> has no value`, text, i);
    }
    i++;
    while (i < n && isSpace(text.charCodeAt(i))) i++;
    const quote = text.charCodeAt(i);
    if (quote !== 34 && quote !== 39) {
      throw new XmlError('invalid_xml', `Attribute "${clipText(attrName)}" of <${shown}> is not quoted`, text, i);
    }
    const end = text.indexOf(text[i] as string, i + 1);
    if (end === -1) throw new XmlError('invalid_xml', `Attribute "${clipText(attrName)}" of <${shown}> is not closed`, text, i);
    if (attrs.has(attrName)) {
      throw new XmlError('invalid_xml', `Attribute "${clipText(attrName)}" is repeated in <${shown}>`, text, i);
    }
    attrs.set(attrName, decodeEntities(text.slice(i + 1, end)));
    i = end + 1;
  }

  handler.open(name, attrs);
  if (selfClosing) {
    handler.close(name);
  } else {
    stack.push(name);
  }
  return i;
}

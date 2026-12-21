// A small XML reader that remembers where every element stood in the source, so a part of a file
// that Scriptwright does not change can be written back exactly as it was. No DOM needed.

export interface XmlNode {
  name: string;
  /** Attributes in the order they were written. */
  attrs: Record<string, string>;
  children: (XmlNode | string)[];
  /** Where the element starts and ends in the source (end is one past its last character). */
  start: number;
  end: number;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENT[e] ?? m;
  });
}

// Characters no XML file may hold, however they are written: the control characters other than tab
// and the two line ends, U+FFFE and U+FFFF, and half of a surrogate pair. Word and Final Draft refuse
// a file with one in it. They reach a script by pasting (a "vertical tab" from Word, a form feed from a PDF).
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/** The text without the characters a file may not hold. Every other character is left exactly as it is. */
export const xmlSafe = (s: string): string => s.replace(FORBIDDEN, '');

export function encode(s: string): string {
  return xmlSafe(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
export function encodeAttr(s: string): string {
  return encode(s).replace(/"/g, '&quot;');
}

/** Reads a document and answers its root element. Throws with a plain message when it is not XML. */
export function parseXml(src: string): XmlNode {
  let i = 0;
  const n = src.length;
  const fail = (what: string): never => { throw new Error(`This file is not readable XML (${what} at character ${i}).`); };

  function skipMisc(): void {
    for (;;) {
      while (i < n && /\s/.test(src[i])) i++;
      if (src.startsWith('<?', i)) { const e = src.indexOf('?>', i); if (e < 0) fail('unfinished declaration'); i = e + 2; }
      else if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); if (e < 0) fail('unfinished comment'); i = e + 3; }
      else if (src.startsWith('<!', i) && !src.startsWith('<![CDATA[', i)) { const e = src.indexOf('>', i); if (e < 0) fail('unfinished doctype'); i = e + 1; }
      else return;
    }
  }

  function element(): XmlNode {
    const start = i;
    i++; // <
    const m = /^[^\s/>]+/.exec(src.slice(i, i + 200));
    if (!m) fail('a tag with no name');
    const name = m![0];
    i += name.length;
    const attrs: Record<string, string> = {};
    for (;;) {
      while (i < n && /\s/.test(src[i])) i++;
      if (i >= n) fail('unfinished tag');
      if (src[i] === '/') { if (src[i + 1] !== '>') fail('a stray slash'); i += 2; return { name, attrs, children: [], start, end: i }; }
      if (src[i] === '>') { i++; break; }
      const am = /^([^\s=/>]+)\s*=\s*(["'])/.exec(src.slice(i, i + 300));
      if (!am) fail('a broken attribute');
      i += am![0].length;
      const close = src.indexOf(am![2], i);
      if (close < 0) fail('an unfinished attribute');
      attrs[am![1]] = decode(src.slice(i, close));
      i = close + 1;
    }
    const children: (XmlNode | string)[] = [];
    for (;;) {
      if (i >= n) fail(`<${name}> never closed`);
      const lt = src.indexOf('<', i);
      if (lt < 0) fail(`<${name}> never closed`);
      if (lt > i) children.push(decode(src.slice(i, lt)));
      i = lt;
      if (src.startsWith('</', i)) {
        const e = src.indexOf('>', i);
        if (e < 0 || src.slice(i + 2, e).trim() !== name) fail(`<${name}> closed by the wrong tag`);
        i = e + 1;
        return { name, attrs, children, start, end: i };
      }
      if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); if (e < 0) fail('unfinished comment'); i = e + 3; continue; }
      if (src.startsWith('<![CDATA[', i)) { const e = src.indexOf(']]>', i); if (e < 0) fail('unfinished CDATA'); children.push(src.slice(i + 9, e)); i = e + 3; continue; }
      if (src.startsWith('<?', i)) { const e = src.indexOf('?>', i); if (e < 0) fail('unfinished instruction'); i = e + 2; continue; }
      children.push(element());
    }
  }

  skipMisc();
  if (src[i] !== '<') fail('no first element');
  const root = element();
  return root;
}

export const kids = (node: XmlNode, name?: string): XmlNode[] =>
  node.children.filter((c): c is XmlNode => typeof c !== 'string' && (!name || c.name === name));
export const kid = (node: XmlNode, name: string): XmlNode | undefined => kids(node, name)[0];
/** All the text inside an element. */
export const textOf = (node: XmlNode): string => node.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');

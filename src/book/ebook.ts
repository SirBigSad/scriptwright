// The e-book: an EPUB 3 file, which is a small web site in a zip. One page for each chapter, marked for
// what it is, a contents list the reader's device shows, the cover, and a plain style sheet that
// leaves the size and the letters to the reader. Everything the writer typed goes in escaped. Pure.
import { strToU8, zipSync } from 'fflate';
import type { Script } from '../model/ast';
import { ORNAMENTS, langOf } from '../model/book';
import { encode, encodeAttr } from '../formats/xml';
import type { Run } from '../formats/emphasis';
import { bookOrder, bookUnits, runsText, titleWords, unitName } from './text';
import type { BookLine, Unit } from './text';

export interface Cover { bytes: Uint8Array; type: 'image/jpeg' | 'image/png'; w: number; h: number }
/** What a page is, in the words reading devices know: epub:type and the accessibility role that goes with it. */
const TYPE: Record<Unit['role'], [string, string?]> = {
  chapter: ['chapter', 'doc-chapter'], part: ['part', 'doc-part'], prologue: ['prologue', 'doc-prologue'], epilogue: ['epilogue', 'doc-epilogue'], interlude: ['chapter', 'doc-chapter'], copyright: ['copyright-page'],
  dedication: ['dedication', 'doc-dedication'], epigraph: ['epigraph', 'doc-epigraph'], also: ['frontmatter'], foreword: ['foreword', 'doc-foreword'], note: ['afterword', 'doc-afterword'], after: ['backmatter'], loose: ['bodymatter'],
};
const inline = (runs: readonly Run[]): string => runs.map((r) => {
  let t = encode(r.text).replace(/\n/g, '<br/>');
  if (r.underline) t = `<span class="u">${t}</span>`;
  if (r.italic) t = `<em>${t}</em>`;
  if (r.bold) t = `<strong>${t}</strong>`;
  return t;
}).join('');

function htmlLines(lines: readonly BookLine[], ornament: string): string {
  const out: string[] = [];
  let set: 'quote' | 'verse' | null = null, page = false;
  const close = () => { if (set) out.push(set === 'quote' ? '</blockquote>' : '</div>'); set = null; };
  for (const l of lines) {
    if (l.kind === 'page') { page = true; continue; }
    const want: 'quote' | 'verse' | null = l.kind === 'quote' ? 'quote' : l.kind === 'verse' || (l.kind === 'gap' && set === 'verse') ? 'verse' : null;
    if (want !== set) { close(); if (want) out.push(want === 'quote' ? '<blockquote>' : '<div class="verse">'); set = want; }
    const cls = (c: string) => { const x = [c, page ? 'page' : ''].filter(Boolean).join(' '); page = false; return x ? ` class="${x}"` : ''; };
    if (l.kind === 'gap') out.push('<p class="gap">&#160;</p>');
    else if (l.kind === 'break') out.push(ornament ? `<p${cls('break')}>${encode(ornament.replace(/\u2003/g, ' '))}</p>` : `<p${cls('break')}>&#160;</p>`);
    else if (l.kind === 'sub') out.push(`<h2${cls('sub')}>${inline(l.runs)}</h2>`);
    else if (l.kind === 'centre') out.push(`<p${cls('centre')}>${inline(l.runs)}</p>`);
    else out.push(`<p${cls(l.kind === 'p' && l.flush ? 'first' : '')}>${inline(l.runs)}</p>`);
  }
  close();
  return out.join('\n');
}
const CSS = `body { margin: 0 5%; line-height: 1.45; }
p { margin: 0; text-indent: 1.4em; widows: 2; orphans: 2; }
p.first, p.centre, p.break, blockquote > p:first-child, .verse p { text-indent: 0; }
p.centre, p.break { text-align: center; }
p.centre { margin: 1em 0; }
p.break { margin: 1.2em 0; page-break-after: avoid; break-after: avoid; }
.page { page-break-before: always; break-before: page; }
h1 { margin: 18% 0 2.2em; font-size: 1.5em; font-weight: normal; line-height: 1.25; text-align: center; page-break-after: avoid; break-after: avoid; }
h1 .no { display: block; margin-bottom: 0.7em; font-size: 0.6em; letter-spacing: 0.12em; text-transform: uppercase; }
h2.sub { margin: 1.4em 0 0.4em; font-size: 1em; page-break-after: avoid; break-after: avoid; }
h2.sub + p { text-indent: 0; }
blockquote { margin: 1em 1.4em; }
.verse { margin: 1em 1.4em; }
.verse p { padding-left: 1.4em; text-indent: -1.4em; }
.u { text-decoration: underline; }
.quiet { margin-top: 30%; }
.dedication p { font-style: italic; text-align: center; text-indent: 0; }
.copyright p { margin-bottom: 0.7em; font-size: 0.85em; text-indent: 0; }
.title { text-align: center; }
.title p { text-indent: 0; }
.title h1 { margin: 30% 0 0.6em; font-size: 2em; }
.title .author { margin-top: 3em; font-size: 1.2em; }
.title .publisher { margin-top: 6em; }
.cover { margin: 0; padding: 0; text-align: center; }
.cover img { max-width: 100%; max-height: 100%; }
nav ol { list-style: none; padding-left: 0; }
nav ol ol { padding-left: 1.4em; }
nav li { margin: 0.4em 0; }
`;

export interface EpubOptions { cover?: Cover | null; /** When it was made, as an ISO time. */ at?: string }
export function epub(script: Script, opts: EpubOptions = {}): Uint8Array {
  const book = script.book, t = titleWords(script), lang = langOf(book).id, order = bookOrder(bookUnits(script)), orn = ORNAMENTS[book?.orn ?? 'stars'].text;
  const at = (opts.at ?? new Date().toISOString()).replace(/\.\d+Z$/, 'Z');
  const page = (title: string, body: string, cls = '') => strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}">\n<head>\n<title>${encode(title) || 'Untitled'}</title>\n<link rel="stylesheet" type="text/css" href="style.css"/>\n</head>\n<body${cls ? ` class="${cls}"` : ''}>\n${body}\n</body>\n</html>\n`);
  const files: Record<string, Uint8Array> = {}, items: string[] = [], spine: string[] = [], nav: { u: Unit; href: string }[] = [];
  const add = (id: string, href: string, bytes: Uint8Array, type = 'application/xhtml+xml', props = '', inSpine = type === 'application/xhtml+xml') => {
    files[`OEBPS/${href}`] = bytes;
    items.push(`<item id="${id}" href="${href}" media-type="${type}"${props ? ` properties="${props}"` : ''}/>`);
    if (inSpine) spine.push(`<itemref idref="${id}"/>`);
  };
  const cover = opts.cover;
  if (cover) {
    const name = `cover.${cover.type === 'image/png' ? 'png' : 'jpg'}`;
    add('cover-image', name, cover.bytes, cover.type, 'cover-image');
    add('cover', 'cover.xhtml', page('Cover', `<section epub:type="cover"><img src="${name}" alt="${encodeAttr(`Cover of ${t.title}`)}" width="${cover.w}" height="${cover.h}"/></section>`, 'cover'));
  }
  add('titlepage', 'title.xhtml', page(t.title, `<section epub:type="titlepage" class="title">\n<h1>${encode(t.title)}</h1>${t.subtitle ? `\n<p>${encode(t.subtitle)}</p>` : ''}${t.author ? `\n<p class="author">${encode(t.author)}</p>` : ''}${book?.publisher ? `\n<p class="publisher">${encode(book.publisher)}</p>` : ''}\n</section>`));
  let n = 0;
  const put = (u: Unit) => {
    const id = `p${String(++n).padStart(3, '0')}`, href = `${id}.xhtml`, [type, role] = TYPE[u.role], name = unitName(u), quiet = u.role === 'dedication' || u.role === 'epigraph';
    const head = u.silent ? '' : u.label && u.title.length ? `<h1><span class="no">${encode(u.label)}</span> ${inline(u.title)}</h1>\n` : `<h1>${u.title.length ? inline(u.title) : encode(u.label) || (u.kind === 'part' ? 'Part' : '&#160;')}</h1>\n`;
    const cls = quiet ? `quiet${u.role === 'dedication' ? ' dedication' : ''}` : u.role === 'copyright' ? 'copyright' : '';
    add(id, href, page(name || t.title, `<section epub:type="${type}"${role ? ` role="${role}"` : ''}${cls ? ` class="${cls}"` : ''}${u.silent && name ? ` aria-label="${encodeAttr(name)}"` : ''}>\n${head}${htmlLines(u.lines, orn)}\n</section>`));
    if (name && !u.silent) nav.push({ u, href });
  };
  for (const u of [...order.copyright, ...order.also, ...order.quiet, ...order.front]) put(u);
  const first = n + 1;
  for (const u of order.body) put(u);
  if (!nav.length) nav.push({ u: { kind: 'chapter', id: '', role: 'chapter', place: 'body', label: '', title: [{ text: t.title }], silent: false, lines: [] }, href: n ? 'p001.xhtml' : 'title.xhtml' });
  // Chapters stand under their part. What comes after the last part's chapters is the back of the book.
  const tree: { u: Unit; href: string; under: { u: Unit; href: string }[] }[] = [];
  let part: (typeof tree)[number] | null = null;
  for (const x of nav) { if (x.u.kind === 'part') { part = { ...x, under: [] }; tree.push(part); } else if (part && x.u.place === 'body' && x.u.role !== 'epilogue') part.under.push(x); else { part = null; tree.push({ ...x, under: [] }); } }
  const link = (x: { u: Unit; href: string }) => `<a href="${x.href}">${encode(x.u.label ? unitName(x.u) : runsText(x.u.title).trim() || 'Part')}</a>`;
  const start = n >= first ? `p${String(first).padStart(3, '0')}.xhtml` : 'title.xhtml';
  add('nav', 'nav.xhtml', page('Contents', `<nav epub:type="toc" role="doc-toc" id="toc">\n<h1>Contents</h1>\n<ol>\n${tree.map((x) => `<li>${link(x)}${x.under.length ? `\n<ol>\n${x.under.map((y) => `<li>${link(y)}</li>`).join('\n')}\n</ol>\n` : ''}</li>`).join('\n')}\n</ol>\n</nav>\n<nav epub:type="landmarks" hidden="hidden">\n<h2>Guide</h2>\n<ol>\n${cover ? '<li><a epub:type="cover" href="cover.xhtml">Cover</a></li>\n' : ''}<li><a epub:type="toc" href="#toc">Contents</a></li>\n<li><a epub:type="bodymatter" href="${start}">Start of the book</a></li>\n</ol>\n</nav>`), 'application/xhtml+xml', 'nav', false);
  // The contents are read where a printed book has them: after the title page and what follows it.
  spine.splice((cover ? 2 : 1) + order.copyright.length + order.also.length + order.quiet.length, 0, '<itemref idref="nav"/>');
  let k = 0;
  const point = (x: { u: Unit; href: string }, inner = '') => `<navPoint id="n${++k}" playOrder="${k}"><navLabel><text>${encode(x.u.label ? unitName(x.u) : runsText(x.u.title).trim() || 'Part')}</text></navLabel><content src="${x.href}"/>${inner}</navPoint>`;
  const id = `urn:scriptwright:${encode(script.id).replace(/[^\w-]/g, '-')}`;
  // A function, not a string: in a string a title's own $& or $' would mean something to replace.
  const ncx = tree.map((x) => { const open = point(x); return open.replace('</navPoint>', () => `${x.under.map((y) => point(y)).join('')}</navPoint>`); }).join('\n');
  add('ncx', 'toc.ncx', strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${lang}">\n<head><meta name="dtb:uid" content="${id}"/><meta name="dtb:depth" content="${tree.some((x) => x.under.length) ? 2 : 1}"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>\n<docTitle><text>${encode(t.title)}</text></docTitle>\n<navMap>\n${ncx}\n</navMap>\n</ncx>\n`), 'application/x-dtbncx+xml');
  add('css', 'style.css', strToU8(CSS), 'text/css');
  const about = book?.about?.trim();
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${id}</dc:identifier>
<dc:title id="title">${encode(t.title)}</dc:title>
<meta refines="#title" property="title-type">main</meta>${t.subtitle ? `\n<dc:title id="subtitle">${encode(t.subtitle)}</dc:title>\n<meta refines="#subtitle" property="title-type">subtitle</meta>` : ''}
<dc:language>${lang}</dc:language>${t.author ? `\n<dc:creator id="author">${encode(t.author)}</dc:creator>\n<meta refines="#author" property="role" scheme="marc:relators">aut</meta>` : ''}${book?.publisher ? `\n<dc:publisher>${encode(book.publisher)}</dc:publisher>` : ''}${about ? `\n<dc:description>${encode(about)}</dc:description>` : ''}
<meta property="dcterms:modified">${at}</meta>
<meta property="schema:accessMode">textual</meta>${cover ? '\n<meta property="schema:accessMode">visual</meta>' : ''}
<meta property="schema:accessModeSufficient">textual</meta>
<meta property="schema:accessibilityFeature">tableOfContents</meta>
<meta property="schema:accessibilityFeature">readingOrder</meta>
<meta property="schema:accessibilityFeature">structuralNavigation</meta>
<meta property="schema:accessibilityHazard">none</meta>
<meta property="schema:accessibilitySummary">Text that can be made larger and read aloud, with a list of contents.</meta>${cover ? '\n<meta name="cover" content="cover-image"/>' : ''}
</metadata>
<manifest>
${items.join('\n')}
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>
`;
  // The first file must be the kind of file this is, not packed, so that a device can tell at once.
  return zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>\n</container>\n'),
    'OEBPS/content.opf': strToU8(opf), ...files,
  }, { level: 6 });
}

// The manuscript as a Word file: every chapter a real heading that starts its own page, first lines
// set in by the style, the title page and the text in sections of their own so that page 1 is the first
// page of the text. Nothing is laid out with tabs, spaces or empty lines, so an editor can work in it.
import { strToU8, zipSync } from 'fflate';
import type { Script } from '../model/ast';
import { langOf } from '../model/book';
import { PAPER } from '../pagination/paginate';
import { W_NS, para, runsXml } from '../formats/docx';
import { encode, encodeAttr } from '../formats/xml';
import type { Run } from '../formats/emphasis';
import { aboutWords, slug } from './pages';
import { bookUnits, titleWords } from './text';
import type { BookLine } from './text';

const tw = (inches: number) => Math.round(inches * 1440);
const STYLE: Record<Exclude<BookLine['kind'], 'page' | 'break' | 'gap'>, string> = { p: 'BodyText', quote: 'Quote', verse: 'Verse', centre: 'CentredLine', sub: 'Heading3' };

export function manuscriptDocx(script: Script, at = new Date().toISOString()): Uint8Array {
  const book = script.book, t = titleWords(script), units = bookUnits(script).filter((u) => u.role !== 'copyright'), paper = PAPER[script.paper], lang = langOf(book).id;
  const face = book?.courier ? ['Courier New', 'Courier New'] : ['Times New Roman', 'Times New Roman'];
  const runs = (r: readonly Run[]) => runsXml(book?.under ? r.map((x) => (x.italic ? { ...x, italic: undefined, underline: true } : x)) : r);
  const body: string[] = [], text = (style: string, words: string, extra = '') => body.push(para(style, runsXml([{ text: words }]), extra));
  const contact = [t.author, ...t.contact].filter((l, i, a) => l && a.indexOf(l) === i), wide = tw(paper.w - 2), half = Math.floor(wide / 2);
  // Name and address on the left, the length on the right: two cells without lines.
  const cell = (inner: string) => `<w:tc><w:tcPr><w:tcW w:w="${half}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  body.push(`<w:tbl><w:tblPr><w:tblW w:w="${half * 2}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${half}"/><w:gridCol w:w="${half}"/></w:tblGrid><w:tr>${cell((contact.length ? contact : ['']).map((l) => para('Details', runsXml([{ text: l }]))).join(''))}${cell(para('Details', runsXml([{ text: aboutWords(script.blocks) }]), '<w:jc w:val="right"/>'))}</w:tr></w:tbl>`);
  text('Title', t.title, book?.together ? '<w:spacing w:before="1440" w:after="0" w:line="480" w:lineRule="exact"/>' : '');
  if (t.subtitle) text('Subtitle', t.subtitle);
  if (t.author) text('Subtitle', `by ${t.author}`);
  const size = `<w:pgSz w:w="${tw(paper.w)}" w:h="${tw(paper.h)}"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>`;
  const quiet = units.filter((u) => u.role === 'dedication' || u.role === 'epigraph'), rest = units.filter((u) => !quiet.includes(u));
  const lines = (list: readonly BookLine[], dedication = false) => {
    let fresh = false, gap = false;
    for (const l of list) {
      if (l.kind === 'page') { fresh = true; continue; }
      if (l.kind === 'gap') { gap = true; continue; }
      const extra = `${fresh ? '<w:pageBreakBefore/>' : ''}${gap && l.kind === 'verse' ? '<w:spacing w:before="480" w:after="0" w:line="480" w:lineRule="exact"/>' : ''}`;
      fresh = false; gap = false;
      if (l.kind === 'break') body.push(para('SceneBreak', runsXml([{ text: '#' }]), extra));
      else body.push(para(dedication && l.kind === 'p' ? 'CentredLine' : STYLE[l.kind], runs(l.runs), extra));
    }
  };
  for (const u of quiet) { const n = body.length; lines(u.lines, u.role === 'dedication'); if (body[n]) body[n] = body[n].replace(/(<w:pStyle [^>]*\/>)(<w:pageBreakBefore\/>)?/, '$1<w:pageBreakBefore/><w:spacing w:before="3600" w:after="0" w:line="480" w:lineRule="exact"/>'); }
  // The end of the pages that are not counted.
  if (!book?.together) body.push(`<w:p><w:pPr><w:pStyle w:val="Details"/><w:sectPr>${size}</w:sectPr></w:pPr></w:p>`);
  rest.forEach((u, i) => {
    if (!u.silent) {
      const first = i === 0 ? '<w:pageBreakBefore w:val="0"/>' : '';
      const head: Run[] = [...(u.label ? [{ text: u.label }] : []), ...(u.label && u.title.length ? [{ text: '\n' }] : []), ...u.title];
      body.push(para(u.kind === 'part' ? 'Heading1' : 'Heading2', runs(head.length ? head : [{ text: ' ' }]), first));
    }
    lines(u.lines);
  });
  const font = `<w:rFonts w:ascii="${face[0]}" w:hAnsi="${face[0]}" w:cs="${face[1]}" w:eastAsia="${face[1]}"/>`;
  const style = (id: string, name: string, pPr: string, rPr = '', more = '') => `<w:style w:type="paragraph"${/^(?:Heading\d|Title|Subtitle|BodyText|Quote)$/.test(id) ? '' : ' w:customStyle="1"'} w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${more}<w:qFormat/><w:pPr>${pPr}</w:pPr><w:rPr>${rPr}</w:rPr></w:style>`;
  const dbl = (before = 0, after = 0) => `<w:spacing w:before="${before}" w:after="${after}" w:line="480" w:lineRule="exact"/>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="${lang}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl w:val="0"/><w:spacing w:before="0" w:after="0" w:line="480" w:lineRule="exact"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${style('BodyText', 'Body Text', `${dbl()}<w:ind w:firstLine="720"/>`)}
${style('Heading1', 'heading 1', `<w:keepNext/><w:pageBreakBefore/>${dbl(3360, 480)}<w:jc w:val="center"/><w:outlineLvl w:val="0"/>`, '', '<w:next w:val="BodyText"/>')}
${style('Heading2', 'heading 2', `<w:keepNext/><w:pageBreakBefore/>${dbl(3360, 480)}<w:jc w:val="center"/><w:outlineLvl w:val="${rest.some((u) => u.kind === 'part') ? 1 : 0}"/>`, '', '<w:next w:val="BodyText"/>')}
${style('Heading3', 'heading 3', `<w:keepNext/>${dbl()}<w:outlineLvl w:val="2"/>`, '<w:b/>', '<w:next w:val="BodyText"/>')}
${style('Quote', 'Quote', `${dbl()}<w:ind w:left="720" w:right="720"/>`)}
${style('Verse', 'Verse', `${dbl()}<w:ind w:left="1080" w:right="720" w:hanging="360"/>`)}
${style('CentredLine', 'Centred Line', `${dbl()}<w:jc w:val="center"/>`)}
${style('SceneBreak', 'Scene Break', `<w:keepNext/>${dbl()}<w:jc w:val="center"/>`, '', '<w:next w:val="BodyText"/>')}
${style('Title', 'Title', `${dbl(4320)}<w:jc w:val="center"/>`)}
${style('Subtitle', 'Subtitle', `${dbl()}<w:jc w:val="center"/>`)}
${style('Details', 'Contact Details', '<w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="exact"/>')}
${style('Header', 'header', '<w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="exact"/><w:jc w:val="right"/>')}
</w:styles>`;
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', DOC = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${W_NS}" xmlns:r="${R}"><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/>${size}<w:pgNumType w:start="1"/>${book?.together ? '<w:titlePg/>' : ''}</w:sectPr></w:body></w:document>`;
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr xmlns:w="${W_NS}">${para('Header', `${runsXml([{ text: slug(t) ? `${slug(t)} / ` : '' }])}<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>`)}</w:hdr>`;
  const x = (s: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`);
  return zipSync({
    '[Content_Types].xml': x(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${DOC}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${DOC}.styles+xml"/><Override PartName="/word/header1.xml" ContentType="${DOC}.header+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': x(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'docProps/core.xml': x(`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${encode(t.title)}</dc:title><dc:creator>${encode(t.author)}</dc:creator><dc:language>${encodeAttr(lang)}</dc:language><dcterms:modified xsi:type="dcterms:W3CDTF">${at.replace(/\.\d+Z$/, 'Z')}</dcterms:modified></cp:coreProperties>`),
    'word/document.xml': strToU8(doc), 'word/styles.xml': strToU8(styles), 'word/header1.xml': strToU8(header),
    'word/_rels/document.xml.rels': x(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/header" Target="header1.xml"/></Relationships>`),
  }, { level: 6 });
}

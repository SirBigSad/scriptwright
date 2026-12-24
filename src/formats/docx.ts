// Word files (.docx) out and in. A .docx is a zip of XML files; the zip work is done by fflate.
// This file is fetched only when a Word file is asked for or opened (keep it out of static imports).
//
// Out: Courier, the paper and margins of the script, one paragraph style for each kind of line
// with the indents of the script's format (src/model/formats.ts). Capitals are a style ("all
// caps"), not retyped letters, so the words go out exactly as they were written.
// In: each paragraph is read with its style, indent and alignment and becomes a block. A file this
// app wrote comes back line for line; any other Word file is read the way a PDF is: a known style
// name first, then how far in the line starts, then what the words look like.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { creditOf, emptyTitlePage, makeBlock, uid } from '../model/ast';
import type { Block, BlockType, Script, TitlePage } from '../model/ast';
import { frontParts } from '../features/front';
import { comicHeader } from '../features/print';
import { STEP_IN, TEXT_LEFT, autoHeads, forFile, headJoin, headRest, isLyric, markSpread, profileOf, entrances, speakers, whoLine } from '../model/formats';
import type { El, PrintedType } from '../model/formats';
import { LAYOUT, PAPER } from '../pagination/paginate';
import { fromRuns, joinRuns, toRuns } from './emphasis';
import type { Run } from './emphasis';
import { encode, parseXml } from './xml';
import type { XmlNode } from './xml';

const tw = (inches: number) => Math.round(inches * 1440);
const CENTERED = /^>\s*([\s\S]*?)\s*<$/;
export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

/** The style of each kind of line: its id in the file, and the name Word shows. */
const STYLE: Record<PrintedType, [string, string]> = {
  scene: ['SWScene', 'Scene Heading'], action: ['SWAction', 'Action'], character: ['SWCharacter', 'Character'], paren: ['SWParen', 'Parenthetical'],
  dialogue: ['SWDialogue', 'Dialogue'], transition: ['SWTransition', 'Transition'], shot: ['SWShot', 'Shot'], section: ['SWSection', 'Section'],
};
const BY_ID = new Map<string, BlockType>(Object.entries(STYLE).map(([t, [id]]) => [id, t as BlockType]));
const TITLE_STYLES = ['SWTitle', 'SWCredit', 'SWAuthor', 'SWSource', 'SWDraft', 'SWContact', 'SWIssue'] as const;

// ---------- out ----------
/** `go`: an entrance or exit the app underlines by itself. It gets a style of its own, so it is not read back as the writer's mark. */
type OutRun = Run & { go?: true; /** A character style of the app's own: a word or number it worked out, which is not read back as the writer's. */ as?: 'SWNo' | 'SWAuto' | 'SWHow' };
function comings(runs: Run[], names: readonly string[]): OutRun[] {
  const cuts = entrances(runs.map((r) => r.text).join(''), names);
  if (!cuts.length) return runs;
  const out: OutRun[] = [];
  let at = 0;
  for (const r of runs) {
    const from = at, to = at + r.text.length, edges = [from, to, ...cuts.flat().filter((x) => x > from && x < to)].sort((a, b) => a - b);
    for (let k = 0; k + 1 < edges.length; k++) out.push({ ...r, text: r.text.slice(edges[k] - from, edges[k + 1] - from), ...(cuts.some(([a, z]) => edges[k] >= a && edges[k + 1] <= z) ? { go: true as const } : {}) });
    at = to;
  }
  return out;
}
export function runsXml(runs: readonly OutRun[]): string {
  return runs.map((r) => {
    if (!r.text) return '';
    const props = `${r.go || r.as ? `<w:rStyle w:val="${r.as ?? 'SWGo'}"/>` : ''}${r.bold ? '<w:b/>' : ''}${r.italic ? '<w:i/>' : ''}${r.underline ? '<w:u w:val="single"/>' : ''}`;
    const body = r.text.split(/(\n|\t)/).map((part) => (part === '\n' ? '<w:br/>' : part === '\t' ? '<w:tab/>' : part ? `<w:t xml:space="preserve">${encode(part)}</w:t>` : '')).join('');
    return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${body}</w:r>`;
  }).join('');
}
export const para = (style: string, inner: string, extra = '') => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${inner}</w:p>`;

function styleXml(id: string, name: string, el: El, right: number): string {
  const left = el.align ? 0 : tw(el.left - TEXT_LEFT);
  const rightInd = el.align ? 0 : Math.max(0, tw(right - el.left - el.width / 10));
  const keep = !!el.hug || id === 'SWScene' || id === 'SWSection' || id === 'SWCharacter' || id === 'SWParen';
  return `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="SWBase"/><w:pPr>${keep ? '<w:keepNext/>' : ''}${el.newPage ? '<w:pageBreakBefore/>' : ''}`
    + `<w:spacing w:before="${el.before * 240}" w:after="${(el.after ?? 0) * 240}" w:line="${el.double ? 480 : 240}" w:lineRule="exact"/><w:ind w:left="${left}" w:right="${rightInd}"/>${el.align ? `<w:jc w:val="${el.align}"/>` : ''}</w:pPr>`
    + `<w:rPr>${el.bold ? '<w:b/>' : ''}${el.italic ? '<w:i/>' : ''}${el.caps ? '<w:caps/>' : ''}${el.underline ? '<w:u w:val="single"/>' : ''}</w:rPr></w:style>`;
}

/** The script as the bytes of a .docx file. Notes and synopses are left out, as they are in print. */
export function writeDocx(whole: Script): Uint8Array {
  const { script, P, deep } = forFile(whole, profileOf(whole.format, whole.pageSet));
  const paper = PAPER[script.paper];
  const right = Math.min(LAYOUT.right, paper.w - 1);
  const heads = autoHeads(script.blocks, P, true);
  const body: string[] = [];
  const opensPage = P.el.scene.newPage && script.blocks.find((b) => b.type !== 'note' && b.type !== 'synopsis' && (b.type !== 'section' || P.printSection))?.type === 'scene';

  const tp = script.titlePage;
  const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  const titled = !!(tp.title.trim() || tp.author.trim());
  if (titled) {
    body.push(para('SWTitle', runsXml([{ text: tp.title.trim() || script.title }])));
    for (const [style, text] of [['SWIssue', tp.issue ?? ''], ['SWCredit', creditOf(tp)], ['SWAuthor', tp.author], ['SWSource', tp.source], ['SWDraft', tp.draft], ['SWContact', tp.contact]] as const)
      for (const l of lines(text)) body.push(para(style, runsXml([{ text: l }])));
    // A comic page starts a new sheet by itself: a break as well would leave an empty one.
    if (!(P.id === 'comic' && opensPage)) body.push('<w:p><w:pPr><w:pStyle w:val="SWBreak"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>');
  }

  const front = frontParts(script);
  for (const f of front) {
    body.push(para('SWFrontHead', runsXml([{ text: f.head }])));
    for (const [name, said] of f.rows) body.push(para('SWFront', name ? `${runsXml([{ text: `${name}${said ? ':' : ''}` }])}${said ? `<w:r><w:tab/></w:r>${runsXml([{ text: said }])}` : ''}` : runsXml([{ text: said }]), name ? `<w:tabs><w:tab w:val="left" w:pos="${tw(2)}"/></w:tabs><w:ind w:left="${tw(2)}" w:hanging="${tw(2)}"/>` : ''));
  }
  if (front.length) body.push('<w:p><w:pPr><w:pStyle w:val="SWBreak"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>');

  const names = P.entrances ? speakers(script.blocks) : [];
  const words = (b: Block): Run[] => {
    let text = b.text.replace(/\[\[[\s\S]*?\]\]/g, '');
    if (isLyric(P, b)) text = text.replace(/^\s*~\s*/, '');
    if (b.type === 'character') text = text.replace(/\s*\^\s*$/, '');
    if (b.type === 'section') text = text.replace(/^#+\s*/, '');
    const runs = toRuns(text);
    return b.type === 'action' && names.length ? comings(runs, names) : runs;
  };
  const blocks = script.blocks;
  let omitted = false;
  /** Balloons counted on this comic page, and the kind of line just printed. */
  let cue = 0, was: PrintedType | null = null;
  /** The name waiting for its speech, in formats that print it beside the speech. */
  let who: Run[] | null = null;
  /** (HOW) waiting to run into the speech after it. */
  let how: Run[] | null = null;
  /** Inside a choice, a line is set in. */
  const inset = (b: Block) => { const d = deep(b), el = P.el[b.type as PrintedType]; return d && !el.align ? `<w:ind w:left="${tw(el.left - TEXT_LEFT + d * STEP_IN)}" w:right="0"/>` : ''; };
  const own = () => { if (how) { body.push(para(STYLE.paren[0], runsXml(how))); how = null; } };
  const alone = () => { if (who) { body.push(para(STYLE.character[0], runsXml(who))); who = null; } };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'scene') omitted = !!b.omitted;
    if (b.type !== 'dialogue' && b.type !== 'note') own();
    if (b.type !== 'paren' && b.type !== 'dialogue' && b.type !== 'note') alone();
    if (b.type === 'note' || b.type === 'synopsis') continue;
    if (b.type === 'pageBreak') { body.push('<w:p><w:pPr><w:pStyle w:val="SWBreak"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>'); continue; }
    if (b.type === 'scene' && b.omitted) { body.push(para(STYLE.scene[0], runsXml([{ text: 'OMITTED' }]))); continue; }
    if (omitted && b.type !== 'section') continue;
    // Two speeches side by side: a table of two columns with no lines round it.
    if (P.dual && b.dualGroup && b.dualSide === 'L' && b.type === 'character') {
      let k = i;
      const side = (s: 'L' | 'R') => { const out: Block[] = []; while (k < blocks.length && blocks[k].dualGroup === b.dualGroup && blocks[k].dualSide === s) out.push(blocks[k++]); return out; };
      const L = side('L'), R = side('R');
      if (L.length && R.length) {
        const half = Math.floor(tw(right - TEXT_LEFT) / 2);
        const cell = (list: Block[]) => `<w:tc><w:tcPr><w:tcW w:w="${half}" w:type="dxa"/></w:tcPr>${list.map((x) => para(STYLE[x.type as PrintedType][0], runsXml(words(x)), `<w:ind w:left="${x.type === 'character' ? tw(1) : x.type === 'paren' ? tw(0.5) : 0}" w:right="${tw(0.1)}"/>`)).join('') || '<w:p/>'}</w:tc>`;
        body.push(`<w:tbl><w:tblPr><w:tblW w:w="${half * 2}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${half}"/><w:gridCol w:w="${half}"/></w:tblGrid><w:tr>${cell(L)}${cell(R)}</w:tr></w:tbl>`);
        i = k - 1;
        continue;
      }
    }
    const centered = b.type === 'action' && CENTERED.test(b.text);
    const head = heads.get(b.id);
    let runs: OutRun[] = centered ? toRuns(b.text.replace(CENTERED, '$1')) : words(head ? { ...b, text: headRest(head, b.text) } : b);
    const as = P.id === 'comic' ? { as: 'SWAuto' as const } : {};
    if (head) runs = runs.some((r) => r.text.trim()) ? [{ text: head + headJoin(head), ...as }, ...runs] : [{ text: head, ...as }];
    if (b.type === 'scene') cue = 0;
    if (!runs.some((r) => r.text.trim())) continue;
    const el = P.el[b.type as PrintedType];
    if (P.beside && b.type === 'character') { who = [...runs, { text: ':' }]; continue; }
    if (el.parens && !centered && !/^\(.*\)$/s.test(runs.map((r) => r.text).join(''))) runs = [{ text: '(' }, ...runs, { text: ')' }];
    if (centered) { body.push(para('SWCentered', runsXml(runs))); continue; }
    if (who) {
      // The name at the left, a tab, then the speech hanging beside it.
      const speech = tw(P.el.dialogue.left - TEXT_LEFT), name = tw(P.el.character.left - TEXT_LEFT);
      body.push(para('SWCue', `${runsXml(who)}<w:r><w:tab/></w:r>${runsXml(runs)}`, `<w:tabs><w:tab w:val="left" w:pos="${speech}"/></w:tabs><w:ind w:left="${speech}" w:hanging="${speech - name}"/>`));
      who = null;
      continue;
    }
    if (!P.beside && P.number === 'scene' && b.type === 'character') {
      // Numbered down each comic page. The number hangs before the name, so names and words start at
      // the same place; (HOW) goes up beside the name. Real indents: nothing here is a tab or a run of spaces.
      const no = String(++cue), next = blocks[i + 1];
      const line: OutRun[] = [{ text: `${no}. `, as: 'SWNo' }, ...runs];
      if (P.cueParen && next?.type === 'paren' && next.text.trim()) {
        const said = toRuns(next.text).map((r) => r.text).join('').trim(), how = /^\(.*\)$/s.test(said) ? said : `(${said})`;
        if (runs.reduce((n, r) => n + r.text.length, 1) + how.length <= P.el.character.width) { line.push({ text: ` ${how}`, as: 'SWHow' }); i++; }
      }
      body.push(para(STYLE.character[0], runsXml(line), `<w:ind w:left="${tw(P.el.character.left - TEXT_LEFT)}" w:hanging="${tw((no.length + 2) / 10)}"/>`));
      was = b.type;
      continue;
    }
    if (P.inlineParen && b.type === 'paren') { how = runs; continue; }
    if (how) {
      // The bracket is a run with a style of its own, so reading the file back knows where it ends.
      body.push(para('SWSpoken', `<w:r><w:rPr><w:rStyle w:val="SWHow"/></w:rPr><w:t xml:space="preserve">${encode(how.map((r) => r.text).join(''))}</w:t></w:r>${runsXml([{ text: ' ' }, ...runs])}`));
      how = null;
      continue;
    }
    if (isLyric(P, b)) { body.push(para('SWLyric', runsXml(runs))); continue; }
    const hugged = b.type === 'action' && !!was && !!P.el[was].hug;
    was = b.type as PrintedType;
    body.push(para(STYLE[b.type as PrintedType][0], runsXml(runs), (hugged ? '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="exact"/>' : '') + inset(b)));
    const w = b.type === 'scene' ? whoLine(P, blocks, i) : '';
    if (w) body.push(para('SWWho', runsXml([{ text: w }])));
  }
  own();
  alone();

  const font = '<w:rFonts w:ascii="Courier Prime" w:hAnsi="Courier Prime" w:cs="Courier New" w:eastAsia="Courier New"/>';
  const plainStyle = (id: string, name: string, pPr: string, rPr = '') => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="SWBase"/><w:pPr>${pPr}</w:pPr><w:rPr>${rPr}</w:rPr></w:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="exact"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="SWBase"><w:name w:val="Normal"/><w:rPr>${font}<w:sz w:val="24"/></w:rPr></w:style>
${(Object.keys(STYLE) as PrintedType[]).map((t) => styleXml(STYLE[t][0], STYLE[t][1], P.el[t], right)).join('\n')}
${plainStyle('SWCentered', 'Centered', '<w:spacing w:before="240" w:after="0" w:line="240" w:lineRule="exact"/><w:jc w:val="center"/>')}
${plainStyle('SWCue', 'Cue', '<w:spacing w:before="240" w:after="0" w:line="240" w:lineRule="exact"/>')}
${plainStyle('SWBreak', 'Page Break', '')}${P.inlineParen ? '\n' + styleXml('SWSpoken', 'Dialogue with How', P.el.dialogue, right) + '\n<w:style w:type="character" w:customStyle="1" w:styleId="SWHow"><w:name w:val="How"/><w:rPr><w:caps/></w:rPr></w:style>' : ''}${P.who ? '\n' + plainStyle('SWWho', 'Who Is Here', '<w:keepNext/>') : ''}${P.entrances ? '\n<w:style w:type="character" w:customStyle="1" w:styleId="SWGo"><w:name w:val="Entrance"/><w:rPr><w:u w:val="single"/></w:rPr></w:style>' : ''}${P.id === 'comic' ? ['SWNo', 'SWAuto', 'SWHow'].map((id, k) => `\n<w:style w:type="character" w:customStyle="1" w:styleId="${id}"><w:name w:val="${['Balloon Number', 'Counted Heading', 'How'][k]}"/></w:style>`).join('') : ''}${P.id === 'game' ? '\n' + plainStyle('SWGame', 'Game Script', '') : ''}${P.lyric ? '\n' + styleXml('SWLyric', 'Lyric', P.lyric, right) : ''}${front.length ? '\n' + plainStyle('SWFrontHead', 'Cast Page Heading', '<w:keepNext/><w:spacing w:before="480" w:after="0" w:line="240" w:lineRule="exact"/><w:jc w:val="center"/>', '<w:u w:val="single"/>') + '\n' + plainStyle('SWFront', 'Cast Page', '<w:spacing w:before="240" w:after="0" w:line="240" w:lineRule="exact"/>') : ''}
${plainStyle('SWTitle', 'Script Title', '<w:spacing w:before="3600" w:after="240" w:line="240" w:lineRule="exact"/><w:jc w:val="center"/>', '<w:b/><w:caps/><w:u w:val="single"/>')}
${([...(tp.issue ? ['SWIssue'] : []), 'SWCredit', 'SWAuthor', 'SWSource']).map((id) => plainStyle(id, `Script ${id.slice(2)}`, '<w:spacing w:before="240" w:after="0" w:line="240" w:lineRule="exact"/><w:jc w:val="center"/>')).join('\n')}
${plainStyle('SWDraft', 'Script Draft', '<w:spacing w:before="2880" w:after="0" w:line="240" w:lineRule="exact"/>')}
${plainStyle('SWContact', 'Script Contact', '')}
</w:styles>`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W_NS}"${P.header ? ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' : ''}><w:body>${body.join('')}<w:sectPr>${P.header ? `<w:headerReference w:type="default" r:id="rId2"/>` : ''}<w:pgSz w:w="${tw(paper.w)}" w:h="${tw(paper.h)}"/><w:pgMar w:top="${tw(1)}" w:right="${tw(paper.w - right)}" w:bottom="${tw(1)}" w:left="${tw(1.5)}" w:header="720" w:footer="720" w:gutter="0"/>${P.header && titled ? '<w:titlePg/>' : ''}</w:sectPr></w:body></w:document>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${P.header ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${P.header ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : ''}</Relationships>`;
  // The title, the issue and the writer at the top of every sheet, with the sheet's number at the right.
  const top = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr xmlns:w="${W_NS}">${para('SWBase', runsXml([{ text: comicHeader(script) }]))}${para('SWBase', '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>', '<w:jc w:val="right"/>')}</w:hdr>`;
  return zipSync({
    '[Content_Types].xml': strToU8(types), '_rels/.rels': strToU8(rels),
    'word/document.xml': strToU8(doc), 'word/styles.xml': strToU8(styles), 'word/_rels/document.xml.rels': strToU8(docRels), ...(P.header ? { 'word/header1.xml': strToU8(top) } : {}),
  }, { level: 6 });
}

// ---------- in ----------
const local = (name: string) => name.slice(name.indexOf(':') + 1);
const sub = (n: XmlNode | undefined, name: string): XmlNode | undefined => n && n.children.find((c): c is XmlNode => typeof c !== 'string' && local(c.name) === name);
const subs = (n: XmlNode, name: string): XmlNode[] => n.children.filter((c): c is XmlNode => typeof c !== 'string' && local(c.name) === name);
const attr = (n: XmlNode | undefined, name: string): string | undefined => {
  if (!n) return undefined;
  for (const [k, v] of Object.entries(n.attrs)) if (local(k) === name) return v;
  return undefined;
};
/** An on/off property: present means on, unless it says 0, false or none. */
const flag = (n: XmlNode | undefined): boolean | undefined => (n ? !/^(0|false|off|none)$/i.test(attr(n, 'val') ?? '1') : undefined);

interface StyleInfo { name: string; basedOn?: string; left?: number; jc?: string; bold?: boolean; italic?: boolean; underline?: boolean; caps?: boolean }
export interface ReadPara {
  runs: Run[]; text: string; style: string; styleName: string;
  /** Twips in from the left margin. */
  left: number; jc: string; pageBreak: boolean; caps: boolean;
  /** In a comic script this app wrote: the heading it counted, and (HOW) from beside a name. Neither is in `runs`. */
  auto?: string; how?: string;
  /** The cell of a two-column table row it stood in. */
  cell?: { group: string; side: 'L' | 'R' };
  /** A footnote or an endnote. It comes right after the paragraph that names it. */
  note?: true;
}

const GAME_STYLE = 'SWGame';
function readStyles(xml: string | undefined): Map<string, StyleInfo> {
  const out = new Map<string, StyleInfo>();
  if (!xml) return out;
  let root: XmlNode;
  try { root = parseXml(xml); } catch { return out; }
  for (const s of subs(root, 'style')) {
    const id = attr(s, 'styleId');
    if (!id || (attr(s, 'type') ?? 'paragraph') !== 'paragraph') continue;
    const pPr = sub(s, 'pPr'), rPr = sub(s, 'rPr'), ind = sub(pPr, 'ind');
    const left = attr(ind, 'left') ?? attr(ind, 'start');
    out.set(id, {
      name: attr(sub(s, 'name'), 'val') ?? id, basedOn: attr(sub(s, 'basedOn'), 'val'),
      left: left !== undefined && Number.isFinite(+left) ? +left : undefined, jc: attr(sub(pPr, 'jc'), 'val'),
      bold: flag(sub(rPr, 'b')), italic: flag(sub(rPr, 'i')), underline: flag(sub(rPr, 'u')), caps: flag(sub(rPr, 'caps')),
    });
  }
  return out;
}
/** A style's own setting, or the one of the style it is based on. */
function inherited<K extends keyof StyleInfo>(styles: Map<string, StyleInfo>, id: string, key: K): StyleInfo[K] | undefined {
  for (let k = 0, at: string | undefined = id; at && k < 12; k++) {
    const s = styles.get(at);
    if (!s) return undefined;
    if (s[key] !== undefined) return s[key];
    at = s.basedOn;
  }
  return undefined;
}

/** Struck out by "track changes", or settings: nothing in here is part of the text. */
const GONE = /^(?:del|moveFrom|pPr|rPr|sectPr|sdtPr|sdtEndPr|tblPr|tblGrid|trPr|tcPr)$/;
/** The same thing written twice, for new and for old versions of Word: only one of them is read. */
const oneOf = (n: XmlNode): XmlNode | undefined => sub(n, 'Choice') ?? sub(n, 'Fallback');
const nodes = (n: XmlNode): XmlNode[] => (local(n.name) === 'AlternateContent' ? [oneOf(n)].filter((x) => !!x) : n.children.filter((c): c is XmlNode => typeof c !== 'string' && !GONE.test(local(c.name))));
/** The nearest elements of a name, however deep they are wrapped (content controls, custom XML). It does not look inside those named in `not`. */
function near(n: XmlNode, name: string, not = ''): XmlNode[] {
  return nodes(n).flatMap((c) => (local(c.name) === name ? [c] : local(c.name) === not ? [] : near(c, name, not)));
}
/** The text boxes that hang on a paragraph, and the notes it names. */
const boxesOf = (p: XmlNode): XmlNode[] => near(p, 'txbxContent', 'p');
const notesOf = (p: XmlNode): string[] => nodes(p).flatMap((c) => { const k = local(c.name); return k === 'footnoteReference' || k === 'endnoteReference' ? [`${k.slice(0, -9)} ${attr(c, 'id')}`] : k === 'p' || k === 'txbxContent' ? [] : notesOf(c); });
/** Every word of a part of the file, paragraph by paragraph, found without a thought for what it is: what was read is measured against this. */
function wordsOf(root: XmlNode): number {
  let n = 0;
  const all = (p: XmlNode): void => {
    let text = '';
    const walk = (x: XmlNode) => {
      for (const c of nodes(x)) {
        const k = local(c.name);
        if (k === 'p') all(c);
        else if (k === 't') text += c.children.filter((s) => typeof s === 'string').join('');
        else if (k === 'tab' || k === 'cr' || (k === 'br' && attr(c, 'type') !== 'page')) text += ' ';
        else if (k === 'noBreakHyphen') text += '-';
        else walk(c);
      }
    };
    walk(p);
    n += countWords(text);
  };
  all(root);
  return n;
}
export const countWords = (t: string): number => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

function readPara(p: XmlNode, styles: Map<string, StyleInfo>): ReadPara {
  const pPr = sub(p, 'pPr');
  const style = attr(sub(pPr, 'pStyle'), 'val') ?? '';
  const ind = sub(pPr, 'ind');
  const leftAttr = attr(ind, 'left') ?? attr(ind, 'start');
  const left = leftAttr !== undefined && Number.isFinite(+leftAttr) ? +leftAttr : inherited(styles, style, 'left') ?? 0;
  const jc = attr(sub(pPr, 'jc'), 'val') ?? inherited(styles, style, 'jc') ?? 'left';
  const base = { bold: !!inherited(styles, style, 'bold'), italic: !!inherited(styles, style, 'italic'), underline: !!inherited(styles, style, 'underline') };
  const runs: Run[] = [];
  let pageBreak = false;
  const set: Pick<ReadPara, 'auto' | 'how'> = {};
  const caps = !!inherited(styles, style, 'caps');
  const walk = (n: XmlNode) => {
    // Words struck out by "track changes" are not part of the script any more, and a text box is read by itself.
    for (const c of nodes(n)) {
      const name = local(c.name);
      if (name === 'txbxContent' || name === 'p') continue;
      if (name !== 'r') { walk(c); continue; }
      const rPr = sub(c, 'rPr');
      // What the style already does is not emphasis: only what this run adds.
      const run: Run = { text: '' };
      const b = flag(sub(rPr, 'b')), it = flag(sub(rPr, 'i')), u = flag(sub(rPr, 'u'));
      if (b && !base.bold) run.bold = true;
      if (it && !base.italic) run.italic = true;
      if (u && !base.underline) run.underline = true;
      const runCaps = flag(sub(rPr, 'caps'));
      for (const t of c.children) {
        if (typeof t === 'string') continue;
        const tn = local(t.name);
        if (tn === 't') { const s = t.children.filter((x): x is string => typeof x === 'string').join(''); run.text += runCaps ? s.toUpperCase() : s; }
        else if (tn === 'tab') run.text += '\t';
        else if (tn === 'br' || tn === 'cr') { if (attr(t, 'type') === 'page') pageBreak = true; else run.text += '\n'; }
        else if (tn === 'noBreakHyphen') run.text += '-';
        else if (tn === 'ruby') run.text += near(t, 'rubyBase').flatMap((x) => near(x, 't')).map((x) => x.children.join('')).join('');
      }
      // A balloon's number, a counted heading and the bracket beside a name: the app made or moved them.
      const by = attr(sub(rPr, 'rStyle'), 'val');
      if (by === 'SWNo') continue;
      if (by === 'SWAuto') { set.auto = (set.auto ?? '') + run.text; continue; }
      if (by === 'SWHow' && style === STYLE.character[0]) { set.how = (set.how ?? '') + run.text; continue; }
      if (run.text) runs.push(run);
    }
  };
  walk(p);
  return { runs, text: runs.map((r) => r.text).join(''), style, styleName: (styles.get(style)?.name ?? style).toLowerCase(), left, jc, pageBreak, caps, ...set };
}

/** What a style's name says the line is, in a file some other program wrote. */
function byName(name: string): BlockType | null {
  if (/scene|slug/.test(name)) return 'scene';
  if (/paren/.test(name)) return 'paren';
  if (/character|speaker|cue/.test(name)) return 'character';
  if (/dialog|speech/.test(name)) return 'dialogue';
  if (/transition/.test(name)) return 'transition';
  if (/\bshot\b/.test(name)) return 'shot';
  if (/action|description|general|stage dir/.test(name)) return 'action';
  return null;
}
const isHeading = (t: string) => /^(INT\.?\/EXT\.?|INT\/EXT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)[ .]/i.test(t);
const isCaps = (t: string) => /\p{L}/u.test(t) && t === t.toUpperCase();

/** Emphasis that covers a whole heading, name or transition is how the line was set, not a mark. */
function textOf(p: ReadPara, type: BlockType, own = false): string {
  let runs = p.runs.map((r) => ({ ...r, text: r.text.replace(/\t/g, ' ') }));
  const whole = (k: 'bold' | 'italic' | 'underline') => runs.filter((r) => r.text.trim()).every((r) => r[k]);
  if (type === 'scene' || type === 'character' || type === 'transition' || type === 'shot' || type === 'section') {
    for (const k of ['bold', 'italic', 'underline'] as const) if (whole(k)) runs = runs.map((r) => { const c = { ...r }; delete c[k]; return c; });
  }
  let text = fromRuns(joinRuns(runs)).replace(/[ \t]+\n/g, '\n').trim();
  // In a file from elsewhere, capitals set as a style are the only place the capitals are. In a file
  // this app wrote they are how the format prints the line, and the words stay as they were typed.
  if (p.caps && !own && (type === 'action' || type === 'dialogue' || type === 'paren')) text = text.toUpperCase();
  return text;
}

/** The most a Word file's inner files may unpack to (a small zip can hold gigabytes: it is refused unread), and the most paragraphs read. */
export const DOCX_MAX_BYTES = 30 * 1024 * 1024;
export const DOCX_MAX_PARAS = 60000;
const TOO_BIG = 'That Word file is too big to read here (over 30 MB once unpacked). Split it into smaller files in Word, or save it as a PDF and open that.';
const TOO_LONG = 'That Word file has more than 60,000 paragraphs, which is too many to read here. Split it into smaller files in Word first.';

export interface DocxRead { blocks: Block[]; titlePage: Partial<TitlePage>; /** True when the file was written by this app. */ own: boolean; /** A comic script this app wrote: its headings are counted, not typed. */ comic?: true; /** A game script this app wrote: its numbers, links and conditions stand in the words. */ game?: true }

/** Every paragraph of a Word file in reading order. Throws with a plain message when it is not one. */
export const readParas = (bytes: Uint8Array): ReadPara[] => openDocx(bytes).paras;
/** `lost`: words of the file that are in none of the paragraphs. `apart`: what stands outside the text, at the top and foot of the pages and in comments. */
export interface WordFile { paras: ReadPara[]; styles: Map<string, StyleInfo>; lost: number; apart: string[] }
const PARTS = /^word\/(?:document|styles|footnotes|endnotes|comments|header\d*|footer\d*)\.xml$/;
export function openDocx(bytes: Uint8Array): WordFile {
  let files: Record<string, Uint8Array>;
  // The size is read from the zip's own list before anything is unpacked.
  let tooBig = false, size = 0;
  try {
    files = unzipSync(bytes, { filter: (f) => {
      if (!PARTS.test(f.name)) return false;
      size += f.originalSize;
      if (size > DOCX_MAX_BYTES) { tooBig = true; return false; }
      return true;
    } });
  } catch { throw new Error('That Word file could not be opened.'); }
  if (tooBig) throw new Error(TOO_BIG);
  if (files['word/document.xml'] && files['word/document.xml'].length > DOCX_MAX_BYTES) throw new Error(TOO_BIG);
  const main = files['word/document.xml'];
  if (!main) throw new Error('That file is not a Word document (.docx).');
  let root: XmlNode;
  try { root = parseXml(strFromU8(main)); } catch { throw new Error('That Word file could not be read.'); }
  const styles = readStyles(files['word/styles.xml'] ? strFromU8(files['word/styles.xml']) : undefined);
  const bodyNode = sub(root, 'body');
  if (!bodyNode) throw new Error('That Word file could not be read.');

  // Every paragraph in reading order. A table row of two cells is taken as two speeches side by side.
  const paras: ReadPara[] = [];
  const push = (r: ReadPara) => { if (paras.length >= DOCX_MAX_PARAS) throw new Error(TOO_LONG); paras.push(r); };
  const part = (name: string): XmlNode | null => {
    const f = files[`word/${name}.xml`];
    if (!f) return null;
    try { return parseXml(strFromU8(f)); } catch { throw new Error('That Word file could not be read.'); }
  };
  // Footnotes and endnotes by their number. The first two are the lines Word draws above them.
  const notes = new Map<string, XmlNode>();
  for (const kind of ['footnote', 'endnote']) for (const n of subs(part(`${kind}s`) ?? { name: '', attrs: {}, children: [], start: 0, end: 0 }, kind)) if (!/eparator|Notice/.test(attr(n, 'type') ?? '')) notes.set(`${kind} ${attr(n, 'id')}`, n);
  let all = wordsOf(bodyNode);
  const note = (id: string) => { const n = notes.get(id); if (!n) return; notes.delete(id); all += wordsOf(n); take(n, { note: true }); };
  /** `as`: the cell or the note it all stands in. */
  const take = (n: XmlNode, as: Pick<ReadPara, 'cell' | 'note'> = {}) => {
    for (const c of nodes(n)) {
      const name = local(c.name);
      if (name === 'p') {
        push({ ...readPara(c, styles), ...as });
        for (const b of boxesOf(c)) take(b, as);
        for (const id of notesOf(c)) note(id);
      } else if (name === 'tbl') {
        for (const row of near(c, 'tr', 'tbl')) {
          const cells = near(row, 'tc', 'tbl');
          // Two speeches side by side. A table inside a cell belongs to that cell.
          const group = cells.length === 2 && !as.cell && !as.note ? uid() : '';
          cells.forEach((cell, k) => take(cell, group ? { cell: { group, side: k === 0 ? 'L' : 'R' } } : as));
        }
      } else take(c, as);
    }
  };
  take(bodyNode);
  // A note that no paragraph names is kept too, at the end, but for one whose place in the text was struck out.
  const src = strFromU8(main);
  for (const id of [...notes.keys()]) { const [kind, n] = id.split(' '); if (![...src.matchAll(new RegExp(`<w:${kind}Reference\\b[^>]*>`, 'g'))].some((m) => new RegExp(`w:id=["']${n}["']`).test(m[0]))) note(id); }
  const apart: string[] = [];
  for (const name of Object.keys(files).filter((f) => /(?:header|footer)\d*\.xml$|comments\.xml$/.test(f)).sort()) {
    let root: XmlNode;
    try { root = parseXml(strFromU8(files[name])); } catch { continue; }
    // The number of the page alone is not worth naming.
    for (const p of near(root, 'p')) { const t = readPara(p, styles).text.replace(/\s+/g, ' ').trim(); if (/\p{L}/u.test(t) && !apart.includes(t)) apart.push(t); }
  }
  return { paras, styles, lost: Math.max(0, all - paras.reduce((n, p) => n + countWords(p.text), 0)), apart };
}

/** Reads a .docx file's bytes into blocks. Throws with a plain message when it is not a Word file. */
export function readDocx(bytes: Uint8Array): DocxRead {
  const { paras, styles } = openDocx(bytes);
  const own = paras.some((p) => BY_ID.has(p.style) || p.style === 'SWSpoken' || p.style === 'SWLyric');
  const titlePage: Partial<TitlePage> = {};
  const blocks: Block[] = [];

  // The left edge of the writing in a file from elsewhere: the smallest indent a fair share of the lines start at.
  const count = new Map<number, number>();
  let total = 0;
  for (const p of paras) if (p.text.trim().length >= 4 && !p.cell && !p.note && p.jc !== 'center' && p.jc !== 'right') { const k = Math.round(p.left / 72) * 72; count.set(k, (count.get(k) ?? 0) + 1); total++; }
  const edge = [...count.entries()].filter(([, n]) => n >= Math.max(1, total * 0.04)).sort((a, b) => a[0] - b[0])[0]?.[0] ?? 0;
  // With no indents and no styles to go by, only the words are left to tell the lines apart.
  const flat = !own && count.size <= 1 && !paras.some((p) => byName(p.styleName));

  const add = (type: BlockType, p: ReadPara, text = textOf(p, type, own)) => {
    if (type !== 'pageBreak' && !text) return;
    blocks.push(makeBlock(type, text, p.cell && (type === 'character' || type === 'paren' || type === 'dialogue') ? { dualGroup: p.cell.group, dualSide: p.cell.side } : {}));
  };
  const lastType = () => blocks.findLast((b) => b.type !== 'note')?.type;

  // For each paragraph, the next one after it with words in it (worked out once, from the end).
  const nextWords: number[] = new Array<number>(paras.length).fill(-1);
  for (let i = paras.length - 1, at = -1; i >= 0; i--) { nextWords[i] = at; if (paras[i].text.trim() && !paras[i].note) at = i; }

  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    const t = p.text.replace(/\t/g, ' ').trim();
    if (p.pageBreak && !t) {
      // The break after a title page is the title page's own; any other one is the writer's.
      if (own && blocks.length === 0) continue;
      if (blocks.length) blocks.push(makeBlock('pageBreak', ''));
      continue;
    }
    if (own && p.auto) {
      // PAGE ONE and Panel 2 are counted again: only what the writer added is a word of the script.
      const type = BY_ID.get(p.style) ?? 'scene', words = textOf(p, type, own);
      blocks.push(makeBlock(type, /^PAGES /.test(p.auto) ? markSpread(words, true) : words));
      continue;
    }
    if (!t) continue;
    // A footnote stays beside the text: it is not printed as a line of the script.
    if (p.note) { add('note', p); continue; }
    // ----- a file this app wrote: the style says exactly what the line is -----
    if (own) {
      const ti = (TITLE_STYLES as readonly string[]).indexOf(p.style);
      if (ti >= 0) {
        const key = (['title', 'credit', 'author', 'source', 'draft', 'contact', 'issue'] as const)[ti];
        titlePage[key] = titlePage[key] && key !== 'title' && key !== 'credit' ? `${titlePage[key]}\n${t}` : t;
        continue;
      }
      // The cast page and who is in a scene are worked out again by the app: nothing in them is a line of the script.
      if (p.style === 'SWWho' || p.style === 'SWFrontHead' || p.style === 'SWFront') continue;
      if (p.style === 'SWLyric') { add('dialogue', p, `~${textOf(p, 'dialogue', own)}`); continue; }
      if (p.style === 'SWSpoken') {
        const said = textOf(p, 'dialogue', own), m = /^(\([^()]*\))\s+([\s\S]+)$/.exec(said);
        if (m) { add('paren', p, m[1]); add('dialogue', p, m[2]); } else add('dialogue', p, said);
        continue;
      }
      if (p.style === 'SWCentered') { add('action', p, `> ${textOf(p, 'action', own)} <`); continue; }
      if (p.style === 'SWCue') {
        // "NAME:<tab>speech" back into a name and what is said.
        const cut = p.runs.findIndex((r) => r.text.includes('\t'));
        const whoRuns = cut < 0 ? [] : p.runs.slice(0, cut), said = cut < 0 ? p.runs : p.runs.slice(cut + 1);
        const whoText = fromRuns(whoRuns).trim().replace(/:$/, '');
        if (whoText) blocks.push(makeBlock('character', whoText));
        const saidText = fromRuns(said).trim();
        if (saidText) blocks.push(makeBlock(/^\(.*\)$/s.test(saidText) ? 'paren' : 'dialogue', saidText));
        continue;
      }
      const type = BY_ID.get(p.style);
      if (type) { add(type, p); if (p.how?.trim()) blocks.push(makeBlock('paren', p.how.trim())); continue; }
    }
    // ----- any other Word file -----
    let type = byName(p.styleName);
    if (!type && p.cell) type = !blocks.length || blocks[blocks.length - 1].dualSide !== p.cell.side || blocks[blocks.length - 1].dualGroup !== p.cell.group ? 'character' : /^\(/.test(t) ? 'paren' : 'dialogue';
    if (!type && /^heading [1-3]$|^title$/.test(p.styleName)) type = 'section';
    if (!type && flat) {
      const next = nextWords[i] >= 0 ? paras[nextWords[i]] : undefined;
      const prev = lastType();
      if (isHeading(t)) type = 'scene';
      else if (isCaps(t) && /TO:$|^FADE (IN|OUT)[.:]?$/.test(t)) type = 'transition';
      else if (/^\(/.test(t) && (prev === 'character' || prev === 'dialogue')) type = 'paren';
      else if (prev === 'character' || prev === 'paren') type = 'dialogue';
      else if (isCaps(t) && t.length <= 40 && !/[.!?]$/.test(t) && next && !isCaps(next.text.trim()) && p.jc !== 'right') type = 'character';
      else type = 'action';
    }
    if (!type) {
      const off = (p.left - edge) / 1440;
      if (p.jc === 'right') type = 'transition';
      else if (p.jc === 'center') type = isCaps(t) && t.length <= 40 && !isHeading(t) ? 'character' : 'action';
      else if (off < 0.45) type = isHeading(t) ? 'scene' : isCaps(t) && /TO:$/.test(t) ? 'transition' : 'action';
      else if (off < 1.35) type = 'dialogue';
      else if (off < 1.95) type = /^\(/.test(t) ? 'paren' : 'dialogue';
      else if (off < 3.2) type = /^\(/.test(t) ? 'paren' : 'character';
      else type = 'transition';
      // A speech needs a name over it: set-in lines with no name above them are quoted action.
      if ((type === 'dialogue' || type === 'paren') && lastType() !== 'character' && lastType() !== 'dialogue' && lastType() !== 'paren') type = 'action';
    }
    if (type === 'action' && p.jc === 'center' && !own) { add('action', p, `> ${textOf(p, 'action', own)} <`); continue; }
    if (type === 'character') { add(type, p, textOf(p, type, own).replace(/\s*\(CONT['’]D\)\s*$/i, '')); continue; }
    add(type, p);
  }
  while (blocks.length && blocks[blocks.length - 1].type === 'pageBreak') blocks.pop();
  return { blocks, titlePage, own, ...(own && paras.some((p) => p.auto) ? { comic: true as const } : {}), ...(own && styles.has(GAME_STYLE) ? { game: true as const } : {}) };
}

/** A whole script from a Word file. */
export function titleFromDocx(read: DocxRead, fallback: string): { title: string; titlePage: TitlePage } {
  const title = (read.titlePage.title ?? '').replace(/[*_]/g, '').trim() || fallback;
  return { title, titlePage: { ...emptyTitlePage(title), credit: '', ...read.titlePage, title } };
}

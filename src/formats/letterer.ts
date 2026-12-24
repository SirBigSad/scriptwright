// The lettering script: what the letterer puts on the pages, and nothing else. Page by page and panel
// by panel, numbered as on the page. Every place on the line is a real paragraph indent, never a tab or
// a run of spaces, so the words can be copied straight into the lettering. Pure; fetched when it is
// asked for (docx.ts brings the zip maker with it).
import { strToU8, zipSync } from 'fflate';
import type { Script } from '../model/ast';
import { BEFORE, beforePages, comicPages } from '../model/comic';
import type { ComicPage, Said } from '../model/comic';
import { numberWord } from '../model/formats';
import { wayOf } from '../model/planner';
import type { Way } from '../model/planner';
import { PAPER } from '../pagination/paginate';
import { comicHeader } from '../features/print';
import { W_NS, para, runsXml } from './docx';
import { toRuns } from './emphasis';
import type { Run } from './emphasis';
import { rtfRuns, rtfText } from './rich';

/** One balloon, caption or sound: its number on the page (0: it has none, because no speaker stands over it in the script), whose it is and how, and its words. */
export interface LetterLine { no: number; who: string; what: string; runs: Run[] }
export interface LetterPanel { name: string; lines: LetterLine[] }
export interface LetterPage { head: string; chapter: string; note: string; panels: LetterPanel[] }

const VOICE: Record<Said['voice'], string> = { plain: 'balloon', thought: 'thought balloon', whisper: 'whispered balloon', burst: 'burst balloon', off: 'balloon, speaker out of the picture' };
/** The words with one space between them, wherever the marks for heavy and slanted letters stand. */
export function cleanRuns(raw: string): Run[] {
  const out: Run[] = [];
  let open = true;
  for (const r of toRuns(raw.replace(/\[\[[\s\S]*?\]\]/g, ' '))) {
    let t = r.text.replace(/\s+/g, ' ');
    if (open) t = t.replace(/^ /, '');
    if (!t) continue;
    open = t.endsWith(' ');
    out.push({ ...r, text: t });
  }
  const last = out[out.length - 1];
  if (last) { last.text = last.text.trimEnd(); if (!last.text) out.pop(); }
  return out;
}
/** "a caption", "a sound", or how the balloon is drawn, with whatever else the writer said about it. */
function whatOf(s: Said): string {
  if (s.kind === 'sound') return 'sound';
  const name = s.kind === 'caption' ? 'caption' : VOICE[s.voice], how = s.how.replace(/\s+/g, ' ').trim().toLowerCase();
  const said = s.kind === 'balloon' && (s.voice !== 'plain') && /^(thought|thinking|thinks|whisper|whispers|whispering|burst|off|o\.?s\.?|o\.?p\.?)$/.test(how);
  return how && !said ? `${name}, ${how}` : name;
}
const headOf = (p: ComicPage): string => (p.spread ? `PAGES ${numberWord(p.n)} AND ${numberWord(p.n + 1)}` : `PAGE ${numberWord(p.n)}`);
export function letterPages(blocks: Script['blocks']): LetterPage[] {
  let chapter = '';
  // Words above the first page heading are lettered too: they stand first, under a heading of their own.
  const early = beforePages(blocks);
  return [...(early?.panels.some((x) => x.said.some((s) => cleanRuns(s.raw).length)) ? [early] : []), ...comicPages(blocks)].map((p) => {
    const mine = p.chapter && p.chapter !== chapter ? p.chapter.replace(/\s+/g, ' ') : '';
    chapter = p.chapter;
    if (p.omitted) return { head: headOf(p), chapter: mine, note: 'Left out of the book.', panels: [] };
    const panels = p.panels.map((x) => ({
      name: x.id ? `Panel ${x.n}` : 'Before the first panel',
      lines: x.said.map((s) => ({ no: s.no, who: s.kind === 'balloon' ? s.who.replace(/\s*\([^)]*\)/g, '').trim() || s.who : '', what: whatOf(s), runs: cleanRuns(s.raw) })).filter((l) => l.runs.length),
    })).filter((x) => x.lines.length || x.name !== 'Before the first panel');
    return { head: p.n ? headOf(p) : BEFORE.toUpperCase(), chapter: mine, note: panels.some((x) => x.lines.length) ? '' : 'Nothing to letter on this page.', panels };
  });
}
const DIRECTION: Record<Way, string> = {
  ltr: '', rtl: 'This book reads from right to left. In every panel the first balloon is the one nearest the top right.',
  down: 'This book is one long scroll. Each page here is one stretch of it, read from the top down.',
};
const labelOf = (l: LetterLine): Run[] => (l.who ? [{ text: l.who, bold: true }, { text: ` (${l.what})` }] : [{ text: l.what.toUpperCase(), bold: true }]);
const heading = (script: Script) => comicHeader(script), KIND = 'Lettering script';

/** The Word file. Every kind of line is a named style: change the style and the whole script follows. */
export function letteringDocx(script: Script): Uint8Array {
  const paper = PAPER[script.paper], tw = (i: number) => Math.round(i * 1440), way = wayOf(script.comic), body: string[] = [];
  body.push(para('LSTitle', runsXml([{ text: heading(script) }])), para('LSNote', runsXml([{ text: `${KIND}. Numbers are the balloon numbers of the comic script. Heavy and slanted words are marked as the writer marked them.${DIRECTION[way] ? ` ${DIRECTION[way]}` : ''}` }])));
  letterPages(script.blocks).forEach((p) => {
    if (p.chapter) body.push(para('LSChapter', runsXml([{ text: p.chapter }])));
    body.push(para('LSPage', runsXml([{ text: p.head }])));
    if (p.note) { body.push(para('LSNote', runsXml([{ text: p.note }]))); return; }
    for (const x of p.panels) {
      body.push(para('LSPanel', runsXml([{ text: x.lines.length ? x.name : `${x.name}. No words.` }]), x.lines.length ? '' : '<w:keepNext w:val="0"/>'));
      for (const l of x.lines) body.push(para('LSWho', runsXml([...(l.no ? [{ text: `${l.no}. ` }] : []), ...labelOf(l)])), para('LSWords', runsXml(l.runs)));
    }
  });
  const font = '<w:rFonts w:ascii="Courier Prime" w:hAnsi="Courier Prime" w:cs="Courier New" w:eastAsia="Courier New"/>';
  const style = (id: string, name: string, p: string, r = '') => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="LSBase"/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const styles = `${top}<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="LSBase"><w:name w:val="Normal"/></w:style>`
    + style('LSTitle', 'Lettering Title', '<w:spacing w:after="60"/>', '<w:b/><w:sz w:val="28"/>') + style('LSNote', 'Lettering Note', '<w:spacing w:before="60" w:after="60"/>', '<w:i/><w:sz w:val="20"/>')
    + style('LSChapter', 'Lettering Chapter', '<w:keepNext/><w:spacing w:before="480"/><w:outlineLvl w:val="0"/>', '<w:b/>')
    + style('LSPage', 'Lettering Page', `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="auto"/></w:pBdr><w:spacing w:before="480" w:after="60"/><w:outlineLvl w:val="1"/>`, '<w:b/>')
    + style('LSPanel', 'Lettering Panel', '<w:keepNext/><w:spacing w:before="240"/>', '<w:b/>')
    + style('LSWho', 'Lettering Who', `<w:keepNext/><w:spacing w:before="120"/><w:ind w:left="${tw(0.8)}" w:hanging="${tw(0.4)}"/>`, '<w:sz w:val="20"/>')
    + style('LSWords', 'Lettering Words', `<w:ind w:left="${tw(0.8)}" w:right="${tw(0.5)}"/>`) + '</w:styles>';
  const header = `${top}<w:hdr xmlns:w="${W_NS}">${para('LSBase', runsXml([{ text: `${heading(script)}. ${KIND}` }]))}${para('LSBase', '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>', '<w:jc w:val="right"/>')}</w:hdr>`;
  const doc = `${top}<w:document xmlns:w="${W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:pgSz w:w="${tw(paper.w)}" w:h="${tw(paper.h)}"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006', APP = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  return zipSync({
    '[Content_Types].xml': strToU8(`${top}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${APP}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${APP}.styles+xml"/><Override PartName="/word/header1.xml" ContentType="${APP}.header+xml"/></Types>`),
    '_rels/.rels': strToU8(`${top}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/document.xml': strToU8(doc), 'word/styles.xml': strToU8(styles), 'word/header1.xml': strToU8(header),
    'word/_rels/document.xml.rels': strToU8(`${top}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/header" Target="header1.xml"/></Relationships>`),
  }, { level: 6 });
}

/** The same for older word processors. */
export function letteringRtf(script: Script): string {
  const paper = PAPER[script.paper], tw = (i: number) => Math.round(i * 1440), way = wayOf(script.comic);
  const line = (set: string, text: string) => `\\pard${set} ${text}\\par`;
  const out = [`{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fmodern\\fprq1 Courier Prime;}{\\f1\\fmodern\\fprq1 Courier New;}}`,
    `\\paperw${tw(paper.w)}\\paperh${tw(paper.h)}\\margl1440\\margr1440\\margt1440\\margb1440\\f0\\fs24`,
    `{\\info{\\title ${rtfText(`${script.titlePage.title || script.title}: lettering script`)}}}`,
    `{\\header \\pard ${rtfText(`${heading(script)}. ${KIND}`)}\\par\\pard\\qr {\\field{\\*\\fldinst PAGE}{\\fldrslt 1}}\\par}`,
    line('\\sa60', `{\\b\\fs28 ${rtfText(heading(script))}}`),
    line('\\sa60', `{\\i\\fs20 ${rtfText(`${KIND}. Numbers are the balloon numbers of the comic script.${DIRECTION[way] ? ` ${DIRECTION[way]}` : ''}`)}}`)];
  for (const p of letterPages(script.blocks)) {
    if (p.chapter) out.push(line('\\sb480\\keepn', `{\\b ${rtfText(p.chapter)}}`));
    out.push(line('\\sb480\\sa60\\keepn\\brdrb\\brdrs\\brdrw10\\brsp40', `{\\b ${p.head}}`));
    if (p.note) { out.push(line('\\sb60', `{\\i\\fs20 ${rtfText(p.note)}}`)); continue; }
    for (const x of p.panels) {
      out.push(line(`\\sb240${x.lines.length ? '\\keepn' : ''}`, `{\\b ${x.lines.length ? x.name : `${x.name}. No words.`}}`));
      for (const l of x.lines) out.push(line(`\\sb120\\li${tw(0.8)}\\fi-${tw(0.4)}\\keepn\\fs20`, `${l.no ? `${l.no}. ` : ''}${rtfRuns(labelOf(l))}`), line(`\\sb0\\li${tw(0.8)}\\ri${tw(0.5)}\\fs24`, rtfRuns(l.runs)));
    }
  }
  return `${out.join('\n')}\n}`;
}

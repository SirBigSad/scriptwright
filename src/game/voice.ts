// The recording script: one actor's lines, scene by scene, each with its id, how it is said, the line
// before it and room to note the takes. As a PDF and as a Word file. Fetched only when asked for.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import { strToU8, zipSync } from 'fflate';
import type { Paper } from '../model/ast';
import { PAPER } from '../pagination/paginate';
import { safe, wrapText } from '../formats/pdf';
import type { PdfFonts } from '../formats/pdf';
import { W_NS, para, runsXml } from '../formats/docx';
import type { LineRow, Part } from './lines';

const IN = 72, TAKES = 5;
const intro = 'Name each recording by its line id and the take: ';
const example = (p: Part): string => { const r = p.scenes[0]?.rows[0]; return r ? `${r.id}_1.wav, ${r.id}_2.wav` : ''; };
const count = (p: Part): string => `${p.lines} ${p.lines === 1 ? 'line' : 'lines'}, ${p.words} ${p.words === 1 ? 'word' : 'words'}`;
const how = (r: LineRow): string => (r.how ? `(${r.how})` : '');

/** Lines cut to so many, the last one ending with "…" when there was more. */
export function shorten(lines: readonly string[], most: number, width: number): string[] {
  if (lines.length <= most) return [...lines];
  // The font has no … of its own: it is printed as three dots, which have to fit too.
  const last = lines[most - 1], room = Math.max(1, width - 3);
  return [...lines.slice(0, most - 1), `${(last.length > room ? last.slice(0, room).replace(/[\ud800-\udbff]$|\s+\S*$/, '') : last).trimEnd()}…`];
}
const cutTo = (t: string, most: number): string => (t.length > most ? shorten([t, ''], 1, most)[0] : t);

/** `odd`: letters the font cannot draw, printed as "?". */
export async function voicePdf(title: string, list: readonly Part[], fonts: PdfFonts, paper: Paper): Promise<{ bytes: Uint8Array; odd: number }> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit); doc.setTitle(`${title}: recording script`); doc.setCreator('Scriptwright'); doc.setProducer('Scriptwright');
  const regular = await doc.embedFont(fonts.regular, { subset: true }), bold = await doc.embedFont(fonts.bold, { subset: true }), italic = await doc.embedFont(fonts.italic, { subset: true });
  const W = PAPER[paper].w * IN, H = PAPER[paper].h * IN, L = 0.9 * IN, R = W - 0.75 * IN, INK = rgb(0, 0, 0), SOFT = rgb(0.36, 0.36, 0.36), RULE = rgb(0.72, 0.72, 0.72);
  const TX = L + 1.45 * IN, WORDS = 12, SMALL = 9;
  const wide = (size: number, w = R - TX): number => Math.floor(w / (size * 0.6));
  let pg: PDFPage | null = null, y = 0, no = 0, odd = 0;
  const asks = (t: string): number => t.split('?').length - 1;
  const put = (t: string, x: number, at: number, size: number, font: PDFFont, color = INK, counted = true) => { const s = safe(font, t); if (counted) odd += asks(s) - asks(t); if (s.trim()) pg!.drawText(s, { x, y: at, size, font, color }); };
  const page = (p: Part) => {
    pg = doc.addPage([W, H]); no++;
    put(cutTo(title, 50), L, H - 0.55 * IN, SMALL, regular, SOFT, doc.getPageCount() === 1);
    const right = `${cutTo(p.who, 34)}  ${no}`; put(right, R - right.length * SMALL * 0.6, H - 0.55 * IN, SMALL, regular, SOFT, false);
    y = H - 0.95 * IN;
  };
  /** Room for one more line, on a new page when this one is full. */
  const down = (p: Part, high: number) => { if (y - high < 0.6 * IN) page(p); y -= high; };
  for (const p of list) {
    no = 0; page(p);
    wrapText(p.who, wide(20, R - L)).forEach((l, k) => { y -= k ? 22 : 14; put(l, L, y, 20, bold); }); y -= 18; put(count(p), L, y, 10, regular, SOFT);
    for (const l of wrapText(`${intro}${example(p)}`, wide(10, R - L))) { y -= 13; put(l, L, y, 10, regular, SOFT); }
    y -= 10;
    for (const s of p.scenes) {
      s.rows.forEach((r, k) => {
        // What comes before only gives the actor their bearings, so it may be shortened. The conditions may not.
        const before = shorten(wrapText(r.before, wide(SMALL)), 3, wide(SMALL)), only = r.when ? wrapText(`${r.when}.`, wide(SMALL)) : [];
        const said = how(r) ? wrapText(how(r), wide(10)) : [], words = r.text.split('\n').flatMap((t) => wrapText(t, wide(WORDS))), name = k ? [] : wrapText(s.name, wide(11, R - L));
        const high = (before.length + only.length) * 12 + said.length * 13 + words.length * 17 + 40, first = k === 0;
        // Something longer than a page begins where it stands and goes on over the page.
        if (y - Math.min(high, 5 * IN) - (first ? 21 + name.length * 13 : 0) < 0.6 * IN) page(p);
        if (first) { y -= 11; for (const l of name) { y -= 13; put(l, L, y, 11, bold); } y -= 6; pg!.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: INK }); y -= 4; }
        else { pg!.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: RULE }); y -= 2; }
        put(r.id, L, y - 12, 9.5, bold);
        for (const l of only) { down(p, 12); put(l, TX, y, SMALL, italic, SOFT); }
        for (const l of before) { down(p, 12); put(l, TX, y, SMALL, italic, SOFT); }
        for (const l of said) { down(p, 13); put(l, TX, y, 10, regular); }
        for (const l of words) { down(p, 17); put(l, TX, y, WORDS, bold); }
        // Room to note the takes: which were recorded, and which is the one.
        down(p, 17); put('Takes', TX, y + 2, 8, regular, SOFT);
        for (let t = 0; t < TAKES; t++) { pg!.drawRectangle({ x: TX + 34 + t * 24, y: y - 1, width: 12, height: 11, borderColor: RULE, borderWidth: 0.8 }); put(String(t + 1), TX + 37.6 + t * 24, y + 1.5, 7, regular, SOFT); }
        put('Notes', TX + 160, y + 2, 8, regular, SOFT);
        pg!.drawLine({ start: { x: TX + 190, y: y - 1 }, end: { x: R, y: y - 1 }, thickness: 0.5, color: RULE });
        y -= 9;
      });
    }
  }
  if (!list.length) doc.addPage([W, H]);
  return { bytes: await doc.save({ useObjectStreams: false }), odd };
}

/** The same as a Word file: a table for each scene, with an empty column for the takes. */
export function voiceDocx(title: string, list: readonly Part[], paper: Paper): Uint8Array {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org', w = (n: number) => Math.round(n * 1440);
  const COLS = [1.4, 3.9, 1.5], text = (style: string, t: string): string => t.split('\n').map((l) => para(style, runsXml([{ text: l }]))).join('');
  const cell = (k: number, inner: string): string => `<w:tc><w:tcPr><w:tcW w:w="${w(COLS[k])}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  const row = (r: LineRow): string => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(0, text('LineId', r.id))}${cell(1, `${r.when ? text('Before', `${r.when}.`) : ''}${r.before ? text('Before', r.before) : ''}${r.how ? text('How', how(r)) : ''}${text('Words', r.text)}`)}${cell(2, text('Before', ''))}</w:tr>`;
  const top = `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${['Line id', 'What is said', 'Takes and notes'].map((t, k) => cell(k, text('Before', t))).join('')}</w:tr>`;
  const table = (rows: readonly LineRow[]): string => `<w:tbl><w:tblPr><w:tblW w:w="${w(6.8)}" w:type="dxa"/><w:tblBorders>${['top', 'bottom', 'insideH'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="B8B8B8"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${COLS.map((c) => `<w:gridCol w:w="${w(c)}"/>`).join('')}</w:tblGrid>${top}${rows.map(row).join('')}</w:tbl>`;
  const style = (id: string, name: string, p: string, r: string) => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const body = list.map((p, k) => `${para('Actor', runsXml([{ text: p.who }]), k ? '<w:pageBreakBefore/>' : '')}${text('Before', `${title}. ${count(p)}.`)}${text('Before', `${intro}${example(p)}`)}${p.scenes.map((s) => `${text('SceneName', s.name)}${table(s.rows)}`).join('')}`).join('') || text('Before', 'No lines.');
  const files: Record<string, string> = {
    '[Content_Types].xml': `${head}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml': `${head}<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Courier Prime" w:hAnsi="Courier Prime" w:cs="Courier New"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style('Actor', 'Actor', '<w:spacing w:after="60"/>', '<w:b/><w:sz w:val="40"/>')}${style('SceneName', 'Scene Name', '<w:keepNext/><w:spacing w:before="320" w:after="80"/>', '<w:b/>')}${style('LineId', 'Line Id', '', '<w:b/><w:sz w:val="19"/>')}${style('Before', 'What Comes Before', '<w:spacing w:after="40"/>', '<w:i/><w:color w:val="5A5A5A"/><w:sz w:val="18"/>')}${style('How', 'How It Is Said', '', '<w:sz w:val="20"/>')}${style('Words', 'Words', '<w:spacing w:before="20" w:after="60"/>', '<w:b/>')}</w:styles>`,
    'word/document.xml': `${head}<w:document xmlns:w="${W_NS}"><w:body>${body}<w:sectPr><w:pgSz w:w="${w(PAPER[paper].w)}" w:h="${w(PAPER[paper].h)}"/><w:pgMar w:top="${w(0.9)}" w:right="${w(0.7)}" w:bottom="${w(0.8)}" w:left="${w(0.9)}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}

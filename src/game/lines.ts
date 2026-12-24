// Every line that is recorded or translated, as rows: for the spreadsheet and the recording scripts.
// Its id is also the name of its sound file. Pure, but for the zip.
import { strToU8, zipSync } from 'fflate';
import type { Block } from '../model/ast';
import { ifWords, lineIds, namesOf, sceneWords, storyOf } from '../model/game';
import type { GameData, Node, Said, Test } from '../model/game';
import { chaptersBy } from './names';

export interface LineRow {
  id: string;
  /** The block it comes from. */
  block: string;
  /** With the chapter it is in before it: "Part One. Scene 2: The gallery". */
  scene: string; sceneId: string;
  kind: 'line' | 'choice' | 'bark';
  who: string; text: string; how: string;
  /** What comes just before it: the line before, the choice that was picked, or what is happening. */
  before: string;
  when: string;
  file: string;
}
const up = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
export function lineRows(blocks: readonly Block[], game: GameData | undefined): LineRow[] {
  const story = storyOf(blocks, game), ids = lineIds(blocks, game), N = namesOf(blocks, game), out: LineRow[] = [], chapters = chaptersBy(blocks);
  const within = (id: string, scene: string): string => { const c = chapters.get(id); return c ? `${c.replace(/[.\s]+$/, '')}. ${scene}` : scene; };
  const cond = (m: { if?: Test[]; any?: true }): string => (m.if?.length ? `Only if ${ifWords(m, N)}` : '');
  const said = (who: string, l: Said): string => (who ? `${who}: ${l.text}` : l.text);
  for (const s of story.scenes) {
    const scene = sceneWords({ ...s, barks: false });
    const walk = (nodes: readonly Node[], start: string): void => {
      let before = start;
      for (const x of nodes) {
        if (x.k === 'text' && x.text) before = `(${x.text})`;
        else if (x.k === 'say') for (const l of x.lines) { out.push({ id: ids.get(l.id)!, block: l.id, scene: within(l.id, scene), sceneId: s.id, kind: 'line', who: x.who, text: l.text, how: l.how, before, when: cond(x), file: `${ids.get(l.id)}.wav` }); before = said(x.who, l); }
        else if (x.k === 'group') {
          for (const c of x.choices) {
            out.push({ id: ids.get(c.id)!, block: c.id, scene: within(c.id, scene), sceneId: s.id, kind: 'choice', who: '', text: c.text, how: '', before, when: [cond(c), c.once ? 'Only once' : ''].filter(Boolean).join('. '), file: '' });
            walk(c.body, `The player picks: ${c.text || `Choice ${c.n}`}`);
          }
          before = 'After the choices above';
        }
      }
    };
    walk(s.body, 'The scene begins');
  }
  for (const b of story.barks) for (const x of b.list) for (const l of x.lines) out.push({ id: ids.get(l.id)!, block: l.id, scene: within(l.id, b.name ? `Barks: ${b.name}` : 'Barks'), sceneId: b.id, kind: 'bark', who: x.who, text: l.text, how: l.how, before: x.when ? `When: ${x.when}` : '', when: cond(x), file: `${ids.get(l.id)}.wav` });
  return out.filter((r) => r.text);
}

export const COLUMNS = ['Line id', 'Scene', 'Speaker', 'Words', 'How it is said', 'What comes before', 'Condition', 'File name', 'Translation'] as const;
const WIDTHS = [15, 26, 16, 60, 22, 40, 32, 20, 60];
export const rowCells = (r: LineRow): string[] => [r.id, r.scene, r.kind === 'choice' ? 'Choice (the player)' : r.who, r.text, up(r.how), r.before, r.when, r.file, ''];

/** A cell a spreadsheet would run as a formula gets a ' before it: the sign Excel itself uses for “this is only words”. */
export const plainCell = (t: string): string => (/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(t) ? `'${t}` : t);
/** For any spreadsheet. It begins with a mark (BOM) that tells Excel the letters are UTF-8. */
export function linesCsv(rows: readonly LineRow[]): string {
  const cell = (t: string): string => { const s = plainCell(t); return /[",;\t\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return `\ufeff${[COLUMNS as readonly string[], ...rows.map(rowCells)].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** The most letters one cell of a workbook can hold: Excel's own limit. */
export const CELL_MOST = 32767;
/** Without the characters no spreadsheet may hold: control characters and half letters. */
const clean = (t: string): string => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
/** Text safe inside a spreadsheet's XML: signs marked, and _x0041_ kept as the words it is. */
const xml = (t: string): string => clean(t).replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** What fits in one cell, cut before anything is marked, never through the middle of a letter. */
const fits = (t: string): string => { const s = clean(t); return s.length > CELL_MOST ? s.slice(0, CELL_MOST).replace(/[\ud800-\udbff]$/, '') : s; };
/** How many lines have words that are cut in the workbook. The CSV file has them whole. */
export const cutLines = (rows: readonly LineRow[]): number => rows.filter((r) => rowCells(r).some((t) => clean(t).length > CELL_MOST)).length;
/** An Excel workbook with one sheet. Every cell is stored as words, so nothing in it can ever run as a formula and nothing is changed. */
export function linesXlsx(title: string, rows: readonly LineRow[]): Uint8Array {
  const NS = 'http://schemas.openxmlformats.org', col = (k: number): string => String.fromCharCode(65 + k), last = `${col(COLUMNS.length - 1)}${rows.length + 1}`;
  const line = (cells: readonly string[], r: number, style: number): string => `<row r="${r}">${cells.map((t, k) => (t || r === 1 ? `<c r="${col(k)}${r}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(fits(t))}</t></is></c>` : `<c r="${col(k)}${r}" s="${style}"/>`)).join('')}</row>`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const files: Record<string, string> = {
    '[Content_Types].xml': `${head}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${NS}/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${head}<cp:coreProperties xmlns:cp="${NS}/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title><dc:creator>Scriptwright</dc:creator></cp:coreProperties>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="Lines" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Lines!$A$1:$${col(COLUMNS.length - 1)}$${rows.length + 1}</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${head}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDE6D6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${head}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${WIDTHS.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${line(COLUMNS, 1, 1)}${rows.map((r, k) => line(rowCells(r), k + 2, 2)).join('')}</sheetData><autoFilter ref="A1:${last}"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}

/** One actor's lines, scene by scene. */
export interface Part { who: string; lines: number; words: number; scenes: { name: string; rows: LineRow[] }[] }
export const NOBODY = 'NO NAME';
export function parts(rows: readonly LineRow[]): Part[] {
  const out = new Map<string, Part>();
  for (const r of rows) {
    if (r.kind === 'choice') continue;
    const who = r.who || NOBODY, p = out.get(who) ?? { who, lines: 0, words: 0, scenes: [] };
    let s = p.scenes.find((x) => x.rows[0].sceneId === r.sceneId);
    if (!s) p.scenes.push((s = { name: r.scene, rows: [] }));
    s.rows.push(r); p.lines++; p.words += r.text.split(/\s+/).length;
    out.set(who, p);
  }
  return [...out.values()].sort((a, b) => b.lines - a.lines || a.who.localeCompare(b.who));
}

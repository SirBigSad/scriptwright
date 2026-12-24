// The rough book on paper: single pages, facing pages, many small pages to a sheet, and the artist's
// pack with the script beside the roughs. Everything but a picture is drawn as lines and letters, so
// it stays sharp at any size. Fetched only when asked for. It stops for a breath after every page, says
// how far it is, and can be called off.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, ReadingDirection, TextRenderingMode, clip, degrees, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb, setLineWidth, setStrokingColor, setTextRenderingMode } from 'pdf-lib';
import type { PDFFont, PDFImage, PDFPage, RGB } from 'pdf-lib';
import type { Script } from '../model/ast';
import { BEFORE, beforePages, comicPages, pageName } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { profileOf } from '../model/formats';
import { PAGE_H, PAGE_W, STEP_NAMES, fitIn, openings, stepOf, wayOf } from '../model/planner';
import { PAPER } from '../pagination/paginate';
import { comicHeader } from '../features/print';
import type { PdfFonts } from '../formats/pdf';
import { hex } from '../formats/pdf';
import { printable } from '../formats/rich';
import type { Line } from '../formats/rich';
import { outline } from '../spen/ink';
import type { Sketch } from '../spen/ink';
import { laidPage } from './laid';
import type { Laid } from './laid';
import { noteLines, outlineOf, tailOf, widthOf } from './lettering';
import type { Balloon, Word } from './lettering';
import { plainFont } from './plainfont';

export type BookKind = 'single' | 'facing' | 'sheet' | 'pack';
export interface BookOptions { kind: BookKind; art: boolean; words: boolean; numbers: boolean }
export interface BookNeeds {
  fonts: Pick<PdfFonts, 'regular' | 'bold' | 'italic' | 'boldItalic'>; letters: Uint8Array;
  sketches: (ids: string[]) => Promise<ReadonlyMap<string, Sketch>>;
  /** The picture on a page, as a data address: the small one for a sheet of many pages. */
  picture: (id: string, small: boolean) => Promise<string | null>;
  tell?: (n: number, of: number) => void;
  signal?: AbortSignal;
}
export interface BookPdf { bytes: Uint8Array; sheets: number; /** Letters the font cannot draw. */ odd: number; /** Pictures that are not on this device. */ away: number; /** Words stand above the first page heading, and are not in this file: they belong to no page that can be drawn. */ early: boolean }
export class Stopped extends Error { constructor() { super('stopped'); } }

const IN = 72, INK = rgb(0.1, 0.09, 0.08), SOFT = rgb(0.45, 0.42, 0.39), PAPER_C = rgb(1, 1, 1), EMPTY = rgb(0.945, 0.94, 0.93), HAIR = rgb(0.78, 0.76, 0.73);
/** The printed comic page, in points. */
export const COMIC_W = 6.625 * IN, COMIC_H = (COMIC_W / PAGE_W) * PAGE_H;
/** No reader opens a sheet longer than 200 inches. */
const LONGEST = 14000;

/** What a font can draw, and its letters measured once. */
class Letters {
  odd = 0;
  private known: Set<number>;
  private widths = new Map<string, number>();
  constructor(readonly font: PDFFont) { this.known = new Set(font.getCharacterSet()); }
  fit(text: string): string {
    let out = '';
    for (const c of text.normalize('NFC')) {
      const n = c.codePointAt(0)!;
      if (n < 32 || (n >= 0x200b && n <= 0x200f) || (n >= 0xfe00 && n <= 0xfe0f) || (n >= 0xd800 && n <= 0xdfff)) { if (n === 9 || n === 10) out += ' '; continue; }
      if (this.known.has(n)) { out += c; continue; }
      const like = { '’': "'", '‘': "'", '“': '"', '”': '"', '…': '...', '—': '-', '–': '-', '\u00a0': ' ', '\u202f': ' ' }[c];
      if (like) out += like; else { out += '?'; this.odd++; }
    }
    return out;
  }
  width(t: string, size: number): number {
    let w = this.widths.get(t);
    if (w === undefined) { w = this.font.widthOfTextAtSize(t, 100) / 100; if (this.widths.size < 20000) this.widths.set(t, w); }
    return w * size;
  }
}
interface Look { words: boolean; numbers: boolean; notes: boolean; thumb: boolean }

/** Draws one comic page with its top left corner at (x, top), `k` points to a unit. */
function drawPage(pg: PDFPage, L: Laid, script: Script, sketches: ReadonlyMap<string, Sketch>, art: PDFImage | null, at: { x: number; top: number; k: number }, look: Look, type: Letters): void {
  const { plan, page, said } = L, { k } = at, X = (u: number) => at.x + u * k, Y = (u: number) => at.top - u * k;
  // The PDF maker scales a path's line with the path itself, so these widths are in the page's units.
  const path = (d: string, x: number, y: number, o: { fill?: RGB; line?: number; dash?: number[] }) => pg.drawSvgPath(d, { x: X(x), y: Y(y), scale: k, ...(o.fill ? { color: o.fill } : {}), ...(o.line ? { borderColor: INK, borderWidth: o.line, ...(o.dash ? { borderDashArray: o.dash } : {}) } : { borderWidth: 0 }) });
  /** Letters in the one weight the font file holds, made heavier with an outline of their own colour. */
  const text = (t: string, x: number, y: number, size: number, o: { heavy?: number; slant?: boolean; color?: RGB; turn?: number; halo?: number } = {}) => {
    if (!t.trim()) return;
    const color = o.color ?? INK, put = (c: RGB, line: number) => {
      pg.pushOperators(pushGraphicsState(), setTextRenderingMode(line ? TextRenderingMode.FillAndOutline : TextRenderingMode.Fill), setLineWidth(line), setStrokingColor(c));
      pg.drawText(t, { x, y, size, font: type.font, color: c, ...(o.turn ? { rotate: degrees(o.turn) } : {}), ...(o.slant ? { ySkew: degrees(11) } : {}) });
      pg.pushOperators(popGraphicsState());
    };
    if (o.halo) put(PAPER_C, o.halo);
    put(color, (o.heavy ?? 0) * size);
  };
  const words = (l: readonly Word[], cx: number, y: number, size: number, slant: boolean) => {
    // Neighbours with the same look are written together, so they copy as a sentence.
    const runs: { t: string; b: boolean; i: boolean }[] = [];
    for (const w of l) { const last = runs[runs.length - 1], t = type.fit(w.t), i = w.i !== slant && (w.i || slant); if (last && last.b === w.b && last.i === i) last.t += ` ${t}`; else runs.push({ t, b: w.b, i }); }
    const gap = type.width('n n', size) - type.width('nn', size), W = runs.reduce((n, r) => n + type.width(r.t, size), 0) + gap * (runs.length - 1);
    let x = cx - W / 2;
    for (const r of runs) { text(r.t, x, y, size, { heavy: r.b ? 0.062 : 0.022, slant: r.i }); x += type.width(r.t, size) + gap; }
  };
  pg.drawRectangle({ x: X(0), y: Y(plan.h), width: plan.w * k, height: plan.h * k, color: PAPER_C });
  const order = [...plan.panels.filter((p) => !p.inset), ...plan.panels.filter((p) => p.inset)], rows = new Map(page.panels.map((x) => [x.id, x]));
  if (art) { const f = fitIn(art.width, art.height, { w: plan.w, h: plan.h }); pg.drawImage(art, { x: X(f.x), y: Y(f.y + art.height * f.k), width: art.width * f.k * k, height: art.height * f.k * k }); }
  else for (const p of order) {
    const { r } = p, id = script.comic?.panels[p.id]?.sketchId, sk = id ? sketches.get(id) : undefined;
    pg.pushOperators(pushGraphicsState(), rectangle(X(r.x), Y(r.y + r.h), r.w * k, r.h * k), clip(), endPath());
    if (p.inset) pg.drawRectangle({ x: X(r.x), y: Y(r.y + r.h), width: r.w * k, height: r.h * k, color: PAPER_C });
    if (sk) { const f = fitIn(sk.w, sk.h, r); for (const s of sk.strokes) { const d = outline(s); if (d) pg.drawSvgPath(d, { x: X(r.x + f.x), y: Y(r.y + f.y), scale: k * f.k, color: s.color === 'ink' ? INK : hex(s.color), borderWidth: 0 }); } }
    else if (look.notes) {
      const size = Math.min(21, r.w / 15), top = look.words ? Math.max(0, ...(said.get(p.id)?.balloons ?? []).filter((b) => b.y < r.h * 0.6).map((b) => b.y + b.h / 2)) : 0, room = Math.floor((r.h - top - 48) / (size * 1.35)), what = rows.get(p.id)?.text;
      const list = size > 6 && room > 0 && what ? noteLines(what, r.w - 36, size, Math.min(room, 7)) : [];
      list.forEach((l, n) => text(type.fit(l), X(r.x + 18), Y(r.y + r.h - 30 - (list.length - 1 - n) * size * 1.35), size * k, { color: SOFT }));
    }
    pg.pushOperators(popGraphicsState());
    pg.drawRectangle({ x: X(r.x), y: Y(r.y + r.h), width: r.w * k, height: r.h * k, borderColor: INK, borderWidth: (look.thumb ? 6 : p.inset ? 6 : 4) * k });
  }
  const balloon = (b: Balloon, x: number, y: number) => {
    if (b.kind === 'sound') {
      const t = (5 * Math.PI) / 180;
      b.lines.forEach((l, i) => {
        // Turned about its own middle, five degrees up to the right.
        const s = type.fit(l.map((w) => w.t).join(' ')), size = b.size * k, w = type.width(s, size), dx = -w / 2, dy = -((i - (b.lines.length - 1) / 2) * b.size * 1.05 + b.size * 0.36) * k;
        text(s, X(x) + dx * Math.cos(t) - dy * Math.sin(t), Y(y) + dx * Math.sin(t) + dy * Math.cos(t), size, { heavy: 0.08, slant: true, turn: 5, halo: size * 0.3 });
      });
      return;
    }
    const line = look.thumb ? 5 : b.kind === 'caption' ? 2.4 : 3, body = outlineOf(b), tail = tailOf(b), dash = b.voice === 'whisper' ? [line * 3, line * 2.4] : undefined;
    path(body, x, y, { line: line * 2, dash }); if (tail) path(tail, x, y, { line: line * 2, dash });
    path(body, x, y, { fill: PAPER_C }); if (tail) path(tail, x, y, { fill: PAPER_C });
    b.lines.forEach((l, i) => {
      const y0 = y + (i - (b.lines.length - 1) / 2) * b.size * 1.2;
      if (look.thumb) { const w = l.reduce((n, q) => n + widthOf(q.t, true) + 0.28, 0) * b.size * 0.9; pg.drawRectangle({ x: X(x - w / 2), y: Y(y0 + b.size * 0.17), width: w * k, height: b.size * 0.34 * k, color: HAIR }); } else words(l, X(x), Y(y0 + b.size * 0.36), b.size * k, b.kind === 'caption');
    });
    if (look.numbers && !look.thumb && b.no) {
      const cap = b.kind === 'caption', cx = x - b.w / 2 + (cap ? -3 : b.w * 0.05), cy = y - b.h / 2 + (cap ? -3 : b.h * 0.08), t = String(b.no);
      pg.drawCircle({ x: X(cx), y: Y(cy), size: 11 * k, color: PAPER_C, borderColor: INK, borderWidth: 1.6 * k });
      text(t, X(cx) - type.width(t, 13 * k) / 2, Y(cy + 4.7), 13 * k, { heavy: 0.04 });
    }
  };
  if (look.words) for (const p of order) for (const b of said.get(p.id)?.balloons ?? []) balloon(b, p.r.x + b.x, p.r.y + b.y);
  if (look.numbers && !art && !look.thumb) for (const p of order) {
    const t = String(rows.get(p.id)?.n ?? ''), x = p.r.x + p.r.w - 30, y = p.r.y + p.r.h;
    pg.drawRectangle({ x: X(x), y: Y(y), width: 30 * k, height: 26 * k, color: INK });
    text(t, X(x + 15) - type.width(t, 18 * k) / 2, Y(y - 6.8), 18 * k, { heavy: 0.03, color: PAPER_C });
  }
  if (!order.length && !art) { const t = page.omitted ? `${pageName(page)} is left out` : 'No panels yet', s = look.thumb ? 90 * k : 30 * k; text(t, X(plan.w / 2) - type.width(t, s) / 2, Y(plan.h / 2), s, { color: SOFT }); }
}

export async function bookPdf(script: Script, need: BookNeeds, opts: BookOptions): Promise<BookPdf> {
  const comic = script.comic, way = wayOf(comic), pages = comicPages(script.blocks), title = comicHeader(script) || script.title;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${script.titlePage.title || script.title}: ${opts.kind === 'pack' ? 'artist’s pack' : opts.kind === 'sheet' ? 'the book in small' : 'rough book'}`);
  if (script.titlePage.author) doc.setAuthor(script.titlePage.author.replace(/\n/g, ', '));
  doc.setCreator('Scriptwright'); doc.setProducer('Scriptwright');
  // A reader that shows two pages at once puts them the right way round.
  if (way === 'rtl') doc.catalog.getOrCreateViewerPreferences().setReadingDirection(ReadingDirection.R2L);
  const type = new Letters(await doc.embedFont(plainFont(need.letters), { subset: true }));
  let done = 0, sheets = 0, away = 0;
  const breath = async () => {
    need.tell?.(++done, pages.length);
    await new Promise((r) => setTimeout(r, 0));
    if (need.signal?.aborted) throw new Stopped();
  };
  const small = opts.kind === 'sheet', gone = new Set<string>();
  const picture = async (p: ComicPage): Promise<PDFImage | null> => {
    const ref = opts.art ? comic?.pages[p.id]?.art : undefined, data = ref ? await need.picture(ref.id, small) : null;
    if (!ref) return null;
    const m = data && /^data:image\/(jpeg|png);base64,(.*)$/.exec(data);
    if (m) { try { return m[1] === 'png' ? await doc.embedPng(m[2]) : await doc.embedJpg(m[2]); } catch { /* the rough instead */ } }
    if (!gone.has(ref.id)) { gone.add(ref.id); away++; }
    return null;
  };
  const drawn = async (p: ComicPage) => {
    const L = laidPage(p, comic), art = await picture(p), ids = art ? [] : p.panels.map((x) => (x.id ? comic?.panels[x.id]?.sketchId : undefined)).filter((x): x is string => !!x);
    return { L, art, sketches: ids.length ? await need.sketches(ids) : new Map<string, Sketch>() };
  };
  const look: Look = { words: opts.words, numbers: opts.numbers, notes: opts.kind !== 'pack' && !small, thumb: small };
  /** The page's own number at its foot, for the binder. A spread has one in each half. */
  const folio = (pg: PDFPage, p: ComicPage, x: number, y: number, two: boolean) => {
    // The lower number is on the side that is read first.
    const both = way === 'rtl' ? [p.n + 1, p.n] : [p.n, p.n + 1];
    (two ? both : [p.n]).forEach((n, i) => {
      const t = String(n), w = type.width(t, 7), cx = x + (i + 0.5) * COMIC_W - w / 2;
      pg.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.FillAndOutline), setLineWidth(3), setStrokingColor(PAPER_C));
      pg.drawText(t, { x: cx, y, size: 7, font: type.font, color: PAPER_C });
      pg.pushOperators(popGraphicsState());
      pg.drawText(t, { x: cx, y, size: 7, font: type.font, color: SOFT });
    });
  };

  if (opts.kind === 'single' || (opts.kind === 'facing' && way === 'down')) {
    for (const p of pages) {
      const { L, art, sketches } = await drawn(p), k = Math.min(COMIC_W / PAGE_W, LONGEST / L.plan.h), pg = doc.addPage([L.plan.w * k, L.plan.h * k]);
      drawPage(pg, L, script, sketches, art, { x: 0, top: L.plan.h * k, k }, look, type);
      folio(pg, p, 0, 8, L.plan.w > PAGE_W);
      sheets++; await breath();
    }
  } else if (opts.kind === 'facing') {
    for (const o of openings(pages, way)) {
      const pg = doc.addPage([2 * COMIC_W, COMIC_H]), k = COMIC_W / PAGE_W;
      for (const [p, x] of [[o.spread ?? o.left, 0], [o.spread ? undefined : o.right, COMIC_W]] as const) {
        // The inside of the cover, or the end: there is no page here.
        if (!p) { if (!(o.spread && x)) pg.drawRectangle({ x, y: 0, width: COMIC_W, height: COMIC_H, color: EMPTY }); continue; }
        const { L, art, sketches } = await drawn(p);
        drawPage(pg, L, script, sketches, art, { x, top: COMIC_H, k }, look, type);
        folio(pg, p, x, 8, !!o.spread);
        await breath();
      }
      if (!o.spread) pg.drawLine({ start: { x: COMIC_W, y: 0 }, end: { x: COMIC_W, y: COMIC_H }, thickness: 0.4, color: HAIR });
      sheets++;
    }
  } else if (small) {
    const W = PAPER[script.paper].w * IN, H = PAPER[script.paper].h * IN, M = 34, TOP = 58, GAP = 16, UNDER = 17, down = way === 'down';
    const list = openings(pages, way), across = down ? 6 : 3, cw = (W - 2 * M - (across - 1) * GAP) / across, rows = down ? 3 : 5, ch = (H - TOP - M - (rows - 1) * 8) / rows, per = across * rows;
    for (let s = 0; s * per < list.length; s++) {
      const pg = doc.addPage([W, H]), head = type.fit(title), of = Math.ceil(list.length / per), no = `${s + 1} of ${of}`;
      pg.drawText(fitTo(type, head, W - 2 * M - 80, 10), { x: M, y: H - 38, size: 10, font: type.font, color: INK });
      pg.drawText(no, { x: W - M - type.width(no, 9), y: H - 38, size: 9, font: type.font, color: SOFT });
      for (let i = 0; i < per && s * per + i < list.length; i++) {
        const o = list[s * per + i], col = i % across, x0 = M + (way === 'rtl' ? across - 1 - col : col) * (cw + GAP), top = H - TOP - Math.floor(i / across) * (ch + 8);
        const k = down ? 0 : Math.min(cw / (2 * PAGE_W), (ch - UNDER) / PAGE_H), left = down ? x0 : x0 + (cw - 2 * PAGE_W * k) / 2;
        for (const [p, side] of down ? [[o.one, 0] as const] : [[o.spread ?? o.left, 0] as const, [o.spread ? undefined : o.right, 1] as const]) {
          if (!p) continue;
          const { L, art, sketches } = await drawn(p), z = down ? Math.min(cw / PAGE_W, (ch - UNDER) / L.plan.h) : k, w = L.plan.w * z, x = down ? left + (cw - w) / 2 : left + side * PAGE_W * z;
          drawPage(pg, L, script, sketches, art, { x, top, k: z }, look, type);
          pg.drawRectangle({ x, y: top - L.plan.h * z, width: w, height: L.plan.h * z, borderColor: HAIR, borderWidth: 0.5 });
          const step = stepOf(comic, p.id), said = `${o.spread ? `${p.n} and ${p.n + 1}` : p.n}${step === 'script' ? '' : `, ${STEP_NAMES[step].toLowerCase()}`}`;
          pg.drawText(said, { x: x + w / 2 - type.width(said, 7) / 2, y: top - L.plan.h * z - 10, size: 7, font: type.font, color: SOFT });
          await breath();
        }
      }
      sheets++;
    }
  } else sheets = await pack();

  /** The script on the left as it is printed, the rough of the same page on the right. */
  async function pack(): Promise<number> {
    const H = PAPER[script.paper].w * IN, W = PAPER[script.paper].h * IN, M = 34, SIZE = 9.5, CH = SIZE * 0.6, LEAD = 11.4, TOP = 62;
    const face = { regular: new Letters(await doc.embedFont(need.fonts.regular, { subset: true })), bold: new Letters(await doc.embedFont(need.fonts.bold, { subset: true })), italic: new Letters(await doc.embedFont(need.fonts.italic, { subset: true })), boldItalic: new Letters(await doc.embedFont(need.fonts.boldItalic, { subset: true })) };
    const P = profileOf('comic', script.pageSet), parts: Line[][] = [], early: Line[] = [];
    for (const l of printable({ ...script, blocks: script.blocks }, P)) { if (l.kind === 'section') continue; if (l.kind === 'scene') parts.push([]); (parts[parts.length - 1] ?? early).push(l); }
    let n = 0;
    /** A sheet with its heading, and some rows of the script at the left. */
    const sheet = (part: readonly Row[], right: string): PDFPage => {
      const pg = doc.addPage([W, H]);
      pg.drawText(fitTo(type, type.fit(title), W - 2 * M - 220, 9), { x: M, y: H - 36, size: 9, font: type.font, color: SOFT });
      pg.drawText(right, { x: W - M - type.width(right, 9), y: H - 36, size: 9, font: type.font, color: INK });
      pg.drawLine({ start: { x: M, y: H - 44 }, end: { x: W - M, y: H - 44 }, thickness: 0.5, color: HAIR });
      part.forEach((r, row) => {
        let x = M + r.x * CH;
        for (const u of r.runs) {
          const f = face[u.bold && u.italic ? 'boldItalic' : u.bold ? 'bold' : u.italic ? 'italic' : 'regular'], t = f.fit(u.text), y = H - TOP - (row + 0.8) * LEAD;
          if (t.trim()) { pg.drawText(t, { x, y, size: SIZE, font: f.font, color: INK }); if (u.underline) pg.drawLine({ start: { x, y: y - 1.5 }, end: { x: x + t.trimEnd().length * CH, y: y - 1.5 }, thickness: 0.6, color: INK }); }
          x += t.length * CH;
        }
      });
      n++;
      return pg;
    };
    // What stands above the first page heading comes first, with no rough beside it: it is on no page.
    if (early.length) cutRows(flow(early, Math.floor((W - 2 * M) / CH)), Math.floor((H - TOP - M) / LEAD)).forEach((part, s) => sheet(part, `${BEFORE}${s ? ', continued' : ''}`));
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], { L, art, sketches } = await drawn(p), wide = L.plan.w > PAGE_W, roomH = H - TOP - M, k = Math.min(roomH / L.plan.h, (wide ? 400 : 330) / L.plan.w), rw = L.plan.w * k, cols = Math.floor((W - 2 * M - rw - 26) / CH);
      const rows = flow(p.omitted ? [{ kind: 'action', runs: [{ text: `${pageName(p)} is left out of the book.` }] }] : parts[i] ?? [], cols), per = Math.floor(roomH / LEAD);
      const cuts = cutRows(rows, per);
      cuts.forEach((part, s) => {
        const name = `${pageName(p)}${s ? ', continued' : ''}`, step = stepOf(comic, p.id), right = `${name}${step === 'script' ? '' : `, ${STEP_NAMES[step].toLowerCase()}`}`;
        const pg = sheet(part, right), x = W - M - rw, top = H - TOP + 4;
        drawPage(pg, L, script, sketches, art, { x, top, k }, look, type);
        pg.drawRectangle({ x, y: top - L.plan.h * k, width: rw, height: L.plan.h * k, borderColor: HAIR, borderWidth: 0.6 });
      });
      await breath();
    }
    type.odd += Object.values(face).reduce((t, f) => t + f.odd, 0);
    return n;
  }
  if (!sheets) throw new Error('empty');
  const bytes = await doc.save({ useObjectStreams: false, objectsPerTick: 60 });
  if (need.signal?.aborted) throw new Stopped();
  return { bytes, sheets, odd: type.odd, away, early: opts.kind !== 'pack' && !!beforePages(script.blocks) };
}
/** As much of a line as fits. */
function fitTo(type: Letters, t: string, w: number, size: number): string {
  if (type.width(t, size) <= w) return t;
  while (t.length > 1 && type.width(`${t}...`, size) > w) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

type Bit = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };
interface Row { x: number; runs: Bit[]; /** Stays with the row after it. */ keep: boolean }
/** Script lines set in a column of so many letters. */
export function flow(lines: readonly Line[], cols: number): Row[] {
  const out: Row[] = [];
  lines.forEach((l, i) => {
    const head = l.kind === 'scene' || l.kind === 'shot', cue = l.kind === 'character', x = cue ? 7 : l.kind === 'dialogue' || l.kind === 'paren' || l.kind === 'lyric' ? 7 : 0, room = Math.max(8, cols - x - (x ? 2 : 0));
    const up = (l.kind === 'scene' || cue), bits: Bit[] = l.runs.map((r) => ({ ...r, text: up ? r.text.toUpperCase() : r.text, ...(head ? { bold: true } : {}) }));
    if (i && (head || cue || (l.kind === 'action' && lines[i - 1].kind !== 'scene' && lines[i - 1].kind !== 'shot'))) out.push({ x: 0, runs: [], keep: false });
    if (l.kind === 'shot' && i && lines[i - 1].kind !== 'scene') out.push({ x: 0, runs: [], keep: false });
    const first = out.length;
    // Word by word, each letter keeping its look.
    let row: Bit[] = [], n = 0;
    const push = () => { while (row.length && !row[row.length - 1].text.trim()) row.pop(); out.push({ x, runs: row, keep: head || cue }); row = []; n = 0; };
    for (const b of bits) for (const piece of b.text.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) { if (piece.includes('\n')) push(); else if (n && n < room) { row.push({ ...b, text: ' ' }); n++; } continue; }
      let t = piece;
      if (n && n + t.length > room) push();
      while (t.length > room) { row.push({ ...b, text: t.slice(0, room) }); push(); t = t.slice(room); }
      row.push({ ...b, text: t }); n += t.length;
    }
    if (row.length) push();
    if (l.no && out[first]) { const no = `${l.no}. `; out[first] = { ...out[first], x: x - no.length, runs: [{ text: no }, ...out[first].runs] }; }
  });
  return out.map((r) => ({ ...r, runs: r.runs.reduce<Bit[]>((all, b) => { const p = all[all.length - 1]; if (p && !p.bold === !b.bold && !p.italic === !b.italic && !p.underline === !b.underline) p.text += b.text; else all.push({ ...b }); return all; }, []) }));
}
/** Full sheets, none ending on a heading or a name whose words are on the next. */
export function cutRows(rows: readonly Row[], per: number): Row[][] {
  const out: Row[][] = [];
  let at = 0;
  while (at < rows.length || !out.length) {
    while (at < rows.length && !rows[at].runs.length) at++;
    let end = Math.min(rows.length, at + per);
    if (end < rows.length) { let e = end; while (e > at + 1 && rows[e - 1].keep) e--; if (e > at + per / 2) end = e; }
    out.push(rows.slice(at, end));
    if (end === at) break;
    at = end;
  }
  return out;
}
